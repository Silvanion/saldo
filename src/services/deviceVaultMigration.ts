/**
 * Migracja danych lokalnych do skarbca urządzenia (SEC-02, etap B).
 *
 * Kolejność jest celowa i każdy krok musi się udać, zanim ruszy następny:
 *   1. kopia stanu sprzed migracji (dotychczasowa postać) — bez niej nic nie zmieniamy;
 *   2. zaszyfrowanie profili bez PIN-u DEK-iem, każdy z odczytem zwrotnym;
 *   3. zapis (IndexedDB + kopia w localStorage);
 *   4. ponowny odczyt z dysku, odszyfrowanie i porównanie z oryginałem.
 * Profile z PIN-em zostają w formacie v1 i przechodzą na v2 po podaniu PIN-u (wcześniej nie da się ich
 * odszyfrować): na komputerze pyta o niego bramka, gdzie indziej okno profilu.
 *
 * Wymaga odblokowanego skarbca i włączonego trybu skarbca (`setVaultMode(true)`).
 */
import type { AppState, Profile } from "../types";
import * as localDb from "./localDb";
import { decryptProfile, deriveKeyFromPin, isNewerFormatProfile, prepareStateForRemoteSave } from "./crypto";
import { openVaultState, profileDataSnapshot, sealProfileVerified } from "./vaultV2";
import { hasMasterKey, isVaultMode } from "./masterKey";
import { hashPin } from "../utils/security";

export type WriteBackup = (json: string) => Promise<{ ok: boolean; error?: string }>;

export interface MigrationResult {
  migrated: number;
  pendingPin: number;
}

const fingerprint = profileDataSnapshot;

export async function migrateLocalStateToVault(writeBackup: WriteBackup): Promise<MigrationResult> {
  if (!isVaultMode() || !hasMasterKey()) throw new Error("Skarbiec musi być odblokowany przed migracją.");
  const original = await localDb.loadState();
  if (!original || original.profiles.length === 0) return { migrated: 0, pendingPin: 0 };

  const toMigrate = original.profiles.filter((p) => !p.pinHash && p.cryptoVersion !== 2);
  const pendingPin = original.profiles.filter((p) => Boolean(p.pinHash)).length;
  if (toMigrate.length === 0) return { migrated: 0, pendingPin };

  // 1. Kopia sprzed migracji.
  const backup = await writeBackup(JSON.stringify(original));
  if (!backup.ok) throw new Error(`Nie udało się zapisać kopii przed migracją: ${backup.error ?? "nieznany błąd"}. Dane nie zostały zmienione.`);

  // 2–3. Szyfrowanie (z odczytem zwrotnym w sealProfileVerified) i zapis.
  const sealed: AppState = await prepareStateForRemoteSave({ ...original, updatedAt: new Date().toISOString() });
  const notSealed = sealed.profiles.filter((p) => !p.pinHash && (p.cryptoVersion !== 2 || !p.encryptedPayload));
  if (notSealed.length > 0) {
    throw new Error("VAULT_VERIFY_FAILED: profil bez PIN-u nie został zaszyfrowany — zapis przerwany.");
  }
  await localDb.saveState(sealed);

  // 4. Weryfikacja tego, co faktycznie leży na dysku.
  const persisted = await localDb.loadState();
  if (!persisted) throw new Error("VAULT_VERIFY_FAILED: po migracji nie da się odczytać danych.");
  const { state: reopened, failed } = await openVaultState(persisted);
  if (failed.length > 0) throw new Error(`VAULT_VERIFY_FAILED: nie da się odszyfrować profili: ${failed.join(", ")}.`);
  for (const before of toMigrate) {
    const after = reopened.profiles.find((p) => p.id === before.id);
    if (!after || fingerprint(after) !== fingerprint(before)) {
      throw new Error(`VAULT_VERIFY_FAILED: dane profilu „${before.name}” różnią się po migracji. Kopia sprzed migracji jest w folderze kopii.`);
    }
  }
  return { migrated: toMigrate.length, pendingPin };
}

/**
 * Profil z PIN-em po poprawnym odblokowaniu, w trybie skarbca: zdejmujemy PIN v1, a przy najbliższym
 * zapisie profil zaszyfruje się DEK-iem (v2). Bramką staje się sejf systemu (i jego opcjonalny PIN).
 */
export function convertUnlockedPinProfile(profile: Profile): Profile {
  if (!isVaultMode() || !profile.pinHash) return profile;
  const { pinHash: _h, salt: _s, encryptedPayload: _e, ...rest } = profile;
  return { ...rest, pinHash: "", cryptoVersion: 2 } as Profile;
}

/** Profile sprzed skarbca, które wciąż mają własny PIN. */
export async function profilesWithOldPin(): Promise<Profile[]> {
  const state = await localDb.loadState();
  return (state?.profiles ?? []).filter((p) => Boolean(p.pinHash) && !isNewerFormatProfile(p));
}

/**
 * Zdejmuje stary PIN z zapisanego profilu i szyfruje go kluczem skarbca. `false` = zły PIN, nic się nie zmienia.
 * Wynik jest sprawdzany odczytem z dysku; gdy się nie zgadza, wraca poprzedni stan.
 */
export async function removeOldProfilePin(profileId: string, pin: string): Promise<boolean> {
  if (!isVaultMode() || !hasMasterKey()) throw new Error("Skarbiec musi być odblokowany.");
  const before = await localDb.loadState();
  const profile = before?.profiles.find((p) => p.id === profileId);
  if (!before || !profile?.pinHash) throw new Error("Nie znaleziono profilu z PIN-em.");
  const salt = profile.salt || profile.id;
  if ((await hashPin(pin, salt)) !== profile.pinHash) return false;

  const opened = profile.encryptedPayload ? await decryptProfile(profile, await deriveKeyFromPin(pin, salt)) : profile;
  const sealed = await sealProfileVerified(convertUnlockedPinProfile(opened));
  await localDb.saveState({ ...before, profiles: before.profiles.map((p) => (p.id === profileId ? sealed : p)), updatedAt: new Date().toISOString() });

  const saved = (await localDb.loadState())?.profiles.find((p) => p.id === profileId);
  const reopened = saved && (await openVaultState({ profiles: [saved] })).state.profiles[0];
  if (!reopened || fingerprint(reopened) !== fingerprint(opened)) {
    await localDb.saveState(before);
    throw new Error(`Nie udało się przenieść profilu „${profile.name}”. Dane nie zostały zmienione.`);
  }
  return true;
}
