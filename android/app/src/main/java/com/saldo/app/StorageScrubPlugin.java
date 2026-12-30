package com.saldo.app;

import android.content.Context;
import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Kroki StorageScrub wywoływane z src/services/storageScrub.ts. */
@CapacitorPlugin(name = "StorageScrub")
public class StorageScrubPlugin extends Plugin {

    static StorageScrub scrub(Context context) {
        return new StorageScrub(context.getDataDir(), context.getFilesDir());
    }

    private static void validateTransfer(String json) throws IOException, JSONException {
        if (json == null) throw new IOException("Niekompletne lub niezaszyfrowane dane do przeniesienia.");
        JSONObject data = new JSONObject(json);
        JSONObject state = data.optJSONObject("state");
        JSONArray profiles = state == null ? null : state.optJSONArray("profiles");
        boolean sealed = profiles != null && profiles.length() > 0;
        if (sealed) {
            for (int i = 0; i < profiles.length(); i++) {
                JSONObject profile = profiles.optJSONObject(i);
                if (profile == null || profile.optString("encryptedPayload", "").isEmpty()) {
                    sealed = false;
                    break;
                }
            }
        }
        JSONObject keyring = data.optJSONObject("keyring");
        if (!sealed || keyring == null || keyring.optJSONObject("wrapRec") == null || data.optJSONObject("localStorage") == null) {
            throw new IOException("Niekompletne lub niezaszyfrowane dane do przeniesienia.");
        }
    }

    @PluginMethod
    public void needed(PluginCall call) {
        JSObject result = new JSObject();
        result.put("needed", scrub(getContext()).isNeeded());
        call.resolve(result);
    }

    /** Odkłada dane i uruchamia aplikację w nowym procesie, bo stare pliki da się skasować tylko przed startem WebView. */
    @PluginMethod
    public void restart(PluginCall call) {
        String json = call.getString("json");
        try {
            validateTransfer(json);
            scrub(getContext()).prepare(json);
        } catch (IOException | JSONException | RuntimeException e) {
            call.reject("Nie udało się odłożyć danych.", e);
            return;
        }
        Context context = getContext();
        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (launch != null) context.startActivity(Intent.makeRestartActivityTask(launch.getComponent()));
        Runtime.getRuntime().exit(0);
    }

    @PluginMethod
    public void read(PluginCall call) {
        try {
            JSObject result = new JSObject();
            result.put("json", scrub(getContext()).readRestoring());
            call.resolve(result);
        } catch (IOException e) {
            call.reject("Nie udało się odczytać odłożonych danych.", e);
        }
    }

    @PluginMethod
    public void finish(PluginCall call) {
        try {
            scrub(getContext()).finish();
            call.resolve();
        } catch (IOException e) {
            call.reject("Nie udało się usunąć odłożonych danych.", e);
        }
    }
}
