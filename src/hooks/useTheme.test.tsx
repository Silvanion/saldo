/**
 * @vitest-environment jsdom
 */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTheme } from "./useTheme";

describe("useTheme", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("motyw „auto” podaje kolor z systemu, żeby pasek stanu zgadzał się z aplikacją", () => {
    const system = { matches: true, listener: () => {}, addEventListener: (_: string, fn: () => void) => { system.listener = fn; }, removeEventListener: () => {} };
    vi.stubGlobal("matchMedia", () => system);
    const { result } = renderHook(() => useTheme());
    expect([result.current.theme, result.current.isDark]).toEqual(["auto", true]);
    system.matches = false;
    act(() => system.listener());
    expect(result.current.isDark).toBe(false);
    act(() => result.current.handleThemeChange("dark"));
    expect(result.current.isDark).toBe(true);
  });
});
