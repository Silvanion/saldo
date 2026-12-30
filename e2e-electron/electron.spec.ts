import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { createVaultPassword, skipTour, unlockVault } from "../e2e/helpers";

// Prawdziwy proces główny + preload + okno (SEC-07/11/12, UX-01, ARCH-01). Każdy test dostaje własny userData.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PREFIX = "saldo-e2e-electron-";
const made: string[] = [];

async function launch(extraEnv: Record<string, string> = {}, existingUserData?: string): Promise<{ app: ElectronApplication; page: Page; userData: string }> {
  const userData = existingUserData ?? fs.mkdtempSync(path.join(os.tmpdir(), PREFIX));
  if (!existingUserData) made.push(userData);
  const app = await electron.launch({
    executablePath: process.env.ELECTRON_BIN || path.join(ROOT, "node_modules/electron/dist/electron"),
    args: [path.join(ROOT, "electron/main.cjs"), "--no-sandbox", "--disable-gpu", `--user-data-dir=${userData}`],
    env: { ...process.env, ...extraEnv } as Record<string, string>,
    cwd: ROOT,
  });
  const page = await app.firstWindow();
  await page.waitForLoadState("domcontentloaded");
  return { app, page, userData };
}

test.afterEach(() => {
  // sprzątamy WYŁĄCZNIE katalogi utworzone przez ten test (prefiks sprawdzany)
  while (made.length) {
    const dir = made.pop()!;
    if (path.basename(dir).startsWith(PREFIX)) fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("okno startuje, preload wystawia electronAPI", async () => {
  const { app, page } = await launch();
  try {
    const info = await page.evaluate(() => ({
      platform: (window as any).electronAPI?.platform,
      hasBackupApi: typeof (window as any).electronAPI?.writeAutoBackup,
    }));
    expect(info.platform).toBe(process.platform);
    expect(info.hasBackupApi).toBe("function");
    expect(await page.title()).toMatch(/Saldo/);
  } finally { await app.close(); }
});

test("sprawdzanie pisowni jest wyłączone w sesji (inaczej Chromium pobiera słownik z serwera Google)", async () => {
  const { app } = await launch();
  try {
    const spell = await app.evaluate(({ session }) => ({
      enabled: session.defaultSession.isSpellCheckerEnabled(),
      languages: session.defaultSession.getSpellCheckerLanguages(),
    }));
    expect(spell).toEqual({ enabled: false, languages: [] });
  } finally { await app.close(); }
});

test("lokalne API health check zwraca status OK, a nieznane /api/* zwraca 404 JSON", async () => {
  const { app, page } = await launch();
  try {
    await page.waitForSelector("#root *", { timeout: 30_000 });
    const out = await page.evaluate(async () => {
      const health = await fetch("/api/health");
      const missing = await fetch("/api/nieistnieje");
      return {
        health: { status: health.status, body: await health.json() },
        missing: { status: missing.status, body: await missing.json() },
      };
    });
    expect(out.health).toEqual({ status: 200, body: { status: "ok" } });
    expect(out.missing).toEqual({ status: 404, body: { error: "Not found" } });
  } finally { await app.close(); }
});

test("kopiowanie do schowka działa, a odczyt schowka i pozostałe uprawnienia są odrzucone", async () => {
  const { app, page } = await launch();
  try {
    await page.waitForSelector("#root *", { timeout: 30_000 });
    // Zapis do schowka wymaga aktywnego okna i gestu użytkownika, stąd prawdziwe kliknięcie.
    await page.evaluate(() => {
      const button = document.createElement("button");
      button.id = "copy-probe";
      button.style.cssText = "position:fixed;inset:0;z-index:2147483647";
      button.onclick = () => {
        navigator.clipboard.writeText("saldo-schowek").then(
          () => { button.dataset.result = "ok"; },
          (err) => { button.dataset.result = String(err); }
        );
      };
      document.documentElement.appendChild(button);
    });
    await page.locator("#copy-probe").click();
    await expect(page.locator("#copy-probe")).toHaveAttribute("data-result", "ok");
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe("saldo-schowek");
    const states = await page.evaluate(async () => {
      const state = async (name: string) => (await navigator.permissions.query({ name: name as PermissionName })).state;
      return { read: await state("clipboard-read"), camera: await state("camera"), geolocation: await state("geolocation") };
    });
    expect(states).toEqual({ read: "denied", camera: "denied", geolocation: "denied" });
  } finally { await app.close(); }
});

test("start ogranicza prawa istniejącego pliku biometrii do właściciela", async () => {
  test.skip(process.platform === "win32", "Windows nie ma praw POSIX.");
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX));
  made.push(userData);
  const file = path.join(userData, "biometrics.json");
  fs.writeFileSync(file, "{}");
  fs.chmodSync(file, 0o644);
  const { app } = await launch({}, userData);
  try {
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  } finally { await app.close(); }
});

test("biometria na Linuksie jest niedostępna, zapis i odczyt PIN-u oraz dawnych kluczy vault odrzucone (SEC-07)", async () => {
  test.skip(process.platform !== "linux", "Test dotyczy polityki biometrii na Linuksie.");
  const { app, page } = await launch();
  try {
    const out = await page.evaluate(async () => {
      const api = (window as any).electronAPI;
      return {
        status: await api.checkBiometricsStatus("p1"),
        profilePin: await api.saveBiometricsPin("profile-1", "1234"),
        profileUnlock: await api.promptBiometricsUnlock("profile-1", "test"),
        vaultSave: await api.saveBiometricsPin("saldo_vault_sec_test", "secret"),
        vaultUnlock: await api.promptBiometricsUnlock("saldo_vault_sec_test", "test"),
      };
    });
    expect(out.status.available).toBe(false);
    expect(out.profilePin.success).toBe(false);
    expect(out.profileUnlock.success).toBe(false);
    expect(out.vaultSave.success).toBe(false);
    expect(out.vaultUnlock.success).toBe(false);
  } finally { await app.close(); }
});

test("automatyczna kopia: zapis, lista, odczyt, odrzucenie złych danych i path traversal (UX-01)", async () => {
  const { app, page, userData } = await launch();
  try {
    const out = await page.evaluate(async () => {
      const api = (window as any).electronAPI;
      const state = JSON.stringify({ profiles: [{ id: "p1", name: "Test", encryptedPayload: "{\"iv\":\"a\",\"data\":\"b\"}", transactions: [] }] });
      const write = await api.writeAutoBackup(state);
      const list = await api.listAutoBackups();
      const read = await api.readAutoBackup(list[0]?.name);
      return {
        write, list, readOk: read.ok, roundTrip: read.json === state,
        badJson: await api.writeAutoBackup("nie json"),
        noProfiles: await api.writeAutoBackup("{}"),
        traversal: await api.readAutoBackup("../../etc/passwd"),
      };
    });
    expect(out.write.ok).toBe(true);
    expect(out.list).toHaveLength(1);
    expect(out.list[0].name).toMatch(/^saldo-auto-\d{4}-\d{2}-\d{2}\.json$/);
    expect(out.readOk).toBe(true);
    expect(out.roundTrip).toBe(true);
    expect(out.badJson.ok).toBe(false);
    expect(out.noProfiles.ok).toBe(false);
    expect(out.traversal.ok).toBe(false);
    expect(fs.readdirSync(path.join(userData, "backups"))).toHaveLength(1);
  } finally { await app.close(); }
});

test("druga kopia trafia do wybranego folderu tylko w postaci zaszyfrowanej, a brak folderu daje komunikat", async () => {
  const { app, page, userData } = await launch();
  const target = path.join(userData, "dysk zewnętrzny");
  fs.mkdirSync(target);
  try {
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [folder] })) as typeof dialog.showOpenDialog;
    }, target);
    const encrypted = JSON.stringify({ profiles: [{ id: "p1", encryptedPayload: "abc" }] });
    const plain = JSON.stringify({ profiles: [{ id: "p1", name: "Jawny", transactions: [] }] });
    const write = (json: string) => page.evaluate((data) => (window as any).electronAPI.writeAutoBackup(data), json);
    const status = () => page.evaluate(() => (window as any).electronAPI.getBackupFolder());

    expect(await status()).toBeNull();
    await write(encrypted);
    // Wybór folderu od razu kopiuje najnowszą kopię.
    const chosen = await page.evaluate(() => (window as any).electronAPI.chooseBackupFolder());
    expect(chosen.error).toBeNull();
    expect(chosen.folder.startsWith(target)).toBe(true);
    const [file] = fs.readdirSync(chosen.folder);
    expect(fs.readFileSync(path.join(chosen.folder, file), "utf8")).toBe(encrypted);

    // Kopia główna powstaje mimo błędu drugiej, a jawne dane nie wychodzą poza folder aplikacji.
    expect((await write(plain)).ok).toBe(true);
    expect((await status()).error).toMatch(/tylko zaszyfrowane/);
    expect(fs.readFileSync(path.join(chosen.folder, file), "utf8")).toBe(encrypted);

    fs.rmSync(target, { recursive: true, force: true });
    expect((await write(encrypted)).ok).toBe(true);
    expect((await status()).error).toMatch(/niedostępny/);
    expect(fs.existsSync(target)).toBe(false);

    await page.evaluate(() => (window as any).electronAPI.clearBackupFolder());
    expect(await status()).toBeNull();
  } finally { await app.close(); }
});

test("start aplikacji nie łączy się z Google Fonts i nie łamie CSP (okno ładowane z lokalnego serwera)", async () => {
  const { app, page } = await launch();
  const violations: string[] = [];
  const external: string[] = [];
  page.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) violations.push(m.text().slice(0, 160)); });
  page.on("request", (r) => { if (/fonts\.(googleapis|gstatic)\.com/.test(r.url())) external.push(r.url()); });
  try {
    await page.reload();
    await page.waitForSelector("button", { state: "visible", timeout: 30_000 });
    expect(violations).toEqual([]);
    expect(external).toEqual([]);
  } finally { await app.close(); }
});

// CI uruchamia Electrona bez systemowego magazynu haseł, więc dane chroni hasło, tak jak w przeglądarce.
async function onboard(page: Page, name: string) {
  await createVaultPassword(page);
  await page.locator("#btn-onboarding-start").click({ timeout: 30_000 });
  await page.locator("#input-onboarding-name").fill(name);
  await page.locator("#btn-onboarding-profile-next").click();
  await expect(page.locator("#app-root-shell")).toBeVisible({ timeout: 15_000 });
  await skipTour(page);
}

/** Czy tekst występuje w którymkolwiek pliku profilu aplikacji (LevelDB zapisuje go w UTF-8 albo UTF-16). */
function isOnDisk(dir: string, text: string): boolean {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).some((entry) => {
    if (!entry.isFile()) return false;
    const content = fs.readFileSync(path.join(entry.parentPath, entry.name));
    return content.includes(text) || content.includes(Buffer.from(text, "utf16le"));
  });
}

// Trwałość zapisu: zamknięcie aplikacji zaraz po zmianie nie może jej zgubić. Proces główny wstrzymuje
// zamknięcie okna, aż renderer skończy zapis (szyfrowanie i zatwierdzenie IndexedDB).
test("zamknięcie aplikacji zaraz po dodaniu transakcji nie gubi jej, a na dysku nie ma jawnego tekstu", async () => {
  const first = await launch();
  const txName = "ZamkniecieE2E";
  try {
    const page = first.page;
    await onboard(page, "Zamknięcie E2E");
    await page.locator("#nav-transactions").click();
    await page.locator("#btn-quick-add-tx").click();
    await page.locator("#input-tx-name").fill(txName);
    await page.locator("#input-tx-amount").fill("42");
    await page.locator("#btn-tx-submit").click();
    await expect(page.locator("#tx-table").getByText(txName)).toBeVisible();
  } finally {
    await first.app.close(); // od razu, bez czekania na zapis
  }
  expect(isOnDisk(first.userData, "indexeddb")).toBe(true); // samo szukanie działa
  expect(isOnDisk(first.userData, txName)).toBe(false);

  const second = await launch({}, first.userData);
  try {
    const page = second.page;
    await unlockVault(page);
    await expect(page.locator("#app-root-shell")).toBeVisible({ timeout: 30_000 });
    await page.locator("#nav-transactions").click();
    await expect(page.locator("#tx-table").getByText(txName)).toBeVisible();
  } finally {
    await second.app.close();
  }
});

// Najgorszy przypadek: localStorage pełny (kopia zapasowa niemożliwa), a IndexedDB odpowiada z opóźnieniem 1,5 s.
// Bez wstrzymania zamknięcia w procesie głównym zmiana by zginęła.
test("zamknięcie aplikacji w trakcie wolnego zapisu przy pełnym localStorage czeka na zapis", async () => {
  const first = await launch();
  const txName = "E2E wolny zapis";
  try {
    const page = first.page;
    await onboard(page, "Wolny dysk E2E");
    await page.evaluate(() => {
      const realSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key === "saldo-local-fallback-v2") throw new DOMException("full", "QuotaExceededError");
        return realSetItem.call(this, key, value);
      };
      const realOpen = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (this: IDBFactory, ...args: [string, number?]) {
        const fake: any = {};
        setTimeout(() => {
          const req = realOpen.apply(this, args);
          req.onupgradeneeded = (e) => { fake.result = req.result; fake.onupgradeneeded?.(e); };
          req.onsuccess = (e) => { fake.result = req.result; fake.onsuccess?.(e); };
          req.onerror = (e) => { fake.error = req.error; fake.onerror?.(e); };
        }, 1_500);
        return fake as IDBOpenDBRequest;
      };
    });
    await page.locator("#nav-transactions").click();
    await page.locator("#btn-quick-add-tx").click();
    await page.locator("#input-tx-name").fill(txName);
    await page.locator("#input-tx-amount").fill("7");
    await page.locator("#btn-tx-submit").click();
    await expect(page.locator("#tx-table").getByText(txName)).toBeVisible();
    await expect(page.locator("#header-sync-status")).toHaveAttribute("data-saving", "true");
  } finally {
    await first.app.close();
  }

  const second = await launch({}, first.userData);
  try {
    await unlockVault(second.page);
    await expect(second.page.locator("#app-root-shell")).toBeVisible({ timeout: 30_000 });
    await second.page.locator("#nav-transactions").click();
    await expect(second.page.locator("#tx-table").getByText(txName)).toBeVisible();
  } finally {
    await second.app.close();
  }
});

// Na Macu system zabiera kliknięcia w obszarze przeciągania okna, a Playwright klika z jego pominięciem,
// dlatego test sprawdza sam styl: najbliższy przodek z ustawionym app-region musi mieć no-drag.
test("przyciski górnej belki i okna dialogowe nie leżą w obszarze przeciągania okna", async () => {
  const { app, page } = await launch();
  try {
    await onboard(page, "Belka E2E");
    const draggable = (selector: string) => page.locator(selector).evaluateAll((elements) => elements.filter((element) => {
      for (let node: Element | null = element; node; node = node.parentElement) {
        const region = getComputedStyle(node).getPropertyValue("-webkit-app-region");
        if (region === "drag") return true;
        if (region === "no-drag") return false;
      }
      return false;
    }).map((element) => element.id || element.outerHTML.slice(0, 120)));

    expect(await draggable("#top-bar-header")).toEqual(["top-bar-header"]);
    expect(await draggable("#top-bar-header button, #sidebar-panel button")).toEqual([]);
    await page.locator("#btn-quick-add-tx").click();
    await expect(page.locator(".dialog-panel")).toHaveCSS("-webkit-app-region", "no-drag");
  } finally { await app.close(); }
});
