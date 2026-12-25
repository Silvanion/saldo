/**
 * @vitest-environment jsdom
 */
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { plugin } = vi.hoisted(() => ({
  plugin: {
    needed: vi.fn(async () => ({ needed: true })),
    restart: vi.fn(async (_o: { json: string }) => {}),
    read: vi.fn(async (): Promise<{ json?: string }> => ({})),
    finish: vi.fn(async () => {})
  }
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => "android", isNativePlatform: () => true }, registerPlugin: () => plugin }));

import * as localDb from "./localDb";
import { restoreScrubbedStorage, scrubOldStorage } from "./storageScrub";

const keyring = { version: 2, wrapRec: { iv: "a", data: "b" } } as any;
const state = (encryptedPayload?: string) => ({
  profiles: [{ id: "p1", name: "Profil", kind: "personal", encryptedPayload, cryptoVersion: 2, transactions: [], payments: [], goals: [], investments: [], budgets: {} }],
  activeProfileId: "p1", schemaVersion: 1, updatedAt: "2026-12-01T00:00:00.000Z"
}) as any;

describe("storageScrub na Androidzie", () => {
  beforeEach(async () => { vi.clearAllMocks(); await localDb.clearState(); localStorage.clear(); });

  it("oddaje zaszyfrowane dane natywnej stronie i wczytuje je po restarcie", async () => {
    await localDb.saveKeyringLocal(keyring);
    await localDb.saveState(state("SZYFR"));
    const before = await localDb.loadState();
    expect(await scrubOldStorage(vi.fn())).toBe(true);
    const { json } = plugin.restart.mock.calls[0][0];

    await localDb.clearState();
    plugin.read.mockResolvedValueOnce({ json });
    await restoreScrubbedStorage();
    expect(await localDb.loadStateFromIDBOnly()).toEqual(before);
    expect(await localDb.loadKeyringLocal()).toEqual(keyring);
    expect(plugin.finish).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["jawny profil", state(), keyring],
    ["brak kluczy", state("SZYFR"), null]
  ])("nie kasuje niczego, gdy dane są niekompletne: %s", async (_name, data, keys) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    if (keys) await localDb.saveKeyringLocal(keys);
    await localDb.saveState(data);
    expect(await scrubOldStorage(vi.fn())).toBe(false);
    expect(plugin.restart).not.toHaveBeenCalled();
    expect(plugin.finish).not.toHaveBeenCalled();
  });

  it("bez odłożonych danych start niczego nie zmienia", async () => {
    await restoreScrubbedStorage();
    expect(plugin.finish).not.toHaveBeenCalled();
  });
});
