import { useEffect, useState } from "react";
import { isVaultMode } from "../../services/masterKey";
import { formatNumber } from "../../utils/format";
import { SettingsCard, secondaryButtonClass, textButtonClass } from "./settingsUi";

interface AutoBackupEntry { name: string; date: string; size: number; modifiedAt: string }

export const formatSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} kB` : `${formatNumber(bytes / 1024 / 1024, 1)} MB`);

/**
 * Lista automatycznych kopii lokalnych (UX-01, tylko aplikacja desktopowa). „Przywróć” przekazuje treść
 * do istniejącego podglądu importu — nic nie jest nadpisywane bez Twojego potwierdzenia.
 */
export function AutoBackupCard({ onRestore }: { onRestore: (json: string) => void }) {
  const api = typeof window !== "undefined" ? window.electronAPI : undefined;
  const [backups, setBackups] = useState<AutoBackupEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [extra, setExtra] = useState<ExtraBackupStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    api?.listAutoBackups?.().then((list) => { if (!cancelled) setBackups(list); }).catch(() => { if (!cancelled) setBackups([]); });
    api?.getBackupFolder?.().then((status) => { if (!cancelled) setExtra(status); }).catch(() => {});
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

  const changeFolder = async (request?: () => Promise<ExtraBackupStatus | null>) => {
    setError(null);
    try {
      setExtra((await request?.()) ?? null);
    } catch {
      setError("Nie udało się zmienić folderu na drugą kopię.");
    }
  };

  return (
    <SettingsCard
      id="auto-backup-card"
      title="Kopie automatyczne"
      description={`Saldo zapisuje na tym komputerze jedną kopię dziennie i trzyma ostatnie 7 dni. ${
        isVaultMode()
          ? "Kopie są zaszyfrowane. Na innym komputerze otworzy je klucz odzyskiwania, więc trzymaj go osobno. Leżą na tym samym dysku co dane, więc na wypadek jego awarii wybierz niżej folder na drugą kopię."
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
      {api.chooseBackupFolder && (
        <div className="mt-4 border-t border-border/60 pt-4" id="extra-backup-folder">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 basis-56">
              <p className="text-base font-medium text-text-main">Druga kopia w innym miejscu</p>
              <p className="mt-0.5 break-words text-sm text-text-muted">
                {extra ? extra.folder : "Wybierz dysk zewnętrzny albo folder synchronizowany z chmurą. Trafiają tam tylko zaszyfrowane kopie."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => changeFolder(api.chooseBackupFolder)} className={secondaryButtonClass}>
                {extra ? "Zmień folder" : "Wybierz folder"}
              </button>
              {extra && (
                <button type="button" onClick={() => changeFolder(api.clearBackupFolder)} className={secondaryButtonClass}>
                  Wyłącz
                </button>
              )}
            </div>
          </div>
          {extra && !extra.error && (
            <p className="mt-2 text-sm text-text-muted">
              {extra.lastDate ? `Ostatnia kopia: ${extra.lastDate}.` : "Pierwsza kopia powstanie po najbliższej zmianie danych."}
            </p>
          )}
          {extra?.error && (
            <p className="mt-2 text-sm text-danger" role="alert">
              Druga kopia się nie zapisała. {extra.error}
              {extra.lastDate && ` Ostatnia udana: ${extra.lastDate}.`}
            </p>
          )}
        </div>
      )}
      {error && <p className="mt-2 text-sm text-danger" role="alert">{error}</p>}
    </SettingsCard>
  );
}
