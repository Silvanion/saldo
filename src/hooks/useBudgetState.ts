import { useState, useEffect, useRef, useCallback } from "react";
import { AppState, Profile, RecurringRule, TransactionRule } from "../types";
import { toEncryptedEnvelope, isNewerFormatProfile, prepareStateForRemoteSave, prepareStateForLocalSaveWhileLocked } from "../services/crypto";
import * as localDb from "../services/localDb";
import { trackSave } from "../services/pendingSaves";
import { getLocalDateIso } from "../utils";
import { validateAndMigrateState, CURRENT_SCHEMA_VERSION } from "../utils/stateMigration";
import { isVaultMode } from "../services/masterKey";
import { openVaultState } from "../services/vaultV2";
import { recordPhoneChanges } from "../services/exchange/phone";
import { undoTo } from "../services/exchange/restore";



export function useBudgetState() {
  const [state, setState] = useState<AppState>(() => {
    // Tryb skarbca urządzenia: kopia w localStorage jest zaszyfrowana, odczyt synchroniczny dałby same
    // koperty. Startujemy od pustego stanu, a efekt niżej wczytuje i odszyfrowuje dane asynchronicznie.
    if (!isVaultMode() && typeof window !== "undefined" && typeof localStorage !== "undefined") {
      const cachedV2 = localStorage.getItem(localDb.LOCAL_STORAGE_KEY_V2);
      if (cachedV2) {
        try {
          return validateAndMigrateState(JSON.parse(cachedV2));
        } catch (err) {
          console.warn("Failed parsing localStorage V2 state:", err);
        }
      }
      const cachedV1 = localStorage.getItem(localDb.LOCAL_STORAGE_KEY_V1);
      if (cachedV1) {
        try {
          return validateAndMigrateState(JSON.parse(cachedV1));
        } catch (err) {
          console.warn("Failed parsing localStorage V1 state:", err);
        }
      }
    }
    return {
      profiles: [],
      activeProfileId: null,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      updatedAt: "",
      lastModifiedBy: "domyślny",
      driveFileId: null,
      recurringRules: [],
      transactionRules: []
    };
  });

  const [isSyncing, setIsSyncing] = useState<boolean>(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [historyState, setHistoryState] = useState<AppState | null>(null);

  // References to handle timestamp conflict resolution
  const localUpdatedAtRef = useRef<string>(state.updatedAt || "");
  // Numer ostatnio rozpoczętego zapisu: starszy zapis, który skończy szyfrowanie później niż nowszy,
  // nie może nadpisać nowszego stanu (ani w UI, ani na dysku).
  const saveSeqRef = useRef(0);
  // Najnowszy stan, o którego zapis poproszono. React pokazuje go dopiero po szyfrowaniu (await), więc
  // akcja wywołana w tym oknie (np. drugie szybkie kliknięcie) musi liczyć zmianę od niego, a nie od
  // `state` z domknięcia — inaczej nadpisze poprzednią zmianę.
  const latestStateRef = useRef<AppState>(state);
  const getLatestState = useCallback(() => latestStateRef.current, []);

  // Load from IndexedDB on mount with race-condition protection
  useEffect(() => {
    let isMounted = true;
    setIsSyncing(true);

    localDb.loadState().then(async (raw) => {
      let loaded = raw;
      if (raw && isVaultMode()) {
        const opened = await openVaultState(raw);
        loaded = opened.state;
        if (opened.failed.length > 0) {
          setApiError("Nie udało się odszyfrować części profili kluczem z sejfu systemu. Ich dane pozostają nienaruszone na dysku.");
        }
      }
      if (isMounted && loaded && loaded.updatedAt) {
        const loadedTime = loaded.updatedAt;
        const currentTime = localUpdatedAtRef.current;

        // Apply loaded ONLY if loaded.updatedAt is strictly newer than current in-memory timestamp
        if (loadedTime > currentTime) {
          latestStateRef.current = loaded;
          setState(loaded);
          localUpdatedAtRef.current = loadedTime;
        }
      }
    }).catch((err) => {
      console.warn("Failed loading state from IndexedDB:", err);
    }).finally(() => {
      if (isMounted) {
        setIsSyncing(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, []);

  // Create a backup snapshot before destructive operations (CSV import, restore etc)
  const makeUndoBackup = useCallback((customState?: AppState) => {
    setHistoryState(JSON.parse(JSON.stringify(customState || state)));
  }, [state]);

  // Odświeżenie stanu z lokalnej bazy po błędzie, który da się naprawić.
  const fetchState = useCallback(async (showLoader = false) => {
    if (showLoader) setIsSyncing(true);
    setApiError(null);

    try {
      const rawCached = await localDb.loadState();
      const cached = rawCached && isVaultMode() ? (await openVaultState(rawCached)).state : rawCached;
      const cachedTime = new Date(cached?.updatedAt || 0).getTime();
      const localTime = new Date(localUpdatedAtRef.current || 0).getTime();
      if (cached && cachedTime > localTime) {
        latestStateRef.current = cached;
        setState(cached);
        localUpdatedAtRef.current = cached.updatedAt || localUpdatedAtRef.current;
      }
    } catch (err) {
      console.error("State refresh failed:", err);
      setApiError("Nie udało się odświeżyć danych. Spróbuj ponownie później.");
    } finally {
      if (showLoader) setIsSyncing(false);
    }
  }, []);

  // Zapis stanu: localStorage (synchronicznie) i IndexedDB.
  const saveState = useCallback(async (requestedState: AppState) => {
    const seq = ++saveSeqRef.current;
    // Każdy zapis przechodzi tędy, więc w telefonie połączonym z komputerem żadna zmiana wpisu nie ominie dziennika.
    const newState = recordPhoneChanges(latestStateRef.current, requestedState, getLocalDateIso());
    latestStateRef.current = newState;
    const timestamp = new Date().toISOString();
    const userEmail = "lokalny";

    // Profile z formatem v2 (nowsza wersja) są dla tej wersji tylko-do-odczytu: cokolwiek dopisano do ich
    // danych jawnych (np. automaty) jest odrzucane, żeby nie zapisać jawnych danych obok zaszyfrowanego payloadu.
    const guardedState: AppState = {
      ...newState,
      profiles: newState.profiles.map((p) => (isNewerFormatProfile(p) ? toEncryptedEnvelope(p) : p))
    };

    const stampedState: AppState = {
      ...guardedState,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      updatedAt: timestamp,
      lastModifiedBy: userEmail
    };

    // Od przygotowania (szyfrowanie) do zatwierdzenia w IndexedDB zapis jest „w toku”:
    // nagłówek pokazuje „Zapisywanie…”, a zamknięcie strony/okna czeka (pendingSaves.ts).
    let finishTracking: () => void = () => undefined;
    void trackSave(new Promise<void>((resolve) => { finishTracking = resolve; }));
    let lockedProfileError: string | null = null;
    let cleanState: AppState;
    try {
      // Profil chroniony PIN-em, który jest zablokowany, nie da się zaszyfrować do wysyłki.
      // Na dysk NIGDY nie trafia wtedy jawny tekst (SEC-01): zablokowany profil zachowuje
      // ostatnią zaszyfrowaną wersję, a gdy jej nie ma, zapis lokalny jest pomijany —
      // zmiana zostaje w stanie Reacta i zapisze się zaszyfrowana po odblokowaniu.
      let preparedState = stampedState;
      let skipLocalWrite = false;
      try {
        preparedState = await prepareStateForRemoteSave(stampedState);
      } catch (err: any) {
        lockedProfileError = err?.message || "Odblokuj profil zabezpieczony PIN, aby zapisać zmiany.";
        const persisted = await localDb.loadState().catch(() => null);
        const local = await prepareStateForLocalSaveWhileLocked(stampedState, persisted);
        preparedState = local.state;
        skipLocalWrite = local.unresolved.length > 0;
      }

      if (seq !== saveSeqRef.current) return; // w międzyczasie zaczął się nowszy zapis

      cleanState = JSON.parse(JSON.stringify(preparedState));

      // Bez `await` między setState a localDb.saveState: kopia w localStorage zapisuje się synchronicznie
      // w tym samym zadaniu, zanim React pokaże zmianę.
      setState({
        ...guardedState,
        updatedAt: timestamp,
        lastModifiedBy: userEmail
      });
      localUpdatedAtRef.current = timestamp;

      try {
        if (!skipLocalWrite) await localDb.saveState(cleanState);
        setApiError(prev => (prev && prev.includes("Rozważ archiwizację") ? prev : null));
      } catch (err: any) {
        console.error("Local save failed:", err);
        if (err?.message?.includes("QUOTA_EXCEEDED")) {
          setApiError("Przekroczono limit pamięci urządzenia (QuotaExceeded). Ostatnia zmiana mogła nie zostać zapisana — zwolnij miejsce lub wyeksportuj kopię danych.");
        } else {
          setApiError("Nie udało się zapisać zmian na urządzeniu. Ostatnia zmiana może zniknąć po zamknięciu aplikacji — wyeksportuj kopię danych.");
        }
      }
    } finally {
      finishTracking();
    }

    // Zablokowany profil: dane zostają na urządzeniu w ostatniej zaszyfrowanej wersji.
    if (lockedProfileError) {
      setApiError(lockedProfileError);
    }
  }, []);

  // Undo the last destructive action
  const undo = useCallback(async () => {
    if (!historyState) return false;
    const previous = JSON.parse(JSON.stringify(historyState));
    setHistoryState(null);
    await saveState(undoTo(previous, latestStateRef.current, Date.now()));
    return true;
  }, [historyState, saveState]);

  return {
    state,
    saveState,
    getLatestState,
    isSyncing,
    apiError,
    setApiError,
    refreshState: () => fetchState(true),
    undo,
    canUndo: historyState !== null,
    /** Po wymianie „Cofnij” wróciłoby do danych sprzed niej, bez wiedzy drugiego urządzenia. */
    clearUndo: useCallback(() => setHistoryState(null), []),
    makeUndoBackup
  };
}
