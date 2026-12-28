import { useBackupAction } from "../../hooks/useBackupAction";
import { usePhoneBackupStatus } from "../../hooks/usePhoneBackupStatus";
import { choosePhoneBackupFolder, getBackupReminder, sendBackupOutsidePhone, snoozeBackupReminder, type BackupReminder } from "../../services/phoneBackup";
import { primaryButtonClass, textButtonClass } from "../settings/settingsUi";

const CONTENT: Record<BackupReminder, { title: string; text: string; button: string; action: () => Promise<unknown> }> = {
  noFolder: {
    title: "Twoje dane są tylko w tej aplikacji",
    text: "Wybierz folder, a Saldo samo będzie w nim zapisywać zaszyfrowaną kopię. Bez niej odinstalowanie aplikacji kasuje wszystko.",
    button: "Wybierz folder",
    action: choosePhoneBackupFolder
  },
  failed: {
    title: "Kopia się nie zapisuje",
    text: "Saldo nie może zapisać kopii w wybranym folderze.",
    button: "Wybierz folder ponownie",
    action: choosePhoneBackupFolder
  },
  notSent: {
    title: "Wyślij kopię poza telefon",
    text: "Kopia leży w tym samym telefonie co dane, więc zgubisz je razem. Wyślij zaszyfrowany plik na przykład do siebie e-mailem.",
    button: "Wyślij kopię",
    action: () => sendBackupOutsidePhone()
  }
};

/** Na telefonie dane i kopia łatwo giną razem, więc Start pilnuje, żeby kopia była i leżała też gdzie indziej. */
export function PhoneBackupReminder() {
  const status = usePhoneBackupStatus();
  const { busy, error, run } = useBackupAction();
  const reminder = status && getBackupReminder(status);
  if (!reminder) return null;

  const { title, text, button, action } = CONTENT[reminder];
  const details = error ?? (reminder === "failed" ? status.error : null);
  return (
    <section id="phone-backup-reminder" className="rounded-2xl border border-warning/30 bg-surface p-4 shadow-xs">
      <h2 className="text-base font-semibold text-text-main">{title}</h2>
      <p className="mt-0.5 text-sm text-text-muted">{text}</p>
      {details && <p className="mt-2 text-sm text-danger" role="alert">{details}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} onClick={() => void run(action)} className={primaryButtonClass}>{button}</button>
        {reminder !== "failed" && (
          <button type="button" onClick={() => snoozeBackupReminder()} className={textButtonClass}>Przypomnij za tydzień</button>
        )}
      </div>
    </section>
  );
}
