package com.saldo.app;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;

import androidx.core.content.IntentCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

/**
 * Z czym otwarto Saldo: plik z „Udostępnij” albo szybki wydatek ze skrótu lub kafelka. Prośba czeka tutaj, aż aplikacja
 * będzie odblokowana i sama ją odbierze (src/services/launchRequest.ts). Plik trafia do okna importu, nic nie zapisuje się samo.
 */
@CapacitorPlugin(name = "LaunchRequest")
public class LaunchRequestPlugin extends Plugin {

    static final String ACTION_ADD_EXPENSE = "com.saldo.app.ADD_EXPENSE";
    private static final int MAX_FILE_BYTES = 20 * 1024 * 1024;

    private boolean addExpense = false;
    private Uri file = null;

    @Override
    public void load() {
        remember(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (remember(intent)) notifyListeners("request", new JSObject());
    }

    private synchronized boolean remember(Intent intent) {
        // Otwarcie z listy ostatnich aplikacji powtarza stary Intent, a tamta prośba jest już obsłużona.
        if (intent == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        if (ACTION_ADD_EXPENSE.equals(intent.getAction())) {
            addExpense = true;
            return true;
        }
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return false;
        Uri stream = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
        if (!isForeignContent(stream)) return false;
        file = stream;
        return true;
    }

    /** Inna aplikacja mogłaby podsunąć adres do prywatnego pliku Saldo, a Saldo otworzyłoby go z własnymi prawami. */
    private boolean isForeignContent(Uri uri) {
        if (uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme()) || uri.getAuthority() == null) return false;
        String authority = uri.getAuthority().substring(uri.getAuthority().lastIndexOf('@') + 1);
        return !authority.startsWith(getContext().getPackageName());
    }

    /** Oddaje prośbę i zapomina ją. Pusty wynik = zwykłe otwarcie aplikacji. */
    @PluginMethod
    public void take(PluginCall call) {
        boolean expense;
        Uri shared;
        synchronized (this) {
            expense = addExpense;
            shared = file;
            addExpense = false;
            file = null;
        }
        JSObject result = new JSObject();
        if (shared != null) {
            try {
                ContentResolver resolver = getContext().getContentResolver();
                result.put("data", Base64.encodeToString(read(resolver, shared), Base64.NO_WRAP));
                result.put("name", displayName(resolver, shared));
                result.put("mimeType", resolver.getType(shared));
            } catch (IOException | RuntimeException e) {
                call.reject("Nie udało się odczytać udostępnionego pliku. Zapisz go w telefonie i użyj „Importuj wyciąg”.", e);
                return;
            }
            result.put("kind", "file");
        } else if (expense) {
            result.put("kind", "expense");
        }
        call.resolve(result);
    }

    private static byte[] read(ContentResolver resolver, Uri uri) throws IOException {
        try (InputStream in = resolver.openInputStream(uri)) {
            if (in == null) throw new IOException("Brak strumienia odczytu");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[64 * 1024];
            for (int n = in.read(buffer); n >= 0; n = in.read(buffer)) {
                out.write(buffer, 0, n);
                if (out.size() > MAX_FILE_BYTES) throw new IOException("Plik jest za duży");
            }
            return out.toByteArray();
        }
    }

    private static String displayName(ContentResolver resolver, Uri uri) {
        try (Cursor c = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            return c != null && c.moveToFirst() ? c.getString(0) : null;
        } catch (RuntimeException e) {
            return null; // Nazwa jest tylko podpowiedzią; bez niej wystarczy typ pliku.
        }
    }
}
