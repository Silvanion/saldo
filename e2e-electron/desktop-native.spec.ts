import { test, expect, chromium, type Browser, type Page } from "@playwright/test";
import { execFileSync, spawn, spawnSync, type ChildProcess } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { buildDemoState, createStatementPdf, DEMO, encodeWindows1250 } from "./desktopFixtures";

// Pełna ścieżka na spakowanej aplikacji i prawdziwym sejfie systemu (Keychain, DPAPI, libsecret):
// stare jawne dane → szyfrowanie → obliczenia i wykresy → import z pliku → zamknięcie → odblokowanie → odzyskiwanie.
// Dane są fikcyjne. Wymaga SALDO_PACKAGED_BIN; na Linuksie także działającego keyringa (inaczej pomijany).
const BIN = process.env.SALDO_PACKAGED_BIN;
const PREFIX = "saldo-e2e-native-";
const SHOTS = process.env.SALDO_SHOTS_DIR;
const PIN = "246813";

test.skip(!BIN || !fs.existsSync(BIN || ""), "ustaw SALDO_PACKAGED_BIN na spakowany plik wykonywalny");
test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);
test.use({ actionTimeout: 20_000 });

let work: string;
let userData: string;
let recoveryKey = "";
let running: Running | null = null;
/** Ostatnio uruchomiony proces; afterAll zamyka go także wtedy, gdy start padł przed dołączeniem. */
let lastChild: ChildProcess | null = null;

interface Running { pid: number; browser: Browser; page: Page; errors: string[] }

const portFile = () => path.join(userData, "DevToolsActivePort");

/** Treść pliku portu albo null. Na Windows Chromium trzyma plik zablokowany w trakcie zapisu (EBUSY). */
function readPortFile(): string | null {
  try { return fs.readFileSync(portFile(), "utf8"); } catch (e) {
    if (["ENOENT", "EBUSY", "EPERM"].includes((e as NodeJS.ErrnoException).code ?? "")) return null;
    throw e;
  }
}

const appArgs = () => [
  ...(process.platform === "linux" ? ["--no-sandbox", "--disable-gpu", "--password-store=gnome-libsecret"] : []),
  "--remote-debugging-port=0",
  `--user-data-dir=${userData}`,
];

async function start(extraArgs: string[] = []): Promise<Running> {
  fs.rmSync(portFile(), { force: true });
  const startedAt = Date.now();
  const child = spawn(BIN!, [...appArgs(), ...extraArgs], { stdio: "ignore" });
  lastChild = child;
  const exitedEarly = () => { if (child.exitCode !== null) throw new Error(`aplikacja zakończyła się kodem ${child.exitCode}`); };
  await connect(exitedEarly);
  console.log(`[czas] start do pierwszego ekranu: ${Date.now() - startedAt} ms`);
  return running!;
}

/** Dołącza do aplikacji po porcie, który Chromium zapisuje w userData. Działa też po restarcie, gdy PID jest inny. */
async function connect(assertAlive: () => void = () => {}) {
  await expect.poll(() => {
    assertAlive();
    return readPortFile()?.includes("\n") ?? false;
  }, { timeout: 60_000 }).toBe(true);
  const [port, wsPath] = readPortFile()!.trim().split("\n");
  // Dołączenie w chwili, gdy okno dopiero powstaje, czasem zawiesza sam Playwright (aplikacja działa dalej).
  const attach = () => chromium.connectOverCDP(`ws://127.0.0.1:${port}${wsPath}`, { timeout: 10_000 });
  const browser = await attach().catch(attach);
  const cdp = await browser.newBrowserCDPSession();
  const { processInfo } = await cdp.send("SystemInfo.getProcessInfo");
  const pid = processInfo.find((p) => p.type === "browser")!.id;
  const context = browser.contexts()[0];
  await expect.poll(() => context.pages().some((p) => p.url().startsWith("http")), { timeout: 60_000 }).toBe(true);
  const page = context.pages().find((p) => p.url().startsWith("http"))!;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text().slice(0, 300)}`); });
  running = { pid, browser, page, errors };
  await page.setViewportSize({ width: 1280, height: 800 }); // ekran maszyny testowej jest węższy i chowa menu boczne
  await page.waitForSelector("#root *", { timeout: 60_000 });
}

const isAlive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const waitForExit = (pid: number) => expect.poll(() => isAlive(pid), { timeout: 20_000, message: "aplikacja nie zakończyła pracy" }).toBe(false);

/** Zamyka aplikację tak jak system: SIGTERM (macOS, Linux) albo WM_CLOSE (Windows), i czeka na wyjście. */
async function quit({ pid, browser }: Running) {
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(pid)]);
  else process.kill(pid, "SIGTERM");
  await waitForExit(pid);
  await browser.close().catch(() => {});
  running = null;
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${process.platform}-${process.arch}-${name}.png`) });
}

const digits = async (page: Page, selector: string) =>
  (await page.locator(selector).innerText()).replace(/\s/g, "").replace(/[^\d,.-]/g, "");

/** Pliki userData, w których leży szukany tekst (UTF-8 albo UTF-16, bo tak zapisuje Chromium). */
function filesContaining(needle: string): string[] {
  const needles = [Buffer.from(needle, "utf8"), Buffer.from(needle, "utf16le")];
  const hits: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { walk(full); continue; }
      let bytes: Buffer;
      try { bytes = fs.readFileSync(full); } catch { continue; }
      if (needles.some((n) => bytes.includes(n))) hits.push(path.relative(userData, full).split(path.sep).join("/"));
    }
  };
  walk(userData);
  return hits;
}

async function unlock(page: Page, pin: string) {
  await expect(page.getByRole("heading", { name: "Odblokuj Saldo" })).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("PIN").fill(pin);
  await page.getByRole("button", { name: "Odblokuj", exact: true }).click();
}

async function enterProfile(page: Page) {
  const profile = page.getByRole("button", { name: new RegExp(DEMO.profileName) }).first();
  const shell = page.locator("#app-root-shell");
  await expect(shell.or(profile).first()).toBeVisible({ timeout: 30_000 });
  if (!(await shell.isVisible())) await profile.click();
  await expect(shell).toBeVisible({ timeout: 30_000 });
}

test.beforeAll(() => {
  work = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX));
  userData = path.join(work, "dane użytkownika");
  fs.mkdirSync(userData);
  // Test nie ma sprawdzać aktualizacji na GitHubie.
  fs.writeFileSync(path.join(userData, "update-settings.json"), JSON.stringify({ autoCheck: false }));
});

// biome-ignore lint/correctness/noEmptyPattern: Playwright wymaga destrukturyzacji pierwszego argumentu przy użyciu info.
test.afterEach(async ({}, info) => {
  if (running && info.status !== info.expectedStatus) await shot(running.page, `BLAD-${info.title.slice(0, 30).replace(/[^\p{L}\d]+/gu, "-")}`).catch(() => {});
});

test.afterAll(async () => {
  const pids = [running?.pid, lastChild?.pid].filter((p): p is number => p !== undefined && isAlive(p));
  for (const pid of new Set(pids)) {
    if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"]);
    else process.kill(pid, "SIGKILL");
  }
  if (pids.length) await new Promise((r) => setTimeout(r, 1000));
  if (work && path.basename(work).startsWith(PREFIX)) fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
});

test("szyfruje jawne dane ze starszej wersji kluczem z sejfu systemu", async () => {
  let { page } = await start();
  const status = await page.evaluate(() => (window as any).electronAPI.deviceKeyStatus());
  console.log("[sejf]", JSON.stringify(status));
  test.skip(process.platform === "linux" && !status.available, "Linux bez keyringa");
  expect(status).toMatchObject({ available: true, enrolled: false });

  // Stan zapisany przez wersję sprzed skarbca: jawny profil w IndexedDB.
  await page.evaluate((state) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open("saldo-app-db", 1);
    open.onupgradeneeded = () => { if (!open.result.objectStoreNames.contains("app_state")) open.result.createObjectStore("app_state"); };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("app_state", "readwrite");
      tx.objectStore("app_state").put(state, "current");
      tx.oncomplete = () => { open.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }), buildDemoState());
  await page.reload();

  await expect(page.getByRole("heading", { name: "Zaszyfruj dane na tym komputerze" })).toBeVisible({ timeout: 30_000 });
  await shot(page, "01-szyfrowanie");
  await page.getByLabel(/^PIN do odblokowania/).fill(PIN);
  await page.getByLabel("Powtórz PIN").fill(PIN);
  await page.getByRole("button", { name: "Dalej" }).click();
  recoveryKey = (await page.getByTestId("recovery-key").innerText()).trim();
  await page.getByRole("checkbox").check();
  await page.getByLabel(/drugą grupę znaków/).fill(recoveryKey.split("-")[1]);
  const before = running!;
  fs.rmSync(portFile(), { force: true });
  await page.getByRole("button", { name: "Zaszyfruj dane" }).click();

  // Saldo uruchamia się samo ponownie, żeby skasować pliki bazy z jawnymi danymi (electron/storageScrub.cjs).
  await waitForExit(before.pid);
  await before.browser.close().catch(() => {});
  await connect();
  ({ page } = running!);
  await unlock(page, PIN);
  await enterProfile(page);
  expect(fs.readdirSync(userData).filter((n) => n.startsWith("vault-transfer"))).toEqual([]);
  expect(fs.existsSync(path.join(userData, "storage-scrub-v1.json"))).toBe(true);
  // Zostaje tylko celowa kopia sprzed szyfrowania (okres ochronny 3 dni).
  const leftovers = filesContaining(DEMO.markerName);
  expect(leftovers.filter((f) => !/^backups\/saldo-przed-szyfrowaniem-/.test(f))).toEqual([]);
  expect(leftovers).toHaveLength(1);

  // Plik z sekretem istnieje, ale nie zawiera jawnego JSON-a.
  const keyFile = fs.readFileSync(path.join(userData, "device-key-v1.bin"));
  expect(keyFile.includes("secret")).toBe(false);
});

test("liczy sumy i rysuje wykresy na znanych danych", async () => {
  const { page, errors } = running!;
  await expect(page.locator("#dash-income-total")).toBeVisible({ timeout: 15_000 });
  expect(await digits(page, "#dash-income-total")).toContain(DEMO.incomeText);
  expect(await digits(page, "#dash-expense-total")).toContain(DEMO.expenseText);

  const views: readonly (readonly [string, string, string?])[] = [
    ["02-start", "start"], ["03-transakcje", "transactions"], ["04-budzet", "plan", "budget"], ["05-platnosci", "plan", "payments"],
    ["06-cele", "plan", "goals"], ["07-majatek", "wealth", "netWorth"], ["08-kredyty", "wealth", "debts"], ["09-analizy", "analysis"],
  ];
  for (const [name, nav, tab] of views) {
    await page.locator(`#nav-${nav}`).click();
    if (tab) await page.locator(`#tab-${tab}`).click();
    await expect(page.locator("#main-content")).not.toBeEmpty();
    await page.waitForTimeout(1200); // animacja wykresów
    await shot(page, name);
    if (nav === "analysis") {
      await page.locator("#analysis-tab-forecast").click();
      await page.waitForTimeout(1200);
      await shot(page, "09-analizy-prognoza");
      const line = await page.locator("#cashflow-forecast-card .recharts-line-curve").getAttribute("d");
      expect(line).toMatch(/^M ?[\d.]+/);
      expect(line).not.toContain("NaN");
    }
    if (name === "07-majatek") {
      await expect(page.locator("#main-content").getByText(DEMO.netWorth).first()).toBeVisible();
      const chart = page.locator("#main-content svg.recharts-surface").first();
      await chart.scrollIntoViewIfNeeded();
      const box = (await chart.boundingBox())!;
      expect(box.width).toBeGreaterThan(100);
      expect(box.height).toBeGreaterThan(50);
    }
  }
  expect(errors).toEqual([]);
});

test("otwiera wyciąg CSV w Windows-1250 podany przez system i importuje go bez zniekształceń", async () => {
  const { page } = running!;
  const file = path.join(work, "wyciąg grudzień.csv");
  fs.writeFileSync(file, encodeWindows1250(DEMO.csv));
  openWithApp(file);
  const dialog = page.getByRole("dialog", { name: "Import historii transakcji bankowych" });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await dialog.getByRole("button", { name: /Generuj podgląd/ }).click();
  await shot(page, "10-import-csv");
  await dialog.locator("#btn-confirm-import").click();
  await expect(dialog).toHaveCount(0);
  await page.locator("#nav-transactions").click();
  await expect(page.locator("#tx-table").getByText(DEMO.csvName)).toBeVisible();
  await expect(page.locator("#tx-table").getByText(/1\s?234,56/)).toBeVisible();
});

test("odczytuje wyciąg PDF", async () => {
  const { page } = running!;
  const file = path.join(work, "wyciag.pdf");
  fs.writeFileSync(file, createStatementPdf());
  openWithApp(file);
  const dialog = page.getByRole("dialog", { name: "Import historii transakcji bankowych" });
  await expect(dialog.locator("#btn-confirm-import")).toBeVisible({ timeout: 30_000 });
  await shot(page, "11-import-pdf");
  await dialog.locator("#btn-confirm-import").click();
  await expect(page.locator("#tx-table").getByText(DEMO.pdfName)).toBeVisible();
  await expect(page.locator("#tx-table").getByText(/87,65/)).toBeVisible();
});

test("po zamknięciu nowe wpisy nie leżą na dysku jawnie, a PIN pilnuje dostępu", async () => {
  const added = "Qwxz ostatni wpis";
  {
    const { page } = running!;
    await page.locator("#btn-quick-add-tx").click();
    await page.locator("#input-tx-name").fill(added);
    // Jak z klawiatury: maszyny testowe mają angielski system, a tam pole liczbowe gubiło przecinek (1999 zamiast 19,99).
    await page.locator("#input-tx-amount").pressSequentially("19,99");
    expect(await page.locator("#input-tx-amount").inputValue()).toBe("19.99");
    await page.locator("#btn-tx-submit").click();
    await expect(page.locator("#tx-table").getByText(added)).toBeVisible();
  }
  await quit(running!); // od razu po zapisie

  for (const text of [added, DEMO.csvName, DEMO.pdfName, recoveryKey]) expect(filesContaining(text), text).toEqual([]);

  const { page } = await start();
  await unlock(page, "111111");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.locator("#app-root-shell")).toHaveCount(0);
  await shot(page, "12-odblokowanie");
  await unlock(page, PIN);
  await enterProfile(page);
  await page.locator("#nav-transactions").click();
  await expect(page.locator("#tx-table").getByText(added)).toBeVisible();
});

test("plik otwarty przy zablokowanym skarbcu czeka na odblokowanie", async () => {
  await quit(running!);
  const file = path.join(work, "drugi.csv");
  fs.writeFileSync(file, "Data;Kwota;Tytuł\n2026-11-04;-11,22;Qwxz po odblokowaniu\n");
  const { page } = await start(process.platform === "darwin" ? [] : [file]);
  if (process.platform === "darwin") {
    await expect(page.getByRole("heading", { name: "Odblokuj Saldo" })).toBeVisible({ timeout: 30_000 });
    openWithApp(file);
    await page.waitForTimeout(2000);
  }
  await unlock(page, PIN);
  await enterProfile(page);
  const dialog = page.getByRole("dialog", { name: "Import historii transakcji bankowych" });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Escape");
});

test("bez pliku z sejfu dane otwiera tylko klucz odzyskiwania", async () => {
  await quit(running!);
  fs.rmSync(path.join(userData, "device-key-v1.bin"));
  const { page } = await start();
  await expect(page.getByRole("heading", { name: "Odzyskaj dostęp" })).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Klucz odzyskiwania").fill("AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AA");
  await page.getByRole("button", { name: "Odblokuj" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByLabel("Klucz odzyskiwania").fill(recoveryKey);
  await page.getByRole("button", { name: "Odblokuj" }).click();
  await enterProfile(page);
  await page.locator("#nav-transactions").click();
  await expect(page.locator("#tx-table").getByText("Qwxz ostatni wpis")).toBeVisible();
  await quit(running!);
});

/** „Otwórz za pomocą”: macOS przez LaunchServices, Windows i Linux przez drugie uruchomienie z argumentem. */
function openWithApp(file: string) {
  if (process.platform === "darwin") {
    execFileSync("open", ["-a", path.resolve(BIN!, "../../.."), file]);
  } else {
    spawnSync(BIN!, [...appArgs().filter((a) => !a.startsWith("--remote-debugging")), file], { timeout: 20_000 });
  }
}
