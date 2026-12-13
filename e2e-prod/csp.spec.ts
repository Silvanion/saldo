import { test, expect } from "@playwright/test";

const isCspViolation = (text: string) => /Content Security Policy|Refused to connect/i.test(text);

test.describe("CSP na buildzie produkcyjnym", () => {
  test("start aplikacji nie generuje naruszeń CSP", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (m) => { if (isCspViolation(m.text())) violations.push(m.text()); });
    await page.goto("/");
    await page.waitForSelector("button", { state: "visible" });
    expect(violations).toEqual([]);
  });

  test("start nie łączy się z Google Fonts (czcionka serwowana lokalnie) i ładuje polskie znaki", async ({ page }) => {
    const external: string[] = [];
    page.on("request", (r) => { if (/fonts\.(googleapis|gstatic)\.com/.test(r.url())) external.push(r.url()); });
    await page.goto("/");
    await page.waitForSelector("button", { state: "visible" });
    await page.evaluate(async () => { await document.fonts.load("400 16px 'IBM Plex Sans'", "ąćęłńóśźż"); });
    expect(external).toEqual([]);
    expect(await page.evaluate(() => document.fonts.check("400 16px 'IBM Plex Sans'", "ąćęłńóśźż"))).toBe(true);
  });

  // Integracje używane przez aplikację nie są funkcjami AI.
  const allowed = [
    "https://api.nbp.pl/api/exchangerates/tables/A/?format=json",
  ];
  for (const url of allowed) {
    test(`CSP zezwala na ${new URL(url).host}`, async ({ page }) => {
      const violations: string[] = [];
      page.on("console", (m) => { if (isCspViolation(m.text())) violations.push(m.text()); });
      await page.goto("/");
      await page.evaluate((u) => fetch(u, { method: "POST", body: "{}" }).catch(() => undefined), url);
      await page.waitForTimeout(200);
      expect(violations).toEqual([]);
    });
  }

  const blockedAiProviders = [
    "https://api.openai.com/v1/chat/completions",
    "https://api.anthropic.com/v1/messages",
    "https://generativelanguage.googleapis.com/v1beta/models/x:generateContent",
    "http://localhost:11434/api/tags",
  ];
  for (const url of blockedAiProviders) {
    test(`CSP blokuje nieużywany endpoint AI ${new URL(url).host}`, async ({ page }) => {
      const violations: string[] = [];
      page.on("console", (m) => { if (isCspViolation(m.text())) violations.push(m.text()); });
      await page.goto("/");
      await page.evaluate((u) => fetch(u, { method: "POST", body: "{}" }).catch(() => undefined), url);
      await page.waitForTimeout(200);
      expect(violations.length).toBeGreaterThan(0);
    });
  }

  // Logowanie i synchronizacja Google zostały usunięte: dawne hosty Firebase/Google są teraz blokowane.
  const removedCloudHosts = [
    "https://firestore.googleapis.com/v1/projects/x/databases/(default)/documents/users/x",
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup",
    "https://www.googleapis.com/drive/v3/files",
  ];
  for (const url of removedCloudHosts) {
    test(`CSP blokuje usuniętą usługę chmurową ${new URL(url).host}`, async ({ page }) => {
      const violations: string[] = [];
      page.on("console", (m) => { if (isCspViolation(m.text())) violations.push(m.text()); });
      await page.goto("/");
      await page.evaluate((u) => fetch(u).catch(() => undefined), url);
      await page.waitForTimeout(200);
      expect(violations.length).toBeGreaterThan(0);
    });
  }

  test("CSP nadal blokuje nieznane hosty", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (m) => { if (isCspViolation(m.text())) violations.push(m.text()); });
    await page.goto("/");
    await page.evaluate(() => fetch("https://example.invalid/x").catch(() => undefined));
    await page.waitForTimeout(200);
    expect(violations.length).toBeGreaterThan(0);
  });
});
