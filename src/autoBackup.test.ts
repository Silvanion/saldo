// @vitest-environment node
import { describe, it, expect, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { backupFileName, writeDailyBackup, listBackups, readBackup, deleteAllBackups, writePreMigrationBackup, MAX_BACKUP_BYTES } = require("../electron/autoBackup.cjs");

const dirs: string[] = [];
// Katalog roboczy testu; sprzątamy dokładnie ten katalog (NIGDY jego rodzica — to byłby os.tmpdir()).
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "saldo-backup-")); dirs.push(d); return path.join(d, "backups"); };
afterEach(() => {
  while (dirs.length) {
    const d = dirs.pop()!;
    if (path.basename(d).startsWith("saldo-backup-")) fs.rmSync(d, { recursive: true, force: true });
  }
});

const state = (n: number) => JSON.stringify({ profiles: [{ id: "p", name: "x", transactions: Array.from({ length: n }, (_, i) => ({ id: String(i), name: "wpis " + i })) }] });
const day = (d: number) => new Date(2026, 10, d, 12, 0, 0); // listopad 2026, czas lokalny

describe("kopia automatyczna (UX-01)", () => {
  it("nazwa pliku zawiera lokalną datę", () => {
    expect(backupFileName(new Date(2026, 0, 5, 23, 59))).toBe("saldo-auto-2026-01-05.json");
  });

  it("zapisuje jeden plik dziennie, kolejny zapis tego dnia go nadpisuje", () => {
    const dir = tmp();
    writeDailyBackup(dir, state(5), day(10));
    writeDailyBackup(dir, state(6), day(10));
    const list = listBackups(dir);
    expect(list.map((b: any) => b.name)).toEqual(["saldo-auto-2026-11-10.json"]);
    expect(JSON.parse(readBackup(dir, list[0].name)).profiles[0].transactions).toHaveLength(6);
  });

  it("trzyma tylko 7 najnowszych dni", () => {
    const dir = tmp();
    for (let d = 1; d <= 10; d++) writeDailyBackup(dir, state(3), day(d));
    const names = listBackups(dir).map((b: any) => b.name);
    expect(names).toHaveLength(7);
    expect(names[0]).toBe("saldo-auto-2026-11-10.json");
    expect(names[6]).toBe("saldo-auto-2026-11-04.json");
  });

  it("nie zastępuje dobrej kopii z tego dnia znacznie mniejszą (np. po resecie)", () => {
    const dir = tmp();
    writeDailyBackup(dir, state(500), day(10));
    const r = writeDailyBackup(dir, state(0), day(10));
    expect(r.skipped).toBe("shrink");
    expect(JSON.parse(readBackup(dir, "saldo-auto-2026-11-10.json")).profiles[0].transactions).toHaveLength(500);
  });

  it("odrzuca dane, które nie są stanem aplikacji (zły JSON, brak profiles, nie-string, za duże)", () => {
    const dir = tmp();
    for (const bad of ["nie json", "{}", JSON.stringify({ profiles: "x" }), 123 as any, null as any]) {
      expect(() => writeDailyBackup(dir, bad, day(10))).toThrow();
    }
    expect(() => writeDailyBackup(dir, "x".repeat(MAX_BACKUP_BYTES + 1), day(10))).toThrow(/za duża/i);
    expect(fs.existsSync(dir) ? listBackups(dir) : []).toEqual([]);
  });

  it("readBackup przepuszcza tylko nazwy plików kopii (ochrona przed path traversal)", () => {
    const dir = tmp();
    writeDailyBackup(dir, state(1), day(10));
    for (const evil of ["../../etc/passwd", "..\\..\\x", "saldo-auto-2026-11-10.json/../../x", "/etc/passwd", "saldo-auto-x.json", "other.json"]) {
      expect(() => readBackup(dir, evil)).toThrow(/nazwa/i);
    }
  });

  it("zapis jest atomowy: po zapisie nie zostają pliki tymczasowe", () => {
    const dir = tmp();
    writeDailyBackup(dir, state(2), day(10));
    expect(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp"))).toEqual([]);
  });

  it("deleteAllBackups kasuje kopie dzienne i sprzed szyfrowania, obce pliki zostawia", () => {
    const dir = tmp();
    writeDailyBackup(dir, state(1), day(1));
    writePreMigrationBackup(dir, state(1), day(1));
    fs.writeFileSync(path.join(dir, "notatki.json"), "{}");
    expect(deleteAllBackups(dir).removed).toHaveLength(2);
    expect(fs.readdirSync(dir)).toEqual(["notatki.json"]);
    expect(deleteAllBackups(path.join(dir, "brak"))).toEqual({ removed: [] });
  });

  it("listBackups dla nieistniejącego katalogu zwraca pustą listę", () => {
    expect(listBackups(path.join(os.tmpdir(), "saldo-no-such-dir-" + Date.now()))).toEqual([]);
  });
});

describe("kopia przed szyfrowaniem (SEC-02)", () => {
  const { writePreMigrationBackup, writeDailyBackup: daily, listBackups: list } = require("../electron/autoBackup.cjs");
  const state = (n: string) => JSON.stringify({ profiles: [{ id: n }] });

  it("zapisuje kopię, nigdy jej nie nadpisuje i nie usuwa jej rotacja kopii dziennych", () => {
    const dir = tmp();
    const first = writePreMigrationBackup(dir, state("a"), new Date(2026, 11, 12));
    expect(first.skipped).toBeNull();
    expect(path.basename(first.file)).toBe("saldo-przed-szyfrowaniem-2026-12-12.json");
    expect(writePreMigrationBackup(dir, state("b"), new Date(2026, 11, 13)).skipped).toBe("exists");
    expect(fs.readFileSync(first.file, "utf8")).toBe(state("a"));
    for (let d = 1; d <= 9; d++) daily(dir, state("x"), new Date(2026, 11, d), 2);
    expect(fs.existsSync(first.file)).toBe(true);
    expect(list(dir).map((b: { name: string }) => b.name)).not.toContain(path.basename(first.file));
  });

  it("odrzuca treść, która nie jest stanem aplikacji", () => {
    expect(() => writePreMigrationBackup(tmp(), "{}")).toThrow();
  });
});

describe("sprzątanie jawnych kopii po włączeniu skarbca (SEC-02)", () => {
  const { purgePlaintextBackups, classifyBackup, writePreMigrationBackup: writePre, PLAINTEXT_GRACE_MS } = require("../electron/autoBackup.cjs");
  const plain = JSON.stringify({ profiles: [{ id: "a", name: "Dom", transactions: [{ id: "1", amount: 10 }] }] });
  const sealed = JSON.stringify({ profiles: [{ id: "a", name: "Dom", transactions: [], encryptedPayload: "{\"v\":2,\"iv\":\"x\",\"data\":\"y\"}" }] });
  const mixed = JSON.stringify({ profiles: [JSON.parse(sealed).profiles[0], { id: "b", name: "Jawny", transactions: [] }] });
  const age = (file: string, ms: number, now: Date) => { const t = new Date(now.getTime() - ms); fs.utimesSync(file, t, t); };

  it("klasyfikuje kopie: jawna, zaszyfrowana, mieszana = jawna, nieczytelna = nieznana", () => {
    const dir = tmp();
    fs.mkdirSync(dir, { recursive: true });
    const f = (name: string, body: string) => { const p = path.join(dir, name); fs.writeFileSync(p, body); return p; };
    expect(classifyBackup(f("a.json", plain))).toBe("plaintext");
    expect(classifyBackup(f("b.json", sealed))).toBe("encrypted");
    expect(classifyBackup(f("c.json", mixed))).toBe("plaintext");
    expect(classifyBackup(f("d.json", "nie json"))).toBe("unknown");
    expect(classifyBackup(f("e.json", JSON.stringify({ profiles: [] })))).toBe("empty");
  });

  it("bez zaszyfrowanej kopii dziennej niczego nie usuwa", () => {
    const dir = tmp();
    const now = day(20);
    writeDailyBackup(dir, plain, day(10));
    const pre = writePre(dir, plain, day(10)).file;
    age(pre, 10 * 86400000, now);
    age(path.join(dir, "saldo-auto-2026-11-10.json"), 10 * 86400000, now);
    expect(purgePlaintextBackups(dir, now)).toMatchObject({ removed: [], reason: "no-encrypted-backup" });
    expect(fs.existsSync(pre)).toBe(true);
  });

  it("usuwa jawne kopie starsze niż okres ochronny, gdy jest kopia zaszyfrowana; świeże i zaszyfrowane zostają", () => {
    const dir = tmp();
    const now = day(20);
    writeDailyBackup(dir, plain, day(14));
    writeDailyBackup(dir, plain, day(18));
    writeDailyBackup(dir, sealed, day(19));
    const pre = writePre(dir, plain, day(14)).file;
    age(pre, 6 * 86400000, now);
    age(path.join(dir, "saldo-auto-2026-11-14.json"), 6 * 86400000, now);
    age(path.join(dir, "saldo-auto-2026-11-18.json"), PLAINTEXT_GRACE_MS - 3600000, now);
    age(path.join(dir, "saldo-auto-2026-11-19.json"), 86400000, now);
    const result = purgePlaintextBackups(dir, now);
    expect(result.removed.sort()).toEqual(["saldo-auto-2026-11-14.json", path.basename(pre)].sort());
    expect(result.kept).toEqual(["saldo-auto-2026-11-18.json"]);
    expect(listBackups(dir).map((b: any) => b.name)).toEqual(["saldo-auto-2026-11-19.json", "saldo-auto-2026-11-18.json"]);
    expect(fs.existsSync(pre)).toBe(false);
  });

  it("nie rusza plików, które nie są kopiami Saldo", () => {
    const dir = tmp();
    const now = day(20);
    writeDailyBackup(dir, sealed, day(19));
    const other = path.join(dir, "moje-notatki.json");
    fs.writeFileSync(other, plain);
    age(other, 30 * 86400000, now);
    purgePlaintextBackups(dir, now);
    expect(fs.existsSync(other)).toBe(true);
  });

  it("brak katalogu kopii to nie błąd", () => {
    expect(purgePlaintextBackups(path.join(os.tmpdir(), "saldo-nie-istnieje-" + Date.now()))).toMatchObject({ removed: [], reason: "no-dir" });
  });
});
