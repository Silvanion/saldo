/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ active: new Map<string, () => void>() }));
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android" },
  registerPlugin: () => ({
    addListener: async (name: string, listener: () => void) => {
      native.active.set(name, listener);
      return { remove: async () => { if (native.active.get(name) === listener) native.active.delete(name); } };
    }
  })
}));

import { watchPresence } from "./appPresence";

const setReadyState = (value: DocumentReadyState) =>
  Object.defineProperty(document, "readyState", { configurable: true, get: () => value });

describe("watchPresence na Androidzie", () => {
  beforeEach(() => native.active.clear());
  afterEach(() => setReadyState("complete"));

  it("nasłuch założony w trakcie wczytywania strony przeżywa czyszczenie nasłuchów przez Capacitora", async () => {
    setReadyState("interactive");
    const resumed = vi.fn();
    watchPresence({ resumed });
    native.active.clear(); // Bridge.reset() z onPageStarted
    window.dispatchEvent(new Event("load"));
    native.active.get("resumed")?.();
    expect(resumed).toHaveBeenCalledTimes(1);
  });

  it("nasłuch zdjęty przed wczytaniem strony już nie wraca", () => {
    setReadyState("interactive");
    watchPresence({ resumed: vi.fn() })();
    window.dispatchEvent(new Event("load"));
    expect(native.active.size).toBe(0);
  });

  it("po wczytaniu strony działa od razu i daje się zdjąć", async () => {
    const stop = watchPresence({ left: vi.fn(), resumed: vi.fn() });
    expect([...native.active.keys()]).toEqual(["left", "resumed"]);
    stop();
    await vi.waitFor(() => expect(native.active.size).toBe(0));
  });
});
