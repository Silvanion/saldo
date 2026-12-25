import { useEffect, useState } from "react";
import { isVaultMode } from "../../services/masterKey";
import { formatNumber } from "../../utils/format";
import { SettingsCard, secondaryButtonClass, textButtonClass } from "./settingsUi";

interface AutoBackupEntry { name: string; date: string; size: number; modifiedAt: string }

const formatSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} kB` : `${formatNumber(bytes / 1024 / 1024, 1)} MB`);

/**
 * Lista automatycznych kopii lokalnych (UX-01, tylko aplikacja desktopowa). „Przywróć” przekazuje treść
 * do istniejącego podglądu importu — nic nie jest nadpisywane bez Twojego potwierdzenia.
 */
export function AutoBackupCard({ onRestore }: { onRestore: (json: string) => void }) {
  const api = typeof window !== "undefined" ? window.electronAPI : undefined;
  const [backups, setBackups] = useState<AutoBackupEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api?.listAutoBackups?.().then((list) => { if (!cancelled) setBackups(list); }).catch(() => { if (!cancelled) setBackups([]); });
    return () => { cancelled = true; };
  }, [api]);

  if (!api?.listAutoBackups) return null;

  const restore = async (name: string) => {
    setError(null);
    try {
      const res = await api.readAutoBackup!(name);
      if (res?.ok && res.json) onRestore(res.json);
      else setError(res?.error || "Nie udało się odczytać kopii.");
    } catch {
      setError("Nie udało się odczytać kopii.");
    }
  };

  return (
    <SettingsCard
      id="auto-backup-card"
      title="Kopie automatyczne"
      description={`Saldo zapisuje na tym komputerze jedną kopię dziennie i trzyma ostatnie 7 dni. ${
        isVaultMode()
          ? "Kopie są zaszyfrowane. Na innym komputerze otworzy je klucz odzyskiwania, więc trzymaj go osobno. Kopie leżą na tym samym dysku co dane: na wypadek awarii dysku skopiuj je w inne miejsce."
          : "Kopie mają taką samą ochronę jak dane w aplikacji: profile z PIN-em są zaszyfrowane, a profile bez PIN-u nie są zaszyfrowane."
      }`}
      action={
        <button type="button" onClick={() => api.openBackupsFolder?.()} className={secondaryButtonClass}>
          Otwórz folder kopii
        </button>
      }
    >
      {backups === null ? (
        <p className="text-sm text-text-muted">Wczytywanie…</p>
      ) : backups.length === 0 ? (
        <p className="text-sm text-text-muted">Brak kopii. Pierwsza powstanie po pierwszej zmianie danych.</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {backups.map((b) => (
            <li key={b.name} className="flex items-center justify-between gap-3 py-1 text-sm">
              <span className="text-base font-medium tabular-nums text-text-main">{b.date}</span>
              <span className="ml-auto tabular-nums text-text-muted">{formatSize(b.size)}</span>
              <button type="button" onClick={() => restore(b.name)} aria-label={`Przywróć kopię z ${b.date}`} className={textButtonClass}>
                Przywróć
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-2 text-sm text-danger" role="alert">{error}</p>}
    </SettingsCard>
  );
}
