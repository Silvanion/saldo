import { useEffect } from "react";
import { buildAutoBackupJson } from "../services/vaultBackup";

/**
 * Automatyczna lokalna kopia zapasowa (UX-01, tylko aplikacja desktopowa).
 * Po zmianie danych (z opóźnieniem, by seria edycji dała jedną kopię) zapisuje stan Z BAZY LOKALNEJ,
 * a nie ze stanu Reacta — dzięki temu profile z PIN-em i ze skarbca trafiają do kopii zaszyfrowane.
 * Rotację (jeden plik na dzień, 7 dni) i ochronę przed nadpisaniem dobrej kopii robi proces główny.
 */
export function useAutoBackup(updatedAt: string | undefined, profileCount: number, delayMs = 60_000) {
  useEffect(() => {
    const api = typeof window !== "undefined" ? window.electronAPI : undefined;
    if (!api?.writeAutoBackup || !updatedAt || profileCount === 0) return;

    const timer = setTimeout(async () => {
      try {
        const json = await buildAutoBackupJson();
        if (json) await api.writeAutoBackup!(json);
      } catch (err) {
        console.warn("Automatyczna kopia zapasowa nie powiodła się:", err);
      }
    }, delayMs);
    return () => clearTimeout(timer);
  }, [updatedAt, profileCount, delayMs]);
}
