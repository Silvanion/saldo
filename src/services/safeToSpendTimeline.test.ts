import { describe, expect, it } from "vitest";
import type { Profile, RecurringRule } from "../types";
import { calculateSafeToSpend } from "./budgetCalculations";
import { buildSafeToSpendTimeline } from "./safeToSpendTimeline";

const TODAY = "2026-12-24";
const profile = {
  id: "p", name: "Test", kind: "personal", currency: "PLN",
  accounts: [{ id: "a", name: "Konto", type: "checking", openingBalance: 5000 }],
  transactions: [], goals: [], investments: [], budgets: { "Żywność": 1500 }, debts: [],
  payments: [
    { id: "1", name: "Zaległy", amount: 200, dueDate: "2026-12-20", status: "Do opłacenia", category: "Inne" },
    { id: "2", name: "Czynsz", amount: 800, dueDate: "2026-12-28", status: "Do opłacenia", category: "Dom i rachunki" },
    { id: "3", name: "Po wypłacie", amount: 999, dueDate: "2027-01-10", status: "Do opłacenia", category: "Inne" }
  ]
} as unknown as Profile;
const salary = { id: "r", name: "Wypłata", amount: 9000, type: "income", frequency: "monthly", nextDueDate: "2027-01-10", isActive: true } as unknown as RecurringRule;

describe("buildSafeToSpendTimeline", () => {
  it("spada w dniu opłaty i kończy się dokładnie na kwocie do wydania", () => {
    const breakdown = calculateSafeToSpend(profile, [salary], TODAY);
    const points = buildSafeToSpendTimeline(profile, [salary], breakdown, TODAY);
    const at = (date: string) => points.find((p) => p.date === date)?.amount;

    expect(at(TODAY)).toBe(4800); // zaległy rachunek jest już odjęty
    expect(at("2026-12-27")).toBe(4800);
    expect(at("2026-12-28")).toBe(4000);
    expect(points.at(-1)).toMatchObject({ date: "2027-01-09", amount: breakdown.safeToSpend });
  });
});
