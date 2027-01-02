import { markBrowserBackup } from "../../services/browserStorage";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "../../types";
import { ConfirmPayload } from "../../uiTypes";
import type { ShowToast } from "../useToast";
import { getLocalDateIso, shareOrDownloadBlob } from "../../utils";
import { validateAndMigrateState, createEmptyState } from "../../utils/stateMigration";
import { isPairedPhone } from "../../services/exchange/phone";
import { exchangeDevice, restoreBackup } from "../../services/exchange/restore";
import { clearPair } from "../../services/exchange/storage";

interface UseDataSyncActionsProps {
  state: AppState;
  saveState: (newState: AppState) => Promise<void>;
  makeUndoBackup: () => void;
  /** Przywraca stan z ostatniego makeUndoBackup; false, gdy nie ma czego cofnąć. */
  undo?: () => Promise<boolean>;
  /** false = kopię do cofania już skasowano, np. po wymianie z telefonem. */
  canUndo?: boolean;
  lockProfile: () => void;
  setActiveView: (view: any) => void;
  showToast: ShowToast;
  openModal: (type: "confirm", payload: ConfirmPayload) => void;
}

export function useDataSyncActions({
  state,
  saveState,
  makeUndoBackup: makeSharedUndoBackup,
  undo,
  canUndo = true,
  lockProfile,
  setActiveView,
  showToast,
  openModal
}: UseDataSyncActionsProps) {
  // Kopia stanu do cofania jest jedna. Gdy zastąpi ją inna operacja (import, reset, usunięcie profilu),
  // „Cofnij wczytanie kopii” cofałoby już co innego, więc znika.
  const [canUndoRestore, setCanUndoRestore] = useState(false);
  const undoRef = useRef({ undo, canUndoRestore });
  useEffect(() => {
    undoRef.current = { undo, canUndoRestore };
  });
  const makeUndoBackup = useCallback(() => {
    setCanUndoRestore(false);
    makeSharedUndoBackup();
  }, [makeSharedUndoBackup]);

  const handleUndoRestore = useCallback(async () => {
    const { undo: undoLast, canUndoRestore: isAvailable } = undoRef.current;
    if (!isAvailable || !undoLast) return;
    setCanUndoRestore(false);
    const isUndone = await undoLast().catch((err) => {
      console.error("Failed to undo the restore:", err);
      return false;
    });
    if (isUndone) showToast("Przywrócono dane sprzed wczytania kopii.", "success");
    else showToast("Nie udało się cofnąć wczytania kopii.", "error");
  }, [showToast]);

  const handleExportData = useCallback(async () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const filename = `saldo-kopia-zapasowa-${getLocalDateIso()}.json`;
    const title = `Kopia zapasowa Saldo ${getLocalDateIso()}`;
    const result = await shareOrDownloadBlob(blob, filename, title);
    if (!result.cancelled) markBrowserBackup();
    if (result.savedTo) showToast(`Zapisano kopię: ${result.savedTo}`, "success");
  }, [state, showToast]);

  const handleResetData = useCallback(async () => {
    openModal("confirm", {
      title: "Reset bazy danych",
      message: "OSTRZEŻENIE: Ta operacja usunie wszystkie dane profilów (transakcje, płatności, cele, budżety). Czy na pewno chcesz kontynuować?",
      confirmLabel: "Zresetuj dane",
      tone: "danger",
      onConfirm: async () => {
        try {
          // Reset jest czysto lokalny: nie może zależeć od serwera Express, którego nie ma na Androidzie,
          // w hostingu statycznym ani w PWA offline. Bez profili aplikacja wraca do ekranu powitalnego.
          makeUndoBackup();
          await saveState({ ...createEmptyState(), profiles: [], activeProfileId: null });
          // Bez stanu wymiany klucz pary niczego już nie otworzy, więc jego błąd nie może zatrzymać resetu.
          await clearPair().catch((err) => console.warn("Nie usunięto klucza wymiany:", err));
          lockProfile();
          setActiveView("dashboard");
          showToast("Baza danych została zresetowana do ustawień początkowych.", "success");
        } catch (err) {
          console.error("Failed to reset data:", err);
          showToast("Nie udało się zresetować bazy danych.", "error");
        }
      }
    });
  }, [openModal, makeUndoBackup, saveState, lockProfile, setActiveView, showToast]);

  const handleImportLocalData = useCallback(
    (importedState: AppState) => {
      if (!importedState || !Array.isArray(importedState.profiles)) {
        showToast("Błędna struktura pliku JSON. Import przerwany.", "error");
        return;
      }
      if (isPairedPhone(state)) {
        showToast("Ten telefon bierze dane z komputera. Żeby wczytać kopię, najpierw rozłącz go w ustawieniach.", "error");
        return;
      }
      const validated = validateAndMigrateState(importedState);

      openModal("confirm", {
        title: "Wczytanie kopii zapasowej",
        message: "Dane z pliku zastąpią wszystkie obecne. Do zamknięcia Saldo możesz to cofnąć w Ustawieniach → Kopie i raporty.",
        confirmLabel: "Importuj i nadpisz",
        tone: "warning",
        onConfirm: async () => {
          try {
            makeUndoBackup();
            const device = exchangeDevice();
            // Telefon mógł już wysłać zmiany z numerami, których kopia nie zna, więc musi połączyć się od nowa.
            if (device === "phone") await clearPair();
            await saveState(restoreBackup(validated, state, device, Date.now()));
            setCanUndoRestore(true);
            showToast("Kopia lokalna została pomyślnie wczytana!", "success", { label: "Cofnij", onClick: () => void handleUndoRestore() });
          } catch (err) {
            console.error("Failed to import local data:", err);
            showToast("Nie udało się wczytać kopii lokalnej.", "error");
          }
        }
      });
    },
    [state, openModal, makeUndoBackup, saveState, showToast, handleUndoRestore]
  );

  return {
    handleExportData,
    handleResetData,
    handleImportLocalData,
    canUndoRestore: canUndoRestore && canUndo,
    handleUndoRestore,
    makeUndoBackup
  };
}
