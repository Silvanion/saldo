import { test, expect } from "@playwright/test";
import { navigateToView, setupApp } from "./helpers";

test("saldo kont i przelew własny: konta się zmieniają, przychody i wydatki nie", async ({ page }) => {
  await setupApp(page);
  await navigateToView(page, "settings", { tab: "accounts" });

  const card = page.locator("#settings-bank-accounts-card");
  const addAccount = async (name: string, balance: string, excluded = false) => {
    await page.locator("#input-account-name").fill(name);
    await page.locator("#input-account-balance").fill(balance);
    if (excluded) await page.locator("#checkbox-account-excluded").check();
    await card.getByRole("button", { name: "Zapisz konto" }).click();
    await expect(card.getByLabel(`Popraw saldo konta ${name}`)).toBeVisible();
  };
  await addAccount("E2E Osobiste", "2000");
  // Przy pustej liście formularz jest od razu otwarty, przy kolejnych kontach otwiera go przycisk.
  await page.locator("#btn-open-add-account").click();
  await addAccount("E2E Oszczędności", "500", true);

  await navigateToView(page, "transactions");
  await page.locator("#btn-quick-add-tx").click();
  await page.locator("#btn-type-transfer").click();
  await page.locator("#input-tx-amount").fill("300");
  await page.locator("#select-tx-account").selectOption("E2E Osobiste");
  await page.locator("#select-tx-to-account").selectOption("E2E Oszczędności");
  await page.locator("#btn-tx-submit").click();
  await expect(page.locator("#tx-modal-title")).not.toBeVisible();

  await page.locator("#btn-filter-transfer").click();
  await expect(page.locator("#tx-table").getByText("E2E Osobiste → E2E Oszczędności")).toBeVisible();

  await navigateToView(page, "settings", { tab: "accounts" });
  await expect(card.getByText(/1[\s\u00a0]?700,00/)).toBeVisible();
  await expect(card.getByText(/800,00/)).toBeVisible();

  // Pulpit: brak przychodu, a kwota do wydania pomija konto oszczędnościowe.
  await navigateToView(page, "dashboard");
  await expect(page.locator("#dash-income-total")).toHaveText(/^0,00/);
  await expect(page.locator("#safe-amount-to-spend-card")).toContainText(/1[\s\u00a0]?700,00/);
});
