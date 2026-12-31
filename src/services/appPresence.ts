/** Zejście Saldo z ekranu telefonu i powrót (AppPresencePlugin.java). Poza Androidem nic nie zgłasza. */
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export interface PresenceEvent {
  /** Saldo samo otworzyło inny ekran i czeka na wynik: wybór pliku lub folderu, wysyłanie, blokada ekranu starszych telefonów. */
  ownScreen: boolean;
}

export interface PresenceHandlers {
  left?: (event: PresenceEvent) => void;
  /** Saldo znów widać; `awayMs` liczy zegar systemu, także przez czas uśpienia telefonu. */
  returned?: (event: PresenceEvent & { awayMs: number }) => void;
  /** Po `returned`, gdy Saldo przyjmuje już dotyk i może pokazać okno odcisku palca. */
  resumed?: (event: PresenceEvent) => void;
}

interface AppPresenceApi {
  addListener(name: keyof PresenceHandlers, listener: (event: never) => void): Promise<PluginListenerHandle>;
}

const plugin = registerPlugin<AppPresenceApi>("AppPresence");

/** Minuta wystarcza, żeby zajrzeć po kwotę do banku i wrócić do niedokończonego wpisu. */
export const DEFAULT_LOCK_AFTER_LEAVE_MINUTES = 1;

export const canWatchPresence = (): boolean => Capacitor.getPlatform() === "android";

/**
 * Capacitor przy starcie strony usuwa wszystkie nasłuchy (Bridge.reset w onPageStarted). Na wolnym telefonie robi to
 * już po pierwszych wywołaniach z JavaScriptu, więc nasłuch założony przed wczytaniem strony mógł przepaść bez błędu.
 */
function afterPageLoad(start: () => void): () => void {
  if (document.readyState === "complete") {
    start();
    return () => {};
  }
  window.addEventListener("load", start, { once: true });
  return () => window.removeEventListener("load", start);
}

export function watchPresence(handlers: PresenceHandlers): () => void {
  if (!canWatchPresence()) return () => {};
  let handles: Array<Promise<PluginListenerHandle>> = [];
  const cancelStart = afterPageLoad(() => {
    handles = (Object.keys(handlers) as Array<keyof PresenceHandlers>).map((name) => plugin.addListener(name, handlers[name]!));
  });
  return () => {
    cancelStart();
    handles.forEach((handle) => void handle.then((h) => h.remove()));
  };
}
