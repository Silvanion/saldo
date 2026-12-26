import { Page, expect } from "@playwright/test";

export type E2EView = 
  | "dashboard" 
  | "transactions" 
  | "payments" 
  | "budget" 
  | "goals" 
  | "analysis" 
  | "debts"
  | "netWorth"
  | "settings" 
  | "help";

export const VAULT_PASSWORD = "haslo do danych e2e";

/** Ustawia hasło do danych przy pierwszym otwarciu i czeka, aż zniknie ekran skarbca. */
export async function createVaultPassword(page: Page) {
  await expect(page.getByRole("heading", { name: "Ustaw hasło do danych" })).toBeVisible({ timeout: 30_000 });
  await page.getByLabel(/^Nowe hasło/).fill(VAULT_PASSWORD);
  await page.getByLabel("Powtórz hasło").fill(VAULT_PASSWORD);
  await page.getByRole("button", { name: "Dalej" }).click();
  const recoveryKey = await page.getByTestId("recovery-key").innerText();
  await page.getByLabel(/Zapisałem klucz/).check();
  await page.getByLabel(/drugą grupę/).fill(recoveryKey.split("-")[1]);
  await page.getByRole("button", { name: "Zaszyfruj dane" }).click();
  await expect(page.locator("#vault-title")).toHaveCount(0, { timeout: 15_000 });
}

/** Skarbiec blokuje się przy każdym przeładowaniu strony. */
export async function unlockVault(page: Page) {
  await expect(page.getByRole("heading", { name: "Odblokuj Saldo" })).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Hasło", { exact: true }).fill(VAULT_PASSWORD);
  await page.getByRole("button", { name: "Odblokuj", exact: true }).click();
  await expect(page.locator("#vault-title")).toHaveCount(0, { timeout: 15_000 });
}

export async function enterOnboardingPin(page: Page, pin: string) {
  const wizard = page.locator("#onboarding-wizard");
  for (const round of [0, 1]) {
    for (const digit of pin) await wizard.getByRole("button", { name: digit, exact: true }).click();
    if (round === 0) await expect(page.getByRole("heading", { name: "Powtórz kod PIN" })).toBeVisible();
  }
}

/** Samouczek otwiera się sam po utworzeniu pierwszego profilu. */
export async function skipTour(page: Page) {
  await page.locator("#btn-tour-skip").click({ timeout: 15_000 });
  await expect(page.locator("#tour-modal")).toHaveCount(0);
}

export async function readStoredState(page: Page): Promise<{ idb: string; ls: string }> {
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

export async function setupApp(page: Page, options?: { profileName?: string; hasVault?: boolean }) {
  await page.goto("/");
  if (options?.hasVault) await createVaultPassword(page);

  // Ekran startowy to teraz OnboardingWizard (Local-First) zamiast dawnego
  // AuthScreen — link trybu demo ma inny tekst/id niż stary przycisk "Używaj
  // offline".
  const offlineBtn = page.locator("#btn-onboarding-demo");
  await expect(offlineBtn).toBeVisible({ timeout: 15000 });
  await offlineBtn.click();

  // Check if we are on "Rozpocznij z Saldo" (0 profiles) or "Wybierz profil do pracy" (>0 profiles)
  const createProfilePromptBtn = page.getByRole("button", { name: /Utwórz nowy profil/i });
  const profileSelectionHeading = page.getByRole("heading", { name: "Wybierz profil do pracy" });

  await Promise.race([
    createProfilePromptBtn.waitFor({ state: "visible", timeout: 10000 }).catch(() => null),
    profileSelectionHeading.waitFor({ state: "visible", timeout: 10000 }).catch(() => null),
  ]);

  if (await createProfilePromptBtn.isVisible()) {
    await createProfilePromptBtn.click();
    const profileNameInput = page.locator("#input-profile-name");
    await expect(profileNameInput).toBeVisible({ timeout: 5000 });
    await profileNameInput.fill(options?.profileName || "Testowy Profil E2E");
    await page.getByRole("button", { name: "Utwórz profil" }).click();
  } else if (await profileSelectionHeading.isVisible()) {
    const targetProfileBtn = page.getByRole("button", { name: options?.profileName || /Testowy Profil E2E/i }).first();
    if (await targetProfileBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await targetProfileBtn.click();
    } else {
      const anyProfileBtn = page.locator("div.grid button").first();
      await expect(anyProfileBtn).toBeVisible({ timeout: 5000 });
      await anyProfileBtn.click();
    }
  }

  await expect(page.locator("#app-root-shell")).toBeVisible({ timeout: 15000 });
  await expect(page.locator("#nav-start")).toBeVisible({ timeout: 15000 });
}

/** Dział menu, w którym leży widok. Działy z kilkoma widokami mają zakładki nad treścią. */
const SECTION_BY_VIEW: Record<E2EView, string> = {
  dashboard: "start",
  transactions: "transactions",
  budget: "plan",
  payments: "plan",
  goals: "plan",
  netWorth: "wealth",
  debts: "wealth",
  analysis: "analysis",
  settings: "settings",
  help: "settings",
};
const SECTIONS_WITH_TABS = ["plan", "wealth", "settings"];

export async function navigateToView(page: Page, view: E2EView, options?: { tab?: string }) {
  const section = SECTION_BY_VIEW[view];
  const navBtn = page.locator(`#nav-${section}`);
  await expect(navBtn).toBeVisible({ timeout: 10000 });
  await navBtn.click();
  await expect(navBtn).toHaveAttribute("aria-current", "page");

  if (SECTIONS_WITH_TABS.includes(section)) {
    const viewTab = page.locator(`#tab-${view}`);
    await viewTab.click();
    await expect(viewTab).toHaveAttribute("aria-current", "page");
  }

  if (view === "settings" && options?.tab) {
    const tabBtn = page.locator(`#btn-settings-tab-${options.tab}`);
    await expect(tabBtn).toBeVisible({ timeout: 5000 });
    await tabBtn.click();
  }
}
