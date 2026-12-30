/**
 * @vitest-environment jsdom
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDemoState } from "../content/demoData";
import { calculateAccountBalance } from "../services/accountBalances";
import * as localDb from "../services/localDb";
import { validateAndMigrateState } from "../utils/stateMigration";
import { useDemoState } from "./useDemoState";

afterEach(() => vi.restoreAllMocks());

describe("tryb demonstracyjny", () => {
  it.each(["2026-12-30", "2026-03-01", "2028-02-29"])("%s: ma dane do każdego działu i nic z przyszłości", (day) => {
    const [profile] = createDemoState(new Date(`${day}T12:00:00`)).profiles;
    expect(profile.transactions.length).toBeGreaterThan(80);
    expect(profile.transactions.every((tx) => tx.isoDate <= day)).toBe(true);
    expect(new Set(profile.transactions.map((tx) => tx.id)).size).toBe(profile.transactions.length);
    for (const list of [profile.payments, profile.goals, profile.investments, profile.debts!]) expect(list.length).toBeGreaterThan(0);
    const [main, savings] = profile.accounts!.map((acc) => calculateAccountBalance(profile, acc));
    expect(Math.min(main, savings)).toBeGreaterThan(0);
  });

  it("przechodzi migrację stanu bez strat", () => {
    const demo = createDemoState();
    expect(validateAndMigrateState(demo).profiles[0].transactions).toHaveLength(demo.profiles[0].transactions.length);
  });

  it("zmiany zostają w pamięci, a zapis po wyjściu nie włącza trybu z powrotem", async () => {
    const save = vi.spyOn(localDb, "saveState");
    const { result } = renderHook(() => useDemoState());
    expect(result.current.demoBudget).toBeNull();
    act(() => result.current.startDemo());
    const { state, saveState, makeUndoBackup } = result.current.demoBudget!;
    act(() => makeUndoBackup());
    await act(() => saveState({ ...state, profiles: [] }));
    expect(result.current.demoBudget!.state.profiles).toEqual([]);
    await act(async () => { await result.current.demoBudget!.undo(); });
    expect(result.current.demoBudget!.state.profiles[0].id).toBe("demo-profile");

    act(() => result.current.endDemo());
    await act(() => saveState(state));
    expect(result.current.demoBudget).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });
});
