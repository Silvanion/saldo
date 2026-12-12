// @vitest-environment node
import "fake-indexeddb/auto";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as localDb from "./localDb";
import { clearState } from "./localDb";
import { createDeviceVault, lockVault, openVaultState, unlockVaultWithDevice } from "./vaultV2";
import { setVaultMode } from "./masterKey";
import { migrateLocalStateToVault, convertUnlockedPinProfile } from "./deviceVaultMigration";
import { prepareStateForRemoteSave, prepareStateForLocalSaveWhileLocked, encryptProfile, deriveKeyFromPin, activeKeys } from "./crypto";
import type { DeviceKeyStore } from "./deviceKey";
import type { AppState, Profile } from "../types";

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

const profile = (id: string, name: string, extra: Partial<Profile> = {}): Profile => ({
  id, name, kind: "personal",
  transactions: [{ id: `t-${id}`, name: `TAJNE-${id}`, amount: 12.5, type: "expense", category: "Inne", isoDate: "2026-12-01" }],
  payments: [{ id: `pay-${id}`, name: "Czynsz" }], goals: [], investments: [], budgets: { Jedzenie: 300 },
  recurringRules: [], transactionRules: [], settlements: [], accounts: [], smartRules: [], debts: [], debtPayoffScenarios: [],
  ...extra
} as unknown as Profile);

const baseState = (profiles: Profile[]): AppState => ({
  profiles, activeProfileId: profiles[0]?.id ?? null, schemaVersion: 1, updatedAt: "2026-12-01T00:00:00.000Z",
  lastModifiedBy: "test", driveFileId: null, recurringRules: [], transactionRules: []
} as unknown as AppState);

describe("migracja do skarbca urządzenia", () => {
  let store: DeviceKeyStore;
  let backups: string[];
  const writeBackup = async (json: string) => { backups.push(json); return { ok: true }; };

  beforeEach(async () => {
    lockVault(); setVaultMode(false); await clearState();
    store = fakeStore(); backups = [];
    for (const k of Object.keys(activeKeys)) delete activeKeys[k];
  });
  afterEach(() => { setVaultMode(false); lockVault(); });

  async function seedWithPinProfile() {
    const pinKey = await deriveKeyFromPin("4821", "sol-pin");
    const pinProfile = await encryptProfile(profile("p3", "Z PIN-em", { pinHash: "hash", salt: "sol-pin" }), pinKey);
    const state = baseState([profile("p1", "Rodzina"), profile("p2", "Firma"), pinProfile]);
    await localDb.saveState(state);
    return { state, pinKey };
  }

  it("kopia przed zmianą, potem na dysku zero jawnych danych, a odczyt daje to samo", async () => {
    const { state } = await seedWithPinProfile();
    await createDeviceVault(store); setVaultMode(true);
    const result = await migrateLocalStateToVault(writeBackup);
    expect(result).toEqual({ migrated: 2, pendingPin: 1 });

    expect(backups).toHaveLength(1);
    expect(JSON.parse(backups[0]).profiles.map((p: Profile) => p.name)).toEqual(["Rodzina", "Firma", "Z PIN-em"]);
    expect(backups[0]).toContain("TAJNE-p1"); // kopia jest w dotychczasowej postaci

    const raw = await localDb.loadState();
    expect(JSON.stringify(raw)).not.toContain("TAJNE-");
    expect(raw!.profiles.find((p) => p.id === "p3")!.encryptedPayload).toBe(state.profiles[2].encryptedPayload); // v1 nietknięty

    lockVault();
    await unlockVaultWithDevice(store);
    const { state: opened, failed } = await openVaultState(raw!);
    expect(failed).toEqual([]);
    expect(opened.profiles[0].transactions[0]).toMatchObject(state.profiles[0].transactions[0]);
    expect(opened.profiles[1].budgets).toEqual(state.profiles[1].budgets);
    expect(opened.profiles[0].encryptedPayload).toBeUndefined();
  });

  it("nieudana kopia przerywa migrację bez żadnej zmiany na dysku", async () => {
    await seedWithPinProfile();
    const before = JSON.stringify(await localDb.loadState());
    await createDeviceVault(store); setVaultMode(true);
    await expect(migrateLocalStateToVault(async () => ({ ok: false, error: "dysk pełny" }))).rejects.toThrow("dysk pełny");
    expect(JSON.stringify(await localDb.loadState())).toBe(before);
  });

  it("przerwany zapis (awaria w trakcie) zostawia oryginał nienaruszony", async () => {
    await seedWithPinProfile();
    const before = JSON.stringify(await localDb.loadState());
    await createDeviceVault(store); setVaultMode(true);
    const spy = vi.spyOn(localDb, "saveState").mockRejectedValueOnce(new Error("STORAGE_FAILED"));
    await expect(migrateLocalStateToVault(writeBackup)).rejects.toThrow("STORAGE_FAILED");
    spy.mockRestore();
    expect(JSON.stringify(await localDb.loadState())).toBe(before);
  });

  it("wymaga odblokowanego skarbca w trybie skarbca", async () => {
    await expect(migrateLocalStateToVault(writeBackup)).rejects.toThrow("odblokowany");
  });

  it("brak danych lub tylko profile z PIN-em: nic do zrobienia, bez kopii", async () => {
    await createDeviceVault(store); setVaultMode(true);
    expect(await migrateLocalStateToVault(writeBackup)).toEqual({ migrated: 0, pendingPin: 0 });
    expect(backups).toEqual([]);
  });

  it("migracja jest idempotentna: drugi przebieg nic nie zmienia", async () => {
    await seedWithPinProfile();
    await createDeviceVault(store); setVaultMode(true);
    await migrateLocalStateToVault(writeBackup);
    const after = JSON.stringify(await localDb.loadState());
    expect(await migrateLocalStateToVault(writeBackup)).toEqual({ migrated: 0, pendingPin: 1 });
    expect(JSON.stringify(await localDb.loadState())).toBe(after);
  });
});

describe("zapis w trybie skarbca (crypto.ts)", () => {
  beforeEach(async () => { lockVault(); setVaultMode(false); await clearState(); });
  afterEach(() => { setVaultMode(false); lockVault(); });

  it("poza trybem skarbca profil bez PIN-u zapisuje się jak dotąd (jawnie)", async () => {
    const out = await prepareStateForRemoteSave(baseState([profile("p1", "A")]));
    expect(JSON.stringify(out)).toContain("TAJNE-p1");
  });

  it("w trybie skarbca nowe profile bez PIN-u są szyfrowane; nieotwarta koperta zostaje nietknięta", async () => {
    await createDeviceVault(fakeStore()); setVaultMode(true);
    const sealed = await prepareStateForRemoteSave(baseState([profile("p1", "A", { pinHash: "" })]));
    expect(JSON.stringify(sealed)).not.toContain("TAJNE-p1");
    expect(sealed.profiles[0].cryptoVersion).toBe(2);
    // Koperta, której nie otwarto (np. błąd odszyfrowania), nie może zostać nadpisana pustymi danymi.
    const again = await prepareStateForRemoteSave(sealed);
    expect(again.profiles[0].encryptedPayload).toBe(sealed.profiles[0].encryptedPayload);
  });

  it("ścieżka zapisu przy zablokowanym profilu PIN też szyfruje profile bez PIN-u", async () => {
    await createDeviceVault(fakeStore()); setVaultMode(true);
    const { state } = await prepareStateForLocalSaveWhileLocked(baseState([profile("p1", "A")]), null);
    expect(JSON.stringify(state)).not.toContain("TAJNE-p1");
  });

  it("zablokowany skarbiec w trybie skarbca: zapis się nie odbywa (wyjątek zamiast jawnego tekstu)", async () => {
    await createDeviceVault(fakeStore()); setVaultMode(true); lockVault();
    await expect(prepareStateForRemoteSave(baseState([profile("p1", "A")]))).rejects.toThrow();
  });

  it("odblokowany profil z PIN-em w trybie skarbca traci PIN v1 i zapisze się jako v2", async () => {
    setVaultMode(true);
    const converted = convertUnlockedPinProfile(profile("p3", "Z PIN-em", { pinHash: "h", salt: "s", encryptedPayload: "{}" }));
    expect(converted.pinHash).toBe("");
    expect(converted.salt).toBeUndefined();
    expect(converted.encryptedPayload).toBeUndefined();
    expect(converted.cryptoVersion).toBe(2);
    expect(converted.transactions).toHaveLength(1);
    setVaultMode(false);
    expect(convertUnlockedPinProfile(profile("p3", "x", { pinHash: "h" })).pinHash).toBe("h");
  });

  it("reset danych urządzenia wyłącza tryb skarbca i usuwa klucz sesji razem z keyringiem", async () => {
    await createDeviceVault(fakeStore()); setVaultMode(true);
    await clearState();
    const { isVaultMode, hasMasterKey } = await import("./masterKey");
    expect(isVaultMode()).toBe(false);
    expect(hasMasterKey()).toBe(false);
    expect(await localDb.loadKeyringLocal()).toBeNull();
  });
});
