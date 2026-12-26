import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { navigateToView, setupApp } from "./helpers";

async function createFirstProfile(page: Page) {
  await page.goto("/");
  await page.locator("#btn-onboarding-start").click();
  await page.locator("#input-onboarding-name").fill("Samouczek E2E");
  await page.locator("#btn-onboarding-profile-next").click();
  await page.locator("#btn-onboarding-skip-pin").click();
}

test.describe("Samouczek", () => {
  test("otwiera się po utworzeniu pierwszego profilu, prowadzi do pierwszego kroku i nie wraca po przeładowaniu", async ({ page }) => {
    await createFirstProfile(page);
    const tour = page.locator("#tour-modal");
    await expect(tour.getByRole("heading", { name: "Ile możesz wydać do wypłaty" })).toBeVisible({ timeout: 15_000 });
    // Kwota odlicza się do wyniku: 5400 − 1800 − 240.
    await expect(tour.getByText(/^3\s?360,00/)).toBeVisible();
    for (let i = 0; i < 5; i++) await page.locator("#btn-tour-next").click();
    await tour.getByRole("button", { name: /Wpisz stan kont/ }).click();
    await expect(tour).toHaveCount(0);
    await expect(page.locator("#btn-settings-tab-accounts")).toHaveAttribute("aria-current", "true");

    await page.reload();
    await expect(page.locator("#nav-start")).toBeVisible({ timeout: 15_000 });
    await expect(tour).toHaveCount(0);
  });

  test("z Pomocy, sterowanie klawiaturą", async ({ page }) => {
    await setupApp(page);
    await navigateToView(page, "help");
    await page.locator("#btn-open-tour").click();
    const tour = page.locator("#tour-modal");
    await expect(tour.getByText("Krok 1 z 6")).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(tour.getByText("Krok 2 z 6")).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(tour.getByText("Krok 1 z 6")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tour).toHaveCount(0);
    await expect(page.locator("#btn-open-tour")).toBeFocused();
  });

  for (const theme of ["light", "dark"] as const) {
    test(`dostępność każdego kroku, motyw ${theme}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript((t) => localStorage.setItem("saldo_theme", t), theme);
      await createFirstProfile(page);
      const tour = page.locator("#tour-modal");
      for (let step = 1; step <= 6; step++) {
        await expect(tour.getByText(`Krok ${step} z 6`)).toBeVisible({ timeout: 15_000 });
        await page.waitForTimeout(600);
        const { violations } = await new AxeBuilder({ page }).include("#tour-modal").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes[0].target}`), `krok ${step}`).toEqual([]);
        await page.locator("#btn-tour-next").click();
      }
      await expect(tour).toHaveCount(0);
    });
  }
});
