/**
 * @vitest-environment jsdom
 */
import "fake-indexeddb/auto";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as localDb from "./localDb";
import { restoreScrubbedStorage, scrubOldStorage } from "./storageScrub";

const keyring = { version: 2, wrapRec: { iv: "a", data: "b" } } as any;
const stateAt = (updatedAt: string) => ({
  profiles: [{ id: "p1", name: "Profil", kind: "personal", encryptedPayload: "ZASZYFROWANE " + updatedAt, cryptoVersion: 2, transactions: [], payments: [], goals: [], investments: [], budgets: {} }],
  activeProfileId: "p1", schemaVersion: 1, updatedAt
}) as any;
const OLD = "2026-12-01T00:00:00.000Z";
const NEW = "2026-12-02T00:00:00.000Z";

let api: Record<string, ReturnType<typeof vi.fn>>;

describe("storageScrub (renderer)", () => {
  beforeEach(async () => {
    await localDb.clearState();
    localStorage.clear();
    api = {
      storageScrubNeeded: vi.fn(async () => true),
      storageScrubRestart: vi.fn(async () => ({ ok: true })),
      storageScrubRead: vi.fn(async () => null),
      storageScrubFinish: vi.fn(async () => undefined)
    };
    (window as any).electronAPI = api;
  });
  afterEach(() => { vi.restoreAllMocks(); delete (window as any).electronAPI; });

  it("poza aplikacją desktopową i po wykonanym czyszczeniu nie robi nic", async () => {
    const onStart = vi.fn();
    api.storageScrubNeeded.mockResolvedValue(false);
    expect(await scrubOldStorage(onStart)).toBe(false);
    delete (window as any).electronAPI;
    expect(await scrubOldStorage(onStart)).toBe(false);
    await restoreScrubbedStorage();
    expect(onStart).not.toHaveBeenCalled();
  });

  it("nowa instalacja bez danych: od razu oznacza koniec, bez restartu", async () => {
    expect(await scrubOldStorage(vi.fn())).toBe(false);
    expect(api.storageScrubFinish).toHaveBeenCalledTimes(1);
    expect(api.storageScrubRestart).not.toHaveBeenCalled();
  });

  it("oddaje stan, klucze i ustawienia, a po wyczyszczeniu bazy wczytuje je z powrotem", async () => {
    await localDb.saveKeyringLocal(keyring);
    await localDb.saveState(stateAt(OLD));
    localStorage.setItem("motyw", "dark");
    const before = await localDb.loadState();
    expect(await scrubOldStorage(vi.fn())).toBe(true);
    const json = api.storageScrubRestart.mock.calls[0][0] as string;
    expect(JSON.parse(json).localStorage).toEqual({ motyw: "dark" });

    await localDb.clearState();
    localStorage.clear();
    api.storageScrubRead.mockResolvedValue(json);
    await restoreScrubbedStorage();
    expect(await localDb.loadStateFromIDBOnly()).toEqual(before);
    expect(await localDb.loadKeyringLocal()).toEqual(keyring);
    expect(localStorage.getItem("motyw")).toBe("dark");
    expect(api.storageScrubFinish).toHaveBeenCalledTimes(1);
  });

  it("odmowa procesu głównego nie blokuje pracy", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await localDb.saveKeyringLocal(keyring);
    await localDb.saveState(stateAt(OLD));
    api.storageScrubRestart.mockResolvedValue({ ok: false, error: "brak miejsca" });
    expect(await scrubOldStorage(vi.fn())).toBe(false);
    expect(api.storageScrubFinish).not.toHaveBeenCalled();
  });

  it("nowszego stanu nie cofa do odłożonej kopii", async () => {
    await localDb.saveKeyringLocal(keyring);
    await localDb.saveState(stateAt(NEW));
    api.storageScrubRead.mockResolvedValue(JSON.stringify({ state: stateAt(OLD), keyring, localStorage: {} }));
    await restoreScrubbedStorage();
    expect((await localDb.loadStateFromIDBOnly())!.updatedAt).toBe(NEW);
    expect(api.storageScrubFinish).toHaveBeenCalledTimes(1);
  });

  it("nieudane wczytanie zgłasza błąd i zostawia odłożone dane", async () => {
    api.storageScrubRead.mockResolvedValue(JSON.stringify({ state: stateAt(OLD), keyring, localStorage: {} }));
    vi.spyOn(localDb, "loadStateFromIDBOnly").mockResolvedValue(null);
    await expect(restoreScrubbedStorage()).rejects.toThrow("Dane są bezpieczne");
    expect(api.storageScrubFinish).not.toHaveBeenCalled();
  });
});
