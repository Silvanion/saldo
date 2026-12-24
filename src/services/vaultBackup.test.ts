// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as localDb from "./localDb";
import { prepareStateForRemoteSave } from "./crypto";
import { createDeviceVault, lockVault } from "./vaultV2";
import { setVaultMode } from "./masterKey";
import { buildAutoBackupJson, openBackupWithRecoveryKey, prepareBackupRestore } from "./vaultBackup";
import { validateAndMigrateState } from "../utils/stateMigration";
import type { DeviceKeyStore } from "./deviceKey";

const fakeStore = (): DeviceKeyStore => {
  const secret = crypto.getRandomValues(new Uint8Array(32));
  return {
    kind: "electron",
    async status() { return { available: true, enrolled: true, pinSet: false, lockoutUntil: null }; },
    async enroll() { return { ok: true, secret: new Uint8Array(secret) }; },
    async unlock() { return { ok: true, secret: new Uint8Array(secret) }; },
    async remove() { /* atrapa */ }
  };
};

const plainState = (): any => ({
  schemaVersion: 1, updatedAt: "2026-12-01T00:00:00.000Z", activeProfileId: "p1",
  profiles: [{ id: "p1", name: "Test", kind: "personal", pinHash: "", currency: "PLN", budgets: {}, payments: [], goals: [], investments: [],
    transactions: [{ id: "t1", name: "TAJNE", amount: 9, type: "expense", category: "Inne", isoDate: "2026-11-01" }] }]
});

/** Skarbiec z danymi na dysku; zwraca treść kopii automatycznej i klucz odzyskiwania. */
async function vaultWithBackup() {
  const { recoveryKey } = await createDeviceVault(fakeStore());
  setVaultMode(true);
  await localDb.saveState(await prepareStateForRemoteSave(plainState()));
  return { recoveryKey, json: (await buildAutoBackupJson())! };
}

/** „Nowy komputer”: pusta baza bez keyringu i klucza sesji. */
const newComputer = async () => { await localDb.clearState(); localStorage.clear(); };

describe("kopia automatyczna ze skarbca", () => {
  beforeEach(async () => { lockVault(); setVaultMode(false); await newComputer(); });
  afterEach(() => { lockVault(); setVaultMode(false); });

  it("nie zawiera jawnych danych, klucza odzyskiwania ani slotów urządzenia i hasła", async () => {
    const { json, recoveryKey } = await vaultWithBackup();
    expect(json).not.toContain("TAJNE");
    expect(json).not.toContain(recoveryKey);
    expect(Object.keys(JSON.parse(json).vaultRecovery)).toEqual(["v", "wrapRec"]);
  });

  it("na nowej instalacji z własnym skarbcem otwiera się kluczem odzyskiwania i szyfruje nowym kluczem", async () => {
    const { json, recoveryKey } = await vaultWithBackup();
    await newComputer();
    const other = await createDeviceVault(fakeStore());
    setVaultMode(true);

    const backup = JSON.parse(json);
    expect(await prepareBackupRestore(backup)).toEqual({ kind: "needsRecoveryKey" });
    await expect(openBackupWithRecoveryKey(backup, other.recoveryKey)).rejects.toThrow("Nieprawidłowy klucz odzyskiwania");

    const restored = await openBackupWithRecoveryKey(backup, recoveryKey);
    expect(restored.profiles[0].transactions[0].name).toBe("TAJNE");
    expect(restored.profiles[0].encryptedPayload).toBeUndefined();
    expect(restored).not.toHaveProperty("vaultRecovery");

    // Kolejna kopia, już z nowego skarbca, otwiera się nowym kluczem odzyskiwania.
    await localDb.saveState(await prepareStateForRemoteSave(restored));
    const next = JSON.parse((await buildAutoBackupJson())!);
    expect((await openBackupWithRecoveryKey(next, other.recoveryKey)).profiles[0].transactions).toHaveLength(1);
  });

  it("reguły i scenariusze spłaty przechodzą przez kopię i walidację importu", async () => {
    const { recoveryKey } = await createDeviceVault(fakeStore());
    setVaultMode(true);
    const state = plainState();
    state.profiles[0].smartRules = [{ id: "r1" }];
    state.profiles[0].debtPayoffScenarios = [{ id: "s1" }];
    await localDb.saveState(await prepareStateForRemoteSave(state));
    const opened = await openBackupWithRecoveryKey(JSON.parse((await buildAutoBackupJson())!), recoveryKey);
    const imported = validateAndMigrateState(opened);
    expect(imported.profiles[0].smartRules).toEqual([{ id: "r1" }]);
    expect(imported.profiles[0].debtPayoffScenarios).toEqual([{ id: "s1" }]);
  });

  it("w tym samym skarbcu otwiera się od razu, bez klucza odzyskiwania i restartu", async () => {
    const { json } = await vaultWithBackup();
    const prepared = await prepareBackupRestore(JSON.parse(json));
    expect(prepared.kind === "ready" && prepared.state.profiles[0].transactions[0].name).toBe("TAJNE");
  });

  it("starsza kopia bez klucza jest odrzucana zamiast wczytania pustych profili", async () => {
    const { json } = await vaultWithBackup();
    const { vaultRecovery: _r, ...old } = JSON.parse(json);
    await newComputer();
    expect(await prepareBackupRestore(old)).toEqual({ kind: "unrecoverable" });
  });

  it("uszkodzony profil przerywa przywracanie całej kopii", async () => {
    const { json, recoveryKey } = await vaultWithBackup();
    const backup = JSON.parse(json);
    backup.profiles.push({ ...backup.profiles[0], id: "p2" }); // szyfrogram jest związany z identyfikatorem profilu
    await expect(openBackupWithRecoveryKey(backup, recoveryKey)).rejects.toThrow();
  });

  it("bez keyringu nie zapisuje kopii, której nikt nie otworzy", async () => {
    const { json } = await vaultWithBackup();
    await newComputer();
    await localDb.saveState(JSON.parse(json));
    await expect(buildAutoBackupJson()).rejects.toThrow("keyringu");
  });

  it("stan bez skarbca zapisuje bez zmian", async () => {
    await localDb.saveState(plainState());
    const backup = JSON.parse((await buildAutoBackupJson())!);
    expect(backup).not.toHaveProperty("vaultRecovery");
    expect((await prepareBackupRestore(backup)).kind).toBe("ready");
  });
});
