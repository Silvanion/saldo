import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  // One retry on CI: the dev server compiles on first hit, which made cold
  // runs occasionally time out (traces are captured on that retry).
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
    // Te testy sprawdzają widoki i tryb PIN profilu (używa go Android). Hasło do danych testuje e2e-prod.
    env: { VITE_DEVICE_VAULT: "false" },
  },
});
