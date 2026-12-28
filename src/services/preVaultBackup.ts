/**
 * Kopia danych sprzed pierwszego szyfrowania na Androidzie (SEC-02).
 *
 * Leży w prywatnym katalogu aplikacji, a nie w Documents, bo zawiera jawne dane. Znika przy następnym
 * otwarciu skarbca, chyba że migracja się nie udała: wtedy zostaje, a ekran błędu pozwala ją zapisać do pliku.
 * Na komputerze to samo robi proces główny Electrona.
 */
import type { WriteBackup } from "./deviceVaultMigration";
import { saveBlobNative, type SaveFileResult } from "../utils/nativeFileSave";

const FOLDER = "pre-vault";
const KEEP_FLAG = "saldo_keep_pre_vault_backup";

const load = async () => {
  const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
  return { Filesystem, directory: Directory.Data, encoding: Encoding.UTF8 };
};

async function listBackups(): Promise<string[]> {
  const { Filesystem, directory } = await load();
  try {
    const { files } = await Filesystem.readdir({ path: FOLDER, directory });
    return files.map((f) => f.name).sort();
  } catch {
    return []; // katalogu jeszcze nie ma
  }
}

export const writePreVaultBackup: WriteBackup = async (json) => {
  try {
    const { Filesystem, directory, encoding } = await load();
    const path = `${FOLDER}/saldo-przed-szyfrowaniem-${Date.now()}.json`;
    await Filesystem.writeFile({ path, data: json, directory, encoding, recursive: true });
    const { data } = await Filesystem.readFile({ path, directory, encoding });
    return data === json ? { ok: true } : { ok: false, error: "zapisany plik różni się od danych" };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
};

/** Po nieudanej migracji kopia zostaje; po udanej można ją usunąć przy następnym otwarciu. */
export function keepPreVaultBackup(keep: boolean): void {
  if (keep) localStorage.setItem(KEEP_FLAG, "1");
  else localStorage.removeItem(KEEP_FLAG);
}

export async function purgePreVaultBackups(): Promise<void> {
  if (localStorage.getItem(KEEP_FLAG) === null) await deletePreVaultBackups();
}

export async function deletePreVaultBackups(): Promise<void> {
  const { Filesystem, directory } = await load();
  for (const name of await listBackups()) {
    await Filesystem.deleteFile({ path: `${FOLDER}/${name}`, directory });
  }
}

export async function hasPreVaultBackup(): Promise<boolean> {
  return (await listBackups()).length > 0;
}

/** Zapisuje najstarszą kopię (stan sprzed pierwszej próby) tam, gdzie użytkownik ma do niej dostęp. */
export async function exportPreVaultBackup(): Promise<SaveFileResult> {
  const [name] = await listBackups();
  if (!name) throw new Error("Nie ma kopii sprzed szyfrowania.");
  const { Filesystem, directory, encoding } = await load();
  const { data } = await Filesystem.readFile({ path: `${FOLDER}/${name}`, directory, encoding });
  return saveBlobNative(new Blob([data as string], { type: "application/json" }), name, "Kopia Saldo sprzed szyfrowania");
}
