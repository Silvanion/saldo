// @vitest-environment node
import { describe, it, expect } from "vitest";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { canStoreProfilePin, isBiometricsAvailable, purgeUnsupportedProfilePins } = require("../electron/biometricsPolicy.cjs");

// SEC-07: na Windows i Linuksie nie ma realnego monitu biometrycznego, więc w biometrics.json
// nie wolno przechowywać żadnych PIN-ów ani dawnych wpisów saldo_vault_sec_*.
describe("polityka biometrii (SEC-07)", () => {
  it("PIN profilu tylko na macOS (Touch ID)", () => {
    expect(canStoreProfilePin("darwin")).toBe(true);
    expect(canStoreProfilePin("win32")).toBe(false);
    expect(canStoreProfilePin("linux")).toBe(false);
  });

  it("biometria dostępna tylko na macOS z Touch ID i szyfrowaniem systemowym", () => {
    expect(isBiometricsAvailable({ platform: "darwin", canPromptTouchID: true, encryptionAvailable: true })).toBe(true);
    expect(isBiometricsAvailable({ platform: "darwin", canPromptTouchID: false, encryptionAvailable: true })).toBe(false);
    expect(isBiometricsAvailable({ platform: "win32", canPromptTouchID: false, encryptionAvailable: true })).toBe(false);
  });

  it("czyszczenie usuwa stare klucze usług AI wszędzie, a PIN-y profili tam, gdzie nie ma Touch ID", () => {
    const data = { "profile-1": "enc1", "profile-2": "enc2", saldo_vault_sec_ai_cloud_key_gemini: "key" };
    expect(purgeUnsupportedProfilePins("win32", data)).toEqual({});
    expect(purgeUnsupportedProfilePins("linux", data)).toEqual({});
    // macOS zostawia PIN-y profili (Touch ID), ale nie klucze usług AI.
    expect(purgeUnsupportedProfilePins("darwin", data)).toEqual({ "profile-1": "enc1", "profile-2": "enc2" });
  });
});
