import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AppState } from "../../types";
import { clearState, loadExchangeRecord } from "../localDb";
import { clearMasterKey, setMasterKey } from "../masterKey";
import { createPairKey } from "./file";
import { clearPair, dropUndoPointsFrom, listUndoPoints, loadPair, loadUndoPoint, savePair, saveUndoPoint } from "./storage";

const newKey = () => crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]) as Promise<CryptoKey>;
const state = (id: string): AppState => ({ profiles: [], activeProfileId: id });

describe("dane wymiany na dysku", () => {
  beforeEach(async () => { await clearPair(); setMasterKey(await newKey()); });
  afterEach(() => clearMasterKey());

  it("klucz pary jest zaszyfrowany, należy do jednej pary i znika przy kasowaniu danych", async () => {
    const pair = createPairKey();
    await savePair(pair);
    expect(JSON.stringify(await loadExchangeRecord("exchange-pair"))).not.toContain(pair.key);
    expect(await loadPair(pair.pairId)).toEqual(pair);
    expect(await loadPair("inna")).toBeNull();
    setMasterKey(await newKey());
    expect(await loadPair(pair.pairId)).toBeNull();
    await clearState();
    expect(await loadExchangeRecord("exchange-pair")).toBeUndefined();
  });

  it("bez klucza skarbca niczego nie zapisuje", async () => {
    clearMasterKey();
    await expect(savePair(createPairKey())).rejects.toThrow("szyfrowania");
  });

  it("trzyma pięć ostatnich punktów cofania, a cofnięcie usuwa też późniejsze", async () => {
    for (let day = 1; day <= 6; day++) await saveUndoPoint({ createdAt: `d${day}`, state: state(`s${day}`), touchedIds: [`t${day}`] });
    expect(await listUndoPoints()).toEqual(["d6", "d5", "d4", "d3", "d2"]);
    expect(await loadUndoPoint("d4")).toEqual({ createdAt: "d4", state: state("s4"), touchedIds: ["t4"] });
    await dropUndoPointsFrom("d4");
    expect(await listUndoPoints()).toEqual(["d3", "d2"]);
  });
});
