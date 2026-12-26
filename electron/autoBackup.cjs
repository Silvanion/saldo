// Automatyczna lokalna kopia zapasowa (UX-01): jeden plik na dzień, ostatnie 7 dni, zapis atomowy.
// Treść to stan w takiej postaci, w jakiej leży w bazie lokalnej — w trybie skarbca wszystkie profile są
// zaszyfrowane, więc kopia ma tę samą ochronę co dane w aplikacji.
const fs = require("fs");
const path = require("path");

const NAME_RE = /^saldo-auto-(\d{4}-\d{2}-\d{2})\.json$/;
const KEEP_DAYS = 7;
const MAX_BACKUP_BYTES = 100 * 1024 * 1024;
// Nowa treść mniejsza niż 20% dzisiejszej kopii wygląda na reset/uszkodzenie — nie nadpisujemy dobrej kopii.
const SHRINK_RATIO = 0.2;

function pad(n) { return String(n).padStart(2, "0"); }

function backupFileName(date = new Date()) {
  return `saldo-auto-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

function assertValidState(json) {
  if (typeof json !== "string") throw new Error("Kopia musi być tekstem JSON.");
  if (Buffer.byteLength(json, "utf8") > MAX_BACKUP_BYTES) throw new Error("Kopia jest za duża.");
  let parsed;
  try { parsed = JSON.parse(json); } catch { throw new Error("Kopia nie jest poprawnym JSON."); }
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.profiles)) {
    throw new Error("Kopia nie wygląda na stan aplikacji (brak listy profili).");
  }
}

function listBackups(dir) {
  let names;
  try { names = fs.readdirSync(dir); } catch { return []; }
  return names
    .filter((n) => NAME_RE.test(n))
    .sort()
    .reverse()
    .map((name) => {
      const stat = fs.statSync(path.join(dir, name));
      return { name, date: NAME_RE.exec(name)[1], size: stat.size, modifiedAt: stat.mtime.toISOString() };
    });
}

function writeDailyBackup(dir, json, now = new Date(), keep = KEEP_DAYS) {
  assertValidState(json);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, backupFileName(now));
  const size = Buffer.byteLength(json, "utf8");

  if (fs.existsSync(file)) {
    const existing = fs.statSync(file).size;
    if (existing > 2048 && size < existing * SHRINK_RATIO) return { file, skipped: "shrink", pruned: [] };
  }

  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, json, { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmp, file);

  const pruned = listBackups(dir).slice(keep).map((b) => b.name);
  for (const name of pruned) fs.rmSync(path.join(dir, name), { force: true });
  return { file, skipped: null, pruned };
}

function readBackup(dir, name) {
  if (typeof name !== "string" || !NAME_RE.test(name)) throw new Error("Nieprawidłowa nazwa pliku kopii.");
  return fs.readFileSync(path.join(dir, name), "utf8");
}

// Kopia przed włączeniem szyfrowania kluczem z sejfu systemu (SEC-02). Nie podlega rotacji (inna nazwa
// niż kopie dzienne) i nigdy nie jest nadpisywana: pierwsza kopia sprzed migracji jest tą właściwą.
// Zawiera dane w dotychczasowej postaci (profile bez PIN-u jawnie); purgePlaintextBackups usuwa ją po 3 dniach,
// gdy istnieje już zaszyfrowana kopia dzienna.
const PRE_MIGRATION_RE = /^saldo-przed-szyfrowaniem-(\d{4}-\d{2}-\d{2})\.json$/;

function writePreMigrationBackup(dir, json, now = new Date()) {
  assertValidState(json);
  fs.mkdirSync(dir, { recursive: true });
  const existing = (() => { try { return fs.readdirSync(dir).filter((n) => PRE_MIGRATION_RE.test(n)); } catch { return []; } })();
  if (existing.length > 0) return { file: path.join(dir, existing.sort()[0]), skipped: "exists" };
  const name = `saldo-przed-szyfrowaniem-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
  const file = path.join(dir, name);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, json, { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmp, file);
  // Odczyt zwrotny: migracja może ruszyć dopiero, gdy kopia na pewno jest na dysku w całości.
  if (fs.readFileSync(file, "utf8") !== json) throw new Error("Kopia przed migracją nie zapisała się poprawnie.");
  return { file, skipped: null };
}

// --- Sprzątanie jawnych kopii po włączeniu skarbca (SEC-02, decyzja z 13.12.2026: „kopie też szyfrowane”) ---
// Plik „ma jawne dane”, jeśli którykolwiek profil nie ma zaszyfrowanej treści (encryptedPayload).
// Plik, którego nie da się przeczytać jako stanu aplikacji, zostawiamy: nie wiemy, co to jest.
const PLAINTEXT_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

function classifyBackup(file) {
  try { return classifyJson(fs.readFileSync(file, "utf8")); } catch { return "unknown"; }
}

function classifyJson(json) {
  let parsed;
  try { parsed = JSON.parse(json); } catch { return "unknown"; }
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.profiles)) return "unknown";
  if (parsed.profiles.length === 0) return "empty";
  const plain = parsed.profiles.some((p) => !p || typeof p.encryptedPayload !== "string" || p.encryptedPayload.length === 0);
  return plain ? "plaintext" : "encrypted";
}

/**
 * Usuwa kopie z jawnymi danymi: kopię sprzed szyfrowania i dawne kopie dzienne. Warunki bezpieczeństwa:
 *  - istnieje co najmniej jedna ZASZYFROWANA kopia dzienna (inaczej nie ma czym zastąpić jawnej),
 *  - plik jest starszy niż okres ochronny (3 dni), żeby po migracji był czas na sprawdzenie danych.
 * Zwykłe usunięcie pliku nie nadpisuje bloków na dysku (SSD), więc to ogranicza ryzyko, a nie gwarantuje
 * zniknięcia danych z nośnika.
 */
function purgePlaintextBackups(dir, now = new Date(), graceMs = PLAINTEXT_GRACE_MS) {
  let names;
  try { names = fs.readdirSync(dir); } catch { return { removed: [], kept: [], reason: "no-dir" }; }
  const daily = names.filter((n) => NAME_RE.test(n));
  const hasEncryptedDaily = daily.some((n) => classifyBackup(path.join(dir, n)) === "encrypted");
  if (!hasEncryptedDaily) return { removed: [], kept: [], reason: "no-encrypted-backup" };
  const candidates = names.filter((n) => NAME_RE.test(n) || PRE_MIGRATION_RE.test(n));
  const removed = [];
  const kept = [];
  for (const name of candidates) {
    const file = path.join(dir, name);
    if (classifyBackup(file) !== "plaintext") continue;
    let mtime;
    try { mtime = fs.statSync(file).mtimeMs; } catch { continue; }
    if (now.getTime() - mtime < graceMs) { kept.push(name); continue; }
    fs.rmSync(file, { force: true });
    removed.push(name);
  }
  return { removed, kept, reason: null };
}

/** Kasuje wszystkie kopie utworzone przez aplikację (dzienne i sprzed szyfrowania). Obcych plików nie rusza. */
function deleteAllBackups(dir) {
  let names;
  try { names = fs.readdirSync(dir); } catch { return { removed: [] }; }
  const removed = names.filter((n) => NAME_RE.test(n) || PRE_MIGRATION_RE.test(n));
  for (const name of removed) fs.rmSync(path.join(dir, name), { force: true });
  return { removed };
}

// --- Druga kopia w folderze wybranym przez użytkownika (inny dysk, folder synchronizowany z chmurą) ---

/** Własny podfolder komputera, żeby dwa komputery z tym samym folderem nie nadpisywały sobie kopii. */
function extraBackupDir(folder, hostname) {
  const computer = String(hostname || "").replace(/\.local$/i, "").replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "") || "komputer";
  const name = `Saldo kopie ${computer}`;
  return path.basename(folder) === name ? folder : path.join(folder, name);
}

/** Zapisuje kopię dzienną w wybranym folderze. Rzuca błąd z powodem, który można pokazać użytkownikowi. */
function writeExtraBackup({ folder, dir }, json, now = new Date()) {
  // Bez tego odłączony dysk zostałby po cichu odtworzony jako zwykły katalog na dysku głównym.
  if (!fs.existsSync(folder)) throw new Error("Folder jest niedostępny. Podłącz dysk albo wybierz inny folder.");
  if (classifyJson(json) !== "encrypted") {
    throw new Error("Poza folder aplikacji Saldo zapisuje tylko zaszyfrowane kopie, a te dane nie są zaszyfrowane.");
  }
  return writeDailyBackup(dir, json, now);
}

module.exports = { extraBackupDir, writeExtraBackup, NAME_RE, PRE_MIGRATION_RE, KEEP_DAYS, MAX_BACKUP_BYTES, PLAINTEXT_GRACE_MS, backupFileName, writeDailyBackup, writePreMigrationBackup, listBackups, readBackup, classifyBackup, purgePlaintextBackups, deleteAllBackups };
