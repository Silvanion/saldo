import { useBackupAction } from "../../hooks/useBackupAction";
import { usePhoneBackupStatus } from "../../hooks/usePhoneBackupStatus";
import { choosePhoneBackupFolder, clearPhoneBackupFolder, getLastSentAt, readPhoneBackup, sendBackupOutsidePhone } from "../../services/phoneBackup";
import { formatSize } from "./AutoBackupCard";
import { SettingRow, SettingsCard, primaryButtonClass, secondaryButtonClass, textButtonClass } from "./settingsUi";

const formatDay = (date: Date) => new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric" }).format(date);

/** Kopie na telefonie. „Przywróć” przekazuje treść do podglądu importu, więc nic nie zmienia się bez potwierdzenia. */
export function PhoneBackupCard({ onRestore }: { onRestore: (json: string) => void }) {
  const status = usePhoneBackupStatus();
  const { busy, error, run } = useBackupAction();
  if (!status) return null;

  const sentAt = getLastSentAt();
  const backups = status.backups ?? [];

  return (
    <SettingsCard
      id="phone-backup-card"
      title="Kopie automatyczne"
      description="Saldo zapisuje zaszyfrowaną kopię po zmianach i trzyma ostatnie 7 dni. Zostaje po odinstalowaniu aplikacji. Otworzy ją klucz odzyskiwania, więc trzymaj go poza telefonem."
    >
      <div className="divide-y divide-border/60">
        <SettingRow
          title="Folder na kopie"
          description={status.folder ?? "Wybierz albo utwórz folder w pamięci telefonu lub na karcie. Android nie pozwala wskazać całej pamięci ani samego folderu Pobrane."}
        >
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void run(choosePhoneBackupFolder)} className={status.folder ? secondaryButtonClass : primaryButtonClass}>
              {status.folder ? "Zmień folder" : "Wybierz folder"}
            </button>
            {status.folder && (
              <button type="button" disabled={busy} onClick={() => void run(clearPhoneBackupFolder)} className={secondaryButtonClass}>
                Wyłącz
              </button>
            )}
          </div>
        </SettingRow>
        <SettingRow
          title="Kopia poza telefonem"
          description={`Zgubiony telefon zabiera też kopie z jego pamięci. Wyślij plik na przykład do siebie e-mailem albo na dysk w chmurze. ${sentAt ? `Ostatnio: ${formatDay(sentAt)}.` : "Jeszcze nie wysłano."}`}
        >
          <button type="button" disabled={busy} onClick={() => void run(() => sendBackupOutsidePhone())} className={secondaryButtonClass}>
            Wyślij kopię
          </button>
        </SettingRow>
      </div>

      {(error ?? status.error) && <p className="mt-2 text-sm text-danger" role="alert">{error ?? `Ostatnia kopia się nie zapisała. ${status.error}`}</p>}

      {backups.length > 0 && (
        <ul className="mt-2 divide-y divide-border/60 border-t border-border/60">
          {backups.map((b) => (
            <li key={b.name} className="flex items-center justify-between gap-3 py-1 text-sm">
              <span className="text-base font-medium tabular-nums text-text-main">{b.date}</span>
              <span className="ml-auto tabular-nums text-text-muted">{formatSize(b.size)}</span>
              <button type="button" disabled={busy} onClick={() => void run(async () => onRestore(await readPhoneBackup(b.name)))} aria-label={`Przywróć kopię z ${b.date}`} className={textButtonClass}>
                Przywróć
              </button>
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  );
}
