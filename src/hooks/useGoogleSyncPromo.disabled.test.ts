// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";

vi.mock("../firebaseConfig", () => ({ isFirebaseConfigured: false, isFirebaseDisabled: true }));

import { useGoogleSyncPromo } from "./useGoogleSyncPromo";

describe("useGoogleSyncPromo w wersji bez Firebase", () => {
  it("nigdy nie proponuje połączenia z Google", () => {
    const profile = {
      id: "p1", name: "Test", kind: "personal", currency: "PLN", budgets: {},
      transactions: [{ id: "t1" }], payments: [], goals: [], investments: [],
    } as any;
    const { result } = renderHook(() => useGoogleSyncPromo(profile, null));
    expect(result.current.eligible).toBe(false);
  });
});
