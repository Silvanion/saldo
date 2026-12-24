/**
 * Licznik zapisów lokalnych, które jeszcze nie są trwałe (szyfrowanie profilu z PIN + zatwierdzenie IndexedDB).
 *
 * Służy do:
 * - wskaźnika „Zapisywanie…” w nagłówku,
 * - ostrzeżenia przeglądarki przed opuszczeniem strony w trakcie zapisu (web/PWA),
 * - wstrzymania zamknięcia okna Electrona do końca zapisu (`window.__saldoFlushPendingSaves`).
 *
 * Nie chroni przed zabiciem procesu przez system: to jest poza kontrolą aplikacji.
 */
let pending = 0;
const listeners = new Set<() => void>();
let idleWaiters: Array<() => void> = [];

function notify() {
  listeners.forEach((listener) => listener());
  if (pending === 0) {
    const waiters = idleWaiters;
    idleWaiters = [];
    waiters.forEach((resolve) => resolve());
  }
}

/** Oznacza zapis jako trwający do rozstrzygnięcia obietnicy (sukces lub błąd). */
export function trackSave<T>(work: Promise<T>): Promise<T> {
  pending += 1;
  notify();
  return work.finally(() => {
    pending -= 1;
    notify();
  });
}

export function hasPendingSaves(): boolean {
  return pending > 0;
}

/** Czeka, aż nie będzie żadnego trwającego zapisu (także tych rozpoczętych w trakcie czekania). */
export function waitForPendingSaves(): Promise<void> {
  if (pending === 0) return Promise.resolve();
  return new Promise((resolve) => idleWaiters.push(resolve));
}

/**
 * Czeka na zapisy przed skasowaniem klucza szyfrowania. Akcja może zapisywać kilka razy pod rząd, więc po
 * każdym opróżnieniu kolejki dajemy jej chwilę na rozpoczęcie następnego zapisu. Limit czasu: zawieszony
 * zapis nie może w nieskończoność trzymać klucza w pamięci.
 */
export async function drainPendingSaves(timeoutMs = 10_000): Promise<void> {
  const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const deadline = Date.now() + timeoutMs;
  do {
    await Promise.race([waitForPendingSaves(), pause(Math.max(0, deadline - Date.now()))]);
    await pause(50);
  } while (hasPendingSaves() && Date.now() < deadline);
}

export function subscribePendingSaves(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Web/PWA: przeglądarka pyta „Opuścić stronę?”, gdy zapis jeszcze trwa.
 * W Electronie i w aplikacji natywnej NIE rejestrujemy beforeunload (Electron po cichu anulowałby
 * zamknięcie okna) — tam zamknięcie obsługuje proces główny przez `__saldoFlushPendingSaves`.
 */
export function installUnloadGuard(win: Window & typeof globalThis = window): () => void {
  (win as any).__saldoFlushPendingSaves = waitForPendingSaves;
  const isElectron = Boolean((win as any).electronAPI);
  const isNative = Boolean((win as any).Capacitor?.isNativePlatform?.());
  if (isElectron || isNative) return () => undefined;

  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (!hasPendingSaves()) return;
    event.preventDefault();
    event.returnValue = "";
  };
  win.addEventListener("beforeunload", onBeforeUnload);
  return () => win.removeEventListener("beforeunload", onBeforeUnload);
}
