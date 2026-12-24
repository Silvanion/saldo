/**
 * Automatyczna kopia ze skarbca urządzenia (SEC-02).
 *
 * Profile w kopii są zaszyfrowane kluczem danych (DEK), a ten leży w keyringu, poza stanem aplikacji.
 * Kopia musi więc nieść DEK opakowany kluczem odzyskiwania (`vaultRecovery`), inaczej po utracie dysku
 * nie otworzy jej nic, nawet poprawny klucz odzyskiwania. Slotu urządzenia i hasła głównego w kopii nie ma:
 * na innym komputerze sejf i tak nie pasuje, a slot hasła pozwalałby zgadywać hasło z samego pliku.
 */
import type { AppState, Profile } from "../types";
import { isNewerFormatProfile } from "./crypto";
import { unlockWithRecoverySlot, type RecoverySlot } from "./cryptoV2";
import { loadKeyringLocal, loadState } from "./localDb";
import { getMasterKey } from "./masterKey";
import { decryptProfileV2 } from "./vaultV2";

export interface VaultRecovery { v: 2; wrapRec: RecoverySlot }
export type BackupState = AppState & { vaultRecovery?: VaultRecovery };

export type RestorePreparation =
  | { kind: "ready"; state: AppState }
  | { kind: "needsRecoveryKey" }
  | { kind: "unrecoverable" };

export const UNRECOVERABLE_BACKUP_MESSAGE =
  "Ta kopia nie zawiera klucza potrzebnego do odszyfrowania. Można ją otworzyć tylko w skarbcu, w którym powstała. Wybierz nowszą kopię albo zaszyfrowany eksport.";

const withoutRecovery = ({ vaultRecovery: _r, ...state }: BackupState): AppState => state;

/** Treść kopii: stan z dysku i, dla profili ze skarbca, slot klucza odzyskiwania. */
export async function buildAutoBackupJson(): Promise<string | null> {
  const state = await loadState();
  if (!state) return null;
  if (!state.profiles.some(isNewerFormatProfile)) return JSON.stringify(state);
  const keyring = await loadKeyringLocal();
  // Taka kopia byłaby nie do otwarcia, a mogłaby zastąpić dobrą z tego samego dnia.
  if (!keyring) throw new Error("Brak keyringu skarbca: kopia nie dałaby się odszyfrować.");
  const backup: BackupState = { ...state, vaultRecovery: { v: 2, wrapRec: keyring.wrapRec } };
  return JSON.stringify(backup);
}

/** Otwiera wszystkie profile ze skarbca albo rzuca wyjątek. Częściowe przywrócenie nadpisałoby dane pustym profilem. */
async function openSealedProfiles(backup: BackupState, key: CryptoKey): Promise<AppState> {
  const state = withoutRecovery(backup);
  const profiles = await Promise.all(state.profiles.map(async (p) => {
    if (!isNewerFormatProfile(p)) return p;
    // Po otwarciu to zwykły profil: zapis zaszyfruje go kluczem skarbca, do którego jest wczytywany.
    const { encryptedPayload: _e, cryptoVersion: _c, ...opened } = await decryptProfileV2(p, key);
    return opened as Profile;
  }));
  return { ...state, profiles };
}

/** Sprawdza, czy kopię da się przywrócić od razu (jawna, z PIN-em v1 lub z otwartego teraz skarbca). */
export async function prepareBackupRestore(backup: BackupState): Promise<RestorePreparation> {
  if (!backup.profiles.some(isNewerFormatProfile)) return { kind: "ready", state: withoutRecovery(backup) };
  const sessionKey = getMasterKey();
  if (sessionKey) {
    try {
      return { kind: "ready", state: await openSealedProfiles(backup, sessionKey) };
    } catch { /* kopia z innego skarbca: potrzebny jego klucz odzyskiwania */ }
  }
  return { kind: backup.vaultRecovery?.v === 2 && backup.vaultRecovery.wrapRec ? "needsRecoveryKey" : "unrecoverable" };
}

/** Otwiera kopię kluczem odzyskiwania skarbca, z którego pochodzi. */
export async function openBackupWithRecoveryKey(backup: BackupState, recoveryKey: string): Promise<AppState> {
  if (!backup.vaultRecovery) throw new Error(UNRECOVERABLE_BACKUP_MESSAGE);
  return openSealedProfiles(backup, await unlockWithRecoverySlot(backup.vaultRecovery.wrapRec, recoveryKey));
}
