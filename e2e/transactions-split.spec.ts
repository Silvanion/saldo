import { test, expect } from "@playwright/test";
import { navigateToView, setupApp } from "./helpers";

test("wpis podzielony na kategorie i wyciąg MT940 trafiają na listę", async ({ page }) => {
  await setupApp(page);
  await navigateToView(page, "transactions");
  const table = page.locator("#tx-table");

  await page.locator("#btn-quick-add-tx").click();
  await page.locator("#input-tx-amount").fill("100");
  await page.locator("#input-tx-name").fill("Apteka i market E2E");
  await expect(page.locator("#tx-category-suggested")).toBeVisible();
  await page.locator("#select-tx-category").selectOption("Żywność");
  await page.locator("#btn-tx-split").click();
  await page.getByLabel("Kategoria części 1").selectOption("Zdrowie");

  // Bez kwoty części nie ma czego zapisać.
  await expect(page.locator("#btn-tx-submit")).toBeDisabled();
  await page.getByLabel("Kwota części 1").fill("30,50");
  // Na wąskim ekranie wiersz podziału mieści się w formularzu.
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 360, height: 740 });
  const overflow = await page.locator("#tx-split").evaluate((el) => {
    const scroller = el.parentElement!;
    return scroller.scrollWidth - scroller.clientWidth;
  });
  expect(overflow).toBe(0);
  await page.setViewportSize(desktop);
  await page.locator("#btn-tx-submit").click();
  const parts = table.getByRole("row").filter({ hasText: "Apteka i market E2E" });
  await expect(parts).toHaveCount(2);
  await expect(parts.filter({ hasText: "Żywność" })).toContainText("69,50");
  await expect(parts.filter({ hasText: "Zdrowie" })).toContainText("30,50");

  const statement = [
    ":20:MT940",
    ":25:/PL00111122223333444455556666",
    ":60F:C261201PLN1000,00",
    ":61:2612021202D44,20NTRFNONREF",
    ":86:020~00150~20Zamówienie E2E~32Sklep E2E MT940",
    ":62F:C261202PLN900,00"
  ].join("\r\n");
  await page.locator("#btn-import-csv").click();
  await page.locator('input[type="file"][accept*=".sta"]').setInputFiles({
    name: "wyciag.sta",
    mimeType: "application/octet-stream",
    buffer: Buffer.from(statement)
  });
  const dialog = page.getByRole("dialog", { name: "Import historii transakcji bankowych" });
  await expect(dialog.getByText("Format MT940")).toContainText("6666");
  await expect(dialog.getByText(/nie sumują się do salda końcowego/)).toBeVisible();
  await dialog.locator("#btn-confirm-import").click();
  await expect(table.getByText("Sklep E2E MT940")).toBeVisible();
});
