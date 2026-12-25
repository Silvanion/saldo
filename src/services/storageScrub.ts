/**
 * Usunięcie jawnych resztek z plików bazy po włączeniu szyfrowania (aplikacja desktopowa i Android).
 * Opis kroków i powód restartu: electron/storageScrub.cjs; na Androidzie StorageScrub.java.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import type { AppState } from "../types";
import type { Keyring } from "./cryptoV2";
import * as localDb from "./localDb";

interface Transfer {
  state: AppState;
  keyring: Keyring;
  localStorage: Record<string, string>;
}

/** Kroki wykonywane poza bazą: w procesie głównym Electrona albo w natywnym kodzie Androida. */
interface ScrubApi {
  needed(): Promise<boolean>;
  restart(json: string): Promise<{ ok: boolean; error?: string }>;
  read(): Promise<string | null>;
  finish(): Promise<void>;
}

interface AndroidScrubPlugin {
  needed(): Promise<{ needed: boolean }>;
  restart(o: { json: string }): Promise<void>;
  read(): Promise<{ json?: string | null }>;
  finish(): Promise<void>;
}

const androidPlugin = registerPlugin<AndroidScrubPlugin>("StorageScrub");

const androidApi: ScrubApi = {
  needed: async () => (await androidPlugin.needed()).needed,
  async restart(json) {
    // Na komputerze sprawdza to proces główny.
    const { state, keyring } = JSON.parse(json) as Transfer;
    if (!keyring?.wrapRec || !state.profiles.every((p) => p.encryptedPayload)) return { ok: false, error: "Nie wszystkie profile są zaszyfrowane." };
    try {
      await androidPlugin.restart({ json });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  },
  read: async () => (await androidPlugin.read()).json ?? null,
  finish: () => androidPlugin.finish()
};

function getScrubApi(): ScrubApi | null {
  if (Capacitor.getPlatform() === "android") return androidApi;
  const api = window.electronAPI;
  if (!api?.storageScrubNeeded) return null;
  return { needed: api.storageScrubNeeded, restart: api.storageScrubRestart!, read: api.storageScrubRead!, finish: api.storageScrubFinish! };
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
  const api = getScrubApi();
  if (!api || !(await api.needed())) return false;
  const [state, keyring] = await Promise.all([localDb.loadState(), localDb.loadKeyringLocal()]);
  if (!state || state.profiles.length === 0) {
    await api.finish();
    return false;
  }
  onStart();
  const transfer: Transfer = { state, keyring: keyring!, localStorage: readSettings() };
  const res = await api.restart(JSON.stringify(transfer));
  if (!res.ok) console.warn("Usunięcie starych plików bazy odłożone:", res.error);
  return res.ok;
}

/** Start aplikacji po restarcie: wczytuje dane odłożone na czas kasowania starych plików. */
export async function restoreScrubbedStorage(): Promise<void> {
  const api = getScrubApi();
  const json = await api?.read();
  if (!api || !json) return;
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
  await api.finish();
}
