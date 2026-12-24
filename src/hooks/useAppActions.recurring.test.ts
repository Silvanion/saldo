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
  recurringRules: [
    { id: "r1", name: "Pensja", amount: 5000, type: "income", category: "Wynagrodzenie", account: "Konto", frequency: "monthly", nextDueDate: "2026-10-10", isActive: true, currency: "PLN" },
    { id: "r2", name: "Czynsz", amount: 800, type: "expense", category: "Dom i rachunki", account: "Konto", frequency: "monthly", nextDueDate: "2026-12-13", isActive: true, currency: "PLN" },
  ],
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

describe("reguły cykliczne w profilu", () => {
  beforeEach(async () => {
    localStorage.clear();
    await localDb.clearState();
  });

  it("dopisuje dzisiejszy termin, zaległe tylko przesuwa i zapisuje po migracji stanu", async () => {
    const hook = mount();
    await act(async () => {
      await hook.current.budget.saveState({ schemaVersion: 1, updatedAt: "", activeProfileId: "p1", profiles: [profile] });
    });
    await act(async () => {
      hook.current.actions.handleApplyDueRecurringRules("2026-12-13");
      await new Promise((r) => setTimeout(r, 50));
    });

    const saved = hook.current.budget.state.profiles[0];
    expect(saved.transactions.map((t: any) => [t.name, t.isoDate])).toEqual([["Czynsz", "2026-12-13"]]);
    expect(saved.recurringRules.find((r: any) => r.id === "r1").nextDueDate).toBe("2027-01-10");

    // Po przeładowaniu (migracja stanu) data startu zostaje, więc nie ma nadrabiania wstecz.
    const reloaded = (await localDb.loadState())!.profiles[0];
    expect(reloaded.recurringRules!.every((r) => r.generationStartDate === "2026-12-13")).toBe(true);
  });
});
