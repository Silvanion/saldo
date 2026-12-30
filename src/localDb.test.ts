import { describe, it, expect, beforeEach, vi } from "vitest";
import "fake-indexeddb/auto";
import { loadState, saveState, clearState, saveKeyringLocal, loadKeyringLocal, LOCAL_STORAGE_KEY_V1, LOCAL_STORAGE_KEY_V2 } from "./services/localDb";
import type { Keyring } from "./services/cryptoV2";
import { AppState } from "./types";

// Polyfill localStorage for Node vitest environment if missing
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value.toString();
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    }
  };
})();

if (typeof globalThis.localStorage === "undefined") {
  Object.defineProperty(globalThis, "localStorage", {
    value: localStorageMock,
    writable: true
  });
}

describe("PROMPT C1 — localDb & IndexedDB storage with migration & fallback", () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearState();
  });

  it("1. loadState returns null when both IndexedDB and localStorage are empty", async () => {
    const loaded = await loadState();
    expect(loaded).toBeNull();
  });

  it("2. saveState saves to IndexedDB and dual-writes to localStorage V2", async () => {
    const state: AppState = {
      profiles: [{
        id: "p1",
        name: "Test Profile",
        kind: "personal",
        transactions: [],
        payments: [],
        goals: [],
        investments: [],
        currency: "PLN", budgets: {}
      }],
      activeProfileId: "p1",
      schemaVersion: 1,
      updatedAt: "2026-07-23T12:00:00.000Z",
      lastModifiedBy: "test",
      driveFileId: null,
      recurringRules: [],
      transactionRules: []
    };

    await saveState(state);

    const loaded = await loadState();
    expect(loaded).not.toBeNull();
    expect(loaded?.profiles[0].name).toBe("Test Profile");

    const lsV2 = localStorage.getItem(LOCAL_STORAGE_KEY_V2);
    expect(lsV2).not.toBeNull();
    expect(JSON.parse(lsV2!).activeProfileId).toBe("p1");
  });

  it("prefers a newer localStorage snapshot when IndexedDB contains an older copy", async () => {
    const olderState: AppState = {
      profiles: [{
        id: "p1",
        name: "Older",
        kind: "personal",
        transactions: [],
        payments: [],
        goals: [],
        investments: [],
        currency: "PLN",
        budgets: {},
      }],
      activeProfileId: "p1",
      updatedAt: "2026-07-01T10:00:00.000Z",
    };
    const newerState: AppState = {
      ...olderState,
      profiles: [{ ...olderState.profiles[0], name: "Newer" }],
      updatedAt: "2026-07-02T10:00:00.000Z",
    };

    await saveState(olderState);
    localStorage.setItem(LOCAL_STORAGE_KEY_V2, JSON.stringify(newerState));

    const loaded = await loadState();

    expect(loaded?.profiles[0].name).toBe("Newer");
  });

  it("uses IndexedDB when reading the localStorage backup fails", async () => {
    const state: AppState = {
      profiles: [{ id: "p1", name: "IndexedDB", kind: "personal", transactions: [], payments: [], goals: [], investments: [], currency: "PLN", budgets: {} }],
      activeProfileId: "p1",
      updatedAt: "2026-07-01T10:00:00.000Z",
    };
    await saveState(state);

    const getItemSpy = vi.spyOn(localStorage, "getItem").mockImplementation(() => {
      throw new Error("localStorage unavailable");
    });

    try {
      await expect(loadState()).resolves.toMatchObject({
        profiles: [{ name: "IndexedDB" }],
      });
    } finally {
      getItemSpy.mockRestore();
    }
  });

  it("3. loadState migrates data from localStorage V2 to IndexedDB if IDB is empty", async () => {
    const v2State: AppState = {
      profiles: [{
        id: "p-v2",
        name: "Profil V2",
        kind: "personal",
        transactions: [{ id: "tx1", name: "Kawa", amount: 15, type: "expense", category: "Jedzenie", account: "Gotówka", isoDate: "2026-07-01",
            currency: "PLN"
        }],
        payments: [],
        goals: [],
        investments: [],
        currency: "PLN", budgets: {}
      }],
      activeProfileId: "p-v2",
      schemaVersion: 1,
      updatedAt: "2026-07-23T10:00:00.000Z",
      lastModifiedBy: "v2user",
      driveFileId: null,
      recurringRules: [],
      transactionRules: []
    };

    localStorage.setItem(LOCAL_STORAGE_KEY_V2, JSON.stringify(v2State));

    const loaded = await loadState();
    expect(loaded).not.toBeNull();
    expect(loaded?.profiles[0].name).toBe("Profil V2");

    // Clear localStorage to prove IDB now holds the state
    localStorage.clear();

    const loadedFromIDB = await loadState();
    expect(loadedFromIDB).not.toBeNull();
    expect(loadedFromIDB?.profiles[0].name).toBe("Profil V2");
  });

  it("4. loadState migrates data from localStorage V1 to IDB & V2, removing V1", async () => {
    const v1State = {
      profiles: [{
        id: "p-v1",
        name: "Stary Profil V1",
        kind: "personal",
        transactions: [],
        payments: [],
        goals: [],
        investments: [],
        currency: "PLN", budgets: {}
      }],
      activeProfileId: "p-v1"
    };

    localStorage.setItem(LOCAL_STORAGE_KEY_V1, JSON.stringify(v1State));

    const loaded = await loadState();
    expect(loaded).not.toBeNull();
    expect(loaded?.profiles[0].name).toBe("Stary Profil V1");

    expect(localStorage.getItem(LOCAL_STORAGE_KEY_V1)).toBeNull();
    expect(localStorage.getItem(LOCAL_STORAGE_KEY_V2)).not.toBeNull();
  });

  it("5. clearState removes data from IndexedDB and localStorage keys", async () => {
    const state: AppState = {
      profiles: [{ id: "p1", name: "Do usunięcia", kind: "personal", transactions: [], payments: [], goals: [], investments: [], currency: "PLN", budgets: {} }],
      activeProfileId: "p1",
      schemaVersion: 1,
      updatedAt: "2026-07-23T12:00:00.000Z",
      lastModifiedBy: "user",
      driveFileId: null,
      recurringRules: [],
      transactionRules: []
    };

    await saveState(state);
    expect(await loadState()).not.toBeNull();

    await clearState();

    expect(await loadState()).toBeNull();
    expect(localStorage.getItem(LOCAL_STORAGE_KEY_V2)).toBeNull();
  });

  it("saveState writes the localStorage copy synchronously, before IndexedDB finishes (survives an immediate page close)", async () => {
    const state: AppState = {
      profiles: [],
      activeProfileId: null,
      schemaVersion: 1,
      updatedAt: "2026-12-12T19:30:00.000Z",
      lastModifiedBy: "test",
      driveFileId: null,
      recurringRules: [],
      transactionRules: []
    };

    const pending = saveState(state);
    // Nic jeszcze nie było awaitowane: kopia musi już być w localStorage.
    expect(JSON.parse(localStorage.getItem(LOCAL_STORAGE_KEY_V2)!).updatedAt).toBe("2026-12-12T19:30:00.000Z");
    await pending;
  });

  it("saveState resolves only after the IndexedDB transaction has committed", async () => {
    const state: AppState = {
      profiles: [],
      activeProfileId: "committed",
      schemaVersion: 1,
      updatedAt: "2026-12-12T19:31:00.000Z",
      lastModifiedBy: "test",
      driveFileId: null,
      recurringRules: [],
      transactionRules: []
    };

    await saveState(state);
    localStorage.clear(); // odczyt wyłącznie z IndexedDB, osobnym połączeniem
    const loaded = await loadState();
    expect(loaded?.activeProfileId).toBe("committed");
  });

  it("saveState rejects with STORAGE_FAILED when neither IndexedDB nor localStorage could store the state", async () => {
    const state: AppState = {
      profiles: [], activeProfileId: null, schemaVersion: 1, updatedAt: "2026-12-12T20:00:00.000Z",
      lastModifiedBy: "test", driveFileId: null, recurringRules: [], transactionRules: []
    };
    vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new Error("SecurityError"); });
    vi.spyOn(indexedDB, "open").mockImplementation(() => {
      const req = {} as any;
      setTimeout(() => { req.error = new Error("UnknownError"); req.onerror?.({ target: req }); }, 0);
      return req;
    });
    try {
      await expect(saveState(state)).rejects.toThrow("STORAGE_FAILED");
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("6. saveState throws QUOTA_EXCEEDED when quota exception occurs", async () => {
    const state: AppState = {
      profiles: [],
      activeProfileId: null,
      schemaVersion: 1,
      updatedAt: "2026-07-23T12:00:00.000Z",
      lastModifiedBy: "user",
      driveFileId: null,
      recurringRules: [],
      transactionRules: []
    };

    // Mock localStorage.setItem to simulate QuotaExceededError
    const originalSetItem = localStorage.setItem;
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      const err = new Error("QuotaExceededError");
      err.name = "QuotaExceededError";
      throw err;
    });

    // Mock indexedDB.open to fail with QuotaExceededError
    const originalOpen = indexedDB.open;
    vi.spyOn(indexedDB, "open").mockImplementation(() => {
      const req = {} as any;
      setTimeout(() => {
        const err = new Error("QuotaExceededError");
        err.name = "QuotaExceededError";
        req.error = err;
        if (req.onerror) req.onerror({ target: req } as any);
      }, 0);
      return req;
    });

    await expect(saveState(state)).rejects.toThrow("QUOTA_EXCEEDED");

    vi.restoreAllMocks();
    indexedDB.open = originalOpen;
    localStorage.setItem = originalSetItem;
  });

  it("saveKeyringLocal and loadKeyringLocal round-trip a keyring", async () => {
    const keyring: Keyring = {
      v: 2,
      wrapRec: { iv: "iv-rec", data: "data-rec", salt: "salt-rec" },
      wrapDev: { iv: "iv-dev", data: "data-dev", salt: "salt-dev" }
    };
    await saveKeyringLocal(keyring);
    await expect(loadKeyringLocal()).resolves.toEqual(keyring);
  });

  it("saveKeyringLocal resolves only after tx.oncomplete and rejects if tx.onabort fires after req.onsuccess", async () => {
    const keyring: Keyring = {
      v: 2,
      wrapRec: { iv: "iv-rec", data: "data-rec", salt: "salt-rec" },
      wrapDev: { iv: "iv-dev", data: "data-dev", salt: "salt-dev" }
    };

    const runWithMockTx = (finish: (tx: any) => void) => {
      const tx: any = { error: null, oncomplete: null, onabort: null, onerror: null };
      const req: any = { result: undefined, error: null, onsuccess: null, onerror: null };
      const store = { put: () => { setTimeout(() => { req.onsuccess?.(); setTimeout(() => finish(tx), 10); }, 0); return req; } };
      tx.objectStore = () => store;
      const db = { transaction: () => tx };
      vi.spyOn(indexedDB, "open").mockImplementation(() => {
        const openReq: any = { result: db, onupgradeneeded: null, onsuccess: null, onerror: null };
        setTimeout(() => openReq.onsuccess?.(), 0);
        return openReq;
      });
      return tx;
    };

    try {
      let resolved = false;
      const txOk = runWithMockTx((tx) => {
        expect(resolved).toBe(false);
        tx.oncomplete?.();
      });
      const pOk = saveKeyringLocal(keyring).then(() => { resolved = true; });
      await pOk;
      expect(resolved).toBe(true);
      expect(txOk.oncomplete).toBeTypeOf("function");

      vi.restoreAllMocks();
      runWithMockTx((tx) => {
        tx.error = new Error("abort-after-success");
        tx.onabort?.();
      });
      await expect(saveKeyringLocal(keyring)).rejects.toThrow("abort-after-success");
    } finally {
      vi.restoreAllMocks();
    }
  });
});
