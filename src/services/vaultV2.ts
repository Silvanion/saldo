/**
 * Skarbiec v2 — operacje wysokiego poziomu (SEC-02): hasło główne, sejf systemu i klucz odzyskiwania.
 * Łączy czysty moduł kryptograficzny (cryptoV2), lokalny magazyn keyringu (IndexedDB) i sesję klucza (pamięć).
 */
import { Profile } from "../types";
import {
  createKeyring, unlockWithPassword, unlockWithRecoveryKey, changePassword, encryptPayload, decryptPayload,
  createDeviceKeyring, unlockWithDeviceSecret, enrollDevice, keyringHasPassword, keyringHasDeviceSlot,
  type Keyring
} from "./cryptoV2";
import type { DeviceKeyStore } from "./deviceKey";
import { clearMasterKey, getMasterKey, hasMasterKey, setMasterKey } from "./masterKey";
import { loadKeyringLocal, saveKeyringLocal } from "./localDb";
import { emptyProfileData, pickProfileData, PROFILE_META_FIELDS } from "./profileFields";

type Options = { iterations?: number };

/** Klucz odzyskiwania do pokazania; keyring trafia na dysk dopiero w `commit()`. */
export interface PreparedVault {
  recoveryKey: string;
  commit: () => Promise<void>;
}

/** W kopercie zostaje nazwa zastępcza, prawdziwe dane osobowe są w payloadzie. */
const SEALED_META = { name: "Profil", partnerName: undefined, avatar: undefined };

type Fields = Record<string, unknown>;

/** Zawartość payloadu: dane profilu i `meta`. Brakujące pola danych = puste wartości domyślne. */
const payloadOf = (profile: Profile): Fields => ({
  ...pickProfileData(profile),
  meta: Object.fromEntries(PROFILE_META_FIELDS.map((field) => [field, profile[field]]))
});

async function requireKeyring(): Promise<Keyring> {
  const keyring = await loadKeyringLocal();
  if (!keyring) throw new Error("Nie utworzono jeszcze skarbca z hasłem głównym.");
  return keyring;
}

const requireKey = (): CryptoKey => {
  const key = getMasterKey();
  if (!key) throw new Error("Skarbiec jest zablokowany — odblokuj go hasłem głównym.");
  return key;
};

export async function vaultExists(): Promise<boolean> {
  return (await loadKeyringLocal()) !== null;
}

export const isVaultUnlocked = (): boolean => hasMasterKey();

export function lockVault(): void {
  clearMasterKey();
}

/** Tworzy skarbiec, odblokowuje sesję i zwraca klucz odzyskiwania (pokazać użytkownikowi JEDEN raz). */
export async function createVault(password: string, options: Options = {}): Promise<{ recoveryKey: string }> {
  const prepared = await preparePasswordVault(password, options);
  await prepared.commit();
  return { recoveryKey: prepared.recoveryKey };
}

/** Skarbiec z hasłem dla UI, dwuetapowo z tego samego powodu co `prepareDeviceVault`. */
export async function preparePasswordVault(password: string, options: Options = {}): Promise<PreparedVault> {
  const { keyring, dek, recoveryKey } = await createKeyring(password, options);
  return {
    recoveryKey,
    commit: async () => {
      if (await vaultExists()) throw new Error("Skarbiec już istnieje.");
      await saveKeyringLocal(keyring);
      setMasterKey(dek);
    }
  };
}

/** Skarbiec otwierany hasłem, bez klucza w sejfie systemu (przeglądarka, Linux bez magazynu haseł). */
export async function isPasswordVault(): Promise<boolean> {
  const keyring = await loadKeyringLocal();
  return keyring !== null && keyringHasPassword(keyring) && !keyringHasDeviceSlot(keyring);
}

export async function unlockVault(password: string): Promise<void> {
  setMasterKey(await unlockWithPassword(await requireKeyring(), password));
}

/** Zapomniane hasło: klucz odzyskiwania ustawia nowe hasło i odblokowuje sesję. */
export async function unlockVaultWithRecovery(recoveryKey: string, newPassword: string, options: Options = {}): Promise<void> {
  const { keyring, dek } = await changePassword(await requireKeyring(), { recoveryKey }, newPassword, options);
  await saveKeyringLocal(keyring);
  setMasterKey(dek);
}

export async function changeVaultPassword(oldPassword: string, newPassword: string, options: Options = {}): Promise<void> {
  const { keyring, dek } = await changePassword(await requireKeyring(), { password: oldPassword }, newPassword, options);
  await saveKeyringLocal(keyring);
  setMasterKey(dek);
}

/** Profil „w kopercie”: metadane + payload v2, zero danych jawnych. */
export async function encryptProfileV2(profile: Profile): Promise<Profile> {
  const key = requireKey();
  const encryptedPayload = await encryptPayload(key, profile.id, payloadOf(profile));
  return { ...profile, ...emptyProfileData(), ...SEALED_META, encryptedPayload, cryptoVersion: 2 } as Profile;
}

/** `key` tylko dla kopii z innego skarbca; domyślnie klucz bieżącej sesji. */
export async function decryptProfileV2(profile: Profile, key?: CryptoKey): Promise<Profile> {
  if (!profile.encryptedPayload) return profile;
  const data = await decryptPayload<Fields>(key ?? requireKey(), profile.id, profile.encryptedPayload);
  // Payloady sprzed dodania pola go nie zawierają: zostaje wtedy to, co jest w kopercie.
  const opened: Fields = { ...profile, ...pickProfileData(data as Partial<Profile>, profile) };
  // Starsze koperty trzymały nazwę, partnera i awatar jawnie, bez `meta`.
  if (data.meta) for (const field of PROFILE_META_FIELDS) opened[field] = (data.meta as Fields)[field];
  return opened as unknown as Profile;
}

/** Dane profilu w postaci porównywalnej (brakujące pola = puste wartości domyślne). */
export const profileDataSnapshot = (profile: Profile): string => JSON.stringify(payloadOf(profile));

/**
 * Szyfruje profil v2 i od razu sprawdza odczytem zwrotnym, że szyfrogram odtwarza te same dane.
 * Rzuca wyjątek zamiast zwrócić coś, czego nie da się odczytać — zapis się wtedy nie odbędzie.
 */
export async function sealProfileVerified(profile: Profile): Promise<Profile> {
  const sealed = await encryptProfileV2(profile);
  const reopened = await decryptProfileV2(sealed);
  if (profileDataSnapshot(reopened) !== profileDataSnapshot(profile)) {
    throw new Error("VAULT_VERIFY_FAILED: zaszyfrowane dane nie zgadzają się z oryginałem — zapis przerwany.");
  }
  return sealed;
}

/**
 * Otwiera zapisany stan: profile v2 (koperty) odszyfrowuje DEK-iem sesji i usuwa z nich payload,
 * żeby w pamięci były zwykłymi profilami. Profil, którego nie da się odszyfrować, zostaje kopertą
 * (aplikacja traktuje go jak tylko do odczytu i nigdy nie nadpisze go pustymi danymi).
 */
export async function openVaultState<T extends { profiles: Profile[] }>(state: T): Promise<{ state: T; failed: string[] }> {
  const failed: string[] = [];
  const profiles = await Promise.all(state.profiles.map(async (p) => {
    if (p.cryptoVersion !== 2 || !p.encryptedPayload || !hasMasterKey()) return p;
    try {
      const opened = await decryptProfileV2(p);
      const { encryptedPayload: _payload, ...rest } = opened;
      return rest as Profile;
    } catch {
      failed.push(p.id);
      return p;
    }
  }));
  return { state: { ...state, profiles }, failed };
}

/** Odszyfrowuje wyłącznie profile v2; pozostałe (PIN v1 / bez ochrony) zwraca bez zmian (to samo odwołanie). */
export async function decryptAllV2Profiles(profiles: Profile[]): Promise<Profile[]> {
  return Promise.all(profiles.map((p) => (p.cryptoVersion === 2 ? decryptProfileV2(p) : p)));
}

// --- Skarbiec bez hasła: sejf systemu + klucz odzyskiwania (SEC-02, za flagą DEVICE_VAULT_ENABLED) ---

const deviceErrorMessage = (error: string): string => {
  switch (error) {
    case "INVALID_PIN": return "Nieprawidłowy PIN.";
    case "LOCKED": return "Za dużo błędnych prób. Spróbuj ponownie później.";
    case "NOT_ENROLLED":
    case "UNREADABLE": return "Na tym urządzeniu nie ma klucza skarbca. Odblokuj kluczem odzyskiwania.";
    case "WEAK_BACKEND": return "Sejf systemu jest niedostępny (brak keyringa systemowego).";
    case "CANCELLED": return "Nie potwierdzono tożsamości. Spróbuj ponownie.";
    case "NO_SCREEN_LOCK": return "Telefon nie ma blokady ekranu. Włącz ją w ustawieniach telefonu.";
    default: return "Sejf systemu jest niedostępny.";
  }
};

export class DeviceVaultError extends Error {
  constructor(public code: string, public lockoutUntil: number | null = null) {
    super(deviceErrorMessage(code));
    this.name = "DeviceVaultError";
  }
}

/**
 * Tworzy skarbiec bez hasła: nowy sekret w sejfie systemu + obowiązkowy klucz odzyskiwania
 * (pokazać JEDEN raz i wymusić potwierdzenie zapisu, zanim cokolwiek zostanie zaszyfrowane).
 */
export async function createDeviceVault(store: DeviceKeyStore, opts: { pin?: string } = {}): Promise<{ recoveryKey: string }> {
  const prepared = await prepareDeviceVault(store, opts);
  await prepared.commit();
  return { recoveryKey: prepared.recoveryKey };
}

/**
 * Dwuetapowe tworzenie skarbca dla UI: najpierw klucz odzyskiwania do pokazania, a keyring trafia
 * na dysk dopiero w `commit()` — po tym, jak użytkownik potwierdzi zapisanie klucza. Zamknięcie
 * aplikacji przed potwierdzeniem nie zostawia skarbca z kluczem, którego nikt nie zna.
 */
export async function prepareDeviceVault(
  store: DeviceKeyStore,
  opts: { pin?: string } = {}
): Promise<PreparedVault> {
  if (await vaultExists()) throw new Error("Skarbiec już istnieje.");
  const enrolled = await store.enroll(opts);
  if (!enrolled.ok || !enrolled.secret) throw new DeviceVaultError(enrolled.error ?? "FAILED");
  let created: Awaited<ReturnType<typeof createDeviceKeyring>>;
  try {
    created = await createDeviceKeyring(enrolled.secret);
  } finally {
    enrolled.secret.fill(0);
  }
  return {
    recoveryKey: created.recoveryKey,
    commit: async () => {
      if (await vaultExists()) throw new Error("Skarbiec już istnieje.");
      await saveKeyringLocal(created.keyring);
      setMasterKey(created.dek);
    }
  };
}

/** Sejf systemu niedostępny (np. Linux bez keyringa): odblokowanie kluczem odzyskiwania tylko na tę sesję. */
export async function unlockVaultWithRecoveryOnly(recoveryKey: string): Promise<void> {
  setMasterKey(await unlockWithRecoveryKey(await requireKeyring(), recoveryKey));
}

/** Codzienne odblokowanie: sekret z sejfu systemu (opcjonalnie po PIN-ie sprawdzanym w procesie głównym). */
export async function unlockVaultWithDevice(store: DeviceKeyStore, opts: { pin?: string } = {}): Promise<void> {
  const keyring = await requireKeyring();
  const res = await store.unlock(opts);
  if (!res.ok || !res.secret) throw new DeviceVaultError(res.error ?? "FAILED", res.lockoutUntil ?? null);
  try {
    setMasterKey(await unlockWithDeviceSecret(keyring, res.secret));
  } finally {
    res.secret.fill(0);
  }
}

/**
 * Nowy komputer / reinstalacja / przywrócony telefon: klucz odzyskiwania (lub hasło) odblokowuje skarbiec
 * i wiąże go z sejfem TEGO urządzenia. Stary slot urządzenia przestaje działać.
 */
export async function recoverVaultOnThisDevice(
  store: DeviceKeyStore,
  unlock: { recoveryKey: string } | { password: string },
  opts: { pin?: string } = {}
): Promise<void> {
  const current = await requireKeyring();
  // Najpierw sprawdzamy klucz odzyskiwania/hasło, dopiero potem tworzymy nowy sekret w sejfie.
  // (enroll() zastępuje stary sekret — zły klucz odzyskiwania nie może go skasować.)
  if ("recoveryKey" in unlock) await unlockWithRecoveryKey(current, unlock.recoveryKey);
  else await unlockWithPassword(current, unlock.password);
  const enrolled = await store.enroll(opts);
  if (!enrolled.ok || !enrolled.secret) throw new DeviceVaultError(enrolled.error ?? "FAILED");
  try {
    const { keyring, dek } = await enrollDevice(current, unlock, enrolled.secret);
    await saveKeyringLocal(keyring);
    setMasterKey(dek);
  } finally {
    enrolled.secret.fill(0);
  }
}

/** Dodaje (lub zmienia) opcjonalne hasło główne, gdy skarbiec jest odblokowany sejfem urządzenia. */
export async function setVaultPasswordWithDevice(store: DeviceKeyStore, newPassword: string, opts: { pin?: string } & Options = {}): Promise<void> {
  const keyring = await requireKeyring();
  const res = await store.unlock({ pin: opts.pin });
  if (!res.ok || !res.secret) throw new DeviceVaultError(res.error ?? "FAILED", res.lockoutUntil ?? null);
  try {
    const { keyring: next, dek } = await changePassword(keyring, { deviceSecret: res.secret }, newPassword, opts);
    await saveKeyringLocal(next);
    setMasterKey(dek);
  } finally {
    res.secret.fill(0);
  }
}
