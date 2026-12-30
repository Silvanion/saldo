import { test, expect, type Page } from "@playwright/test";
import { navigateToView, readStoredState, setupApp } from "./helpers";

/** Usterki z przeklikania 30.12.2026, sprawdzone tak, jak widzi je użytkownik. */

const isoDaysAgo = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const plainText = async (page: Page, selector: string) => (await page.locator(selector).innerText()).replace(/\s/g, " ");

async function addAccount(page: Page, balance: string) {
  await navigateToView(page, "settings", { tab: "accounts" });
  if (await page.locator("#btn-open-add-account").isVisible()) await page.locator("#btn-open-add-account").click();
  await page.locator("#input-account-name").fill("Konto osobiste");
  await page.locator("#input-account-balance").fill(balance);
  await page.locator("#btn-save-new-account").click();
}

test("import starszych operacji nie zmienia podanego stanu konta", async ({ page }) => {
  await setupApp(page);
  await addAccount(page, "5000,50");
  await expect(page.getByText(/Stan obejmuje operacje do/)).toBeVisible();

  await navigateToView(page, "transactions");
  const csv = `Data;Kwota;Tytuł\n${isoDaysAgo(20)};9200,00;Pensja\n${isoDaysAgo(5)};-3048,14;Remont`;
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], "wyciag.csv", { type: "text/csv" }));
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true }));
  }, csv);
  const preview = page.getByRole("button", { name: /podgląd/i });
  await preview.click();
  await expect(page.locator("#import-stated-balance")).toBeVisible();
  expect(await plainText(page, "#import-balance-after")).toBe("5000,50 zł");
  await page.locator("#btn-confirm-import").click();

  await navigateToView(page, "settings", { tab: "accounts" });
  expect(await plainText(page, "[id^=account-balance-]")).toBe("5000,50 zł");
});

test("wczytanie kopii da się cofnąć z komunikatu i z Ustawień", async ({ page }) => {
  await setupApp(page, { profileName: "Przed kopią" });
  const backup = {
    profiles: [{ id: "z-kopii", name: "Z kopii", kind: "personal", currency: "PLN", transactions: [], payments: [], goals: [], investments: [], budgets: {} }],
    activeProfileId: "z-kopii", schemaVersion: 1, updatedAt: "2026-12-01T00:00:00.000Z"
  };
  const restore = async () => {
    await navigateToView(page, "settings", { tab: "backup" });
    await page.locator("#local-backup-file-input").setInputFiles({ name: "kopia.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) });
    await page.getByRole("button", { name: "Nadpisz dane i przywróć" }).click();
    await page.locator("#confirm-modal").getByRole("button", { name: "Importuj i nadpisz" }).click();
    await expect.poll(async () => (await readStoredState(page)).idb).toContain("Z kopii");
  };
  const expectUndone = async () => {
    await expect.poll(async () => (await readStoredState(page)).idb).toContain("Przed kopią");
    expect((await readStoredState(page)).idb).not.toContain("Z kopii");
    await expect(page.locator("#btn-undo-restore")).toHaveCount(0);
  };

  await restore();
  await page.getByRole("button", { name: "Cofnij", exact: true }).click();
  await expectUndone();
  await restore();
  await page.locator("#btn-undo-restore").click();
  await expectUndone();
});

test("tryb demonstracyjny ma dane, niczego nie zapisuje i nie pokazuje prawdziwych profili", async ({ page }) => {
  await page.goto("/");
  await page.locator("#btn-onboarding-demo").click();
  await expect(page.locator("#demo-banner")).toBeVisible();
  for (const [view, text] of [["transactions", "Biedronka"], ["payments", "Ubezpieczenie OC/AC"], ["goals", "Wakacje w Portugalii"], ["debts", "Kredyt hipoteczny"]] as const) {
    await navigateToView(page, view);
    await expect(page.locator("#main-content").getByText(text).first()).toBeVisible();
  }
  for (const tab of ["backup", "security", "automation"]) {
    await navigateToView(page, "settings", { tab });
    await expect(page.locator("#settings-demo-notice")).toBeVisible();
  }
  await page.locator("#btn-end-demo").click();
  await expect(page.locator("#btn-onboarding-start")).toBeVisible();
  expect((await readStoredState(page)).idb).not.toContain("demo-profile");

  await setupApp(page, { profileName: "Prawdziwy profil" });
  const before = (await readStoredState(page)).idb;
  await openProfileSelection(page);
  await page.getByRole("button", { name: /trybie demonstracyjnym/ }).click();
  await navigateToView(page, "settings", { tab: "profiles" });
  await expect(page.locator("#settings-panel").getByText("Dane przykładowe").first()).toBeVisible();
  await expect(page.getByText("Prawdziwy profil")).toHaveCount(0);
  await page.locator("#btn-end-demo").click();
  await expect(page.getByText("Prawdziwy profil").first()).toBeVisible();
  expect(JSON.parse((await readStoredState(page)).idb).profiles).toEqual(JSON.parse(before).profiles);
});

async function openProfileSelection(page: Page) {
  await page.getByRole("button", { name: /menu profilu i akcji/ }).click();
  await page.getByRole("menuitem", { name: /Przełącz profil/ }).click();
}

test("raporty prowadzą do kopii zamiast zapisywać jawny plik", async ({ page }) => {
  await setupApp(page);
  await page.getByRole("button", { name: /menu profilu i akcji/ }).click();
  await page.getByRole("menuitem", { name: /Raporty i eksport/ }).click();
  await page.getByText("Kopia bazy", { exact: true }).click();
  await page.locator("#btn-open-backup-settings").click();
  await expect(page.getByRole("heading", { name: "Zapisz kopię" })).toBeVisible();
});

test("wklejony wyciąg: waluta konta, wiersz bez daty odrzucony, nowy widok od góry", async ({ page }) => {
  // Konto w EUR uruchamia pobranie kursów. Tabela przychodzi dopiero przy otwartym oknie i nie może go zamknąć.
  let sendRates = () => {};
  const ratesReady = new Promise<void>((resolve) => { sendRates = resolve; });
  await page.route("**/api.nbp.pl/**", async (route) => {
    await ratesReady;
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: [{ table: "A", no: "1/A/NBP/2026", effectiveDate: isoDaysAgo(0), rates: [{ code: "EUR", mid: 4.5 }] }]
    });
  });
  await setupApp(page);
  await navigateToView(page, "settings", { tab: "accounts" });
  await page.locator("#input-account-name").fill("Konto walutowe");
  await page.locator("#select-account-currency").selectOption("EUR");
  await page.locator("#btn-save-new-account").click();

  await navigateToView(page, "transactions");
  await page.locator("#btn-import-csv").click();
  await page.getByRole("button", { name: /Wklej tekst/ }).click();
  await page.getByPlaceholder(/Wklej historię/).fill(`${isoDaysAgo(3)};Hotel Berlin;-120,00\nTaksówka;-30,00`);
  sendRates();
  await expect.poll(() => page.evaluate(() => JSON.stringify(localStorage))).toContain("1/A/NBP/2026");
  await page.waitForTimeout(1000);
  await page.getByRole("button", { name: "Rozpoznaj transakcje" }).click();
  await page.getByRole("button", { name: "Szczegóły", exact: true }).click();
  await expect(page.getByText("Linia 2: brak daty")).toBeVisible();
  await page.locator("#btn-confirm-import").click();
  await expect.poll(async () => JSON.parse((await readStoredState(page)).idb).profiles[0].transactions.map((tx: { name: string; currency: string }) => [tx.name, tx.currency])).toEqual([["Hotel Berlin", "EUR"]]);

  await page.setViewportSize({ width: 1280, height: 400 });
  const scroller = page.locator("#main-content");
  await navigateToView(page, "help");
  await scroller.evaluate((el) => el.scrollTo(0, 300));
  expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await navigateToView(page, "dashboard");
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(0);
});
