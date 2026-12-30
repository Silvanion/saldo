import { describe, expect, it } from "vitest";
import type { ChangesPackage, ComputerState } from "./computer";
import { createPairingCode, createPairKey, readExchangeFile, readPairingFile, writeExchangeFile, writePairingFile } from "./file";

const changes: ChangesPackage = { phoneId: "tel", after: 0, upTo: 3, createdAt: "2026-12-30T10:00:00Z", profiles: [] };
const state: ComputerState = { phoneId: "tel", lastAccepted: 3, line: 1, version: 1, createdAt: "2026-12-30T10:00:00Z", profiles: [{ name: "Żółć" } as any] };

describe("pliki wymiany", () => {
  it("paczka i stan wracają bez zmian, a treści nie widać w pliku", async () => {
    const pair = createPairKey();
    expect(await readExchangeFile("changes", await writeExchangeFile("changes", changes, pair), pair)).toEqual(changes);
    const text = await writeExchangeFile("state", state, pair);
    expect(text).not.toContain("Żółć");
    expect(await readExchangeFile("state", text, pair)).toEqual(state);
  });

  it("pierwszy plik otwiera kod przepisany z ekranu, także małymi literami i bez kresek", async () => {
    const content = { pair: createPairKey(), state };
    const code = createPairingCode();
    const text = await writePairingFile(content, code);
    expect(text).not.toContain(content.pair.key);
    expect(await readPairingFile(text, code.toLowerCase().replaceAll("-", ""))).toEqual(content);
    await expect(readPairingFile(text, createPairingCode())).rejects.toMatchObject({ code: "WRONG_CODE" });
    await expect(readPairingFile(text, "ABC")).rejects.toMatchObject({ code: "WRONG_CODE" });
  });

  it("mówi, czemu pliku nie da się wczytać", async () => {
    const pair = createPairKey();
    const text = await writeExchangeFile("changes", changes, pair);
    const edit = (patch: object) => JSON.stringify({ ...JSON.parse(text), ...patch });
    await expect(readExchangeFile("state", text, pair)).rejects.toMatchObject({ code: "WRONG_KIND" });
    await expect(readExchangeFile("state", edit({ kind: "state" }), pair)).rejects.toMatchObject({ code: "DAMAGED" });
    await expect(readExchangeFile("changes", text, createPairKey())).rejects.toMatchObject({ code: "OTHER_PAIR" });
    await expect(readExchangeFile("changes", text, { ...createPairKey(), pairId: pair.pairId })).rejects.toMatchObject({ code: "DAMAGED" });
    await expect(readExchangeFile("changes", edit({ v: 2 }), pair)).rejects.toMatchObject({ code: "NEWER_VERSION" });
    await expect(readExchangeFile("changes", "Data;Kwota", pair)).rejects.toMatchObject({ code: "NOT_EXCHANGE_FILE" });
    await expect(readExchangeFile("changes", "null", pair)).rejects.toMatchObject({ code: "NOT_EXCHANGE_FILE" });
  });
});
