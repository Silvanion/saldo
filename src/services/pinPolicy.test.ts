import { describe, it, expect } from "vitest";
import { isValidNewProfilePin, isValidUnlockProfilePin, isValidNewVaultPin } from "./pinPolicy";

describe("polityka PIN (13.12.2026)", () => {
  it("nowy PIN profilu: 6–8 cyfr", () => {
    expect(isValidNewProfilePin("1234")).toBe(false);
    expect(isValidNewProfilePin("12345")).toBe(false);
    expect(isValidNewProfilePin("123456")).toBe(true);
    expect(isValidNewProfilePin("12345678")).toBe(true);
    expect(isValidNewProfilePin("123456789")).toBe(false);
    expect(isValidNewProfilePin("12345a")).toBe(false);
  });

  it("odblokowanie przyjmuje dawne 4-cyfrowe PIN-y", () => {
    expect(isValidUnlockProfilePin("1234")).toBe(true);
    expect(isValidUnlockProfilePin("123")).toBe(false);
    expect(isValidUnlockProfilePin("12345678")).toBe(true);
  });

  it("nowy PIN skarbca: 6–12 cyfr", () => {
    expect(isValidNewVaultPin("12345")).toBe(false);
    expect(isValidNewVaultPin("123456")).toBe(true);
    expect(isValidNewVaultPin("123456789012")).toBe(true);
    expect(isValidNewVaultPin("1234567890123")).toBe(false);
  });
});
