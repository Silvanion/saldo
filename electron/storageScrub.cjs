// Usunięcie jawnych resztek po włączeniu szyfrowania (SEC-02).
//
// IndexedDB i localStorage leżą w plikach LevelDB, które tylko dopisują: po zaszyfrowaniu danych ich dawna,
// jawna postać zostaje w tych plikach na czas nieokreślony. Pewny sposób to skasować pliki i zapisać
// zaszyfrowany stan od nowa, a da się to zrobić tylko przed otwarciem ich przez Chromium. Stąd restart:
//   1. renderer oddaje komplet zaszyfrowanych danych, proces główny zapisuje je w PENDING i uruchamia Saldo ponownie;
//   2. przy starcie, przed otwarciem okna, znikają stare pliki, a PENDING zmienia nazwę na RESTORING;
//   3. renderer wczytuje dane z RESTORING, sprawdza zapis i dopiero wtedy plik jest usuwany.
// Przerwanie w dowolnym miejscu nie gubi danych: do końca kroku 3 leżą w PENDING albo RESTORING.
//
// Usunięcie pliku nie nadpisuje bloków dysku (SSD), więc nie chroni przed odzyskiwaniem danych z nośnika.
const fs = require("fs");
const path = require("path");

const PENDING = "vault-transfer.json";
const RESTORING = "vault-transfer-restoring.json";
const DONE = "storage-scrub-v1.json";

function parseTransfer(json) {
  const data = JSON.parse(json);
  const profiles = data?.state?.profiles;
  const sealed = Array.isArray(profiles) && profiles.length > 0 &&
    profiles.every((p) => typeof p?.encryptedPayload === "string" && p.encryptedPayload.length > 0);
  if (!sealed) throw new Error("Nie wszystkie profile są zaszyfrowane.");
  if (!data.keyring?.wrapRec) throw new Error("Brak nagłówka kluczy.");
  if (!data.localStorage || typeof data.localStorage !== "object") throw new Error("Brak ustawień.");
  return data;
}

const isNeeded = (dir) => !fs.existsSync(path.join(dir, DONE));

/** Krok 1. Rzuca, gdy dane są niekompletne albo zapis się nie powiódł: wtedy nic nie wolno kasować. */
function prepare(dir, port, json) {
  const transfer = JSON.stringify({ ...parseTransfer(json), port });
  const file = path.join(dir, PENDING);
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, "w", 0o600);
  try {
    fs.writeFileSync(fd, transfer, "utf8");
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  if (fs.readFileSync(tmp, "utf8") !== transfer) throw new Error("Zapis danych do przeniesienia nie powiódł się.");
  fs.renameSync(tmp, file);
}

/** Krok 2. Wołane przed `app.whenReady`. Baz z innych portów nie rusza: mogą zawierać dane, których Saldo nie zna. */
function removeOldStorage(dir) {
  const pending = path.join(dir, PENDING);
  if (!fs.existsSync(pending)) return false;
  const { port } = parseTransfer(fs.readFileSync(pending, "utf8"));
  if (!Number.isInteger(port)) throw new Error("Brak portu.");
  const old = [
    `IndexedDB/http_localhost_${port}.indexeddb.leveldb`,
    `IndexedDB/http_localhost_${port}.indexeddb.blob`,
    "Local Storage",
    "Session Storage"
  ];
  try {
    for (const name of old) fs.rmSync(path.join(dir, name), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } finally {
    // Także po błędzie: część plików mogła już zniknąć, więc dane trzeba wczytać z powrotem.
    fs.renameSync(pending, path.join(dir, RESTORING));
  }
  return true;
}

/** Krok 3: dane do wczytania albo null. PENDING zostaje tu tylko wtedy, gdy krok 2 się nie powiódł. */
function readRestoring(dir) {
  const file = [RESTORING, PENDING].map((name) => path.join(dir, name)).find((candidate) => fs.existsSync(candidate));
  return file ? fs.readFileSync(file, "utf8") : null;
}

/** Koniec: dane są już w nowych plikach (albo nie było czego czyścić). Rzuca, gdy nie da się usunąć danych odłożonych. */
function finish(dir) {
  for (const name of [RESTORING, PENDING]) fs.rmSync(path.join(dir, name), { force: true });
  fs.writeFileSync(path.join(dir, DONE), JSON.stringify({ at: new Date().toISOString() }), "utf8");
}

module.exports = { PENDING, RESTORING, DONE, isNeeded, prepare, removeOldStorage, readRestoring, finish };
