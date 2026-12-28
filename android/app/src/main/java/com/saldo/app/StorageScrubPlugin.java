package com.saldo.app;

import android.content.Context;
import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;

/** Kroki StorageScrub wywoływane z src/services/storageScrub.ts. */
@CapacitorPlugin(name = "StorageScrub")
public class StorageScrubPlugin extends Plugin {

    static StorageScrub scrub(Context context) {
        return new StorageScrub(context.getDataDir(), context.getFilesDir());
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
        try {
            scrub(getContext()).prepare(call.getString("json"));
        } catch (IOException | RuntimeException e) {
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
