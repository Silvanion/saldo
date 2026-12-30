// Sekret urządzenia w sejfie systemu (SEC-02, „klucz w sejfie systemu”).
//
// Co to daje: losowy 256-bitowy sekret, który opakowuje klucz danych (DEK), leży na dysku wyłącznie
// zaszyfrowany przez Electron safeStorage (Windows: DPAPI, macOS: Keychain, Linux: libsecret/kwallet).
// Skopiowanie samych plików aplikacji (IndexedDB, kopie) bez dostępu do konta systemowego nic nie daje.
//
// Czego to NIE daje (uczciwie): safeStorage nie ma licznika prób ani monitu — każdy proces działający
// na tym koncie systemowym może odszyfrować sekret. Opcjonalny PIN jest więc bramką aplikacji, a jego
// licznik prób pilnuje ten moduł w procesie głównym (nie stan Reacta). Licznik leży w tym samym
// zaszyfrowanym pliku co sekret: skasowanie pliku, żeby wyzerować licznik, kasuje też sekret.
//
// Linux bez keyringa: safeStorage przechodzi na backend `basic_text` (stałe hasło wbudowane w Chromium),
// czyli zaciemnienie, nie szyfrowanie. Taki backend traktujemy jako niedostępny.

const crypto = require("crypto");

const FILE_NAME = "device-key-v1.bin";
const SECRET_BYTES = 32;
const FREE_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 30_000;
const MAX_LOCKOUT_MS = 60 * 60 * 1000;
const WEAK_LINUX_BACKENDS = new Set(["basic_text", "unknown"]);
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function lockoutMsFor(failed) {
  if (failed < FREE_ATTEMPTS) return 0;
  return Math.min(BASE_LOCKOUT_MS * 2 ** (failed - FREE_ATTEMPTS), MAX_LOCKOUT_MS);
}

function hashPin(pin, saltB64) {
  return crypto.scryptSync(String(pin).normalize("NFKC"), Buffer.from(saltB64, "base64"), 32, SCRYPT).toString("base64");
}

function pinRecordFor(pin) {
  const salt = crypto.randomBytes(16).toString("base64");
  return { salt, hash: hashPin(pin, salt) };
}

// Nowy PIN skarbca: 6–12 cyfr (polityka z 13.12.2026). Odblokowanie przyjmuje też 4–5 cyfr,
// bo skarbce założone wcześniej (za flagą testową) mogły dostać krótszy PIN.
function isValidNewPin(pin) {
  return typeof pin === "string" && /^[0-9]{6,12}$/.test(pin);
}

function isValidPin(pin) {
  return typeof pin === "string" && /^[0-9]{4,12}$/.test(pin);
}

/**
 * @param {{ safeStorage: any, fs: typeof import("fs"), path: typeof import("path"), dir: string, platform: string, now?: () => number }} deps
 */
function createDeviceKeyStore({ safeStorage, fs, path, dir, platform, now = () => Date.now() }) {
  const filePath = path.join(dir, FILE_NAME);

  function availability() {
    if (!safeStorage || typeof safeStorage.isEncryptionAvailable !== "function" || !safeStorage.isEncryptionAvailable()) {
      return { available: false, reason: "ENCRYPTION_UNAVAILABLE" };
    }
    if (platform === "linux") {
      const backend = typeof safeStorage.getSelectedStorageBackend === "function" ? safeStorage.getSelectedStorageBackend() : "unknown";
      if (WEAK_LINUX_BACKENDS.has(backend)) return { available: false, reason: "WEAK_BACKEND", backend };
      return { available: true, backend };
    }
    return { available: true, backend: platform === "win32" ? "dpapi" : platform === "darwin" ? "keychain" : "os" };
  }

  function read() {
    if (!fs.existsSync(filePath)) return null;
    const plain = safeStorage.decryptString(fs.readFileSync(filePath));
    const record = JSON.parse(plain);
    if (!record || typeof record.secret !== "string" || Buffer.from(record.secret, "base64").length !== SECRET_BYTES) {
      throw new Error("CORRUPT");
    }
    return record;
  }

  function write(record) {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, safeStorage.encryptString(JSON.stringify(record)), { mode: 0o600 });
    fs.renameSync(tmp, filePath); // atomowo: przerwany zapis nie zostawia uszkodzonego pliku
  }

  function status() {
    const avail = availability();
    if (!avail.available) return { ...avail, enrolled: false, pinSet: false, lockoutUntil: null };
    try {
      const record = read();
      return {
        ...avail,
        enrolled: Boolean(record),
        pinSet: Boolean(record?.pin),
        lockoutUntil: record?.lockoutUntil && record.lockoutUntil > now() ? record.lockoutUntil : null
      };
    } catch {
      // Plik jest, ale nie da się go odszyfrować (np. kopia z innej maszyny / inne konto) → jak brak sekretu.
      return { ...avail, enrolled: false, unreadable: true, pinSet: false, lockoutUntil: null };
    }
  }

  /** Tworzy NOWY sekret (zastępuje stary). Zwraca go jako base64 do opakowania DEK w rendererze. */
  function enroll({ pin } = {}) {
    const avail = availability();
    if (!avail.available) return { ok: false, error: avail.reason };
    if (pin !== undefined && pin !== null && !isValidNewPin(pin)) return { ok: false, error: "INVALID_PIN_FORMAT" };
    const secret = crypto.randomBytes(SECRET_BYTES).toString("base64");
    write({ v: 1, secret, pin: pin ? pinRecordFor(pin) : null, failed: 0, lockoutUntil: null });
    return { ok: true, secret };
  }

  /** Wydaje sekret: bez PIN-u od razu, z PIN-em po weryfikacji z limitem prób. */
  function unlock({ pin } = {}) {
    const avail = availability();
    if (!avail.available) return { ok: false, error: avail.reason };
    let record;
    try {
      record = read();
    } catch {
      return { ok: false, error: "UNREADABLE" };
    }
    if (!record) return { ok: false, error: "NOT_ENROLLED" };
    if (!record.pin) return { ok: true, secret: record.secret };

    if (record.lockoutUntil && record.lockoutUntil > now()) {
      return { ok: false, error: "LOCKED", lockoutUntil: record.lockoutUntil, failed: record.failed };
    }
    const expected = Buffer.from(record.pin.hash, "base64");
    const actual = isValidPin(pin) ? Buffer.from(hashPin(pin, record.pin.salt), "base64") : Buffer.alloc(expected.length);
    const match = isValidPin(pin) && expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
    if (match) {
      if (record.failed || record.lockoutUntil) write({ ...record, failed: 0, lockoutUntil: null });
      return { ok: true, secret: record.secret };
    }
    const failed = (record.failed || 0) + 1;
    const wait = lockoutMsFor(failed);
    const lockoutUntil = wait > 0 ? now() + wait : null;
    write({ ...record, failed, lockoutUntil });
    return { ok: false, error: "INVALID_PIN", failed, lockoutUntil };
  }

  /** Ustawia, zmienia lub zdejmuje (newPin = null) PIN. Obecny PIN podlega temu samemu limitowi prób co odblokowanie. */
  function setPin({ pin, newPin } = {}) {
    if (newPin !== null && !isValidNewPin(newPin)) return { ok: false, error: "INVALID_PIN_FORMAT" };
    const opened = unlock({ pin });
    if (!opened.ok) return opened;
    write({ v: 1, secret: opened.secret, pin: newPin === null ? null : pinRecordFor(newPin), failed: 0, lockoutUntil: null });
    return { ok: true };
  }

  function remove() {
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String(err && err.message || err) };
    }
  }

  return { availability, status, enroll, unlock, setPin, remove, filePath };
}

module.exports = { createDeviceKeyStore, lockoutMsFor, FREE_ATTEMPTS, SECRET_BYTES, FILE_NAME };
