/**
 * Zaszyfrowany eksport z osobnym hasłem (SEC-02, etap C).
 *
 * Dotychczasowy „zaszyfrowany” eksport zawierał profile z PIN-em zaszyfrowane kluczem z PIN-u (4 cyfry,
 * łamalne offline w minuty), a profile bez PIN-u jawnie. Nowy format szyfruje CAŁY stan jednym hasłem
 * eksportu (≥ 12 znaków, PBKDF2-SHA256 600 000 iteracji, AES-GCM-256). Plik nie zależy od urządzenia:
 * da się go otworzyć na innym komputerze, telefonie i w wersji web, znając tylko hasło.
 *
 * W pliku profile nie mają PIN-ów ani kopert (pinHash/salt/encryptedPayload): po imporcie są zwykłymi
 * profilami (w trybie skarbca urządzenia od razu szyfrowanymi kluczem z sejfu).
 */
import type { AppState, Profile } from "../types";
import { activeKeys, isNewerFormatProfile } from "./crypto";
import { validateMasterPassword, DEFAULT_KDF_ITERATIONS, MIN_KDF_ITERATIONS, MAX_KDF_ITERATIONS } from "./cryptoV2";

export const EXPORT_FORMAT = "saldo-encrypted-export" as const;
const AAD = new TextEncoder().encode("saldo-export-v1");

export interface EncryptedExport {
  format: typeof EXPORT_FORMAT;
  v: 1;
  kdf: { alg: "PBKDF2-SHA256"; iter: number; salt: string };
  iv: string;
  data: string;
}

export class ExportCryptoError extends Error {
  constructor(public code: "WEAK_PASSWORD" | "LOCKED_PROFILES" | "INVALID_FILE" | "WRONG_PASSWORD", message: string, public profileNames: string[] = []) {
    super(message);
    this.name = "ExportCryptoError";
  }
}

const subtle = (): SubtleCrypto => globalThis.crypto.subtle;
function toB64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function fromB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function exportKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey("raw", new TextEncoder().encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/**
 * Stan z czytelnymi danymi wszystkich profili, bez PIN-ów i kopert. Profil, którego danych nie ma w pamięci
 * (zablokowany PIN-em albo nieotwarta koperta v2), blokuje eksport — inaczej w pliku byłby pusty.
 */
export function plaintextStateForExport(state: AppState): AppState {
  const locked = state.profiles.filter((p) =>
    isNewerFormatProfile(p) || (Boolean(p.pinHash) && Boolean(p.encryptedPayload) && !activeKeys[p.id])
  );
  if (locked.length > 0) {
    throw new ExportCryptoError(
      "LOCKED_PROFILES",
      `Odblokuj najpierw profile: ${locked.map((p) => p.name).join(", ")}. Bez tego ich dane nie trafią do kopii.`,
      locked.map((p) => p.name)
    );
  }
  const profiles = state.profiles.map((p) => {
    const { pinHash: _h, salt: _s, encryptedPayload: _e, cryptoVersion: _c, ...rest } = p;
    return { ...rest, pinHash: "" } as Profile;
  });
  return { ...state, profiles };
}

export async function encryptExport(state: AppState, password: string, options: { iterations?: number } = {}): Promise<string> {
  const policy = validateMasterPassword(password);
  if (!policy.ok) throw new ExportCryptoError("WEAK_PASSWORD", policy.reason!);
  const plain = plaintextStateForExport(state);
  const iterations = options.iterations ?? DEFAULT_KDF_ITERATIONS;
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await exportKey(password, salt, iterations);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: AAD }, key, new TextEncoder().encode(JSON.stringify(plain)));
  const file: EncryptedExport = {
    format: EXPORT_FORMAT, v: 1,
    kdf: { alg: "PBKDF2-SHA256", iter: iterations, salt: toB64(salt) },
    iv: toB64(iv),
    data: toB64(new Uint8Array(ct))
  };
  return JSON.stringify(file);
}

export function isEncryptedExport(parsed: unknown): parsed is EncryptedExport {
  return Boolean(parsed) && typeof parsed === "object" && (parsed as EncryptedExport).format === EXPORT_FORMAT;
}

export async function decryptExport(file: EncryptedExport, password: string): Promise<AppState> {
  const iter = file?.kdf?.iter;
  if (file?.v !== 1 || file.kdf?.alg !== "PBKDF2-SHA256" || !Number.isInteger(iter) || iter < MIN_KDF_ITERATIONS || iter > MAX_KDF_ITERATIONS ||
      typeof file.kdf.salt !== "string" || typeof file.iv !== "string" || typeof file.data !== "string") {
    throw new ExportCryptoError("INVALID_FILE", "Nieobsługiwany lub uszkodzony plik kopii.");
  }
  let plain: ArrayBuffer;
  try {
    const key = await exportKey(password, fromB64(file.kdf.salt), iter);
    plain = await subtle().decrypt({ name: "AES-GCM", iv: fromB64(file.iv), additionalData: AAD }, key, fromB64(file.data));
  } catch {
    throw new ExportCryptoError("WRONG_PASSWORD", "Nieprawidłowe hasło albo uszkodzony plik.");
  }
  const state = JSON.parse(new TextDecoder().decode(plain));
  if (!state || !Array.isArray(state.profiles)) throw new ExportCryptoError("INVALID_FILE", "Plik nie zawiera danych Saldo.");
  return state as AppState;
}
