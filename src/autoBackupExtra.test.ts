// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { extraBackupDir, writeExtraBackup, listBackups } = require("../electron/autoBackup.cjs");

const dirs: string[] = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "saldo-extra-")); dirs.push(d); return d; };
afterEach(() => { while (dirs.length) fs.rmSync(dirs.pop()!, { recursive: true, force: true }); });

const encrypted = JSON.stringify({ profiles: [{ id: "p", encryptedPayload: "abc" }] });
const plain = JSON.stringify({ profiles: [{ id: "p", name: "Jan", transactions: [] }] });
const target = (folder: string) => ({ folder, dir: extraBackupDir(folder, "Komputer-A.local") });

describe("druga kopia w wybranym folderze", () => {
  it("zapisuje zaszyfrowaną kopię i trzyma ostatnie 7 dni", () => {
    const config = target(tmp());
    for (let day = 1; day <= 9; day++) writeExtraBackup(config, encrypted, new Date(2026, 11, day, 12));
    const names = listBackups(config.dir).map((b: { date: string }) => b.date);
    expect(names).toHaveLength(7);
    expect(names[0]).toBe("2026-12-09");
  });

  it("nie wynosi z aplikacji jawnych danych", () => {
    const config = target(tmp());
    expect(() => writeExtraBackup(config, plain)).toThrow(/tylko zaszyfrowane/);
    expect(fs.existsSync(config.dir)).toBe(false);
  });

  it("nie odtwarza folderu odłączonego dysku", () => {
    const folder = path.join(tmp(), "dysk");
    expect(() => writeExtraBackup(target(folder), encrypted)).toThrow(/niedostępny/);
    expect(fs.existsSync(folder)).toBe(false);
  });

  it("daje każdemu komputerowi własny podfolder i nie zagnieżdża go przy ponownym wyborze", () => {
    expect(extraBackupDir("/x", "Mac Ani.local")).toBe(path.join("/x", "Saldo kopie Mac-Ani"));
    expect(extraBackupDir("/x", "PC")).not.toBe(extraBackupDir("/x", "Mac"));
    const dir = extraBackupDir("/x", "PC");
    expect(extraBackupDir(dir, "PC")).toBe(dir);
  });
});
