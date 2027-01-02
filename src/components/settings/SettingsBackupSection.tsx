import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Upload } from "lucide-react";
import { AppState, Profile } from "../../types";
import { shareOrDownloadBlob, backupFileAccept } from "../../utils";
import { markBrowserBackup } from "../../services/browserStorage";
import { encryptExport, decryptExport, isEncryptedExport, type EncryptedExport } from "../../services/exportCrypto";
import { openBackupWithRecoveryKey, prepareBackupRestore, UNRECOVERABLE_BACKUP_MESSAGE, type BackupState } from "../../services/vaultBackup";
import { ExportPasswordModal } from "./ExportPasswordModal";
import { ConfirmModal } from "../ConfirmModal";
import { AutoBackupCard } from "./AutoBackupCard";
import { PhoneBackupCard } from "./PhoneBackupCard";
import { SettingRow, SettingsCard, primaryButtonClass, secondaryButtonClass } from "./settingsUi";

interface SettingsBackupSectionProps {
  state: AppState;
  activeProfile?: Profile;
  activeProfileId: string | null;
  unlockedProfileId?: string | null;
  onImportLocalData: (state: AppState) => void;
  onUndoRestore?: () => void;
  onExportData: () => void | Promise<void>;
  onOpenPinModal: () => void;
  onOpenExportReports?: (tab?: "pdf" | "csv" | "backup") => void;
  onOpenDataAuditor?: () => void;
  showToast: (msg: string, type?: "success" | "error" | "info") => void;
}

export function SettingsBackupSection({
  state,
  activeProfile,
  activeProfileId,
  unlockedProfileId,
  onImportLocalData,
  onUndoRestore,
  onExportData,
  onOpenPinModal,
  onOpenExportReports,
  onOpenDataAuditor,
  showToast
}: SettingsBackupSectionProps) {
  const [dragActive, setDragActive] = useState<boolean>(false);
  const [filePreview, setFilePreview] = useState<AppState | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  // Podgląd bywa poza ekranem, gdy kopię wybrano z listy, a bez niego „Przywróć” wygląda na martwe.
  useEffect(() => {
    if (filePreview) previewRef.current?.scrollIntoView?.({ block: "center" });
  }, [filePreview]);
  const [showExportConfirm, setShowExportConfirm] = useState(false);
  const [passwordModal, setPasswordModal] = useState<{ mode: "export" } | { mode: "import"; file: EncryptedExport } | { mode: "recovery"; backup: BackupState } | null>(null);

  // Cały stan szyfrowany osobnym hasłem eksportu (SEC-02 etap C). Wcześniej profile bez PIN-u trafiały
  // do „zaszyfrowanej” kopii jawnie, a profile z PIN-em były chronione tylko 4-cyfrowym kodem.
  // Błędy (za krótkie hasło, zablokowany profil) wracają do okna hasła.
  const exportEncryptedBackup = async (password: string) => {
    const json = await encryptExport(state, password);
    if (window.electronAPI) {
      window.electronAPI.setProgressBar?.(0.5);
      try {
        const path = await window.electronAPI.exportData('saldo-kopia-zaszyfrowana.json', json);
        if (path) showToast("Zapisano zaszyfrowaną kopię.", "success");
      } finally {
        window.electronAPI.setProgressBar?.(-1);
      }
    } else {
      const blob = new Blob([json], { type: "application/json" });
      const result = await shareOrDownloadBlob(blob, `saldo-kopia-zaszyfrowana.json`, "Zaszyfrowana kopia Saldo");
      if (!result.cancelled) markBrowserBackup();
      if (result.savedTo) showToast(`Zapisano zaszyfrowaną kopię: ${result.savedTo}`, "success");
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const processJsonString = async (text: string) => {
    try {
      const parsed = JSON.parse(text);
      if (isEncryptedExport(parsed)) {
        setPasswordModal({ mode: "import", file: parsed });
      } else if (parsed && Array.isArray(parsed.profiles)) {
        const prepared = await prepareBackupRestore(parsed);
        if (prepared.kind === "ready") setFilePreview(prepared.state);
        else if (prepared.kind === "needsRecoveryKey") setPasswordModal({ mode: "recovery", backup: parsed });
        else showToast(UNRECOVERABLE_BACKUP_MESSAGE, "error");
      } else {
        showToast("Plik JSON nie zawiera prawidłowej bazy danych aplikacji Saldo.", "error");
      }
    } catch {
      showToast("Błąd dekodowania pliku JSON. Upewnij się, że plik nie jest uszkodzony.", "error");
    }
  };

  const processFile = (file: File) => {
    if (!file.name.toLowerCase().endsWith(".json")) {
      showToast("Proszę wybrać plik w formacie JSON (.json).", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      processJsonString(text);
    };
    reader.readAsText(file);
  };

  const confirmLocalImport = () => {
    if (filePreview) {
      onImportLocalData(filePreview);
      setFilePreview(null);
    }
  };

  const chooseBackupFile = async () => {
    if (window.electronAPI) {
      let json: string | null;
      try {
        json = await window.electronAPI.importData();
      } catch (err) {
        // Electron poprzedza komunikat z procesu głównego własnym, angielskim tekstem.
        const tooLarge = err instanceof Error && err.message.includes("za duży");
        showToast(tooLarge ? "Plik kopii jest za duży (maksymalnie 100 MB)." : "Nie udało się odczytać pliku kopii.", "error");
        return;
      }
      if (json) void processJsonString(json);
    } else {
      document.getElementById("local-backup-file-input")?.click();
    }
  };

  const previewProfiles = filePreview?.profiles ?? [];
  const previewTransactionCount = previewProfiles.reduce((acc: number, p) => acc + (p.transactions?.length || 0), 0);
  const isPreviewEncrypted = previewProfiles.some((p) => Boolean(p.encryptedPayload || p.cryptoVersion === 2 || p.pinHash));

  return (
    <div className="space-y-5">
      {onUndoRestore && (
        <SettingsCard
          title="Wczytano kopię"
          description="Możesz wrócić do danych sprzed wczytania. Znikną wtedy zmiany zrobione po nim. Po zamknięciu Saldo cofnięcie nie będzie już możliwe."
          action={
            <button type="button" id="btn-undo-restore" onClick={onUndoRestore} className={secondaryButtonClass}>
              Cofnij wczytanie kopii
            </button>
          }
        />
      )}
      <SettingsCard
        id="settings-local-tools-card"
        title="Zapisz kopię"
        description="Dane są tylko na tym urządzeniu. Kopia na innym dysku lub pendrivie to jedyny ratunek po awarii albo kradzieży."
      >
        <div className="divide-y divide-border/60">
          <SettingRow title="Kopia zaszyfrowana hasłem" description="Do przechowywania i przenoszenia na inne urządzenie. Bez hasła nikt jej nie otworzy, Ty też nie.">
            <button type="button" onClick={() => setPasswordModal({ mode: "export" })} className={primaryButtonClass}>
              Eksport zaszyfrowanej kopii
            </button>
          </SettingRow>
          <SettingRow title="Kopia bez szyfrowania" description="Plik JSON, który przeczyta każdy, kto go dostanie.">
            <button
              type="button"
              onClick={() => {
                if (activeProfile?.pinHash && activeProfileId !== unlockedProfileId) {
                  onOpenPinModal();
                  return;
                }
                setShowExportConfirm(true);
              }}
              className={secondaryButtonClass}
            >
              Eksport czytelnych danych
            </button>
          </SettingRow>
        </div>
      </SettingsCard>

      <AutoBackupCard onRestore={processJsonString} />
      <PhoneBackupCard onRestore={processJsonString} />

      <SettingsCard title="Przywróć z kopii" description="Najpierw zobaczysz, co jest w pliku. Dane zmienią się dopiero po potwierdzeniu.">
        {!filePreview ? (
          <>
            <button
              type="button"
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              onClick={() => void chooseBackupFile()}
              id="btn-restore-backup"
              className={`flex min-h-24 w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed p-4 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
                dragActive ? "border-brand bg-brand-subtle" : "border-border hover:bg-surface-2"
              }`}
            >
              <Upload className="h-5 w-5 text-text-muted" aria-hidden="true" />
              <span className="text-base font-semibold text-text-main">Wczytaj kopię z pliku JSON</span>
              <span className="text-sm text-text-muted">Kliknij albo przeciągnij plik tutaj</span>
            </button>
            <input
              id="local-backup-file-input"
              type="file"
              accept={backupFileAccept(".json")}
              className="hidden"
              onChange={handleFileChange}
            />
          </>
        ) : (
          <div ref={previewRef} className="space-y-4 rounded-xl border border-warning/30 bg-warning-subtle p-4">
            <p className="flex items-start gap-2 text-base font-medium text-text-main">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
              Ten plik zastąpi wszystkie obecne profile i ich wpisy.
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
              <dt className="text-text-muted">Profile</dt>
              <dd className="font-medium text-text-main">{previewProfiles.map((p) => p.name).join(", ") || "Brak"}</dd>
              <dt className="text-text-muted">Wpisy</dt>
              <dd className="font-medium tabular-nums text-text-main">
                {isPreviewEncrypted && previewTransactionCount === 0 ? "Zaszyfrowane PIN-em profilu" : previewTransactionCount}
              </dd>
            </dl>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={confirmLocalImport} className={primaryButtonClass}>
                Nadpisz dane i przywróć
              </button>
              <button type="button" onClick={() => setFilePreview(null)} className={secondaryButtonClass}>
                Anuluj
              </button>
            </div>
          </div>
        )}
      </SettingsCard>

      {onOpenExportReports && (
        <SettingsCard title="Raporty i arkusze" description="Zestawienie do druku albo wpisy do arkusza kalkulacyjnego. To nie jest kopia zapasowa.">
          <div className="flex flex-wrap gap-2">
            <button type="button" id="btn-backup-export-pdf" onClick={() => onOpenExportReports("pdf")} className={secondaryButtonClass}>
              Raport PDF
            </button>
            <button type="button" id="btn-backup-export-csv" onClick={() => onOpenExportReports("csv")} className={secondaryButtonClass}>
              CSV lub Excel
            </button>
          </div>
        </SettingsCard>
      )}

      {onOpenDataAuditor && (
        <SettingsCard
          title="Porządek w danych"
          description="Doktor Saldo szuka duplikatów, brakujących kategorii i niezgodnych sald. Poprawki zatwierdzasz przed zapisem."
          action={
            <button type="button" onClick={onOpenDataAuditor} id="btn-open-doctor-saldo" className={secondaryButtonClass}>
              Sprawdź dane
            </button>
          }
        />
      )}

      <ConfirmModal
        isOpen={showExportConfirm}
        onClose={() => setShowExportConfirm(false)}
        payload={
          showExportConfirm
            ? {
                title: "Potwierdź eksport danych",
                message: "Ten plik będzie zawierał czytelne dane finansowe. Zapisz go w bezpiecznym miejscu.",
                confirmLabel: "Eksportuj",
                cancelLabel: "Anuluj",
                tone: "warning",
                onConfirm: async () => {
                  // Jeden plik na jedno kliknięcie: Electron zapisuje przez okno dialogowe, pozostałe
                  // platformy przez onExportData (wcześniej oba zapisy szły po sobie i powstawały dwa pliki).
                  if (window.electronAPI) {
                    const json = JSON.stringify(state, null, 2);
                    window.electronAPI.setProgressBar?.(0.5);
                    try {
                      const path = await window.electronAPI.exportData('saldo-kopia-czytelna.json', json);
                      if (path) showToast("Zapisano kopię danych.", "success");
                    } finally {
                      window.electronAPI.setProgressBar?.(-1);
                    }
                  } else {
                    await onExportData();
                  }
                }
              }
            : null
        }
      />

      {passwordModal && (
        <ExportPasswordModal
          mode={passwordModal.mode}
          onClose={() => setPasswordModal(null)}
          onSubmit={async (password) => {
            if (passwordModal.mode === "export") {
              await exportEncryptedBackup(password);
            } else if (passwordModal.mode === "recovery") {
              setFilePreview(await openBackupWithRecoveryKey(passwordModal.backup, password));
            } else {
              setFilePreview(await decryptExport(passwordModal.file, password));
            }
          }}
        />
      )}
    </div>
  );
}
