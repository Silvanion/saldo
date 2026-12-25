/**
 * Usunięcie jawnych resztek z plików bazy po włączeniu szyfrowania (tylko aplikacja desktopowa).
 * Opis kroków i powód restartu: electron/storageScrub.cjs.
 */
import type { AppState } from "../types";
import type { Keyring } from "./cryptoV2";
import * as localDb from "./localDb";

interface Transfer {
  state: AppState;
  keyring: Keyring;
  localStorage: Record<string, string>;
}

const STATE_KEYS = [localDb.LOCAL_STORAGE_KEY_V1, localDb.LOCAL_STORAGE_KEY_V2];

const readSettings = (): Record<string, string> => {
  const settings: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    if (!STATE_KEYS.includes(key)) settings[key] = localStorage.getItem(key)!;
  }
  return settings;
};

/**
 * Pierwsze otwarcie skarbca po zaszyfrowaniu danych. `true` = Saldo uruchamia się ponownie i nie wolno już nic
 * zapisywać. Niepowodzenie nie blokuje pracy: stare pliki zostają, a próba wraca przy następnym otwarciu.
 */
export async function scrubOldStorage(onStart: () => void): Promise<boolean> {
  const api = window.electronAPI;
  if (!api?.storageScrubNeeded || !(await api.storageScrubNeeded())) return false;
  const [state, keyring] = await Promise.all([localDb.loadState(), localDb.loadKeyringLocal()]);
  if (!state || state.profiles.length === 0) {
    await api.storageScrubFinish!();
    return false;
  }
  onStart();
  const transfer: Transfer = { state, keyring: keyring!, localStorage: readSettings() };
  const res = await api.storageScrubRestart!(JSON.stringify(transfer));
  if (!res.ok) console.warn("Usunięcie starych plików bazy odłożone:", res.error);
  return res.ok;
}

/** Start aplikacji po restarcie: wczytuje dane odłożone na czas kasowania starych plików. */
export async function restoreScrubbedStorage(): Promise<void> {
  const api = window.electronAPI;
  const json = await api?.storageScrubRead?.();
  if (!json) return;
  const transfer = JSON.parse(json) as Transfer;
  const current = await localDb.loadStateFromIDBOnly();
  // Dane mogły zostać wczytane już wcześniej, a zawieść tylko sprzątanie. Nowszego stanu nie cofamy.
  const isAlreadyRestored = current !== null && (await localDb.loadKeyringLocal()) !== null &&
    (current.updatedAt ?? "") >= (transfer.state.updatedAt ?? "");
  if (!isAlreadyRestored) {
    for (const [key, value] of Object.entries(transfer.localStorage)) localStorage.setItem(key, value);
    await localDb.saveKeyringLocal(transfer.keyring);
    await localDb.saveState(transfer.state);
    const [state, keyring] = await Promise.all([localDb.loadStateFromIDBOnly(), localDb.loadKeyringLocal()]);
    if (JSON.stringify(state) !== JSON.stringify(transfer.state) || JSON.stringify(keyring) !== JSON.stringify(transfer.keyring)) {
      throw new Error("Nie udało się wczytać danych po usunięciu starych plików. Dane są bezpieczne: zamknij Saldo i uruchom je ponownie.");
    }
  }
  await api!.storageScrubFinish!();
}
