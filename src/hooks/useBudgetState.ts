import { useState, useEffect, useRef, useCallback } from "react";
import type { User } from "firebase/auth";
import type { DocumentData, DocumentReference, Unsubscribe } from "firebase/firestore";
import { AppState, Profile, RecurringRule, TransactionRule } from "../types";
import { db } from "../firebase";
import { decryptProfile, toEncryptedEnvelope, isNewerFormatProfile, activeKeys, prepareStateForRemoteSave, prepareStateForLocalSaveWhileLocked, estimateJsonSizeBytes, FIRESTORE_DOC_HARD_LIMIT_BYTES, FIRESTORE_DOC_WARNING_BYTES } from "../services/crypto";
import * as localDb from "../services/localDb";
import { trackSave } from "../services/pendingSaves";
import { getLocalDateIso } from "../utils";
import { validateAndMigrateState, CURRENT_SCHEMA_VERSION, pickSyncableState, createEmptyState } from "../utils/stateMigration";
import { isVaultMode } from "../services/masterKey";
import { openVaultState } from "../services/vaultV2";



export function useBudgetState(googleUser: User | null) {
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
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const uploadTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const latestSaveDataRef = useRef<unknown>(null);
  // Numer ostatnio rozpoczętego zapisu: starszy zapis, który skończy szyfrowanie później niż nowszy,
  // nie może nadpisać nowszego stanu (ani w UI, ani na dysku).
  const saveSeqRef = useRef(0);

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

  // Cleanup upload timeout on unmount
  useEffect(() => {
    return () => {
      if (uploadTimeoutRef.current) {
        clearTimeout(uploadTimeoutRef.current);
      }
    };
  }, []);

  // Create a backup snapshot before destructive operations (CSV import, restore etc)
  const makeUndoBackup = useCallback((customState?: AppState) => {
    setHistoryState(JSON.parse(JSON.stringify(customState || state)));
  }, [state]);

  // Refresh state from Firestore or the local cache after a recoverable error.
  const fetchState = useCallback(async (showLoader = false) => {
    if (showLoader) setIsSyncing(true);
    setApiError(null);

    try {
      if (googleUser && db) {
        // Dynamiczny import: statyczny wciągał ~174 kB gzip (Firestore) do każdego startu (PERF-01).
        const { doc, getDoc } = await import("firebase/firestore");
        const snapshot = await getDoc(doc(db, "users", googleUser.uid));
        if (snapshot.exists()) {
          const incoming = validateAndMigrateState(snapshot.data(), googleUser.email || "chmura");
          const rawIncoming = JSON.parse(JSON.stringify(incoming));
          const decryptedProfiles = await Promise.all(incoming.profiles.map(async (profile: Profile) => {
            if (profile.encryptedPayload && activeKeys[profile.id]) {
              try {
                return await decryptProfile(profile, activeKeys[profile.id]);
              } catch (err) {
                console.error("Failed decrypting refreshed profile:", profile.id, err);
                setApiError("Nie udało się odszyfrować danych profilu z chmury. Sprawdź poprawność kodu PIN.");
              }
            }
            return profile;
          }));

          incoming.profiles = decryptedProfiles;
          const incomingTime = new Date(incoming.updatedAt || 0).getTime();
          const localTime = new Date(localUpdatedAtRef.current || 0).getTime();
          if (incomingTime >= localTime) {
            setState(incoming);
            localUpdatedAtRef.current = incoming.updatedAt || localUpdatedAtRef.current;
            await localDb.saveState(rawIncoming);
          }
        }
      } else {
        const rawCached = await localDb.loadState();
        const cached = rawCached && isVaultMode() ? (await openVaultState(rawCached)).state : rawCached;
        const cachedTime = new Date(cached?.updatedAt || 0).getTime();
        const localTime = new Date(localUpdatedAtRef.current || 0).getTime();
        if (cached && cachedTime > localTime) {
          setState(cached);
          localUpdatedAtRef.current = cached.updatedAt || localUpdatedAtRef.current;
        }
      }
    } catch (err) {
      console.error("State refresh failed:", err);
      setApiError("Nie udało się odświeżyć danych. Spróbuj ponownie później.");
    } finally {
      if (showLoader) setIsSyncing(false);
    }
  }, [googleUser]);

  // Save state to Firestore, local server or local storage / IDB
  const saveState = useCallback(async (newState: AppState, localOnly = false) => {
    const seq = ++saveSeqRef.current;
    const timestamp = new Date().toISOString();
    const userEmail = googleUser?.email || "lokalny";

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
        lockedProfileError = err?.message || "Odblokuj profil zabezpieczony PIN, aby zsynchronizować dane z chmurą.";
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

    // Zablokowany profil: dane zostają na urządzeniu, do chmury nie wypuszczamy ich jawnym tekstem.
    if (lockedProfileError) {
      setApiError(lockedProfileError);
      return;
    }

    if (localOnly) return;

    if (googleUser) {
      // Do chmury wysyłamy wyłącznie klucze dozwolone przez firestore.rules — nieznane pole
      // (np. z zaimportowanej kopii JSON) unieważniłoby hasOnly([...]) i zablokowało cały zapis.
      latestSaveDataRef.current = pickSyncableState(cleanState);

      if (uploadTimeoutRef.current) {
        clearTimeout(uploadTimeoutRef.current);
      }

      uploadTimeoutRef.current = setTimeout(() => {
        if (!navigator.onLine) {
          setApiError("Jesteś offline. Zmiany zapisano lokalnie.");
          return;
        }
        const dataToUpload = latestSaveDataRef.current;
        saveQueueRef.current = saveQueueRef.current.then(async () => {
          try {
            const payloadBytes = estimateJsonSizeBytes(dataToUpload);
            if (payloadBytes >= FIRESTORE_DOC_HARD_LIMIT_BYTES) {
              setApiError("Dane są zbyt duże, aby zapisać je w chmurze. Zmiany pozostają lokalnie na urządzeniu. Rozważ archiwizację starszych transakcji.");
              return;
            } else if (payloadBytes >= FIRESTORE_DOC_WARNING_BYTES) {
              setApiError("Dane zbliżają się do limitu chmury. Rozważ archiwizację starszych transakcji, aby uniknąć problemów z synchronizacją.");
            }

            const { doc, setDoc } = await import("firebase/firestore");
            const docRef = doc(db, "users", googleUser.uid);
            await setDoc(docRef, dataToUpload, { merge: false });
          } catch (err: any) {
            console.error("Firestore write failed:", err);
            const msg = String(err?.message || "").toLowerCase();
            if (String(err?.code || "").includes("permission-denied")) {
              setApiError("Chmura odrzuciła zapis (reguły bezpieczeństwa). Zmiany zapisano lokalnie na urządzeniu.");
              return;
            }
            const isSizeError = msg.includes("size") || msg.includes("1 mib") || msg.includes("maximum") || msg.includes("too large");
            if (isSizeError) {
              setApiError("Nie udało się zapisać danych w chmurze, bo dokument przekroczył limit rozmiaru. Zmiany pozostają lokalnie. Rozważ archiwizację starszych transakcji.");
            } else {
              setApiError("Błąd synchronizacji z chmurą. Dane zapisano lokalnie na urządzeniu.");
            }
          }
        });
      }, 500);
    }
  }, [googleUser]);

  // Undo the last destructive action
  const undo = useCallback(async () => {
    if (!historyState) return false;
    const previous = JSON.parse(JSON.stringify(historyState));
    setHistoryState(null);
    await saveState(previous);
    return true;
  }, [historyState, saveState]);

  // Subscribe to real-time updates from Firestore
  useEffect(() => {
    if (!googleUser || !db) {
      setIsSyncing(false);
      return;
    }

    setIsSyncing(true);
    setApiError(null);

    let isFirstSnapshot = true;
    let cancelled = false;
    let unsubscribe: Unsubscribe | null = null;

    (async () => {
      // firebase/firestore ładowany dopiero tutaj — ten efekt biegnie tylko dla
      // zalogowanych użytkowników z aktywną synchronizacją w chmurze.
      const { doc, onSnapshot } = await import("firebase/firestore");
      if (cancelled) return;

      const docRef: DocumentReference<DocumentData> = doc(db, "users", googleUser.uid);

      unsubscribe = onSnapshot(docRef, async (docSnap) => {
        setIsSyncing(false);
        if (docSnap.exists()) {
          const incoming = validateAndMigrateState(docSnap.data(), googleUser.email || "chmura");

          const incomingTime = new Date(incoming.updatedAt || 0).getTime();
          const localTime = new Date(localUpdatedAtRef.current).getTime();

          if (isFirstSnapshot || incomingTime > localTime) {
            isFirstSnapshot = false;
            const rawIncoming = JSON.parse(JSON.stringify(incoming));
            const decryptedProfiles = await Promise.all(incoming.profiles.map(async (p: Profile) => {
              if (p.encryptedPayload && activeKeys[p.id]) {
                try {
                  return await decryptProfile(p, activeKeys[p.id]);
                } catch (err) {
                  console.error("Failed decrypting profile:", p.id, err);
                  setApiError("Nie udało się odszyfrować danych profilu z chmury. Sprawdź poprawność kodu PIN.");
                  return p;
                }
              }
              return p;
            }));
            incoming.profiles = decryptedProfiles;

            setState(incoming);
            localDb.saveState(rawIncoming).catch((err) => {
              if (err?.message?.includes("QUOTA_EXCEEDED")) {
                setApiError("Przekroczono limit pamięci urządzenia (QuotaExceeded).");
              }
            });
            localUpdatedAtRef.current = incoming.updatedAt || new Date().toISOString();
          }
        } else {
          const cached = await localDb.loadState();
          if (cached) {
            try {
              void saveState(cached);
            } catch (_) {}
          } else {
            void saveState(createEmptyState(googleUser.email || "użytkownik"));
          }
        }
      }, (error) => {
        console.error("Firestore onSnapshot error:", error);
        setApiError("Błąd odczytu chmury. Praca w trybie lokalnym.");
        setIsSyncing(false);
      });
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [googleUser, fetchState, saveState]);

  return {
    state,
    saveState,
    isSyncing,
    apiError,
    setApiError,
    refreshState: () => fetchState(true),
    undo,
    canUndo: historyState !== null,
    makeUndoBackup
  };
}
