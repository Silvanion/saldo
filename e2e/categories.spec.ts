import { test, expect } from "@playwright/test";
import { navigateToView, setupApp } from "./helpers";

test("własna kategoria: wpis, pytanie o regułę i zmiana nazwy", async ({ page }) => {
  await setupApp(page);
  await navigateToView(page, "settings", { tab: "categories" });
  const card = page.locator("#settings-categories-card");
  await card.getByRole("button", { name: "Dodaj kategorię" }).click();
  await card.getByLabel("Nazwa").fill("Restauracje E2E");
  await card.getByRole("button", { name: "Zapisz" }).click();
  await expect(card.getByText("Restauracje E2E")).toBeVisible();

  await navigateToView(page, "transactions");
  await page.locator("#btn-quick-add-tx").click();
  await page.locator("#input-tx-amount").fill("80");
  await page.locator("#input-tx-name").fill("Pizzeria E2E");
  await page.locator("#select-tx-category").selectOption("Restauracje E2E");
  await page.locator("#btn-tx-submit").click();

  // Wpis już się zapisał, a pytanie ma poczekać na odpowiedź.
  const row = page.locator("#tx-table").getByRole("row").filter({ hasText: "Pizzeria E2E" });
  await expect(row).toContainText("Restauracje E2E");
  const accept = page.locator("#btn-accept-smart-rule-suggestion");
  await page.waitForTimeout(500);
  await accept.click();
  await expect(accept).toBeHidden();

  await navigateToView(page, "settings", { tab: "categories" });
  await card.getByLabel("Edytuj kategorię Restauracje E2E").click();
  await card.getByLabel("Nazwa").fill("Jedzenie na mieście E2E");
  await card.getByRole("button", { name: "Zapisz" }).click();
  await navigateToView(page, "settings", { tab: "automation" });
  await expect(page.locator("#settings-category-rules-card")).toContainText("Jedzenie na mieście E2E");
  await navigateToView(page, "transactions");
  await expect(row).toContainText("Jedzenie na mieście E2E");
});
