// @vitest-environment jsdom
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
import "fake-indexeddb/auto";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { useBudgetState } from "./useBudgetState";
import * as localDb from "../services/localDb";
import { createDeviceVault, lockVault, unlockVaultWithDevice } from "../services/vaultV2";
import { setVaultMode } from "../services/masterKey";
import { prepareStateForRemoteSave } from "../services/crypto";
import type { DeviceKeyStore } from "../services/deviceKey";

vi.mock("firebase/firestore", async (importOriginal) => {
  const actual = await importOriginal<any>();
  return { ...actual, doc: vi.fn(), getDoc: vi.fn(), setDoc: vi.fn(), onSnapshot: vi.fn(() => vi.fn()) };
});
vi.mock("../firebase", () => ({ isFirebaseConfigured: false, db: null, auth: null }));

const SECRET = "TAJNY-ZAKUP-SKARBIEC";

function fakeStore(): DeviceKeyStore {
  let secret: Uint8Array | null = null;
  return {
    kind: "electron",
    async status() { return { available: true, enrolled: !!secret, pinSet: false, lockoutUntil: null }; },
    async enroll() { secret = crypto.getRandomValues(new Uint8Array(32)); return { ok: true, secret: new Uint8Array(secret) }; },
    async unlock() { return secret ? { ok: true, secret: new Uint8Array(secret) } : { ok: false, error: "NOT_ENROLLED" }; },
    async remove() { secret = null; }
  };
}

const makeState = (name: string): any => ({
  schemaVersion: 1, updatedAt: "2026-12-01T00:00:00.000Z", activeProfileId: "p1",
  profiles: [{
    id: "p1", name: "Test", kind: "personal", pinHash: "",
    transactions: [{ id: "t1", name, amount: 999, type: "expense", category: "Inne", isoDate: "2026-11-01", account: "Gotówka", currency: "PLN" }],
    payments: [], goals: [], investments: [], budgets: {}, recurringRules: [], transactionRules: [],
    settlements: [], accounts: [], smartRules: [], debts: [], debtPayoffScenarios: []
  }]
});

function mount() {
  const result: { current: ReturnType<typeof useBudgetState> | null } = { current: null };
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  function T() { result.current = useBudgetState(null); return null; }
  act(() => { root.render(createElement(T)); });
  return { result: result as { current: ReturnType<typeof useBudgetState> }, unmount: () => act(() => root.unmount()) };
}

const diskDump = async () => (localStorage.getItem(localDb.LOCAL_STORAGE_KEY_V2) || "") + JSON.stringify(await localDb.loadStateFromIDBOnly());

describe("useBudgetState w trybie skarbca urządzenia", () => {
  beforeEach(async () => { localStorage.clear(); lockVault(); setVaultMode(false); await localDb.clearState(); });
  afterEach(() => { setVaultMode(false); lockVault(); });

  it("wczytuje i odszyfrowuje dane, a każdy zapis trafia na dysk zaszyfrowany", async () => {
    const store = fakeStore();
    await createDeviceVault(store);
    setVaultMode(true);
    await localDb.saveState(await prepareStateForRemoteSave(makeState(SECRET)));
    expect(await diskDump()).not.toContain(SECRET);
    lockVault();
    await unlockVaultWithDevice(store);

    const { result, unmount } = mount();
    await vi.waitFor(() => expect(result.current.state.profiles[0]?.transactions[0]?.name).toBe(SECRET));
    expect(result.current.state.profiles[0].encryptedPayload).toBeUndefined();

    const next = structuredClone(result.current.state);
    next.profiles[0].transactions.push({ ...next.profiles[0].transactions[0], id: "t2", name: "NOWY-SEKRET" });
    await act(async () => { await result.current.saveState(next); });
    const dump = await diskDump();
    expect(dump).not.toContain(SECRET);
    expect(dump).not.toContain("NOWY-SEKRET");
    expect(result.current.state.profiles[0].transactions).toHaveLength(2);
    unmount();

    // „Restart”: nowy hook widzi obie transakcje po odszyfrowaniu.
    const again = mount();
    await vi.waitFor(() => expect(again.result.current.state.profiles[0]?.transactions).toHaveLength(2));
    again.unmount();
  });
});
