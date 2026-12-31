/** Klucz pary i punkty cofania na dysku, zaszyfrowane kluczem skarbca. */
import type { AppState } from "../../types";
import { decryptPayload, encryptPayload } from "../cryptoV2";
import { deleteExchangeRecord, loadExchangeRecord, saveExchangeRecord } from "../localDb";
import { getMasterKey } from "../masterKey";
import type { PairKey } from "./file";

const MAX_UNDO_POINTS = 5;

/** Stan komputera sprzed przyjęcia paczki albo planu z telefonu. */
export interface UndoPoint {
  createdAt: string;
  state: AppState;
  /** Wpisy zmienione przez paczkę; pozostałe różnice to późniejsza praca użytkownika. */
  touchedIds: string[];
}
interface StoredUndoPoint { createdAt: string; sealed: string }

function requireKey(): CryptoKey {
  const key = getMasterKey();
  if (!key) throw new Error("Wymiana wymaga włączonego szyfrowania danych.");
  return key;
}

export async function savePair(pair: PairKey): Promise<void> {
  await saveExchangeRecord("exchange-pair", await encryptPayload(requireKey(), "exchange-pair", pair));
}

/** null = tego urządzenia nie połączono albo klucz zniknął razem ze skarbcem i trzeba połączyć je ponownie. */
export async function loadPair(pairId: string): Promise<PairKey | null> {
  const sealed = await loadExchangeRecord("exchange-pair");
  if (typeof sealed !== "string") return null;
  const pair = await decryptPayload<PairKey>(requireKey(), "exchange-pair", sealed).catch(() => null);
  return pair?.pairId === pairId ? pair : null;
}

export async function clearPair(): Promise<void> {
  await deleteExchangeRecord("exchange-pair");
  await deleteExchangeRecord("exchange-undo");
}

const loadStored = async (): Promise<StoredUndoPoint[]> => ((await loadExchangeRecord("exchange-undo")) as StoredUndoPoint[] | undefined) ?? [];

/** Daty punktów, od najnowszego. */
export async function listUndoPoints(): Promise<string[]> {
  return (await loadStored()).map((point) => point.createdAt);
}

export async function saveUndoPoint({ createdAt, ...content }: UndoPoint): Promise<void> {
  const sealed = await encryptPayload(requireKey(), "exchange-undo", content);
  await saveExchangeRecord("exchange-undo", [{ createdAt, sealed }, ...(await loadStored())].slice(0, MAX_UNDO_POINTS));
}

export async function loadUndoPoint(createdAt: string): Promise<UndoPoint> {
  const point = (await loadStored()).find((item) => item.createdAt === createdAt);
  if (!point) throw new Error("Nie ma już tego punktu cofania.");
  return { createdAt, ...(await decryptPayload<Omit<UndoPoint, "createdAt">>(requireKey(), "exchange-undo", point.sealed)) };
}

/** Cofnięcie przyjęcia unieważnia też późniejsze punkty: opisują stan, którego już nie ma. */
export async function dropUndoPointsFrom(createdAt: string): Promise<void> {
  const stored = await loadStored();
  await saveExchangeRecord("exchange-undo", stored.slice(stored.findIndex((point) => point.createdAt === createdAt) + 1));
}
