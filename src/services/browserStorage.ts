/**
 * Dane w przeglądarce: prośba o trwały zapis i pamięć o ostatniej kopii.
 *
 * Przeglądarka może sama skasować dane strony, gdy brakuje miejsca albo strona jest długo nieużywana, a Saldo
 * nie zapisze tam pliku bez udziału użytkownika. Dlatego prosi o tryb trwały i przypomina o kopii.
 */
import { Capacitor } from "@capacitor/core";

const LAST_EXPORT_KEY = "saldo_browser_backup_at";
const SNOOZE_KEY = "saldo_browser_backup_snoozed_until";
const DAY_MS = 24 * 60 * 60 * 1000;
const EXPORT_EVERY_DAYS = 30;
const SNOOZE_DAYS = 7;

export const isBrowserApp = (): boolean => Capacitor.getPlatform() === "web" && !window.electronAPI;

/** Prosi przeglądarkę, żeby nie kasowała danych sama. Odmowa niczego nie blokuje: zostaje przypomnienie o kopii. */
export async function requestPersistentStorage(): Promise<void> {
  if (!isBrowserApp() || !navigator.storage?.persist) return;
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch (err) {
    console.warn("Przeglądarka nie przyjęła prośby o trwały zapis:", err);
  }
}

export function markBrowserBackup(now = Date.now()): void {
  if (isBrowserApp()) localStorage.setItem(LAST_EXPORT_KEY, String(now));
}

export function snoozeBrowserBackup(now = Date.now()): void {
  localStorage.setItem(SNOOZE_KEY, String(now + SNOOZE_DAYS * DAY_MS));
}

/** Po wyczyszczeniu urządzenia nowe dane nie dziedziczą dat kopii poprzednich. */
export function forgetBrowserBackup(): void {
  localStorage.removeItem(LAST_EXPORT_KEY);
  localStorage.removeItem(SNOOZE_KEY);
}

/** `never` = nie było jeszcze kopii, `old` = ostatnia ma ponad 30 dni. */
export function getBrowserBackupReminder(now = Date.now()): "never" | "old" | null {
  if (!isBrowserApp() || now < Number(localStorage.getItem(SNOOZE_KEY))) return null;
  const last = Number(localStorage.getItem(LAST_EXPORT_KEY));
  if (!last) return "never";
  return now - last > EXPORT_EVERY_DAYS * DAY_MS ? "old" : null;
}
