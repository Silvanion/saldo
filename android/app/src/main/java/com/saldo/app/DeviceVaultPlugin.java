package com.saldo.app;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.annotation.RequiresApi;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.concurrent.atomic.AtomicBoolean;

import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Sekret skarbca zaszyfrowany kluczem z Android Keystore, którego system nie użyje bez odcisku palca
 * albo blokady ekranu (PIN, wzór, hasło).
 *
 * Własny moduł zamiast @capgo/capacitor-native-biometric, bo tamta wtyczka przy kluczu związanym
 * z uwierzytelnieniem dopuszcza samą biometrię: telefon bez odcisku nie miałby skarbca, a dodanie nowego
 * palca unieważniałoby klucz.
 *
 * Android 11+: każde użycie klucza wymaga osobnego potwierdzenia (BiometricPrompt z CryptoObject).
 * Android 7–10: system nie łączy CryptoObject z blokadą ekranu, więc klucz działa przez kilka sekund
 * po systemowym ekranie potwierdzenia blokady.
 */
@CapacitorPlugin(name = "DeviceVault")
public class DeviceVaultPlugin extends Plugin {

    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int GCM_TAG_BITS = 128;
    private static final int LEGACY_AUTH_WINDOW_SECONDS = 15;

    private static final String PREFS = "SaldoDeviceVault";
    private static final String PREF_ALIAS = "alias";
    private static final String PREF_IV = "iv";
    private static final String PREF_DATA = "data";

    // Dwa aliasy na zmianę: nowy klucz powstaje obok starego, więc anulowanie nie niszczy działającego.
    private static final String ALIAS_A = "saldo.device-vault.a";
    private static final String ALIAS_B = "saldo.device-vault.b";

    // Kody błędów czytane w src/services/deviceKey.ts.
    private static final String CANCELLED = "CANCELLED";
    private static final String LOCKED = "LOCKED";
    private static final String NOT_ENROLLED = "NOT_ENROLLED";
    private static final String KEY_LOST = "UNREADABLE";
    private static final String NO_SCREEN_LOCK = "NO_SCREEN_LOCK";
    private static final String FAILED = "FAILED";

    private final AtomicBoolean busy = new AtomicBoolean(false);

    @PluginMethod
    public void status(PluginCall call) {
        JSObject result = new JSObject();
        result.put("screenLock", hasScreenLock());
        result.put("enrolled", isEnrolled());
        call.resolve(result);
    }

    /** Zapisuje sekret pod nowym kluczem. Poprzedni sekret znika dopiero po udanym zapisie. */
    @PluginMethod
    public void store(PluginCall call) {
        if (call.getString("secret") == null) {
            call.reject("Brak sekretu.", FAILED);
            return;
        }
        if (!begin(call)) return;
        try {
            createKey(spareAlias());
        } catch (Exception e) {
            deleteKey(spareAlias());
            fail(call, e);
            return;
        }
        authenticate(call);
    }

    @PluginMethod
    public void unlock(PluginCall call) {
        if (!isEnrolled()) {
            call.reject("Brak sekretu w sejfie telefonu.", NOT_ENROLLED);
            return;
        }
        if (!begin(call)) return;
        authenticate(call);
    }

    @PluginMethod
    public void remove(PluginCall call) {
        prefs().edit().clear().commit();
        deleteKey(ALIAS_A);
        deleteKey(ALIAS_B);
        call.resolve();
    }

    // --- Uwierzytelnienie ---

    private boolean begin(PluginCall call) {
        if (!hasScreenLock()) {
            call.reject("Telefon nie ma blokady ekranu.", NO_SCREEN_LOCK);
            return false;
        }
        if (!busy.compareAndSet(false, true)) {
            call.reject("Trwa inne potwierdzenie.", CANCELLED);
            return false;
        }
        return true;
    }

    private void authenticate(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Cipher cipher;
            try {
                cipher = initCipher(call);
            } catch (Exception e) {
                abort(call, e);
                return;
            }
            getActivity().runOnUiThread(() -> {
                try {
                    showPrompt(call, cipher);
                } catch (RuntimeException e) {
                    abort(call, e);
                }
            });
            return;
        }
        KeyguardManager keyguard = (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
        Intent confirm = keyguard.createConfirmDeviceCredentialIntent(call.getString("title"), call.getString("subtitle"));
        if (confirm == null) {
            abort(call, NO_SCREEN_LOCK, "Telefon nie ma blokady ekranu.");
            return;
        }
        startActivityForResult(call, confirm, "onScreenLockConfirmed");
    }

    @RequiresApi(Build.VERSION_CODES.R)
    private void showPrompt(PluginCall call, Cipher cipher) {
        BiometricPrompt prompt = new BiometricPrompt.Builder(getActivity())
            .setTitle(call.getString("title", "Saldo"))
            .setSubtitle(call.getString("subtitle", ""))
            .setAllowedAuthenticators(
                BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.DEVICE_CREDENTIAL
            )
            .build();
        prompt.authenticate(
            new BiometricPrompt.CryptoObject(cipher),
            new CancellationSignal(),
            getActivity().getMainExecutor(),
            new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    finish(call, result.getCryptoObject().getCipher());
                }

                @Override
                public void onAuthenticationError(int errorCode, CharSequence message) {
                    abort(call, promptErrorCode(errorCode), String.valueOf(message));
                }
            }
        );
    }

    @ActivityCallback
    private void onScreenLockConfirmed(PluginCall call, ActivityResult result) {
        if (call == null) return; // system ubił aplikację w trakcie potwierdzania
        if (result.getResultCode() != Activity.RESULT_OK) {
            abort(call, CANCELLED, "Anulowano.");
            return;
        }
        try {
            finish(call, initCipher(call));
        } catch (Exception e) {
            abort(call, e);
        }
    }

    private static String promptErrorCode(int errorCode) {
        switch (errorCode) {
            case BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED:
            case BiometricPrompt.BIOMETRIC_ERROR_CANCELED:
            case BiometricPrompt.BIOMETRIC_ERROR_TIMEOUT:
                return CANCELLED;
            case BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT:
            case BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT_PERMANENT:
                return LOCKED;
            case BiometricPrompt.BIOMETRIC_ERROR_NO_DEVICE_CREDENTIAL:
                return NO_SCREEN_LOCK;
            default:
                return FAILED;
        }
    }

    // --- Szyfrowanie ---

    private static boolean isStore(PluginCall call) {
        return "store".equals(call.getMethodName());
    }

    private Cipher initCipher(PluginCall call) throws Exception {
        String alias = isStore(call) ? spareAlias() : prefs().getString(PREF_ALIAS, null);
        SecretKey key = (SecretKey) keyStore().getKey(alias, null);
        if (key == null) throw new KeyPermanentlyInvalidatedException();
        Cipher cipher = Cipher.getInstance(TRANSFORMATION);
        if (isStore(call)) {
            cipher.init(Cipher.ENCRYPT_MODE, key);
        } else {
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, decode(prefs().getString(PREF_IV, ""))));
        }
        return cipher;
    }

    private void finish(PluginCall call, Cipher cipher) {
        try {
            if (isStore(call)) {
                save(cipher.doFinal(call.getString("secret").getBytes(StandardCharsets.UTF_8)), cipher.getIV());
                busy.set(false);
                call.resolve();
            } else {
                byte[] secret = cipher.doFinal(decode(prefs().getString(PREF_DATA, "")));
                JSObject result = new JSObject();
                result.put("secret", new String(secret, StandardCharsets.UTF_8));
                busy.set(false);
                call.resolve(result);
            }
        } catch (Exception e) {
            abort(call, e);
        }
    }

    private void save(byte[] data, byte[] iv) throws GeneralSecurityException {
        String previous = prefs().getString(PREF_ALIAS, null);
        boolean saved = prefs()
            .edit()
            .putString(PREF_ALIAS, spareAlias())
            .putString(PREF_IV, encode(iv))
            .putString(PREF_DATA, encode(data))
            .commit();
        if (!saved) throw new GeneralSecurityException("Nie udało się zapisać sekretu.");
        if (previous != null) deleteKey(previous);
    }

    private void createKey(String alias) throws Exception {
        deleteKey(alias);
        KeyGenParameterSpec.Builder spec = new KeyGenParameterSpec.Builder(
            alias,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setKeySize(256)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setUserAuthenticationRequired(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG | KeyProperties.AUTH_DEVICE_CREDENTIAL);
        } else {
            spec.setUserAuthenticationValidityDurationSeconds(LEGACY_AUTH_WINDOW_SECONDS);
        }
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        generator.init(spec.build());
        generator.generateKey();
    }

    // --- Pomocnicze ---

    private void abort(PluginCall call, Exception e) {
        discardUnsavedKey(call);
        fail(call, e);
    }

    private void abort(PluginCall call, String code, String message) {
        discardUnsavedKey(call);
        busy.set(false);
        call.reject(message, code);
    }

    private void fail(PluginCall call, Exception e) {
        boolean keyLost = e instanceof KeyPermanentlyInvalidatedException || e instanceof AEADBadTagException;
        busy.set(false);
        call.reject("Sejf telefonu zgłosił błąd.", keyLost && !isStore(call) ? KEY_LOST : FAILED, e);
    }

    private void discardUnsavedKey(PluginCall call) {
        if (isStore(call)) deleteKey(spareAlias());
    }

    private boolean hasScreenLock() {
        KeyguardManager keyguard = (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
        return keyguard != null && keyguard.isDeviceSecure();
    }

    private boolean isEnrolled() {
        String alias = prefs().getString(PREF_ALIAS, null);
        if (alias == null || !prefs().contains(PREF_DATA)) return false;
        try {
            return keyStore().containsAlias(alias);
        } catch (Exception e) {
            return true; // chwilowy błąd Keystore: dokładną przyczynę pokaże próba odblokowania
        }
    }

    private String spareAlias() {
        return ALIAS_A.equals(prefs().getString(PREF_ALIAS, null)) ? ALIAS_B : ALIAS_A;
    }

    private void deleteKey(String alias) {
        try {
            keyStore().deleteEntry(alias);
        } catch (Exception e) {
            // Brak wpisu albo chwilowy błąd Keystore: klucz bez szyfrogramu niczego nie otwiera.
        }
    }

    private static KeyStore keyStore() throws Exception {
        KeyStore keyStore = KeyStore.getInstance(KEYSTORE);
        keyStore.load(null);
        return keyStore;
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static String encode(byte[] data) {
        return Base64.encodeToString(data, Base64.NO_WRAP);
    }

    private static byte[] decode(String data) {
        return Base64.decode(data, Base64.NO_WRAP);
    }
}
