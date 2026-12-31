import { AppState } from "../types";
import { validateAndMigrateState } from "../utils/stateMigration";
import type { Keyring } from "./cryptoV2";
import { clearMasterKey, getMasterKey, isVaultMode, setMasterKey, setVaultMode } from "./masterKey";

export const LOCAL_STORAGE_KEY_V2 = "saldo-local-fallback-v2";
export const LOCAL_STORAGE_KEY_V1 = "saldo-local-fallback";

const DB_NAME = "saldo-app-db";
const DB_VERSION = 1;
const STORE_NAME = "app_state";
const STATE_KEY = "current";
// Keyring (klucz danych opakowany hasłem i kluczem odzyskiwania) — osobny wpis, poza AppState, więc nie trafia do synchronizacji.
const KEYRING_KEY = "keyring-v2";
/** Klucz pary i punkty cofania wymiany z telefonem, zaszyfrowane. Poza AppState, więc nie trafiają do kopii ani eksportu. */
export type ExchangeRecordKey = "exchange-pair" | "exchange-undo";
const EXCHANGE_KEYS: ExchangeRecordKey[] = ["exchange-pair", "exchange-undo"];

/**
 * Open IndexedDB database connection wrapped in Promise
 */
export function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not supported in this environment"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      reject(request.error || new Error("Failed to open IndexedDB"));
    };
  });
}

/**
 * Saves state directly into IndexedDB store
 */
export async function saveStateToIDBOnly(state: AppState): Promise<void> {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(state, STATE_KEY);
    // Sukces żądania nie oznacza zatwierdzenia transakcji: dane są trwałe dopiero po `complete`.
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || req.error || new Error("IndexedDB transaction aborted"));
  });
}

/**
 * Reads AppState from IndexedDB store
 */
export async function loadStateFromIDBOnly(): Promise<AppState | null> {
  const db = await openDb();
  return new Promise<AppState | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(STATE_KEY);
    req.onsuccess = () => resolve((req.result as AppState) || null);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Reads AppState from IndexedDB. If IDB is empty, checks localStorage (v2 then v1),
 * migrates state via validateAndMigrateState, saves to IDB, and returns it.
 */
export async function loadState(): Promise<AppState | null> {
  let idbState: unknown = null;

  try {
    idbState = await loadStateFromIDBOnly();
  } catch (err) {
    console.warn("IndexedDB load failed, falling back to localStorage:", err);
  }

  if (idbState) {
    const validatedIdbState = validateAndMigrateState(idbState);
    if (typeof localStorage !== "undefined") {
      try {
        const cachedV2 = localStorage.getItem(LOCAL_STORAGE_KEY_V2);
        if (cachedV2) {
          const cachedState = validateAndMigrateState(JSON.parse(cachedV2));
          const cachedUpdatedAt = Date.parse(cachedState.updatedAt || "");
          const idbUpdatedAt = Date.parse(validatedIdbState.updatedAt || "");
          if (Number.isFinite(cachedUpdatedAt) && (!Number.isFinite(idbUpdatedAt) || cachedUpdatedAt > idbUpdatedAt)) {
            try {
              await saveStateToIDBOnly(cachedState);
            } catch (idbErr) {
              console.warn("Failed restoring the newer localStorage state to IndexedDB:", idbErr);
            }
            return cachedState;
          }
        }
      } catch (err) {
        console.warn("Failed reading localStorage V2:", err);
      }
    }
    return validatedIdbState;
  }

  // Fallback / One-time Migration from localStorage (v2 or v1)
  if (typeof localStorage !== "undefined") {
    const cachedV2 = localStorage.getItem(LOCAL_STORAGE_KEY_V2);
    if (cachedV2) {
      try {
        const parsed = validateAndMigrateState(JSON.parse(cachedV2));
        // Migrate data to IDB asynchronously
        try {
          await saveStateToIDBOnly(parsed);
        } catch (idbErr) {
          console.warn("Failed migrating localStorage V2 data to IndexedDB:", idbErr);
        }
        return parsed;
      } catch (err) {
        console.warn("Failed parsing localStorage V2:", err);
      }
    }

    const cachedV1 = localStorage.getItem(LOCAL_STORAGE_KEY_V1);
    if (cachedV1) {
      try {
        const parsedV1 = validateAndMigrateState(JSON.parse(cachedV1));
        try {
          await saveStateToIDBOnly(parsedV1);
          localStorage.setItem(LOCAL_STORAGE_KEY_V2, JSON.stringify(parsedV1));
          localStorage.removeItem(LOCAL_STORAGE_KEY_V1);
        } catch (idbErr) {
          console.warn("Failed migrating localStorage V1 data to IndexedDB/V2:", idbErr);
        }
        return parsedV1;
      } catch (err) {
        console.warn("Failed parsing localStorage V1:", err);
      }
    }
  }

  return null;
}

let idbWriteChain: Promise<void> = Promise.resolve();

/**
 * Zapisuje stan: najpierw synchronicznie kopia w localStorage V2, potem IndexedDB (główny magazyn).
 * Handles QuotaExceededError gracefully.
 */
export async function saveState(state: AppState): Promise<void> {
  // 1. Kopia w localStorage NAJPIERW i synchronicznie: trafia na dysk w tym samym zadaniu co zmiana
  //    w UI, więc przetrwa zamknięcie lub przeładowanie strony przed końcem zapisu do IndexedDB.
  //    loadState() bierze nowszą z dwóch kopii (po `updatedAt`).
  let lsQuotaError = false;
  let lsSaved = false;
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY_V2, JSON.stringify(state));
      lsSaved = true;
    } catch (err: any) {
      console.warn("localStorage backup save failed:", err);
      lsQuotaError = isQuotaError(err);
    }
  }

  // 2. Główny magazyn: IndexedDB (czekamy na zatwierdzenie transakcji). Zapisy idą po kolei,
  //    żeby wolniej otwarte połączenie nie zapisało starszego stanu po nowszym.
  let idbSaved = false;
  let idbQuotaError = false;
  const write = idbWriteChain.then(() => saveStateToIDBOnly(state));
  idbWriteChain = write.catch(() => undefined);
  try {
    await write;
    idbSaved = true;
  } catch (err: any) {
    console.warn("IndexedDB save failed:", err);
    idbQuotaError = isQuotaError(err);
  }

  // 3. Błędy muszą dotrzeć do użytkownika (nie tylko do konsoli).
  if (idbQuotaError || (!idbSaved && lsQuotaError)) {
    throw new Error("QUOTA_EXCEEDED: Przekroczono limit pamięci przeglądarki. Zwolnij miejsce na urządzeniu.");
  }
  if (!idbSaved && !lsSaved) {
    throw new Error("STORAGE_FAILED: Nie udało się zapisać stanu ani w IndexedDB, ani w localStorage.");
  }
}

function isQuotaError(err: any): boolean {
  return Boolean(
    err &&
      (err.name === "QuotaExceededError" ||
        err.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
        err.code === 22 ||
        err.message?.includes("QuotaExceeded"))
  );
}

async function idbRequest<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const req = run(tx.objectStore(STORE_NAME));
    if (mode === "readwrite") {
      let result: T;
      req.onsuccess = () => { result = req.result; };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error || req.error || new Error("IndexedDB transaction aborted"));
      tx.onerror = () => reject(tx.error || req.error || new Error("IndexedDB transaction failed"));
    } else {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }
  });
}

export async function saveKeyringLocal(keyring: Keyring): Promise<void> {
  await idbRequest("readwrite", (store) => store.put(keyring, KEYRING_KEY));
}

export async function loadKeyringLocal(): Promise<Keyring | null> {
  return ((await idbRequest("readonly", (store) => store.get(KEYRING_KEY))) as Keyring | undefined) || null;
}

export async function saveExchangeRecord(key: ExchangeRecordKey, value: unknown): Promise<void> {
  await idbRequest("readwrite", (store) => store.put(value, key));
}

export async function loadExchangeRecord(key: ExchangeRecordKey): Promise<unknown> {
  return idbRequest("readonly", (store) => store.get(key));
}

export async function deleteExchangeRecord(key: ExchangeRecordKey): Promise<void> {
  await idbRequest("readwrite", (store) => store.delete(key));
}

/**
 * Clears state from IndexedDB and localStorage fallback keys
 */
export async function clearState(): Promise<void> {
  // Bez keyringu klucz sesji nie ma już kopii na dysku: wszystko zaszyfrowane nim po resecie byłoby
  // nie do odczytania po ponownym uruchomieniu. Wyłączamy więc tryb skarbca razem z kasowaniem keyringu.
  const key = getMasterKey();
  const wasVaultMode = isVaultMode();
  clearMasterKey();
  setVaultMode(false);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(STATE_KEY);
      store.delete(KEYRING_KEY); // reset urządzenia usuwa też keyring (SEC-02)
      EXCHANGE_KEYS.forEach((key) => store.delete(key)); // zaszyfrowane kluczem, którego już nie ma
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || req.error);
    });
  } catch (err) {
    // Dane zostały, więc aplikacja działa dalej: bez klucza i trybu skarbca następny zapis wyszedłby jawnym tekstem.
    if (key) setMasterKey(key);
    setVaultMode(wasVaultMode);
    throw new Error("Nie udało się usunąć danych z bazy. Zamknij inne okna Saldo i spróbuj ponownie.", { cause: err });
  }

  if (typeof localStorage !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_STORAGE_KEY_V2);
      localStorage.removeItem(LOCAL_STORAGE_KEY_V1);
    } catch (err) {
      console.warn("localStorage clear failed:", err);
    }
  }
}
