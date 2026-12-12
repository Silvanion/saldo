import { test, expect, Page, BrowserContext } from "@playwright/test";
import fs from "fs";
import os from "os";
import path from "path";

// Tryb w pełni lokalny: bez AI, bez Firebase, bez żadnej sieci poza własnym serwerem aplikacji.
// Testy przechodzą prawdziwą ścieżkę „Rozpocznij” (nie tryb demo, którego używają pozostałe e2e)
// i pilnują, że aplikacja nie wysyła ani jednego żądania poza localhost ani nie dociąga paczki Firebase.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

type Guard = { external: string[]; firebaseChunks: string[]; pageErrors: string[] };

async function installNetworkGuard(context: BrowserContext, page: Page): Promise<Guard> {
  const guard: Guard = { external: [], firebaseChunks: [], pageErrors: [] };
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === "data:" || url.protocol === "blob:" || LOCAL_HOSTS.has(url.hostname)) {
      if (/vendor-firebase/.test(url.pathname)) guard.firebaseChunks.push(url.pathname);
      return route.continue();
    }
    guard.external.push(`${route.request().method()} ${url.origin}${url.pathname}`);
    return route.abort("blockedbyclient");
  });
  page.on("pageerror", (err) => guard.pageErrors.push(err.message));
  return guard;
}

async function onboardLocal(page: Page, name: string, opts: { pin?: string } = {}) {
  await page.goto("/");
  await page.locator("#btn-onboarding-start").click();
  await page.locator("#input-onboarding-name").fill(name);
  await page.locator("#btn-onboarding-profile-next").click();
  const wizard = page.locator("#onboarding-wizard");
  if (opts.pin) {
    for (const round of [0, 1]) {
      for (const digit of opts.pin) {
        await wizard.getByRole("button", { name: digit, exact: true }).click();
      }
      if (round === 0) await expect(page.getByRole("heading", { name: "Powtórz kod PIN" })).toBeVisible();
    }
  } else {
    await page.locator("#btn-onboarding-skip-pin").click();
  }
  await expect(page.locator("#app-root-shell")).toBeVisible({ timeout: 15_000 });
}

async function addTransaction(page: Page, name: string, amount: string, currency?: string) {
  await page.locator("#nav-transactions").click();
  await page.locator("#btn-quick-add-tx").click();
  await page.locator("#input-tx-name").fill(name);
  await page.locator("#input-tx-amount").fill(amount);
  if (currency) await page.locator("#select-tx-currency").selectOption(currency);
  await page.locator("#btn-tx-submit").click();
  await expect(page.locator("#tx-table").getByText(name)).toBeVisible();
}

const EXPORT_PASSWORD = "haslo-eksportu-e2e-123";

async function readStoredState(page: Page): Promise<{ idb: string; ls: string }> {
  return page.evaluate(
    () =>
      new Promise<{ idb: string; ls: string }>((resolve, reject) => {
        const open = indexedDB.open("saldo-app-db");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction("app_state").objectStore("app_state").get("current");
          get.onsuccess = () =>
            resolve({ idb: JSON.stringify(get.result ?? null), ls: localStorage.getItem("saldo-local-fallback-v2") ?? "" });
          get.onerror = () => reject(get.error);
        };
      })
  );
}

let guard: Guard;

test.beforeEach(async ({ context, page }) => {
  guard = await installNetworkGuard(context, page);
});

test.afterEach(async ({}, testInfo) => {
  if (testInfo.annotations.some((a) => a.type === "allows-firebase-chunk")) return;
  expect(guard.external, "żądania poza localhost w trybie lokalnym").toEqual([]);
  expect(guard.firebaseChunks, "paczka Firebase nie powinna się ładować bez logowania").toEqual([]);
  expect(guard.pageErrors, "nieobsłużone wyjątki na stronie").toEqual([]);
});

test.describe("Tryb w pełni lokalny — ścieżki podstawowe", () => {
  test("onboarding „Rozpocznij” tworzy lokalny profil i otwiera wszystkie widoki bez sieci zewnętrznej", async ({ page }) => {
    await onboardLocal(page, "Profil lokalny E2E");
    for (const view of ["dashboard", "transactions", "payments", "budget", "goals", "analysis", "debts", "settings", "help"]) {
      await page.locator(`#nav-${view}`).click();
      await expect(page.locator("main")).toBeVisible();
    }
    // Odśwież: profil bez PIN otwiera się od razu z IndexedDB, bez ekranu powitalnego.
    await page.reload();
    await expect(page.locator("#app-root-shell")).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("#onboarding-wizard")).toHaveCount(0);
  });

  test("transakcja, płatność i cel zostają zapisane w IndexedDB i przetrwają przeładowanie", async ({ page }) => {
    await onboardLocal(page, "Trwałość E2E");
    // Bez konta Google nagłówek nie może twierdzić, że dane są „zsynchronizowane”.
    await expect(page.locator("#header-sync-status")).toHaveAttribute("title", /tylko na tym urządzeniu/);
    await addTransaction(page, "E2E lokalne zakupy", "123");

    await page.locator("#nav-payments").click();
    await page.locator("#btn-add-payment").click();
    await page.locator("#input-payment-name").fill("E2E lokalny rachunek");
    await page.locator("#input-payment-amount").fill("89");
    await page.locator("#btn-payment-submit").click();
    await expect(page.locator("#payments-view-container").getByText("E2E lokalny rachunek").first()).toBeVisible();

    await page.locator("#nav-goals").click();
    await page.locator("#btn-add-goal").click();
    await page.locator("#input-goal-name").fill("E2E lokalny cel");
    await page.locator("#input-goal-target").fill("5000");
    await page.locator("#btn-goal-submit").click();
    await expect(page.locator("#goals-view-container").getByText("E2E lokalny cel").first()).toBeVisible();

    const stored = await readStoredState(page);
    for (const needle of ["E2E lokalne zakupy", "E2E lokalny rachunek", "E2E lokalny cel"]) {
      expect(stored.idb).toContain(needle);
    }

    await page.reload();
    await expect(page.locator("#app-root-shell")).toBeVisible({ timeout: 15_000 });
    await page.locator("#nav-transactions").click();
    await expect(page.locator("#tx-table").getByText("E2E lokalne zakupy")).toBeVisible();
    await page.locator("#nav-payments").click();
    await expect(page.locator("#payments-view-container").getByText("E2E lokalny rachunek").first()).toBeVisible();
    await page.locator("#nav-goals").click();
    await expect(page.locator("#goals-view-container").getByText("E2E lokalny cel").first()).toBeVisible();
  });

  test("profil z PIN z onboardingu: dane na dysku są zaszyfrowane, po przeładowaniu wymagany PIN", async ({ page }) => {
    await onboardLocal(page, "PIN E2E", { pin: "1357" });
    await addTransaction(page, "E2E tajna transakcja", "77");

    const stored = await readStoredState(page);
    expect(stored.idb).not.toContain("E2E tajna transakcja");
    expect(stored.ls).not.toContain("E2E tajna transakcja");

    // Zaszyfrowana kopia: osobne hasło eksportu, bez jawnego tekstu.
    await page.locator("#nav-settings").click();
    await page.locator("#btn-settings-tab-backup").click();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Eksport zaszyfrowanej kopii" }).click();
    await page.getByLabel("Hasło", { exact: true }).fill(EXPORT_PASSWORD);
    await page.getByLabel("Powtórz hasło").fill(EXPORT_PASSWORD);
    await page.getByRole("button", { name: "Zaszyfruj i zapisz" }).click();
    const download = await downloadPromise;
    const encryptedPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "saldo-e2e-")), "zaszyfrowana.json");
    await download.saveAs(encryptedPath);
    expect(fs.readFileSync(encryptedPath, "utf8")).not.toContain("E2E tajna transakcja");

    await page.reload();
    await expect(page.locator("#unlock-modal")).toBeVisible({ timeout: 15_000 });
    await page.locator("#input-unlock-pin").fill("1357");
    await page.locator("#btn-unlock-submit").click();
    await expect(page.locator("#unlock-modal")).not.toBeVisible();
    await page.locator("#nav-transactions").click();
    await expect(page.locator("#tx-table").getByText("E2E tajna transakcja")).toBeVisible();
  });

  test("kopia czytelna JSON → przywrócenie z ekranu powitalnego na nowym urządzeniu", async ({ page, browser }, testInfo) => {
    await onboardLocal(page, "Kopia E2E");
    await addTransaction(page, "E2E transakcja w kopii", "250");

    await page.locator("#nav-settings").click();
    await page.locator("#btn-settings-tab-backup").click();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Eksport czytelnych danych" }).click();
    await page.locator("#confirm-modal").getByRole("button", { name: "Eksportuj" }).click();
    const download = await downloadPromise;
    // Ścieżka tylko ASCII: setInputFiles zawiesza się na ścieżkach z polskimi znakami (katalog test-results
    // dziedziczy nazwę testu), co wyglądało jak błąd aplikacji, a nim nie jest.
    const backupPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "saldo-e2e-")), "kopia.json");
    await download.saveAs(backupPath);
    expect(fs.readFileSync(backupPath, "utf8")).toContain("E2E transakcja w kopii");

    // „Nowe urządzenie”: świeży kontekst przeglądarki bez IndexedDB i localStorage.
    const fresh = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
    const freshPage = await fresh.newPage();
    const freshGuard = await installNetworkGuard(fresh, freshPage);
    await freshPage.goto("/");
    await expect(freshPage.locator("#btn-onboarding-start")).toBeVisible({ timeout: 15_000 });

    await freshPage.locator("#onboarding-backup-input").setInputFiles(backupPath);
    await expect(freshPage.locator("#app-root-shell")).toBeVisible({ timeout: 15_000 });
    await freshPage.locator("#nav-transactions").click();
    await expect(freshPage.locator("#tx-table").getByText("E2E transakcja w kopii")).toBeVisible();
    // Po przeładowaniu przywrócone dane nadal są na „nowym urządzeniu”.
    await freshPage.reload();
    await freshPage.locator("#nav-transactions").click();
    await expect(freshPage.locator("#tx-table").getByText("E2E transakcja w kopii")).toBeVisible();
    expect(freshGuard.external).toEqual([]);
    expect(freshGuard.pageErrors).toEqual([]);
    await fresh.close();
  });

  test("profil tylko w PLN nie łączy się z NBP; pierwsza transakcja w EUR pobiera tabelę i pokazuje jej datę", async ({ page }) => {
    const nbpCalls: string[] = [];
    // page.route ma pierwszeństwo przed strażnikiem sieci z kontekstu: NBP jest jedynym dozwolonym hostem.
    await page.route("https://api.nbp.pl/**", (route) => {
      nbpCalls.push(route.request().url());
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify([{ table: "A", no: "240/A/NBP/2026", effectiveDate: "2026-12-11", rates: [
          { currency: "euro", code: "EUR", mid: 4.2134 }, { currency: "dolar amerykański", code: "USD", mid: 3.6512 },
        ] }]),
      });
    });
    await onboardLocal(page, "Waluty E2E");
    await addTransaction(page, "E2E zakupy w PLN", "20");
    expect(nbpCalls, "profil jednowalutowy (PLN) nie powinien odpytywać NBP").toEqual([]);

    await addTransaction(page, "E2E kawa w Berlinie", "10", "EUR");
    await expect(page.locator("#tx-table").getByText(/10,00\s*€/)).toBeVisible();
    await expect.poll(() => nbpCalls.length).toBe(1);

    await page.locator("#btn-quick-add-tx").click();
    await page.locator("#select-tx-currency").selectOption("EUR");
    await expect(page.locator("#tx-rate-info")).toContainText("kursie NBP z 11.12.2026");
  });

  test("bez dostępu do NBP przeliczenie działa na kursach przybliżonych i UI to mówi", async ({ page }) => {
    const nbpCalls: string[] = [];
    await page.route("https://api.nbp.pl/**", (route) => { nbpCalls.push(route.request().url()); return route.abort("internetdisconnected"); });
    await onboardLocal(page, "Waluty offline E2E");
    await addTransaction(page, "E2E kawa offline", "10", "EUR");
    await expect.poll(() => nbpCalls.length).toBe(1);
    await page.locator("#nav-dashboard").click();
    await page.locator("#nav-analysis").click();
    await expect(page.locator("main")).toBeVisible();
    await page.locator("#btn-quick-add-tx").click();
    await page.locator("#select-tx-currency").selectOption("USD");
    await expect(page.locator("#tx-rate-info")).toContainText("Kurs przybliżony");
  });
});

test.describe("Tryb w pełni lokalny — regresje błędów z przeglądu 2026-12-12", () => {
  test("reset danych działa bez serwera /api (Android, hosting statyczny, PWA offline)", async ({ page }) => {
    await onboardLocal(page, "Reset E2E");
    await addTransaction(page, "E2E do usunięcia", "5");
    // Hosting statyczny (Firebase Hosting, Capacitor) nie ma endpointu /api: reset nie może go wołać.
    const apiCalls: string[] = [];
    await page.route("**/api/**", (route) => { apiCalls.push(route.request().url()); return route.fulfill({ status: 404, body: "Not Found" }); });
    await page.locator("#nav-settings").click();
    await page.locator("#btn-settings-tab-backup").click();
    await page.locator("#btn-reset-db-data").click();
    await page.locator("#confirm-modal").getByRole("button", { name: "Zresetuj dane" }).click();
    await expect(page.locator("#btn-onboarding-start")).toBeVisible({ timeout: 5_000 });
    expect(apiCalls).toEqual([]);
    // IndexedDB jest asynchroniczne: czekamy na zatwierdzenie (kopia w localStorage jest już zapisana synchronicznie).
    await expect.poll(async () => (await readStoredState(page)).idb).not.toContain("E2E do usunięcia");
    // Po przeładowaniu dane nadal są usunięte.
    await page.reload();
    await expect(page.locator("#btn-onboarding-start")).toBeVisible({ timeout: 15_000 });
  });

  test("eksport czytelnych danych pobiera dokładnie jeden plik", async ({ page }) => {
    await onboardLocal(page, "Eksport E2E");
    const downloads: string[] = [];
    page.on("download", (d) => downloads.push(d.suggestedFilename()));
    await page.locator("#nav-settings").click();
    await page.locator("#btn-settings-tab-backup").click();
    await page.getByRole("button", { name: "Eksport czytelnych danych" }).click();
    await page.locator("#confirm-modal").getByRole("button", { name: "Eksportuj" }).click();
    await page.waitForTimeout(1_500);
    expect(downloads).toHaveLength(1);
  });

  test("zaszyfrowana kopia profilu bez PIN-u: hasło eksportu, zero jawnego tekstu, przywrócenie na nowym urządzeniu", async ({ page, browser }, testInfo) => {
    await onboardLocal(page, "Szyfr E2E");
    await addTransaction(page, "E2E jawny tekst", "13");
    await page.locator("#nav-settings").click();
    await page.locator("#btn-settings-tab-backup").click();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Eksport zaszyfrowanej kopii" }).click();
    await page.getByLabel("Hasło", { exact: true }).fill(EXPORT_PASSWORD);
    await page.getByLabel("Powtórz hasło").fill(EXPORT_PASSWORD);
    await page.getByRole("button", { name: "Zaszyfruj i zapisz" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("saldo-kopia-zaszyfrowana.json");
    const backupPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "saldo-e2e-")), "szyfr.json");
    await download.saveAs(backupPath);
    const content = fs.readFileSync(backupPath, "utf8");
    expect(content).not.toContain("E2E jawny tekst");
    expect(content).not.toContain("Szyfr E2E");

    const fresh = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
    const freshPage = await fresh.newPage();
    await freshPage.goto("/");
    await expect(freshPage.locator("#btn-onboarding-start")).toBeVisible({ timeout: 15_000 });
    await freshPage.locator("#onboarding-backup-input").setInputFiles(backupPath);
    await freshPage.getByLabel("Hasło", { exact: true }).fill(EXPORT_PASSWORD + "x");
    await freshPage.getByRole("button", { name: "Otwórz kopię" }).click();
    await expect(freshPage.getByRole("alert")).toContainText("Nieprawidłowe hasło");
    await freshPage.getByLabel("Hasło", { exact: true }).fill(EXPORT_PASSWORD);
    await freshPage.getByRole("button", { name: "Otwórz kopię" }).click();
    await expect(freshPage.locator("#app-root-shell")).toBeVisible({ timeout: 15_000 });
    await freshPage.locator("#nav-transactions").click();
    await expect(freshPage.locator("#tx-table").getByText("E2E jawny tekst")).toBeVisible();
    await fresh.close();
  });

  test("szybkie wpisanie PIN w onboardingu nie gubi cyfr", async ({ page }) => {
    await page.goto("/");
    await page.locator("#btn-onboarding-start").click();
    await page.locator("#input-onboarding-name").fill("Szybki PIN E2E");
    await page.locator("#btn-onboarding-profile-next").click();
    await expect(page.locator("#btn-onboarding-skip-pin")).toBeVisible();
    // Osiem stuknięć jedno po drugim, bez czekania na ekran „Powtórz kod PIN” (pojawia się 150 ms po 4. cyfrze).
    const wizard = page.locator("#onboarding-wizard");
    for (const digit of "13571357") await wizard.getByRole("button", { name: digit, exact: true }).click();
    await expect(page.locator("#app-root-shell")).toBeVisible({ timeout: 5_000 });
  });

  test("„Połącz z Google” bez internetu pokazuje komunikat o braku sieci, a nie o kluczu API", async ({ page, context }) => {
    test.info().annotations.push({ type: "allows-firebase-chunk", description: "test celowo próbuje logowania" });
    test.skip(process.env.VITE_DISABLE_FIREBASE === "true", "Build bez Firebase nie ma przycisku logowania Google.");
    await onboardLocal(page, "Google offline E2E");
    await page.locator("#nav-settings").click();
    await page.locator("#btn-settings-tab-cloud").click();
    await context.setOffline(true);
    await page.locator("#btn-google-drive-connect").click();
    await expect(page.getByText(/Błąd autoryzacji z usługą Google/)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Brak połączenia z internetem/)).toBeVisible();
    await expect(page.getByText(/VITE_FIREBASE_API_KEY/)).toHaveCount(0);
    await context.setOffline(false);
  });
});

test.describe("Tryb w pełni lokalny — trwałość zapisu", () => {
  // Zmiana widoczna na ekranie musi przetrwać natychmiastowe przeładowanie / zamknięcie strony.
  // Przed poprawką UI aktualizował się przed zapisem, a kopia w localStorage powstawała dopiero po IndexedDB.
  test("transakcja przetrwa przeładowanie zaraz po zapisie", async ({ page }) => {
    await onboardLocal(page, "Trwałość E2E");
    for (let i = 1; i <= 3; i++) {
      await addTransaction(page, `E2E natychmiast ${i}`, String(10 + i));
      await page.reload();
      await expect(page.locator("#app-root-shell")).toBeVisible({ timeout: 15_000 });
      await page.locator("#nav-transactions").click();
      for (let j = 1; j <= i; j++) await expect(page.locator("#tx-table").getByText(`E2E natychmiast ${j}`)).toBeVisible();
    }
  });

  test("reset danych przetrwa przeładowanie zaraz po potwierdzeniu", async ({ page }) => {
    await onboardLocal(page, "Reset natychmiast E2E");
    await addTransaction(page, "E2E reset natychmiast", "5");
    await page.locator("#nav-settings").click();
    await page.locator("#btn-settings-tab-backup").click();
    await page.locator("#btn-reset-db-data").click();
    await page.locator("#confirm-modal").getByRole("button", { name: "Zresetuj dane" }).click();
    await expect(page.locator("#btn-onboarding-start")).toBeVisible({ timeout: 5_000 });
    await page.reload();
    await expect(page.locator("#btn-onboarding-start")).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("Tryb w pełni lokalny — zamknięcie karty w trakcie zapisu", () => {
  test("przeglądarka pyta przed zamknięciem karty, dopóki zapis nie jest trwały", async ({ page }) => {
    await onboardLocal(page, "Zamknięcie karty E2E");
    // Pełny localStorage + IndexedDB odpowiadające z opóźnieniem: zapis trwa ~1,5 s.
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
    await addTransaction(page, "E2E karta", "3");
    await expect(page.locator("#header-sync-status")).toHaveAttribute("data-saving", "true");
    const dialog = page.waitForEvent("dialog");
    await page.close({ runBeforeUnload: true });
    const shown = await dialog;
    expect(shown.type()).toBe("beforeunload");
    await shown.dismiss(); // użytkownik zostaje na stronie
    await expect(page.locator("#header-sync-status")).toHaveAttribute("data-saving", "false", { timeout: 5_000 });
    expect((await readStoredState(page)).idb).toContain("E2E karta");
  });
});
