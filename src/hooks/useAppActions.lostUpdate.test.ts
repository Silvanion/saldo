// @vitest-environment jsdom
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
import "fake-indexeddb/auto";
import { describe, it, expect, beforeEach } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { useBudgetState } from "./useBudgetState";
import { useAppActions } from "./useAppActions";
import * as localDb from "../services/localDb";

const profile: any = {
  id: "p1", name: "Dom", kind: "personal", currency: "PLN",
  transactions: [], payments: [], goals: [], investments: [], budgets: {}, accounts: [],
};

function mount() {
  const result: { current: any } = { current: null };
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  function T() {
    const budget = useBudgetState();
    const activeProfile = budget.state.profiles.find((p) => p.id === budget.state.activeProfileId) || null;
    const actions = useAppActions({
      state: budget.state, saveState: budget.saveState, getLatestState: budget.getLatestState, activeProfile, makeUndoBackup: () => undefined,
      unlockProfile: () => undefined, lockProfile: () => undefined, setActiveView: () => undefined,
      showToast: () => undefined, openModal: () => undefined,
    });
    result.current = { budget, actions };
    return null;
  }
  act(() => { root.render(createElement(T)); });
  return result;
}

describe("dwie zmiany przed ponownym renderem", () => {
  beforeEach(async () => {
    localStorage.clear();
    await localDb.clearState();
  });

  it("druga zmiana nie kasuje pierwszej (cel i inwestycja dodane w jednym takcie)", async () => {
    const hook = mount();
    await act(async () => {
      await hook.current.budget.saveState({ schemaVersion: 1, updatedAt: "", activeProfileId: "p1", profiles: [profile] });
    });

    await act(async () => {
      // Oba wywołania widzą ten sam (stary) `state` z domknięcia, tak jak dwa szybkie kliknięcia.
      hook.current.actions.handleAddGoal({ name: "Wakacje", target: 5000 });
      hook.current.actions.handleAddInvestment({ name: "Obligacje", amount: 1000, isoDate: "2026-12-01" });
      await new Promise((r) => setTimeout(r, 50));
    });

    const saved = hook.current.budget.state.profiles[0];
    expect(saved.goals.map((g: any) => g.name)).toEqual(["Wakacje"]);
    expect(saved.investments.map((i: any) => i.name)).toEqual(["Obligacje"]);
    const onDisk = JSON.parse(localStorage.getItem(localDb.LOCAL_STORAGE_KEY_V2)!).profiles[0];
    expect(onDisk.goals).toHaveLength(1);
    expect(onDisk.investments).toHaveLength(1);
  });
});
