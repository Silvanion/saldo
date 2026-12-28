import { useEffect } from "react";
import { isPhoneBackupAvailable, writePhoneBackup } from "../services/phoneBackup";
import { buildAutoBackupJson } from "../services/vaultBackup";

const DESKTOP_DELAY_MS = 60_000;
// Telefon zatrzymuje odliczanie, gdy aplikacja schodzi z ekranu, więc czekanie minuty zwykle by się nie skończyło.
const PHONE_DELAY_MS = 5_000;

const writeDesktopBackup = async () => {
  const json = await buildAutoBackupJson();
  if (json) await window.electronAPI!.writeAutoBackup!(json);
};

function getBackupWriter(): (() => Promise<void>) | null {
  if (isPhoneBackupAvailable()) return writePhoneBackup;
  return typeof window !== "undefined" && window.electronAPI?.writeAutoBackup ? writeDesktopBackup : null;
}

/**
 * Automatyczna lokalna kopia zapasowa (UX-01): na komputerze w folderze aplikacji, na telefonie w folderze wybranym
 * przez użytkownika. Po zmianie danych (z opóźnieniem, by seria edycji dała jedną kopię) zapisuje stan Z BAZY LOKALNEJ,
 * a nie ze stanu Reacta — dzięki temu profile z PIN-em i ze skarbca trafiają do kopii zaszyfrowane.
 * Rotację (7 dni) i ochronę przed nadpisaniem dobrej kopii robi proces główny albo BackupFolderPlugin.java.
 */
export function useAutoBackup(updatedAt: string | undefined, profileCount: number, delayMs = isPhoneBackupAvailable() ? PHONE_DELAY_MS : DESKTOP_DELAY_MS) {
  useEffect(() => {
    const write = getBackupWriter();
    if (!write || !updatedAt || profileCount === 0) return;

    const timer = setTimeout(async () => {
      try {
        await write();
      } catch (err) {
        console.warn("Automatyczna kopia zapasowa nie powiodła się:", err);
      }
    }, delayMs);
    return () => clearTimeout(timer);
  }, [updatedAt, profileCount, delayMs]);
}
