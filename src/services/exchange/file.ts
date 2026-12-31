/**
 * Pliki wymiany telefonu z komputerem. Szyfruje je losowy klucz pary (AES-GCM-256), wspólny dla obu urządzeń.
 * Pierwszy plik niesie ten klucz i otwiera go jednorazowy kod (128 bitów) przepisany z ekranu komputera,
 * dlatego kod nie może iść tą samą drogą co plik.
 */
import { formatRecoveryKey, parseRecoveryKey } from "../cryptoV2";
import type { ChangesPackage, ComputerState, PhonePlan } from "./computer";

const FORMAT = "saldo-exchange";
const PAIRING_INFO = "saldo-pairing-v1";

export interface PairKey {
  pairId: string;
  /** 32 losowe bajty w base64. Poza skarbcem urządzenia i pierwszym plikiem nie wolno go nigdzie zapisywać. */
  key: string;
}

export interface PairingContent { pair: PairKey; state: ComputerState }
interface Contents { pairing: PairingContent; changes: ChangesPackage; plan: PhonePlan; state: ComputerState }
export type ExchangeFileKind = keyof Contents;

interface ExchangeFile {
  format: typeof FORMAT;
  v: 1;
  kind: ExchangeFileKind;
  pairId: string;
  /** Tylko w pliku łączącym: sól klucza z jednorazowego kodu. */
  salt?: string;
  iv: string;
  data: string;
}

export type ExchangeFileErrorCode = "NOT_EXCHANGE_FILE" | "NEWER_VERSION" | "WRONG_KIND" | "OTHER_PAIR" | "WRONG_CODE" | "DAMAGED";

const MESSAGES: Record<ExchangeFileErrorCode, string> = {
  NOT_EXCHANGE_FILE: "To nie jest plik wymiany Saldo.",
  NEWER_VERSION: "Ten plik zapisała nowsza wersja Saldo. Zaktualizuj Saldo na tym urządzeniu.",
  WRONG_KIND: "To inny plik wymiany niż potrzebny tutaj. Wybierz najnowszy plik z drugiego urządzenia.",
  OTHER_PAIR: "Ten plik należy do innej pary urządzeń. Połącz telefon z komputerem ponownie.",
  WRONG_CODE: "Nieprawidłowy kod albo uszkodzony plik.",
  DAMAGED: "Plik jest uszkodzony. Wyślij go jeszcze raz."
};

export class ExchangeFileError extends Error {
  constructor(public code: ExchangeFileErrorCode) {
    super(MESSAGES[code]);
    this.name = "ExchangeFileError";
  }
}

const subtle = (): SubtleCrypto => globalThis.crypto.subtle;
const random = (length: number): Uint8Array => globalThis.crypto.getRandomValues(new Uint8Array(length));
const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

function toB64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const fromB64 = (b64: string): Uint8Array => Uint8Array.from(atob(b64), (char) => char.charCodeAt(0));

export const createPairKey = (): PairKey => ({ pairId: globalThis.crypto.randomUUID(), key: toB64(random(32)) });
/** Jednorazowy kod do pokazania na ekranie komputera: 26 znaków w grupach po 4. */
export const createPairingCode = (): string => formatRecoveryKey(random(16));

const importPairKey = (pair: PairKey) => subtle().importKey("raw", fromB64(pair.key), "AES-GCM", false, ["encrypt", "decrypt"]);

async function codeKey(code: string, salt: string): Promise<CryptoKey> {
  const base = await subtle().importKey("raw", parseRecoveryKey(code), "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: fromB64(salt), info: utf8(PAIRING_INFO) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/** Rodzaj i para są uwierzytelnione, więc podmiana nagłówka nie przejdzie jako plik dla drugiego urządzenia. */
const additionalData = (kind: ExchangeFileKind, pairId: string) => utf8(`${FORMAT}|1|${kind}|${pairId}`);

async function seal(kind: ExchangeFileKind, pairId: string, key: CryptoKey, content: unknown, salt?: string): Promise<string> {
  const iv = random(12);
  const data = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: additionalData(kind, pairId) }, key, utf8(JSON.stringify(content)));
  const file: ExchangeFile = { format: FORMAT, v: 1, kind, pairId, ...(salt ? { salt } : {}), iv: toB64(iv), data: toB64(new Uint8Array(data)) };
  return JSON.stringify(file);
}

export async function writeExchangeFile<K extends "changes" | "plan" | "state">(kind: K, content: Contents[K], pair: PairKey): Promise<string> {
  return seal(kind, pair.pairId, await importPairKey(pair), content);
}

export async function writePairingFile(content: PairingContent, code: string): Promise<string> {
  const salt = toB64(random(16));
  return seal("pairing", content.pair.pairId, await codeKey(code, salt), content, salt);
}

function parseHeader(text: string, kind: ExchangeFileKind): ExchangeFile {
  let file: Partial<ExchangeFile> | null = null;
  try { file = JSON.parse(text); } catch { /* obsłużone niżej */ }
  if (!file || typeof file !== "object" || file.format !== FORMAT) throw new ExchangeFileError("NOT_EXCHANGE_FILE");
  if (typeof file.v === "number" && file.v > 1) throw new ExchangeFileError("NEWER_VERSION");
  if (file.kind !== kind) throw new ExchangeFileError("WRONG_KIND");
  if (typeof file.pairId !== "string" || typeof file.iv !== "string" || typeof file.data !== "string") throw new ExchangeFileError("DAMAGED");
  return file as ExchangeFile;
}

/** Telefon wysyła zmiany albo cały plan; komputer ma na to jeden przycisk. */
export function isPlanFile(text: string): boolean {
  try { return (JSON.parse(text) as Partial<ExchangeFile> | null)?.kind === "plan"; } catch { return false; }
}

async function open<K extends ExchangeFileKind>(kind: K, file: ExchangeFile, key: CryptoKey): Promise<Contents[K]> {
  const plain = await subtle().decrypt(
    { name: "AES-GCM", iv: fromB64(file.iv), additionalData: additionalData(kind, file.pairId) },
    key,
    fromB64(file.data)
  );
  return JSON.parse(new TextDecoder().decode(plain));
}

export async function readExchangeFile<K extends "changes" | "plan" | "state">(kind: K, text: string, pair: PairKey): Promise<Contents[K]> {
  const file = parseHeader(text, kind);
  if (file.pairId !== pair.pairId) throw new ExchangeFileError("OTHER_PAIR");
  try {
    return await open(kind, file, await importPairKey(pair));
  } catch {
    throw new ExchangeFileError("DAMAGED");
  }
}

export async function readPairingFile(text: string, code: string): Promise<PairingContent> {
  const file = parseHeader(text, "pairing");
  if (typeof file.salt !== "string") throw new ExchangeFileError("DAMAGED");
  try {
    return await open("pairing", file, await codeKey(code, file.salt));
  } catch {
    throw new ExchangeFileError("WRONG_CODE");
  }
}
