// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";

const require = createRequire(import.meta.url);
const { createDeviceKeyStore, lockoutMsFor, FREE_ATTEMPTS } = require("../electron/deviceKeyStore.cjs");

// Atrapa safeStorage: odwracalne „szyfrowanie” z prefiksem, żeby sprawdzić, że na dysk nie trafia jawny tekst.
const fakeSafeStorage = (opts: { available?: boolean; backend?: string } = {}) => ({
  isEncryptionAvailable: () => opts.available ?? true,
  getSelectedStorageBackend: () => opts.backend ?? "gnome_libsecret",
  encryptString: (s: string) => Buffer.concat([Buffer.from("ENC:"), Buffer.from(s, "utf8").map((b) => b ^ 0x5a)]),
  decryptString: (buf: Buffer) => {
    if (buf.subarray(0, 4).toString() !== "ENC:") throw new Error("decrypt failed");
    return Buffer.from(buf.subarray(4).map((b) => b ^ 0x5a)).toString("utf8");
  }
});

let dir: string;
let clock = 1_000_000;
const make = (o: { available?: boolean; backend?: string; platform?: string } = {}) =>
  createDeviceKeyStore({ safeStorage: fakeSafeStorage(o), fs, path, dir, platform: o.platform ?? "linux", now: () => clock });

describe("deviceKeyStore (sekret urządzenia, proces główny Electrona)", () => {
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "saldo-dk-")); clock = 1_000_000; });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("Linux z backendem basic_text jest traktowany jako niedostępny", () => {
    const store = make({ backend: "basic_text" });
    expect(store.status()).toMatchObject({ available: false, reason: "WEAK_BACKEND" });
    expect(store.enroll()).toMatchObject({ ok: false, error: "WEAK_BACKEND" });
    expect(make({ backend: "unknown" }).status().available).toBe(false);
  });

  it("brak szyfrowania systemowego = niedostępny", () => {
    expect(make({ available: false, platform: "win32" }).status()).toMatchObject({ available: false, reason: "ENCRYPTION_UNAVAILABLE" });
  });

  it("enroll bez PIN-u: sekret 32 B, na dysku tylko szyfrogram, unlock zwraca ten sam sekret", () => {
    const store = make();
    const { ok, secret } = store.enroll();
    expect(ok).toBe(true);
    expect(Buffer.from(secret, "base64")).toHaveLength(32);
    expect(fs.readFileSync(store.filePath).toString("latin1")).not.toContain(secret);
    if (process.platform !== "win32") expect(fs.statSync(store.filePath).mode & 0o777).toBe(0o600);
    expect(store.unlock()).toEqual({ ok: true, secret });
    expect(store.status()).toMatchObject({ available: true, enrolled: true, pinSet: false });
  });

  it("PIN: dobry wydaje sekret, zły nie; PIN nie leży jawnie", () => {
    const store = make();
    const { secret } = store.enroll({ pin: "482193" });
    expect(store.unlock({ pin: "000000" })).toMatchObject({ ok: false, error: "INVALID_PIN", failed: 1 });
    expect(store.unlock({})).toMatchObject({ ok: false, error: "INVALID_PIN" });
    expect(store.unlock({ pin: "482193" })).toEqual({ ok: true, secret });
    const plain = fakeSafeStorage().decryptString(fs.readFileSync(store.filePath));
    expect(plain).not.toContain("482193");
  });

  it("limit prób: po 5 błędach blokada rośnie i obowiązuje także dla dobrego PIN-u; licznik przetrwa restart", () => {
    let store = make();
    store.enroll({ pin: "482193" });
    for (let i = 1; i < FREE_ATTEMPTS; i++) expect(store.unlock({ pin: "111111" }).lockoutUntil).toBeNull();
    const fifth = store.unlock({ pin: "111111" });
    expect(fifth.lockoutUntil).toBe(clock + lockoutMsFor(FREE_ATTEMPTS));
    store = make(); // „restart aplikacji”
    expect(store.unlock({ pin: "482193" })).toMatchObject({ ok: false, error: "LOCKED" });
    clock = fifth.lockoutUntil + 1;
    expect(store.unlock({ pin: "111111" }).lockoutUntil).toBe(clock + lockoutMsFor(FREE_ATTEMPTS + 1));
    clock += lockoutMsFor(FREE_ATTEMPTS + 1) + 1;
    expect(store.unlock({ pin: "482193" }).ok).toBe(true);
    expect(store.status().lockoutUntil).toBeNull();
    expect(store.unlock({ pin: "111111" }).lockoutUntil).toBeNull(); // po sukcesie licznik od zera
  });

  it("blokada rośnie wykładniczo do 1 h", () => {
    expect(lockoutMsFor(FREE_ATTEMPTS - 1)).toBe(0);
    expect(lockoutMsFor(FREE_ATTEMPTS + 1)).toBe(2 * lockoutMsFor(FREE_ATTEMPTS));
    expect(lockoutMsFor(100)).toBe(60 * 60 * 1000);
  });

  it("nieprawidłowy format PIN-u przy enroll jest odrzucany", () => {
    expect(make().enroll({ pin: "12a4" })).toMatchObject({ ok: false, error: "INVALID_PIN_FORMAT" });
    expect(make().enroll({ pin: "123" })).toMatchObject({ ok: false, error: "INVALID_PIN_FORMAT" });
    // Nowy PIN ma co najmniej 6 cyfr (polityka z 13.12.2026).
    expect(make().enroll({ pin: "4821" })).toMatchObject({ ok: false, error: "INVALID_PIN_FORMAT" });
    expect(make().enroll({ pin: "48219" })).toMatchObject({ ok: false, error: "INVALID_PIN_FORMAT" });
    expect(make().enroll({ pin: "1234567890123" })).toMatchObject({ ok: false, error: "INVALID_PIN_FORMAT" });
    expect(make().enroll({ pin: "482193" }).ok).toBe(true);
  });

  it("plik z innej maszyny (nie do odszyfrowania) = brak sekretu, nie wyjątek", () => {
    const store = make();
    fs.writeFileSync(store.filePath, Buffer.from("obce dane"));
    expect(store.status()).toMatchObject({ enrolled: false, unreadable: true });
    expect(store.unlock()).toMatchObject({ ok: false, error: "UNREADABLE" });
  });

  it("remove kasuje sekret", () => {
    const store = make();
    store.enroll();
    expect(store.remove()).toEqual({ ok: true });
    expect(store.unlock()).toMatchObject({ ok: false, error: "NOT_ENROLLED" });
  });

  it("setPin: ustawia, zmienia i zdejmuje PIN bez zmiany sekretu", () => {
    const store = make();
    const { secret } = store.enroll();
    expect(store.setPin({ newPin: "482193" })).toEqual({ ok: true });
    expect(store.unlock().ok).toBe(false);
    expect(store.unlock({ pin: "482193" })).toEqual({ ok: true, secret });
    expect(store.setPin({ pin: "482193", newPin: "771204" })).toEqual({ ok: true });
    expect(store.unlock({ pin: "482193" }).ok).toBe(false);
    expect(store.setPin({ pin: "771204", newPin: null })).toEqual({ ok: true });
    expect(store.unlock()).toEqual({ ok: true, secret });
  });

  it("setPin nie obchodzi limitu prób i nie przyjmuje złego formatu", () => {
    const store = make();
    store.enroll({ pin: "482193" });
    expect(store.setPin({ pin: "482193", newPin: "1234" })).toMatchObject({ ok: false, error: "INVALID_PIN_FORMAT" });
    expect(store.setPin({ pin: "482193" })).toMatchObject({ ok: false, error: "INVALID_PIN_FORMAT" });
    for (let i = 0; i < FREE_ATTEMPTS; i++) store.setPin({ pin: "000000", newPin: null });
    expect(store.setPin({ pin: "482193", newPin: null })).toMatchObject({ ok: false, error: "LOCKED" });
    expect(store.status().pinSet).toBe(true);
  });
});
