// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createRequire } from "module";
import fs from "fs";
import os from "os";
import path from "path";

const require = createRequire(import.meta.url);
const scrub = require("../electron/storageScrub.cjs");

const PORT = 47819;
const transfer = (profile: object = { id: "p1", encryptedPayload: "x" }) =>
  JSON.stringify({ state: { profiles: [profile] }, keyring: { wrapRec: {} }, localStorage: { motyw: "dark" } });

let dir: string;
const at = (name: string) => path.join(dir, name);
const exists = (name: string) => fs.existsSync(at(name));
const makeFile = (name: string) => { fs.mkdirSync(path.dirname(at(name)), { recursive: true }); fs.writeFileSync(at(name), "JAWNE"); };

const ownDb = `IndexedDB/http_localhost_${PORT}.indexeddb.leveldb/000003.log`;
const otherDb = "IndexedDB/http_localhost_3000.indexeddb.leveldb/000003.log";
const localStorageDb = "Local Storage/leveldb/000003.log";

describe("storageScrub (usuwanie jawnych resztek, proces główny Electrona)", () => {
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "saldo-scrub-"));
    [ownDb, otherDb, localStorageDb].forEach(makeFile);
  });
  afterEach(() => { vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }); });

  it("bez odłożonych danych niczego nie kasuje", () => {
    expect(scrub.isNeeded(dir)).toBe(true);
    expect(scrub.removeOldStorage(dir)).toBe(false);
    expect(exists(ownDb)).toBe(true);
    expect(exists(localStorageDb)).toBe(true);
  });

  it.each([
    ["profil bez szyfrowania", transfer({ id: "p1", transactions: [] })],
    ["brak profili", JSON.stringify({ state: { profiles: [] }, keyring: { wrapRec: {} }, localStorage: {} })],
    ["brak nagłówka kluczy", JSON.stringify({ state: { profiles: [{ encryptedPayload: "x" }] }, localStorage: {} })],
    ["brak ustawień", JSON.stringify({ state: { profiles: [{ encryptedPayload: "x" }] }, keyring: { wrapRec: {} } })],
    ["uszkodzony JSON", "{"]
  ])("odrzuca niekompletne dane: %s", (_name, json) => {
    expect(() => scrub.prepare(dir, PORT, json)).toThrow();
    expect(exists(scrub.PENDING)).toBe(false);
  });

  it("cały przebieg: kasuje własną bazę, zostawia bazę innego portu, oddaje dane i kończy", () => {
    scrub.prepare(dir, PORT, transfer());
    expect(exists(ownDb)).toBe(true); // samo odłożenie danych niczego nie kasuje
    if (process.platform !== "win32") expect(fs.statSync(at(scrub.PENDING)).mode & 0o777).toBe(0o600);

    expect(scrub.removeOldStorage(dir)).toBe(true);
    expect(exists(ownDb)).toBe(false);
    expect(exists(localStorageDb)).toBe(false);
    expect(exists(otherDb)).toBe(true);
    expect(JSON.parse(scrub.readRestoring(dir)).localStorage).toEqual({ motyw: "dark" });

    scrub.finish(dir);
    expect(scrub.readRestoring(dir)).toBeNull();
    expect(scrub.isNeeded(dir)).toBe(false);
  });

  it("przerwanie po skasowaniu: następny start nie kasuje nowej bazy, a dane nadal czekają", () => {
    scrub.prepare(dir, PORT, transfer());
    scrub.removeOldStorage(dir);
    makeFile(ownDb); // renderer zaczął wczytywać dane i został zabity
    expect(scrub.removeOldStorage(dir)).toBe(false);
    expect(exists(ownDb)).toBe(true);
    expect(scrub.readRestoring(dir)).not.toBeNull();
    expect(scrub.isNeeded(dir)).toBe(true);
  });

  it("błąd kasowania nie gubi danych", () => {
    scrub.prepare(dir, PORT, transfer());
    vi.spyOn(require("fs"), "rmSync").mockImplementationOnce(() => { throw new Error("EBUSY"); });
    expect(() => scrub.removeOldStorage(dir)).toThrow("EBUSY");
    expect(scrub.readRestoring(dir)).not.toBeNull();
  });
});
