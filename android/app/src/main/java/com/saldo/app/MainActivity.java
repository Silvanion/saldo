package com.saldo.app;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    // Podgląd na ekranie ostatnich aplikacji nie może pokazywać kwot. Zrzuty ekranu robione przez
    // użytkownika zostają dozwolone, dlatego FLAG_SECURE działa tylko w tle (Android 12L i starsze).
    private static final boolean CAN_HIDE_RECENTS = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU;

    // Otwarta baza WebView żyje tyle co proces, więc stare pliki wolno kasować tylko przy pierwszym starcie.
    private static boolean webViewStarted = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        if (!webViewStarted) StorageScrubPlugin.scrub(this).removeOldStorage();
        webViewStarted = true;
        registerPlugin(DeviceVaultPlugin.class);
        registerPlugin(StorageScrubPlugin.class);
        registerPlugin(BackupFolderPlugin.class);
        registerPlugin(LaunchRequestPlugin.class);
        registerPlugin(AppPresencePlugin.class);
        super.onCreate(savedInstanceState);
        if (CAN_HIDE_RECENTS) setRecentsScreenshotEnabled(false);
    }

    @Override
    public void startActivityForResult(Intent intent, int requestCode, Bundle options) {
        // Ujemny kod to zwykłe wyjście do innej aplikacji, np. otwarcie strony w przeglądarce.
        if (requestCode >= 0) AppPresencePlugin.onOwnScreenOpened();
        super.startActivityForResult(intent, requestCode, options);
    }

    @Override
    public void onPause() {
        if (!CAN_HIDE_RECENTS) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (!CAN_HIDE_RECENTS) getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }
}
