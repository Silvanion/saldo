import { test, expect } from "@playwright/test";
import { setupApp, navigateToView } from "./helpers";

test.describe("Prognoza salda na 30, 60 i 90 dni", () => {
  test("A. Navigates to Analysis view, verifies cashflow forecast section and toggles horizons", async ({ page }) => {
    await setupApp(page, { profileName: "Forecast Test Profile" });

    // Navigate to Analysis view
    await navigateToView(page, "analysis");
    await page.locator("#analysis-tab-forecast").click();

    // Verify Cashflow Forecast card
    const forecastCard = page.locator("#cashflow-forecast-card");
    await expect(forecastCard).toBeVisible({ timeout: 10000 });

    await expect(forecastCard.getByRole("heading", { name: "Prognoza salda" })).toBeVisible();
    await expect(forecastCard.getByRole("img", { name: /Wykres salda/ })).toBeVisible();

    // Verify KPI indicators
    await expect(page.locator("#kpi-projected-balance")).toBeVisible();
    await expect(page.locator("#kpi-lowest-balance")).toBeVisible();
    await expect(page.locator("#kpi-total-outflows")).toBeVisible();

    // Verify 30d default button is selected
    const days30 = page.locator("#btn-horizon-30");
    await expect(days30).toHaveAttribute("aria-pressed", "true");

    // Switch to 60 days
    const days60 = page.locator("#btn-horizon-60");
    await days60.click();
    await expect(days60).toHaveAttribute("aria-pressed", "true");
    await expect(days30).toHaveAttribute("aria-pressed", "false");

    // Switch to 90 days
    const days90 = page.locator("#btn-horizon-90");
    await days90.click();
    await expect(days90).toHaveAttribute("aria-pressed", "true");
    await expect(days60).toHaveAttribute("aria-pressed", "false");
  });
});
