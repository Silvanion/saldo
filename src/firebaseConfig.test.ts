import { describe, it, expect, vi, afterEach } from "vitest";

async function loadConfig() {
  vi.resetModules();
  return import("./firebaseConfig");
}

describe("firebaseConfig — Firebase jako dodatek opcjonalny", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("domyślnie (wydania) ma konfigurację, więc synchronizacja Google działa", async () => {
    const cfg = await loadConfig();
    expect(cfg.isFirebaseDisabled).toBe(false);
    expect(cfg.isFirebaseConfigured).toBe(true);
    expect(cfg.firebaseConfig.projectId).toBeTruthy();
  });

  it("VITE_DISABLE_FIREBASE=true wyłącza Firebase niezależnie od konfiguracji", async () => {
    vi.stubEnv("VITE_DISABLE_FIREBASE", "true");
    const cfg = await loadConfig();
    expect(cfg.isFirebaseDisabled).toBe(true);
    expect(cfg.isFirebaseConfigured).toBe(false);
  });

  it("VITE_FIREBASE_* nadpisują projekt domyślny", async () => {
    vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "moja-instancja");
    vi.stubEnv("VITE_FIREBASE_API_KEY", "AIzaSyMojKluczTestowy123");
    const cfg = await loadConfig();
    expect(cfg.firebaseConfig.projectId).toBe("moja-instancja");
    expect(cfg.firebaseConfig.apiKey).toBe("AIzaSyMojKluczTestowy123");
    expect(cfg.isFirebaseConfigured).toBe(true);
  });

  it("odrzuca klucze-zaślepki z .env.example", async () => {
    const { isValidFirebaseApiKey } = await loadConfig();
    expect(isValidFirebaseApiKey("your_firebase_api_key")).toBe(false);
    expect(isValidFirebaseApiKey("your-public-firebase-api-key")).toBe(false);
    expect(isValidFirebaseApiKey("")).toBe(false);
    expect(isValidFirebaseApiKey(undefined)).toBe(false);
  });
});
