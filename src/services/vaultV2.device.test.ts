// @vitest-environment node
import "fake-indexeddb/auto";
import { describe, it, expect, beforeEach } from "vitest";
import {
  createDeviceVault, unlockVaultWithDevice, recoverVaultOnThisDevice, setVaultPasswordWithDevice, unlockVault,
  lockVault, isVaultUnlocked, encryptProfileV2, decryptProfileV2, vaultExists, DeviceVaultError
} from "./vaultV2";
import { clearState, loadKeyringLocal } from "./localDb";
import { MIN_KDF_ITERATIONS, keyringHasPassword } from "./cryptoV2";
import { createAndroidDeviceKeyStore, secretFromB64, type DeviceKeyStore, type DeviceKeyResult } from "./deviceKey";

/** Atrapa sejfu: jeden sekret „w systemie”; `wipe()` symuluje nowy komputer / reinstalację. */
function fakeStore() {
  let secret: Uint8Array | null = null;
  let pin: string | undefined;
  const copy = (s: Uint8Array) => new Uint8Array(s);
  const store: DeviceKeyStore & { wipe(): void } = {
    kind: "electron",
    async status() { return { available: true, enrolled: !!secret, pinSet: !!pin, lockoutUntil: null }; },
    async enroll(o) {
      secret = crypto.getRandomValues(new Uint8Array(32)); pin = o?.pin;
      return { ok: true, secret: copy(secret) };
    },
    async unlock(o): Promise<DeviceKeyResult> {
      if (!secret) return { ok: false, error: "NOT_ENROLLED" };
      if (pin && o?.pin !== pin) return { ok: false, error: "INVALID_PIN", lockoutUntil: null };
      return { ok: true, secret: copy(secret) };
    },
    async remove() { secret = null; },
    wipe() { secret = null; }
  };
  return store;
}

const profile = (): any => ({
  id: "p1", name: "Rodzina", kind: "personal",
  transactions: [{ id: "t1", name: "TAJNE", amount: 5 }], payments: [], goals: [], investments: [], budgets: {},
  recurringRules: [], transactionRules: [], settlements: [], accounts: [], smartRules: [], debts: [], debtPayoffScenarios: []
});

describe("skarbiec v2 z sejfem systemu (bez hasła)", () => {
  beforeEach(async () => { lockVault(); await clearState(); });

  it("tworzy skarbiec, szyfruje profil i odblokowuje go po ponownym uruchomieniu sejfem", async () => {
    const store = fakeStore();
    const { recoveryKey } = await createDeviceVault(store);
    expect(recoveryKey).toMatch(/^([0-9A-Z]{4}-){6}[0-9A-Z]{2}$/);
    expect(keyringHasPassword((await loadKeyringLocal())!)).toBe(false);
    const sealed = await encryptProfileV2(profile());
    expect(JSON.stringify(sealed)).not.toContain("TAJNE");
    lockVault();
    expect(isVaultUnlocked()).toBe(false);
    await unlockVaultWithDevice(store);
    expect((await decryptProfileV2(sealed)).transactions[0].name).toBe("TAJNE");
  });

  it("nie nadpisuje istniejącego skarbca", async () => {
    const store = fakeStore();
    await createDeviceVault(store);
    await expect(createDeviceVault(store)).rejects.toThrow("już istnieje");
  });

  it("PIN z sejfu: zły PIN nie odblokowuje", async () => {
    const store = fakeStore();
    await createDeviceVault(store, { pin: "4821" });
    lockVault();
    await expect(unlockVaultWithDevice(store, { pin: "0000" })).rejects.toBeInstanceOf(DeviceVaultError);
    expect(isVaultUnlocked()).toBe(false);
    await unlockVaultWithDevice(store, { pin: "4821" });
    expect(isVaultUnlocked()).toBe(true);
  });

  it("nowy komputer: bez sekretu dane są nieczytelne, klucz odzyskiwania je przywraca i wiąże nowy sejf", async () => {
    const store = fakeStore();
    const { recoveryKey } = await createDeviceVault(store);
    const sealed = await encryptProfileV2(profile());
    lockVault();
    store.wipe();
    await expect(unlockVaultWithDevice(store)).rejects.toMatchObject({ code: "NOT_ENROLLED" });
    await recoverVaultOnThisDevice(store, { recoveryKey });
    expect((await decryptProfileV2(sealed)).transactions[0].name).toBe("TAJNE");
    lockVault();
    await unlockVaultWithDevice(store); // nowy sejf działa przy kolejnym uruchomieniu
    expect(isVaultUnlocked()).toBe(true);
  });

  it("zły klucz odzyskiwania nie kasuje działającego sekretu urządzenia", async () => {
    const store = fakeStore();
    await createDeviceVault(store);
    lockVault();
    await expect(recoverVaultOnThisDevice(store, { recoveryKey: "0000-0000-0000-0000-0000-0000-00" }))
      .rejects.toMatchObject({ code: "INVALID_RECOVERY_KEY" });
    await unlockVaultWithDevice(store);
    expect(isVaultUnlocked()).toBe(true);
  });

  it("opcjonalne hasło dodane z sejfu pozwala odblokować bez sejfu", async () => {
    const store = fakeStore();
    await createDeviceVault(store);
    await setVaultPasswordWithDevice(store, "correct horse battery", { iterations: MIN_KDF_ITERATIONS });
    lockVault();
    await unlockVault("correct horse battery");
    expect(isVaultUnlocked()).toBe(true);
  });

  it("bez skarbca odblokowanie sejfem zgłasza brak skarbca", async () => {
    expect(await vaultExists()).toBe(false);
    await expect(unlockVaultWithDevice(fakeStore())).rejects.toThrow("Nie utworzono");
  });
});

describe("adapter Androida (Keystore przez native-biometric)", () => {
  const fakeNative = () => {
    const db = new Map<string, string>();
    return {
      db,
      api: {
        async setCredentials(o: { server: string; password: string }) { db.set(o.server, o.password); },
        async getCredentials(o: { server: string }) {
          const p = db.get(o.server);
          if (!p) throw new Error("No credentials found");
          return { username: "x", password: p };
        },
        async deleteCredentials(o: { server: string }) { db.delete(o.server); }
      }
    };
  };

  it("enroll/unlock/remove i brak wpisu po przywróceniu kopii", async () => {
    const native = fakeNative();
    const store = createAndroidDeviceKeyStore(async () => native.api as any);
    expect((await store.status()).enrolled).toBe(false);
    const e = await store.enroll();
    expect(e.ok).toBe(true);
    expect(Array.from((await store.unlock()).secret!)).toEqual(Array.from(e.secret!));
    native.db.clear(); // klucz Keystore nie przechodzi przez Auto Backup
    expect(await store.unlock()).toMatchObject({ ok: false, error: "NOT_ENROLLED" });
  });

  it("PIN aplikacji nie jest obsługiwany na Androidzie (bramką jest blokada ekranu)", async () => {
    const store = createAndroidDeviceKeyStore(async () => fakeNative().api as any);
    expect(await store.enroll({ pin: "1234" })).toMatchObject({ ok: false, error: "INVALID_PIN_FORMAT" });
  });

  it("secretFromB64 odrzuca złą długość i śmieci", () => {
    expect(secretFromB64(btoa("x".repeat(16)))).toBeNull();
    expect(secretFromB64("%%%")).toBeNull();
    expect(secretFromB64(btoa("x".repeat(32)))).toHaveLength(32);
  });
});
