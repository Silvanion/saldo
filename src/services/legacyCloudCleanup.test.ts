// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { cleanupLegacyCloudData, LEGACY_FIREBASE_DATABASES } from "./legacyCloudCleanup";

describe("cleanupLegacyCloudData", () => {
  it("usuwa sesję Firebase i znaczniki synchronizacji, a dane Saldo zostawia", () => {
    localStorage.setItem("firebase:authUser:abc:[DEFAULT]", "{\"stsTokenManager\":{}}");
    localStorage.setItem("saldo.googleConnected", "true");
    localStorage.setItem("saldo-drive-autosync-enabled", "true");
    localStorage.setItem("saldo_google_promo_dismissed_p1", "1");
    localStorage.setItem("saldo_budget_state_v2", "{\"profiles\":[]}");
    sessionStorage.setItem("firebase:authUser:abc:[DEFAULT]", "{}");
    const deleteDatabase = vi.fn();
    vi.stubGlobal("indexedDB", { deleteDatabase });

    cleanupLegacyCloudData();

    expect(Object.keys(localStorage)).toEqual(["saldo_budget_state_v2"]);
    expect(sessionStorage.length).toBe(0);
    expect(deleteDatabase.mock.calls.map((c) => c[0])).toEqual(LEGACY_FIREBASE_DATABASES);
    vi.unstubAllGlobals();
  });
});
