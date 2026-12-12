// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  createDeviceKeyring, createKeyring, unlockWithDeviceSecret, unlockWithRecoveryKey, unlockWithPassword, enrollDevice,
  changePassword, removePassword, generateDeviceSecret, encryptPayload, decryptPayload, keyringHasPassword,
  keyringHasDeviceSlot, MIN_KDF_ITERATIONS, type Keyring
} from "./cryptoV2";

const FAST = { iterations: MIN_KDF_ITERATIONS };
const PASSWORD = "correct horse battery";
const DATA = { transactions: [{ id: "t1", name: "TAJNE" }] };

const roundTrip = async (enc: CryptoKey, dec: CryptoKey) =>
  decryptPayload(dec, "p1", await encryptPayload(enc, "p1", DATA));

describe("cryptoV2: slot urządzenia (sejf systemu)", () => {
  it("skarbiec bez hasła: sekret urządzenia i klucz odzyskiwania dają ten sam DEK", async () => {
    const secret = generateDeviceSecret();
    const { keyring, dek, recoveryKey } = await createDeviceKeyring(secret);
    expect(keyringHasPassword(keyring)).toBe(false);
    expect(keyringHasDeviceSlot(keyring)).toBe(true);
    expect(await roundTrip(dek, await unlockWithDeviceSecret(keyring, secret))).toEqual(DATA);
    expect(await roundTrip(dek, await unlockWithRecoveryKey(keyring, recoveryKey))).toEqual(DATA);
  });

  it("keyring nie zawiera sekretu urządzenia ani klucza odzyskiwania", async () => {
    const secret = generateDeviceSecret();
    const { keyring, recoveryKey } = await createDeviceKeyring(secret);
    const json = JSON.stringify(keyring);
    expect(json).not.toContain(Buffer.from(secret).toString("base64"));
    expect(json).not.toContain(recoveryKey);
  });

  it("DEK sesji jest nieeksportowalny", async () => {
    const { dek } = await createDeviceKeyring(generateDeviceSecret());
    expect(dek.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", dek)).rejects.toThrow();
  });

  it("obcy sekret urządzenia jest odrzucany", async () => {
    const { keyring } = await createDeviceKeyring(generateDeviceSecret());
    await expect(unlockWithDeviceSecret(keyring, generateDeviceSecret())).rejects.toMatchObject({ code: "INVALID_DEVICE_KEY" });
    await expect(unlockWithDeviceSecret(keyring, new Uint8Array(16))).rejects.toMatchObject({ code: "INVALID_DEVICE_KEY" });
  });

  it("brak hasła: unlockWithPassword zgłasza NO_PASSWORD", async () => {
    const { keyring } = await createDeviceKeyring(generateDeviceSecret());
    await expect(unlockWithPassword(keyring, PASSWORD)).rejects.toMatchObject({ code: "NO_PASSWORD" });
  });

  it("nowe urządzenie: klucz odzyskiwania wiąże skarbiec z nowym sekretem, stary przestaje działać", async () => {
    const oldSecret = generateDeviceSecret();
    const { keyring, dek, recoveryKey } = await createDeviceKeyring(oldSecret);
    const newSecret = generateDeviceSecret();
    const { keyring: next, dek: dek2 } = await enrollDevice(keyring, { recoveryKey }, newSecret);
    expect(await roundTrip(dek, dek2)).toEqual(DATA);
    expect(await roundTrip(dek, await unlockWithDeviceSecret(next, newSecret))).toEqual(DATA);
    await expect(unlockWithDeviceSecret(next, oldSecret)).rejects.toMatchObject({ code: "INVALID_DEVICE_KEY" });
    expect(next.wrapRec).toEqual(keyring.wrapRec); // klucz odzyskiwania bez zmian
  });

  it("zły klucz odzyskiwania nie wiąże nowego urządzenia", async () => {
    const { keyring } = await createDeviceKeyring(generateDeviceSecret());
    await expect(enrollDevice(keyring, { recoveryKey: "0000-0000-0000-0000-0000-0000-00" }, generateDeviceSecret()))
      .rejects.toMatchObject({ code: "INVALID_RECOVERY_KEY" });
  });

  it("opcjonalne hasło: dodane sejfem urządzenia, potem usunięte; sloty zostają", async () => {
    const secret = generateDeviceSecret();
    const { keyring, dek } = await createDeviceKeyring(secret);
    const { keyring: withPw } = await changePassword(keyring, { deviceSecret: secret }, PASSWORD, FAST);
    expect(keyringHasPassword(withPw)).toBe(true);
    expect(await roundTrip(dek, await unlockWithPassword(withPw, PASSWORD))).toEqual(DATA);
    expect(await roundTrip(dek, await unlockWithDeviceSecret(withPw, secret))).toEqual(DATA);
    const without = removePassword(withPw);
    expect(keyringHasPassword(without)).toBe(false);
    expect(await roundTrip(dek, await unlockWithDeviceSecret(without, secret))).toEqual(DATA);
  });

  it("nie da się usunąć hasła ze skarbca bez slotu urządzenia", async () => {
    const { keyring } = await createKeyring(PASSWORD, FAST);
    expect(() => removePassword(keyring)).toThrow(expect.objectContaining({ code: "NO_DEVICE_SLOT" }));
  });

  it("skarbiec z hasłem (format z fazy 2b) da się powiązać z urządzeniem", async () => {
    const { keyring, dek } = await createKeyring(PASSWORD, FAST);
    const secret = generateDeviceSecret();
    const { keyring: next } = await enrollDevice(keyring, { password: PASSWORD }, secret);
    expect(await roundTrip(dek, await unlockWithDeviceSecret(next, secret))).toEqual(DATA);
    expect(await roundTrip(dek, await unlockWithPassword(next, PASSWORD))).toEqual(DATA);
  });

  it("keyring bez hasła i bez slotu urządzenia jest odrzucany jako uszkodzony", async () => {
    const { keyring } = await createDeviceKeyring(generateDeviceSecret());
    const broken = { ...keyring, wrapDev: undefined } as Keyring;
    await expect(unlockWithRecoveryKey(broken, "0000-0000-0000-0000-0000-0000-00")).rejects.toMatchObject({ code: "INVALID_KEYRING" });
  });
});
