package com.saldo.app;

import android.os.SystemClock;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Kiedy Saldo znika z ekranu i jak długo go nie było. Na tym opiera się blokada po zminimalizowaniu
 * (src/hooks/useLockOnLeave.ts). Odcisk palca i pytania o uprawnienia nie zasłaniają aplikacji w całości, więc się nie liczą.
 */
@CapacitorPlugin(name = "AppPresence")
public class AppPresencePlugin extends Plugin {

    /** Saldo samo otworzyło inny ekran i czeka na jego wynik: wybór pliku lub folderu, okno wysyłania. */
    private static boolean openedOwnScreen = false;

    private long leftAt = -1;
    private boolean leftToOwnScreen = false;
    private boolean cameBack = false;

    /** Woła MainActivity przy każdym otwarciu ekranu, na którego wynik czeka. */
    static void onOwnScreenOpened() {
        openedOwnScreen = true;
    }

    @Override
    protected void handleOnStop() {
        // elapsedRealtime liczy też uśpienie telefonu i nie zmienia się po przestawieniu zegara.
        leftAt = SystemClock.elapsedRealtime();
        leftToOwnScreen = openedOwnScreen;
        notifyListeners("left", event());
    }

    @Override
    protected void handleOnStart() {
        if (leftAt < 0) return;
        JSObject event = event();
        event.put("awayMs", SystemClock.elapsedRealtime() - leftAt);
        leftAt = -1;
        cameBack = true;
        notifyListeners("returned", event);
    }

    @Override
    protected void handleOnResume() {
        openedOwnScreen = false;
        if (!cameBack) return;
        cameBack = false;
        notifyListeners("resumed", event());
    }

    private JSObject event() {
        JSObject event = new JSObject();
        event.put("ownScreen", leftToOwnScreen);
        return event;
    }
}
