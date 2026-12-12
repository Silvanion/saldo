import { test, expect, Page, BrowserContext } from "@playwright/test";
import fs from "fs";
import os from "os";
import path from "path";

// Tryb w pełni lokalny: bez AI, bez Firebase, bez żadnej sieci poza własnym serwerem aplikacji.
// Testy przechodzą prawdziwą ścieżkę „Rozpocznij” (nie tryb demo, którego używają pozostałe e2e)
// i pilnują, że aplikacja nie wysyła ani jednego żądania poza localhost ani nie dociąga paczki Firebase.
//
// Testy oznaczone test.fail() opisują ZNANE błędy znalezione w tym przeglądzie. Przechodzą, dopóki błąd
// istnieje; po naprawie Playwright zgłosi je jako „unexpectedly passed” — wtedy usuń test.fail().
// SHOW_KNOWN_BUGS=1 uruchamia je jak zwykłe testy, żeby zobaczyć rzeczywisty komunikat błędu.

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

  test("transakcja w obcej walucie działa bez dostępu do api.nbp.pl", async ({ page }) => {
    await onboardLocal(page, "Waluty E2E");
    await addTransaction(page, "E2E kawa w Berlinie", "10", "EUR");
    await expect(page.locator("#tx-table").getByText(/10,00\s*€/)).toBeVisible();
    await page.locator("#nav-dashboard").click();
    await page.locator("#nav-analysis").click();
    await expect(page.locator("main")).toBeVisible();
  });
});

test.describe("Tryb w pełni lokalny — znane błędy (test.fail do czasu naprawy)", () => {
  test("reset danych działa bez serwera /api (Android, hosting statyczny, PWA offline)", async ({ page }) => {
    test.fail(!process.env.SHOW_KNOWN_BUGS, "BŁĄD: reset wywołuje POST /api/state/reset; bez serwera Express kończy się „Nie udało się zresetować bazy danych”.");
    await onboardLocal(page, "Reset E2E");
    await addTransaction(page, "E2E do usunięcia", "5");
    // Hosting statyczny (Firebase Hosting, Capacitor) nie ma endpointu /api.
    await page.route("**/api/state/reset", (route) => route.fulfill({ status: 404, body: "Not Found" }));
    await page.locator("#nav-settings").click();
    await page.locator("#btn-settings-tab-backup").click();
    await page.locator("#btn-reset-db-data").click();
    await page.locator("#confirm-modal").getByRole("button", { name: "Zresetuj dane" }).click();
    await expect(page.locator("#btn-onboarding-start")).toBeVisible({ timeout: 5_000 });
  });

  test("eksport czytelnych danych pobiera dokładnie jeden plik", async ({ page }) => {
    test.fail(!process.env.SHOW_KNOWN_BUGS, "BŁĄD: onConfirm zapisuje saldo-kopia-czytelna.json, a potem onExportData() pobiera drugi, identyczny plik.");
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

  test("„Eksport zaszyfrowanej kopii” profilu bez PIN nie zapisuje danych jawnym tekstem", async ({ page }, testInfo) => {
    test.fail(!process.env.SHOW_KNOWN_BUGS, "BŁĄD: prepareStateForRemoteSave zwraca profil bez PIN bez zmian, więc plik „zaszyfrowany” jest jawny i nie ma ostrzeżenia.");
    await onboardLocal(page, "Szyfr E2E");
    await addTransaction(page, "E2E jawny tekst", "13");
    await page.locator("#nav-settings").click();
    await page.locator("#btn-settings-tab-backup").click();
    const downloadPromise = page.waitForEvent("download", { timeout: 5_000 }).catch(() => null);
    await page.getByRole("button", { name: "Eksport zaszyfrowanej kopii" }).click();
    const download = await downloadPromise;
    if (download) {
      const p = testInfo.outputPath("zaszyfrowana.json");
      await download.saveAs(p);
      expect(fs.readFileSync(p, "utf8")).not.toContain("E2E jawny tekst");
    }
  });

  test("szybkie wpisanie PIN w onboardingu nie gubi cyfr", async ({ page }) => {
    test.fail(!process.env.SHOW_KNOWN_BUGS, "BŁĄD: przez 150 ms po 4. cyfrze kolejne cyfry dopisują się do PIN-u (max 6), a nie do potwierdzenia — profil nie powstaje.");
    await page.goto("/");
    await page.locator("#btn-onboarding-start").click();
    await page.locator("#input-onboarding-name").fill("Szybki PIN E2E");
    await page.locator("#btn-onboarding-profile-next").click();
    await expect(page.locator("#btn-onboarding-skip-pin")).toBeVisible();
    // Osiem stuknięć w jednej serii, jak przy szybkim wpisywaniu na telefonie.
    await page.evaluate(() => {
      const wizard = document.getElementById("onboarding-wizard")!;
      const buttons = Array.from(wizard.querySelectorAll("button"));
      for (const digit of "13571357") buttons.find((b) => b.textContent?.trim() === digit)!.click();
    });
    await expect(page.locator("#app-root-shell")).toBeVisible({ timeout: 5_000 });
  });

  test("„Połącz z Google” bez internetu pokazuje komunikat o braku sieci, a nie o kluczu API", async ({ page, context }) => {
    test.info().annotations.push({ type: "allows-firebase-chunk", description: "test celowo próbuje logowania" });
    test.fail(!process.env.SHOW_KNOWN_BUGS, "BŁĄD: offline UI pokazuje „brak poprawnego VITE_FIREBASE_API_KEY”, choć klucz jest poprawny, a brakuje sieci.");
    await onboardLocal(page, "Google offline E2E");
    await page.locator("#nav-settings").click();
    await page.locator("#btn-settings-tab-cloud").click();
    await context.setOffline(true);
    await page.locator("#btn-google-drive-connect").click();
    const alert = page.getByText(/Błąd autoryzacji z usługą Google/).locator("..");
    await expect(alert).toBeVisible({ timeout: 10_000 });
    await expect(alert).not.toContainText("VITE_FIREBASE_API_KEY");
    await expect(alert).toContainText(/internet|sieci|offline/i);
    await context.setOffline(false);
  });
});
