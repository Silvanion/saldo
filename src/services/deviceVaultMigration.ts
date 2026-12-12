/**
 * Migracja danych lokalnych do skarbca urządzenia (SEC-02, etap B).
 *
 * Kolejność jest celowa i każdy krok musi się udać, zanim ruszy następny:
 *   1. kopia stanu sprzed migracji (dotychczasowa postać) — bez niej nic nie zmieniamy;
 *   2. zaszyfrowanie profili bez PIN-u DEK-iem, każdy z odczytem zwrotnym;
 *   3. zapis (IndexedDB + kopia w localStorage);
 *   4. ponowny odczyt z dysku, odszyfrowanie i porównanie z oryginałem.
 * Profile z PIN-em zostają w formacie v1 i przechodzą na v2 przy najbliższym odblokowaniu PIN-em
 * (wcześniej nie da się ich odszyfrować).
 *
 * Wymaga odblokowanego skarbca i włączonego trybu skarbca (`setVaultMode(true)`).
 */
import type { AppState, Profile } from "../types";
import * as localDb from "./localDb";
import { prepareStateForRemoteSave } from "./crypto";
import { openVaultState, profileDataSnapshot } from "./vaultV2";
import { hasMasterKey, isVaultMode } from "./masterKey";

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
