/**
 * Sprzątanie po usuniętej integracji z Google (Firebase, Dysk, Kalendarz).
 *
 * Starsze wersje zostawiały na urządzeniu sesję logowania Firebase (z tokenem odświeżania) i znaczniki
 * synchronizacji. Ta wersja nigdy ich nie użyje, więc usuwamy je przy starcie: ważny token Google nie
 * powinien leżeć na dysku aplikacji, która nie ma już konta.
 */

const LEGACY_LOCAL_KEYS = [
  "saldo.googleConnected",
  "saldo-drive-autosync-enabled",
  "saldo-drive-file-id",
  "saldo-drive-last-synced-iso",
  "saldo-session-persistence-migrated-v1",
];

const LEGACY_KEY_PREFIXES = ["firebase:", "saldo_google_promo_dismissed_"];

/** Bazy IndexedDB tworzone przez SDK Firebase (sesja logowania i licznik heartbeat). */
export const LEGACY_FIREBASE_DATABASES = ["firebaseLocalStorageDb", "firebase-heartbeat-database"];

function cleanStorage(storage: Storage | undefined): void {
  if (!storage) return;
  try {
    for (const key of LEGACY_LOCAL_KEYS) storage.removeItem(key);
    for (const key of Object.keys(storage)) {
      if (LEGACY_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) storage.removeItem(key);
    }
  } catch {
    // Pamięć niedostępna (tryb prywatny, polityka przeglądarki): nie ma czego sprzątać.
  }
}

export function cleanupLegacyCloudData(): void {
  if (typeof window === "undefined") return;
  cleanStorage(window.localStorage);
  cleanStorage(window.sessionStorage);
  try {
    if (typeof indexedDB !== "undefined") {
      for (const name of LEGACY_FIREBASE_DATABASES) indexedDB.deleteDatabase(name);
    }
  } catch {
    // Brak dostępu do IndexedDB: dane Saldo i tak by się nie wczytały, błąd pokaże się w innym miejscu.
  }
}
