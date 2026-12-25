import { test, expect, type Page } from "@playwright/test";
import { enterOnboardingPin, navigateToView, readStoredState, setupApp } from "./helpers";

async function openPinStep(page: Page, profileName: string) {
  await page.goto("/");
  await page.locator("#btn-onboarding-start").click();
  await page.locator("#input-onboarding-name").fill(profileName);
  await page.locator("#btn-onboarding-profile-next").click();
  await expect(page.locator("#btn-onboarding-skip-pin")).toBeVisible();
}

test.describe("Security & Privacy E2E Flows", () => {
  test("A. Settings Privacy Section: presents device reset controls and cancels safely", async ({ page }) => {
    await setupApp(page);

    // Navigate to Settings
    await navigateToView(page, "settings", { tab: "security" });
    await expect(page.locator("#settings-view-container")).toBeVisible({ timeout: 5000 });

    // Verify privacy card is reachable
    const privacyCard = page.locator("#settings-privacy-card");
    await expect(privacyCard).toBeVisible({ timeout: 5000 });
    await expect(privacyCard.getByText("Prywatność i zarządzanie urządzeniem")).toBeVisible();

    // Verify local device reset button is present
    const resetDeviceBtn = privacyCard.getByRole("button", { name: /Zresetuj urządzenie \/ Wyczyść dane lokalne/i });
    await expect(resetDeviceBtn).toBeVisible();

    // Click to open confirmation modal
    await resetDeviceBtn.click();

    // Verify confirmation modal opens with dangerous tone warning
    const confirmModal = page.getByRole("dialog");
    await expect(confirmModal).toBeVisible({ timeout: 5000 });
    await expect(confirmModal.getByText("Zresetować Saldo na tym urządzeniu?")).toBeVisible();

    // Cancel modal safely without executing destructive wipe
    const cancelBtn = confirmModal.getByRole("button", { name: "Anuluj" });
    await cancelBtn.click();
    await expect(confirmModal).not.toBeVisible();

    // Ensure settings page remains intact and active
    await expect(page.locator("#settings-view-container")).toBeVisible();
  });

  test("B. Settings Security Section: displays profile security configuration cards", async ({ page }) => {
    await setupApp(page);

    // Navigate to Settings
    await navigateToView(page, "settings", { tab: "security" });
    await expect(page.locator("#settings-view-container")).toBeVisible({ timeout: 5000 });

    // Verify security configuration card exists in settings
    const securityHeader = page.getByRole("heading", { name: /Zabezpieczenie aktywnego profilu|Prywatność/i });
    await expect(securityHeader.first()).toBeVisible({ timeout: 5000 });
  });

  test("C. System Status & Recovery Banner: displays operational state and security details", async ({ page }) => {
    await setupApp(page);

    // Verify footer status bar exists
    const statusBanner = page.locator("#offline-worker-status-banner");
    await expect(statusBanner).toBeVisible({ timeout: 5000 });
    await expect(statusBanner.getByText("Dane są tylko na tym urządzeniu")).toBeVisible();

    // Verify security details button triggers modal
    const securityDetailsBtn = page.locator("#btn-security-details");
    await expect(securityDetailsBtn).toBeVisible({ timeout: 5000 });
    await securityDetailsBtn.click();

    const securityModal = page.locator("#security-info-modal");
    await expect(securityModal).toBeVisible({ timeout: 5000 });

    // Close modal safely
    const closeBtn = page.locator("#close-security-modal");
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(securityModal).not.toBeVisible();
  });

  test("D. PIN z onboardingu: dane na dysku zaszyfrowane, po przeładowaniu wymagany PIN", async ({ page }) => {
    await openPinStep(page, "PIN E2E");
    await enterOnboardingPin(page, "135792");
    await expect(page.locator("#app-root-shell")).toBeVisible({ timeout: 15_000 });
    await page.locator("#nav-transactions").click();
    await page.locator("#btn-quick-add-tx").click();
    await page.locator("#input-tx-name").fill("E2E tajna transakcja");
    await page.locator("#input-tx-amount").fill("77");
    await page.locator("#btn-tx-submit").click();
    await expect(page.locator("#tx-table").getByText("E2E tajna transakcja")).toBeVisible();
    const stored = await readStoredState(page);
    expect(stored.idb).not.toContain("E2E tajna transakcja");
    expect(stored.ls).not.toContain("E2E tajna transakcja");

    await page.reload();
    await expect(page.locator("#unlock-modal")).toBeVisible({ timeout: 15_000 });
    await page.locator("#input-unlock-pin").fill("135792");
    await page.locator("#btn-unlock-submit").click();
    await expect(page.locator("#unlock-modal")).not.toBeVisible();
    await page.locator("#nav-transactions").click();
    await expect(page.locator("#tx-table").getByText("E2E tajna transakcja")).toBeVisible();
  });

  test("E. Szybkie wpisanie PIN-u w onboardingu nie gubi cyfr", async ({ page }) => {
    await openPinStep(page, "Szybki PIN E2E");
    // Dwanaście stuknięć jedno po drugim, bez czekania na ekran „Powtórz kod PIN” (pojawia się 150 ms po 6. cyfrze).
    const wizard = page.locator("#onboarding-wizard");
    for (const digit of "135792135792") await wizard.getByRole("button", { name: digit, exact: true }).click();
    await expect(page.locator("#app-root-shell")).toBeVisible({ timeout: 5_000 });
  });
});
