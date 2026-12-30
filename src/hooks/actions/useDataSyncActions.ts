import { useCallback } from "react";
import { AppState } from "../../types";
import { ConfirmPayload } from "../../uiTypes";
import { getLocalDateIso, shareOrDownloadBlob } from "../../utils";
import { validateAndMigrateState, createEmptyState } from "../../utils/stateMigration";
import { isPairedPhone } from "../../services/exchange/phone";
import { exchangeDevice, restoreBackup } from "../../services/exchange/restore";
import { clearPair } from "../../services/exchange/storage";

interface UseDataSyncActionsProps {
  state: AppState;
  saveState: (newState: AppState) => Promise<void>;
  makeUndoBackup: () => void;
  lockProfile: () => void;
  setActiveView: (view: any) => void;
  showToast: (message: string, type?: "success" | "error" | "info") => void;
  openModal: (type: "confirm", payload: ConfirmPayload) => void;
}

export function useDataSyncActions({
  state,
  saveState,
  makeUndoBackup,
  lockProfile,
  setActiveView,
  showToast,
  openModal
}: UseDataSyncActionsProps) {
  const handleExportData = useCallback(async () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const filename = `saldo-kopia-zapasowa-${getLocalDateIso()}.json`;
    const title = `Kopia zapasowa Saldo ${getLocalDateIso()}`;
    const result = await shareOrDownloadBlob(blob, filename, title);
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
        message: "Czy chcesz zastąpić obecne dane danymi z pliku lokalnego? W razie potrzeby możesz cofnąć tę zmianę.",
        confirmLabel: "Importuj i nadpisz",
        tone: "warning",
        onConfirm: async () => {
          try {
            makeUndoBackup();
            const device = exchangeDevice();
            // Telefon mógł już wysłać zmiany z numerami, których kopia nie zna, więc musi połączyć się od nowa.
            if (device === "phone") await clearPair();
            await saveState(restoreBackup(validated, state, device, Date.now()));
            showToast("Kopia lokalna została pomyślnie wczytana!", "success");
          } catch (err) {
            console.error("Failed to import local data:", err);
            showToast("Nie udało się wczytać kopii lokalnej.", "error");
          }
        }
      });
    },
    [state, openModal, makeUndoBackup, saveState, showToast]
  );

  return {
    handleExportData,
    handleResetData,
    handleImportLocalData
  };
}
