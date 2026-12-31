import { test, expect, type Browser, type Page } from "@playwright/test";
import { createVaultPassword, navigateToView, skipTour } from "../e2e/helpers";

/**
 * Cała wymiana telefonu z komputerem na dwóch osobnych bazach danych. Części natywne (okno zapisu, sejf, „Udostępnij”)
 * są udawane; szyfrowanie, zapis i ekrany są prawdziwe.
 */
async function openComputer(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.addInitScript(() => {
    (window as any).sent = [];
    (window as any).electronAPI = {
      exportData: async (name: string, data: string) => { (window as any).sent.push({ name, data }); return `/tmp/${name}`; }
    };
  });
  await page.goto("/");
  await createVaultPassword(page);
  return page;
}

async function openPhone(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 393, height: 851 }, hasTouch: true })).newPage();
  // Udawany sejf telefonu żyje w teście, nie w pamięci strony, więc przetrwa jej przeładowanie.
  let kept = "";
  await page.exposeFunction("deviceVaultRead", () => kept);
  await page.exposeFunction("deviceVaultWrite", (value: string) => { kept = value; });
  await page.addInitScript(() => {
    const listener = async () => ({ remove: async () => undefined });
    const files: Record<string, string> = {};
    const vault = window as any;
    (window as any).sent = [];
    const plugins: Record<string, Record<string, unknown>> = {
      DeviceVault: {
        status: async () => ({ screenLock: true, enrolled: Boolean(await vault.deviceVaultRead()) }),
        store: async (o: { secret: string }) => vault.deviceVaultWrite(o.secret),
        unlock: async () => ({ secret: await vault.deviceVaultRead() }),
        remove: async () => vault.deviceVaultWrite("")
      },
      LaunchRequest: { take: async () => ({}), addListener: listener },
      AppPresence: { addListener: listener },
      BackupFolder: { status: async () => ({ folder: null }) },
      StorageScrub: { needed: async () => ({ needed: false }), read: async () => ({ json: null }), restart: async () => undefined, finish: async () => undefined },
      App: { addListener: listener },
      StatusBar: { setStyle: async () => undefined, setBackgroundColor: async () => undefined, setOverlaysWebView: async () => undefined },
      Haptics: { impact: async () => undefined, notification: async () => undefined, vibrate: async () => undefined },
      LocalNotifications: { addListener: listener, checkPermissions: async () => ({ display: "denied" }), getPending: async () => ({ notifications: [] }), cancel: async () => undefined },
      Filesystem: { writeFile: async (o: { path: string; data: string }) => { files[o.path] = o.data; return { uri: o.path }; } },
      Share: { share: async (o: { files: string[] }) => { (window as any).sent.push({ name: o.files[0], data: files[o.files[0]] }); return { activityType: "test" }; } }
    };
    // Tak samo wtyczki zgłasza prawdziwy most Capacitora: lista metod i jedna funkcja do ich wywołania.
    (window as any).CapacitorCustomPlatform = { name: "android" };
    (window as any).Capacitor = {
      PluginHeaders: Object.entries(plugins).map(([name, methods]) => ({
        name,
        methods: Object.keys(methods).map((method) => ({ name: method, rtype: "promise" }))
      })),
      nativePromise: (plugin: string, method: string, options: unknown) => (plugins[plugin][method] as (o: unknown) => Promise<unknown>)(options)
    };
  });
  await page.goto("/");
  const start = page.locator("#onboarding-wizard, #vault-title").first();
  await expect(start).toBeVisible({ timeout: 30_000 });
  return page;
}

const lastSent = (page: Page) => page.evaluate(() => (window as any).sent.at(-1) as { name: string; data: string });

async function pickFile(page: Page, buttonId: string, file: { name: string; data: string }) {
  await page.locator(`#${buttonId}-input`).setInputFiles({ name: file.name, mimeType: "application/json", buffer: Buffer.from(file.data) });
}

async function addExpense(page: Page, name: string, amount: string) {
  await page.locator("#btn-quick-add-fab:visible, #btn-quick-add-tx:visible").first().click();
  await page.locator("#tx-modal input[type=number]").first().fill(amount);
  await page.locator("#tx-modal").getByLabel(/Nazwa|Tytuł|Opis/).first().fill(name);
  await page.locator("#btn-tx-submit").click();
  await expect(page.locator("#tx-modal")).toHaveCount(0);
}

async function enableVault(phone: Page) {
  if ((await phone.locator("#vault-title").count()) === 0) return;
  await phone.getByRole("button", { name: /Zabezpiecz|Dalej|Włącz/ }).first().click();
  const key = await phone.getByTestId("recovery-key").innerText();
  await phone.getByLabel(/Zapisałem klucz/).check();
  await phone.getByLabel(/drugą grupę/).fill(key.split("-")[1]);
  await phone.getByRole("button", { name: /Zaszyfruj/ }).click();
}

async function createProfile(page: Page, name: string) {
  await page.locator("#btn-onboarding-start").click();
  await page.locator("#input-onboarding-name").fill(name);
  await page.locator("#btn-onboarding-profile-next").click();
  await skipTour(page);
}

async function startPairing(computer: Page) {
  await navigateToView(computer, "settings", { tab: "exchange" });
  await computer.locator("#btn-exchange-connect").click();
  const code = await computer.getByTestId("pairing-code").innerText();
  const pairing = await lastSent(computer);
  await computer.getByRole("button", { name: "Telefon jest połączony" }).click();
  return { code, pairing };
}

test.use({ actionTimeout: 8_000 });

test("telefon i komputer: połączenie, wpisy, przyjęcie, stan i cofnięcie", async ({ browser }) => {
  test.setTimeout(60_000);
  const computer = await openComputer(browser);
  await createProfile(computer, "Dom");
  await addExpense(computer, "Czynsz", "900");

  const { code, pairing } = await startPairing(computer);
  expect(pairing.data).not.toContain("Czynsz");

  const phone = await openPhone(browser);
  await enableVault(phone);
  await expect(phone.getByText("Jak chcesz używać Saldo?")).toBeVisible();
  await phone.locator("#btn-onboarding-pair").click();
  await pickFile(phone, "btn-exchange-pairing-file", pairing);
  await phone.locator("#input-exchange-code").fill("0000-0000-0000-0000-0000-0000-00");
  await phone.locator("#btn-exchange-open-pairing").click();
  await expect(phone.getByRole("alert")).toContainText("Nieprawidłowy kod");
  await phone.locator("#input-exchange-code").fill(code.toLowerCase());
  await phone.locator("#btn-exchange-open-pairing").click();
  await expect(phone.locator("#phone-exchange-status")).toContainText("Stan z komputera z");

  await addExpense(phone, "Kawa", "14.50");
  await addExpense(phone, "Chleb", "8");
  await expect(phone.locator("#phone-exchange-status")).toContainText("Czeka na komputer: 2 wpisy");
  await phone.locator("#phone-exchange-status").getByRole("button", { name: "Wyślij zmiany" }).click();
  await expect.poll(async () => (await lastSent(phone))?.name).toMatch(/^saldo-zmiany-/);
  const changes = await lastSent(phone);

  await pickFile(computer, "btn-exchange-open-changes", changes);
  const review = computer.locator("#exchange-review-modal");
  await expect(review).toContainText("Nowe (2)");
  await computer.locator("#btn-exchange-accept").click();
  await expect(review).toHaveCount(0);
  await pickFile(computer, "btn-exchange-open-changes", changes);
  await expect(computer.getByRole("alert")).toContainText("są już na komputerze");
  await computer.locator("#btn-exchange-send-state").click();
  await expect.poll(async () => (await lastSent(computer)).name).toMatch(/^saldo-stan-/);

  await phone.locator("#btn-mobile-settings").click();
  await phone.locator("#btn-settings-tab-exchange").click();
  await pickFile(phone, "btn-exchange-load-state", await lastSent(computer));
  await expect(phone.locator("#exchange-phone-card")).toContainText("Komputer ma wszystkie zmiany z telefonu");
  await pickFile(phone, "btn-exchange-load-state", await lastSent(computer));
  await expect(phone.locator("#exchange-phone-card").getByRole("alert")).toContainText("ten sam albo nowszy stan");

  await phone.getByRole("button", { name: "Transakcje" }).last().click();
  await phone.getByText("Kawa").filter({ visible: true }).first().click();
  await expect(phone.locator("#tx-modal")).toContainText("Ten wpis jest już na komputerze");
  await expect(phone.locator("#btn-tx-submit")).toHaveCount(0);
  await phone.locator("#close-tx-modal").click();

  // Cofnięcie na komputerze: wpisy znikają, a po wczytaniu cofniętego stanu telefon wysyła je jeszcze raz.
  await computer.locator("#exchange-undo-card").getByRole("button", { name: /Cofnij przyjęcie/ }).click();
  await computer.getByRole("button", { name: "Cofnij", exact: true }).last().click();
  await expect(computer.locator("#exchange-undo-card")).toHaveCount(0);
  await computer.locator("#btn-exchange-send-state").click();
  await expect.poll(async () => (await computer.evaluate(() => (window as any).sent.length))).toBe(3);
  await phone.locator("#btn-mobile-settings").click();
  await pickFile(phone, "btn-exchange-load-state", await lastSent(computer));
  await expect(phone.locator("#exchange-phone-card")).toContainText("2 wpisy");

  await phone.reload();
  await expect(phone.locator("#phone-exchange-status")).toContainText("Czeka na komputer: 2 wpisy", { timeout: 20_000 });
});

test("oba urządzenia mają dane i zostaje plan z telefonu", async ({ browser }) => {
  test.setTimeout(60_000);
  const computer = await openComputer(browser);
  await createProfile(computer, "Komputerowy");
  await addExpense(computer, "Czynsz", "900");
  const { code, pairing } = await startPairing(computer);

  const phone = await openPhone(browser);
  await enableVault(phone);
  await createProfile(phone, "Telefoniczny");
  await addExpense(phone, "Kawa", "14.50");
  const openSettings = async () => {
    await phone.locator("#btn-mobile-settings").click();
    await phone.locator("#btn-settings-tab-exchange").click();
  };
  await openSettings();
  await pickFile(phone, "btn-exchange-pairing-file", pairing);
  await phone.locator("#input-exchange-code").fill(code);
  await phone.locator("#btn-exchange-open-pairing").click();
  await expect(phone.locator("#btn-exchange-join")).toBeDisabled();
  await phone.getByLabel(/Plan z telefonu/).check();
  await phone.locator("#btn-exchange-join").click();

  const card = phone.locator("#exchange-phone-card");
  await expect(card).toContainText("Zostaje plan z telefonu");
  await card.getByRole("button", { name: "Wyślij plan" }).click();
  await expect.poll(async () => (await lastSent(phone))?.name).toMatch(/^saldo-plan-/);
  const plan = await lastSent(phone);
  expect(plan.data).not.toContain("Kawa");

  // Stan komputera sprzed przyjęcia planu skasowałby plan z telefonu, więc telefon go odrzuca.
  await computer.locator("#btn-exchange-send-state").click();
  await expect.poll(async () => (await lastSent(computer)).name).toMatch(/^saldo-stan-/);
  await pickFile(phone, "btn-exchange-load-state", await lastSent(computer));
  await expect(card.getByRole("alert")).toContainText("Komputer nie ma planu z tego telefonu");

  await pickFile(computer, "btn-exchange-open-changes", plan);
  const targets = computer.locator("#phone-plan-modal");
  await expect(targets.getByLabel(/Komputerowy/)).toHaveValue(/.+/);
  await computer.locator("#btn-phone-plan-next").click();
  const review = computer.locator("#exchange-review-modal");
  await expect(review).toContainText("Nowe (1)");
  await expect(review).toContainText("Czynsz");
  const account = review.getByLabel(/wpis/).first();
  if (await account.count() && (await account.evaluate((el) => el.tagName)) === "SELECT") await account.selectOption({ index: 1 });
  await computer.locator("#btn-exchange-accept").click();
  await expect(review).toHaveCount(0);
  await expect(computer.locator("#exchange-undo-card")).toBeVisible();
  await pickFile(computer, "btn-exchange-open-changes", plan);
  await expect(computer.getByRole("alert")).toContainText("Plan z telefonu jest już na komputerze");
  await computer.locator("#btn-exchange-send-state").click();
  await expect.poll(async () => (await computer.evaluate(() => (window as any).sent.length))).toBe(3);

  await pickFile(phone, "btn-exchange-load-state", await lastSent(computer));
  await expect(card).toContainText("Komputer ma wszystkie zmiany z telefonu");
  await phone.getByRole("button", { name: "Transakcje" }).last().click();
  for (const name of ["Kawa", "Czynsz"]) await expect(phone.getByText(name).filter({ visible: true }).first()).toBeVisible();

  await navigateToView(computer, "settings", { tab: "profiles" });
  await expect(computer.locator("#main-content")).toContainText("Telefoniczny");
  await expect(computer.locator("#main-content")).not.toContainText("Komputerowy");
});
