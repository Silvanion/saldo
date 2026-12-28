/**
 * Kopie na telefonie: automatyczna w folderze wybranym przez użytkownika i wysyłana ręcznie poza telefon.
 *
 * Obie mają treść jak kopia automatyczna na komputerze: profile zaszyfrowane kluczem skarbca, a na nowym telefonie
 * albo komputerze otwiera je klucz odzyskiwania. Zapisem i rotacją zajmuje się BackupFolderPlugin.java.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import { shareJsonNative } from "../utils/nativeFileSave";
import { buildAutoBackupJson } from "./vaultBackup";

export interface PhoneBackupEntry { name: string; date: string; size: number }

export interface PhoneBackupStatus {
  /** Brak pola = nie wybrano folderu. */
  folder?: string;
  /** Folder należy do aplikacji chmury albo serwera, a nie do pamięci telefonu lub karty. */
  outsidePhone?: boolean;
  lastDate?: string | null;
  backups?: PhoneBackupEntry[];
  error?: string;
}

interface BackupFolderApi {
  status(): Promise<PhoneBackupStatus>;
  choose(): Promise<PhoneBackupStatus>;
  clear(): Promise<void>;
  write(o: { json: string }): Promise<void>;
  read(o: { name: string }): Promise<{ json: string }>;
}

const plugin = registerPlugin<BackupFolderApi>("BackupFolder");

const LAST_SENT_KEY = "saldo_phone_backup_sent_at";
const LAST_ERROR_KEY = "saldo_phone_backup_error";
const SNOOZE_KEY = "saldo_phone_backup_snoozed_until";
const DAY_MS = 24 * 60 * 60 * 1000;
const SEND_EVERY_DAYS = 30;
const SNOOZE_DAYS = 7;

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

/** Powiadamia o zapisanej, wysłanej albo nieudanej kopii, żeby Start i Ustawienia pokazywały to samo. */
export function subscribePhoneBackup(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const isPhoneBackupAvailable = (): boolean => Capacitor.getPlatform() === "android";

export async function getPhoneBackupStatus(): Promise<PhoneBackupStatus> {
  const status = await plugin.status();
  const error = status.error ?? localStorage.getItem(LAST_ERROR_KEY) ?? undefined;
  return status.folder ? { ...status, error } : status;
}

/** Stan z bazy, tylko zaszyfrowany: plik trafia poza prywatny katalog aplikacji. `null` = nie ma jeszcze danych. */
async function buildEncryptedBackup(): Promise<string | null> {
  const json = await buildAutoBackupJson();
  if (!json) return null;
  const { profiles } = JSON.parse(json) as { profiles: Array<{ encryptedPayload?: string }> };
  if (profiles.length === 0) return null;
  if (!profiles.every((p) => p.encryptedPayload)) throw new Error("Saldo zapisuje poza aplikacją tylko zaszyfrowane dane, a te nie są zaszyfrowane.");
  return json;
}

/** Zapisuje kopię, jeśli wybrano folder. Nieudany zapis zostaje zapamiętany i widać go na Starcie. */
export async function writePhoneBackup(): Promise<void> {
  if (!(await plugin.status()).folder) return;
  try {
    const json = await buildEncryptedBackup();
    if (!json) return;
    await plugin.write({ json });
    localStorage.removeItem(LAST_ERROR_KEY);
  } catch (err) {
    localStorage.setItem(LAST_ERROR_KEY, err instanceof Error ? err.message : String(err));
    throw err;
  } finally {
    changed();
  }
}

/** Otwiera systemowe okno wyboru folderu i od razu zapisuje pierwszą kopię. */
export async function choosePhoneBackupFolder(): Promise<void> {
  await plugin.choose();
  await writePhoneBackup();
}

export async function clearPhoneBackupFolder(): Promise<void> {
  await plugin.clear();
  localStorage.removeItem(LAST_ERROR_KEY);
  changed();
}

/** Przy czyszczeniu urządzenia: nowa baza nie może pisać do folderu z kopiami poprzedniej ani dziedziczyć dat. Pliki zostają. */
export async function forgetPhoneBackups(): Promise<void> {
  await clearPhoneBackupFolder();
  localStorage.removeItem(LAST_SENT_KEY);
  localStorage.removeItem(SNOOZE_KEY);
}

export const readPhoneBackup = async (name: string): Promise<string> => (await plugin.read({ name })).json;

/** Przekazuje zaszyfrowaną kopię wybranej aplikacji (e-mail, dysk, komunikator). `false` = okno zamknięte bez wyboru. */
export async function sendBackupOutsidePhone(now = new Date()): Promise<boolean> {
  const json = await buildEncryptedBackup();
  if (!json) throw new Error("Nie ma jeszcze danych do wysłania.");
  const day = new Intl.DateTimeFormat("sv-SE").format(now);
  if (!(await shareJsonNative(json, `saldo-kopia-${day}.json`, "Zaszyfrowana kopia Saldo"))) return false;
  localStorage.setItem(LAST_SENT_KEY, String(now.getTime()));
  changed();
  return true;
}

export function getLastSentAt(): Date | null {
  const saved = Number(localStorage.getItem(LAST_SENT_KEY));
  return saved > 0 ? new Date(saved) : null;
}

export type BackupReminder = "noFolder" | "failed" | "notSent";

/** Co jest dziś najsłabszym punktem kopii. Błąd zapisu pokazuje się zawsze, resztę można odłożyć na tydzień. */
export function getBackupReminder(status: PhoneBackupStatus, now = Date.now()): BackupReminder | null {
  if (status.folder && status.error) return "failed";
  if (now < Number(localStorage.getItem(SNOOZE_KEY))) return null;
  if (!status.folder) return "noFolder";
  if (status.outsidePhone) return null;
  const sentAt = getLastSentAt()?.getTime() ?? 0;
  return now - sentAt > SEND_EVERY_DAYS * DAY_MS ? "notSent" : null;
}

export function snoozeBackupReminder(now = Date.now()): void {
  localStorage.setItem(SNOOZE_KEY, String(now + SNOOZE_DAYS * DAY_MS));
  changed();
}
