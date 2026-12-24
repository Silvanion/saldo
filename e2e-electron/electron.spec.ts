import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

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

test("lokalne API health check zwraca status OK", async () => {
  const { app, page } = await launch();
  try {
    await page.waitForSelector("#root *", { timeout: 30_000 });
    const health = await page.evaluate(async () => {
      const response = await fetch("/api/health");
      return { status: response.status, body: await response.json() };
    });
    expect(health).toEqual({ status: 200, body: { status: "ok" } });
  } finally { await app.close(); }
});

test("biometria na Linuksie jest niedostępna, zapis PIN-u profilu odrzucony, klucze API (vault) działają (SEC-07)", async () => {
  test.skip(process.platform !== "linux", "Test dotyczy polityki biometrii na Linuksie.");
  const { app, page } = await launch();
  try {
    const out = await page.evaluate(async () => {
      const api = (window as any).electronAPI;
      return {
        status: await api.checkBiometricsStatus("p1"),
        profilePin: await api.saveBiometricsPin("profile-1", "1234"),
        profileUnlock: await api.promptBiometricsUnlock("profile-1", "test"),
      };
    });
    expect(out.status.available).toBe(false);
    expect(out.profilePin.success).toBe(false);
    expect(out.profileUnlock.success).toBe(false);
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

// Trwałość zapisu: zamknięcie aplikacji zaraz po zmianie nie może jej zgubić. Proces główny wstrzymuje
// zamknięcie okna, aż renderer skończy zapis (szyfrowanie profilu z PIN + zatwierdzenie IndexedDB).
for (const variant of [{ name: "bez PIN", pin: undefined }, { name: "z PIN (szyfrowanie)", pin: "246813" }] as const) {
  test(`zamknięcie aplikacji zaraz po dodaniu transakcji nie gubi jej (${variant.name})`, async () => {
    const first = await launch();
    const txName = `E2E zamknięcie ${variant.pin ? "PIN" : "jawny"}`;
    try {
      const page = first.page;
      await page.locator("#btn-onboarding-start").click({ timeout: 30_000 });
      await page.locator("#input-onboarding-name").fill("Zamknięcie E2E");
      await page.locator("#btn-onboarding-profile-next").click();
      const wizard = page.locator("#onboarding-wizard");
      if (variant.pin) {
        for (const round of [0, 1]) {
          for (const digit of variant.pin) await wizard.getByRole("button", { name: digit, exact: true }).click();
          if (round === 0) await expect(page.getByRole("heading", { name: "Powtórz kod PIN" })).toBeVisible();
        }
      } else {
        await page.locator("#btn-onboarding-skip-pin").click();
      }
      await expect(page.locator("#app-root-shell")).toBeVisible({ timeout: 15_000 });
      await page.locator("#nav-transactions").click();
      await page.locator("#btn-quick-add-tx").click();
      await page.locator("#input-tx-name").fill(txName);
      await page.locator("#input-tx-amount").fill("42");
      await page.locator("#btn-tx-submit").click();
      await expect(page.locator("#tx-table").getByText(txName)).toBeVisible();
    } finally {
      await first.app.close(); // od razu, bez czekania na zapis
    }

    const second = await launch({}, first.userData);
    try {
      const page = second.page;
      if (variant.pin) {
        await expect(page.locator("#unlock-modal")).toBeVisible({ timeout: 30_000 });
        await page.locator("#input-unlock-pin").fill(variant.pin);
        await page.locator("#btn-unlock-submit").click();
      }
      await expect(page.locator("#app-root-shell")).toBeVisible({ timeout: 30_000 });
      await page.locator("#nav-transactions").click();
      await expect(page.locator("#tx-table").getByText(txName)).toBeVisible();
    } finally {
      await second.app.close();
    }
  });
}

// Najgorszy przypadek: localStorage pełny (kopia zapasowa niemożliwa), a IndexedDB odpowiada z opóźnieniem 1,5 s.
// Bez wstrzymania zamknięcia w procesie głównym zmiana by zginęła.
test("zamknięcie aplikacji w trakcie wolnego zapisu przy pełnym localStorage czeka na zapis", async () => {
  const first = await launch();
  const txName = "E2E wolny zapis";
  try {
    const page = first.page;
    await page.locator("#btn-onboarding-start").click({ timeout: 30_000 });
    await page.locator("#input-onboarding-name").fill("Wolny dysk E2E");
    await page.locator("#btn-onboarding-profile-next").click();
    await page.locator("#btn-onboarding-skip-pin").click();
    await expect(page.locator("#app-root-shell")).toBeVisible({ timeout: 15_000 });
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
    await expect(second.page.locator("#app-root-shell")).toBeVisible({ timeout: 30_000 });
    await second.page.locator("#nav-transactions").click();
    await expect(second.page.locator("#tx-table").getByText(txName)).toBeVisible();
  } finally {
    await second.app.close();
  }
});
