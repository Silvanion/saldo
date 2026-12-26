import { test, expect, Page } from "@playwright/test";
import { navigateToView, setupApp } from "./helpers";

async function importStatement(page: Page, account: string, csv: string) {
  await page.locator("#btn-import-csv").click();
  const dialog = page.getByRole("dialog", { name: "Import historii transakcji bankowych" });
  await dialog.getByPlaceholder(/Tutaj możesz wkleić skopiowane wiersze/).fill(csv);
  await dialog.getByRole("button", { name: /Przetwórz wklejony tekst CSV/ }).click();
  await dialog.getByRole("button", { name: /Generuj podgląd/ }).click();
  await dialog.locator("#select-import-account").selectOption(account);
  return dialog;
}

test("dwie strony przelewu z wyciągów łączą się w jeden wpis, a ponowny import go nie dubluje", async ({ page }) => {
  await setupApp(page);
  await navigateToView(page, "settings", { tab: "accounts" });
  const card = page.locator("#settings-bank-accounts-card");
  // Przy pustej liście formularz jest od razu otwarty, przy kolejnych kontach otwiera go przycisk.
  await page.locator("#input-account-name").fill("E2E Osobiste");
  await card.getByRole("button", { name: "Zapisz konto" }).click();
  await page.locator("#btn-open-add-account").click();
  await page.locator("#input-account-name").fill("E2E Oszczędności");
  await card.getByRole("button", { name: "Zapisz konto" }).click();

  await navigateToView(page, "transactions");
  const outgoing = "Data;Kwota;Tytuł\n2026-08-03;-431,17;Qwxz wyjscie";
  const incoming = "Data;Kwota;Tytuł\n2026-08-04;431,17;Qwxz wejscie";
  await (await importStatement(page, "E2E Osobiste", outgoing)).locator("#btn-confirm-import").click();
  await (await importStatement(page, "E2E Oszczędności", incoming)).locator("#btn-confirm-import").click();

  await page.locator("#btn-tx-tab-review").click();
  const pair = page.getByRole("listitem").filter({ hasText: "Qwxz wyjscie" });
  await pair.getByRole("button", { name: "Połącz w przelew" }).click();
  await expect(pair).toHaveCount(0);

  await page.locator("#btn-tx-tab-all").click();
  const table = page.locator("#tx-table");
  await expect(table.getByText("E2E Osobiste → E2E Oszczędności")).toBeVisible();
  await expect(table.getByText("Qwxz wejscie")).toHaveCount(0);

  const dialog = await importStatement(page, "E2E Oszczędności", incoming);
  await expect(dialog.getByLabel("Zaznacz transakcję Qwxz wejscie")).not.toBeChecked();
  await dialog.getByRole("button", { name: "Anuluj" }).click();

  // „Cofnij” po usunięciu przywraca wpis.
  await page.getByRole("button", { name: "Usuń transakcję Qwxz wyjscie" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Usuń" }).click();
  await expect(table.getByText("Qwxz wyjscie")).toHaveCount(0);
  await page.getByRole("button", { name: "Cofnij" }).last().click();
  await expect(table.getByText("Qwxz wyjscie")).toBeVisible();
});
