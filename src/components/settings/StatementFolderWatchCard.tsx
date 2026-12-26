import React, { useEffect, useState } from "react";
import { SettingsCard, secondaryButtonClass } from "./settingsUi";

// Desktop only: wybrany folder jest obserwowany, a nowy wyciąg kończy się
// powiadomieniem systemowym. Import nadal przechodzi przez podgląd i wymaga
// potwierdzenia użytkownika.
export function StatementFolderWatchCard() {
  const api = typeof window !== "undefined" ? window.electronAPI : undefined;
  const [folder, setFolder] = useState<string | null>(null);

  useEffect(() => {
    api?.getImportWatchFolder?.().then(setFolder).catch(() => {});
  }, [api]);

  if (!api?.chooseImportWatchFolder) return null;

  const choose = async () => {
    try {
      setFolder(await api.chooseImportWatchFolder!());
    } catch {
      // zachowaj bieżący stan w przypadku błędu
    }
  };

  const clear = async () => {
    try {
      setFolder(await api.clearImportWatchFolder!());
    } catch {
      // zachowaj bieżący stan w przypadku błędu
    }
  };

  return (
    <SettingsCard
      id="settings-statement-folder-card"
      title="Folder z wyciągami"
      description="Saldo powiadomi, gdy w wybranym folderze pojawi się nowy wyciąg. Nic nie zapisze się bez Twojego potwierdzenia w podglądzie."
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="min-w-0 break-all text-base text-text-main" data-testid="statement-folder-path">
          {folder ?? "Nie wybrano folderu"}
        </span>
        <div className="flex gap-2">
          <button type="button" onClick={choose} className={secondaryButtonClass}>
            {folder ? "Zmień folder" : "Wybierz folder"}
          </button>
          {folder && (
            <button type="button" onClick={clear} className={secondaryButtonClass}>
              Wyłącz
            </button>
          )}
        </div>
      </div>
      <p className="mt-3 text-sm text-text-muted">
        Najlepiej wybrać osobny folder, a nie całe „Pobrane”: inaczej powiadomienie pojawi się przy każdym pobranym pliku CSV lub PDF.
      </p>
    </SettingsCard>
  );
}
