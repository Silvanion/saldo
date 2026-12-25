/**
 * Dostęp do sekretu urządzenia w sejfie systemu (SEC-02, „klucz w sejfie systemu”).
 *
 * - Electron: proces główny + safeStorage (DPAPI / Keychain / libsecret), licznik prób PIN-u w procesie głównym.
 * - Android: klucz w Keystore, którego system użyje dopiero po odcisku palca albo blokadzie ekranu
 *   (DeviceVaultPlugin.java). Klucz nie przechodzi na nowy telefon i ginie po wyłączeniu blokady ekranu;
 *   wtedy zostaje klucz odzyskiwania.
 * - Web/PWA: brak sejfu systemu → `null`. Klucz „nieeksportowalny” w IndexedDB leżałby na dysku razem z danymi,
 *   więc nie udajemy, że to ochrona.
 *
 * Od 13.12.2026 skarbiec jest domyślnie WŁĄCZONY (decyzja: szyfrowanie zawsze, klucz w sejfie systemu).
 * VITE_DEVICE_VAULT=false wyłącza go w buildzie (np. do testów e2e albo awaryjnego wydania).
 * Tam, gdzie sejfu nie ma, klucz danych chroni hasło: components/auth/PasswordVaultGate.tsx.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";

/** Skarbiec urządzenia: domyślnie włączony; tylko jawne VITE_DEVICE_VAULT=false wraca do trybu PIN v1. */
export const DEVICE_VAULT_ENABLED = import.meta.env.VITE_DEVICE_VAULT !== "false";

export type DeviceKeyError =
  | "UNAVAILABLE" | "WEAK_BACKEND" | "NOT_ENROLLED" | "UNREADABLE" | "INVALID_PIN" | "LOCKED" | "INVALID_PIN_FORMAT"
  | "CANCELLED" | "NO_SCREEN_LOCK" | "FAILED";

export interface DeviceKeyStatus {
  available: boolean;
  enrolled: boolean;
  pinSet: boolean;
  lockoutUntil: number | null;
  reason?: string;
}

/** `ok: true` z `secret` (poza `setPin`, który sekretu nie zwraca); `ok: false` zawsze z `error`. */
export interface DeviceKeyResult {
  ok: boolean;
  secret?: Uint8Array;
  error?: DeviceKeyError;
  lockoutUntil?: number | null;
  failed?: number;
}

export interface DeviceKeyStore {
  kind: "electron" | "android";
  status(): Promise<DeviceKeyStatus>;
  /** Tworzy nowy sekret (zastępuje stary). PIN obsługuje tylko Electron. */
  enroll(opts?: { pin?: string }): Promise<DeviceKeyResult>;
  unlock(opts?: { pin?: string }): Promise<DeviceKeyResult>;
  /** Zmiana PIN-u bez zmiany sekretu; `newPin: null` zdejmuje PIN. Tylko Electron. */
  setPin?(opts: { pin?: string; newPin: string | null }): Promise<DeviceKeyResult>;
  remove(): Promise<void>;
}

const SECRET_BYTES = 32;
const ANDROID_SERVER = "com.saldo.app.device-key.v1";

export function secretFromB64(b64: string | undefined): Uint8Array | null {
  if (!b64) return null;
  try {
    const bin = atob(b64);
    if (bin.length !== SECRET_BYTES) return null;
    const out = new Uint8Array(SECRET_BYTES);
    for (let i = 0; i < SECRET_BYTES; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function secretToB64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

const KNOWN_ERRORS: ReadonlySet<string> = new Set([
  "WEAK_BACKEND", "NOT_ENROLLED", "UNREADABLE", "INVALID_PIN", "LOCKED", "INVALID_PIN_FORMAT",
  "CANCELLED", "NO_SCREEN_LOCK"
]);
const toError = (code: string | undefined): DeviceKeyError =>
  code && KNOWN_ERRORS.has(code) ? (code as DeviceKeyError) : code === "ENCRYPTION_UNAVAILABLE" ? "UNAVAILABLE" : "FAILED";

type ElectronApi = NonNullable<Window["electronAPI"]>;

export function createElectronDeviceKeyStore(api: ElectronApi): DeviceKeyStore {
  const wrap = (res: { ok: boolean; secret?: string; error?: string; lockoutUntil?: number | null; failed?: number }): DeviceKeyResult => {
    if (res.ok) {
      const secret = secretFromB64(res.secret);
      return secret ? { ok: true, secret } : { ok: false, error: "UNREADABLE" };
    }
    return { ok: false, error: toError(res.error), lockoutUntil: res.lockoutUntil ?? null, failed: res.failed };
  };
  return {
    kind: "electron",
    async status() {
      const s = await api.deviceKeyStatus!();
      return { available: s.available, enrolled: s.enrolled, pinSet: s.pinSet, lockoutUntil: s.lockoutUntil, reason: s.reason };
    },
    async enroll(opts) { return wrap(await api.deviceKeyEnroll!(opts)); },
    async unlock(opts) { return wrap(await api.deviceKeyUnlock!(opts)); },
    async setPin(opts) {
      const res = await api.deviceKeySetPin!(opts);
      return res.ok ? { ok: true } : { ok: false, error: toError(res.error), lockoutUntil: res.lockoutUntil ?? null, failed: res.failed };
    },
    async remove() { await api.deviceKeyRemove!(); }
  };
}

/** Natywny moduł android/app/src/main/java/com/saldo/app/DeviceVaultPlugin.java. */
export interface AndroidVaultApi {
  status(): Promise<{ screenLock: boolean; enrolled: boolean }>;
  store(o: { secret: string; title: string; subtitle: string }): Promise<void>;
  unlock(o: { title: string; subtitle: string }): Promise<{ secret: string }>;
  remove(): Promise<void>;
}

/** Każdy zapis i odczyt sekretu wymaga systemowego potwierdzenia: odcisku palca albo blokady ekranu. */
export function createAndroidDeviceKeyStore(api: AndroidVaultApi): DeviceKeyStore {
  const failure = (err: unknown): DeviceKeyResult => ({ ok: false, error: toError((err as { code?: string } | null)?.code) });
  return {
    kind: "android",
    async status() {
      const { screenLock, enrolled } = await api.status();
      return { available: screenLock, enrolled, pinSet: false, lockoutUntil: null, reason: screenLock ? undefined : "NO_SCREEN_LOCK" };
    },
    async enroll(opts) {
      if (opts?.pin) return { ok: false, error: "INVALID_PIN_FORMAT" }; // bramką jest blokada ekranu systemu
      const secret = globalThis.crypto.getRandomValues(new Uint8Array(SECRET_BYTES));
      try {
        await api.store({ secret: secretToB64(secret), title: "Zabezpiecz Saldo", subtitle: "Potwierdź, że to Twój telefon" });
      } catch (err) {
        return failure(err);
      }
      return { ok: true, secret };
    },
    async unlock() {
      try {
        const secret = secretFromB64((await api.unlock({ title: "Odblokuj Saldo", subtitle: "Odcisk palca lub blokada ekranu" })).secret);
        return secret ? { ok: true, secret } : { ok: false, error: "UNREADABLE" };
      } catch (err) {
        return failure(err);
      }
    },
    async remove() { await api.remove(); }
  };
}

const DeviceVault = registerPlugin<AndroidVaultApi>("DeviceVault");

/** Sejf systemu dla bieżącej platformy albo `null` (web/PWA, stary preload bez IPC). */
export function getDeviceKeyStore(): DeviceKeyStore | null {
  if (typeof window !== "undefined" && window.electronAPI?.deviceKeyStatus) {
    return createElectronDeviceKeyStore(window.electronAPI);
  }
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
    return createAndroidDeviceKeyStore(DeviceVault);
  }
  return null;
}
