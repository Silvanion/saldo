import { describe, it, expect } from "vitest";
import { applyRecurringRules } from "./recurringEngine";
import type { RecurringRule } from "../types";

const rule = (over: Partial<RecurringRule> = {}): RecurringRule => ({
  id: "r1", name: "Spotify", amount: 23.99, type: "expense", category: "Rozrywka", account: "Konto",
  frequency: "monthly", nextDueDate: "2026-10-02", isActive: true, currency: "PLN", ...over,
});

describe("applyRecurringRules bez nadrabiania wstecz", () => {
  it("pierwsze uruchomienie: zaległe terminy tylko przesuwa, nic nie dopisuje", () => {
    const res = applyRecurringRules([rule()], [], "2026-12-13", { noBackfill: true });
    expect(res.generatedTransactions).toHaveLength(0);
    expect(res.updatedRules[0].nextDueDate).toBe("2027-01-02");
    expect(res.updatedRules[0].generationStartDate).toBe("2026-12-13");
    expect(res.hasChanges).toBe(true);
  });

  it("termin przypadający dziś dopisuje się od razu", () => {
    const res = applyRecurringRules([rule({ nextDueDate: "2026-12-13" })], [], "2026-12-13", { noBackfill: true });
    expect(res.generatedTransactions.map((t) => t.isoDate)).toEqual(["2026-12-13"]);
    expect(res.generatedTransactions[0].recurringRuleId).toBe("r1");
  });

  it("po przerwie w uruchamianiu dopisuje wszystkie terminy od początku działania reguły", () => {
    const first = applyRecurringRules([rule()], [], "2026-12-13", { noBackfill: true });
    const later = applyRecurringRules(first.updatedRules, [], "2027-03-05", { noBackfill: true });
    expect(later.generatedTransactions.map((t) => t.isoDate)).toEqual(["2027-01-02", "2027-02-02", "2027-03-02"]);
    expect(later.updatedRules[0].nextDueDate).toBe("2027-04-02");
  });

  it("ponowne wywołanie tego samego dnia niczego nie zmienia ani nie dubluje", () => {
    const first = applyRecurringRules([rule({ nextDueDate: "2026-12-13" })], [], "2026-12-13", { noBackfill: true });
    const again = applyRecurringRules(first.updatedRules, first.generatedTransactions, "2026-12-13", { noBackfill: true });
    expect(again.hasChanges).toBe(false);
    expect(again.generatedTransactions).toHaveLength(0);
  });

  it("reguła wyłączona nie dostaje daty startu ani transakcji", () => {
    const res = applyRecurringRules([rule({ isActive: false })], [], "2026-12-13", { noBackfill: true });
    expect(res.hasChanges).toBe(false);
    expect(res.updatedRules[0].generationStartDate).toBeUndefined();
  });

  it("bez opcji zachowanie jak dotąd (nadrabia)", () => {
    const res = applyRecurringRules([rule()], [], "2026-12-13");
    expect(res.generatedTransactions.map((t) => t.isoDate)).toEqual(["2026-10-02", "2026-11-02", "2026-12-02"]);
  });
});
