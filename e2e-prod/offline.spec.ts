import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { setupApp, navigateToView, readStoredState, unlockVault } from "../e2e/helpers";

// PWA offline na buildzie produkcyjnym (PERF-03): app shell z precache działa bez sieci, a ciężkie leniwe
// paczki (PDF/canvas), usunięte z precache, trafiają do cache przy pierwszym użyciu i są wtedy dostępne offline.
const assetsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist/assets");
const lazyAsset = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir).find((f) => /^vendor-jspdf-.*\.js$/.test(f)) : undefined;

test("aplikacja uruchamia się offline z precache po pierwszej wizycie", async ({ page, context }) => {
  await page.goto("/");
  await page.waitForSelector("button", { state: "visible" });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); // po reload strona jest kontrolowana przez service worker
  await page.waitForSelector("button", { state: "visible" });
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector("button", { state: "visible", timeout: 15_000 });
  await context.setOffline(false);
});

test("leniwa paczka PDF nie jest w precache, ale po pierwszym użyciu działa offline", async ({ page, context }) => {
  test.skip(!lazyAsset, "brak dist/assets/vendor-jspdf-*.js — uruchom npm run build");
  await page.goto("/");
  await page.waitForSelector("button", { state: "visible" });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForSelector("button", { state: "visible" });

  const precached = await page.evaluate(async (name) => {
    const names = await caches.keys();
    for (const n of names.filter((k) => k.includes("precache"))) {
      const keys = await (await caches.open(n)).keys();
      if (keys.some((r) => r.url.includes(name))) return true;
    }
    return false;
  }, lazyAsset!);
  expect(precached).toBe(false);

  const url = `/assets/${lazyAsset}`;
  expect((await page.evaluate((u) => fetch(u).then((r) => r.status), url))).toBe(200); // pierwsze użycie online → cache
  await page.waitForTimeout(500);
  await context.setOffline(true);
  expect((await page.evaluate((u) => fetch(u).then((r) => r.status), url))).toBe(200); // offline z cache
  await context.setOffline(false);
});

test("główne widoki i zapis transakcji działają offline po pierwszym uruchomieniu", async ({ page, context }) => {
  const pageErrors: string[] = [];
  const failedLocalAssets: string[] = [];
  let localOrigin = "";
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("requestfailed", (request) => {
    const url = new URL(request.url());
    // Zrzuty pomocy (/assets/help/*.png, ok. 3,5 MB) świadomie nie są w precache (PERF-03) i trafiają do
    // cache dopiero przy pierwszym obejrzeniu online. Przy pierwszym uruchomieniu offline nie mogą się
    // załadować; czy żądanie zdąży wyjść przed zmianą widoku, zależy od czasu, co czyniło test niestabilnym.
    // Każdy inny zasób z /assets/ nadal musi przyjść z precache.
    if (url.origin === localOrigin && url.pathname.startsWith("/assets/") && !url.pathname.startsWith("/assets/help/")) {
      failedLocalAssets.push(url.pathname);
    }
  });

  await page.goto("/");
  await page.waitForSelector("button", { state: "visible" });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForSelector("button", { state: "visible" });
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  localOrigin = new URL(page.url()).origin;
  await context.setOffline(true);
  await setupApp(page, { profileName: "Profil offline E2E", hasVault: true });
  for (const view of ["dashboard", "transactions", "payments", "budget", "goals", "analysis", "debts", "settings", "help"] as const) {
    await navigateToView(page, view); // sprawdza też aria-current działu i zakładki
  }
  await page.locator("#nav-transactions").click();
  await expect(page.locator("#tx-search-input")).toBeVisible();
  await page.locator("#btn-quick-add-tx").click();
  await page.locator("#input-tx-name").fill("Transakcja offline");
  await page.locator("#input-tx-amount").fill("75");
  await page.locator("#btn-tx-submit").click();
  await expect(page.locator("#tx-table").getByText("Transakcja offline")).toBeVisible();
  await expect(page.locator("#header-sync-status")).toHaveAttribute("data-saving", "false");
  expect((await readStoredState(page)).ls).not.toContain("Transakcja offline");
  await page.reload();
  await unlockVault(page);
  await page.locator("#nav-transactions").click();
  await expect(page.locator("#tx-table").getByText("Transakcja offline")).toBeVisible();

  expect(failedLocalAssets).toEqual([]);
  expect(pageErrors).toEqual([]);
  await context.setOffline(false);
});
