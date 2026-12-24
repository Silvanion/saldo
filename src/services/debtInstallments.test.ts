import { describe, expect, it } from "vitest";
import { DebtItem, Payment, Profile } from "../types";
import { calculateSafeToSpend } from "./budgetCalculations";
import { listDebtsWithoutDueDate } from "./debtInstallments";

const debt = (over: Partial<DebtItem>): DebtItem => ({
  id: "d", name: "Pożyczka", institution: "Bank", type: "cash_loan", currency: "PLN", balance: 5000,
  monthlyPayment: 400, interestRate: 10, status: "active", createdAt: "2026-01-01", ...over,
});
const profile = (debts: DebtItem[], payments: Payment[] = []) =>
  ({ id: "p", name: "P", currency: "PLN", budgets: {}, transactions: [], payments, goals: [], investments: [], accounts: [], debts }) as unknown as Profile;

describe("listDebtsWithoutDueDate", () => {
  it("zwraca tylko aktywne długi z ratą i bez terminu", () => {
    const debts = [
      debt({ id: "undated" }),
      debt({ id: "dated", nextPaymentDate: "2026-12-28" }),
      debt({ id: "closed", status: "closed" }),
      debt({ id: "no-installment", monthlyPayment: 0 }),
    ];
    expect(listDebtsWithoutDueDate(profile(debts), [], "2026-12-24").map((d) => d.id)).toEqual(["undated"]);
    expect(calculateSafeToSpend(profile(debts), [], "2026-12-24").undatedInstallmentsSum).toBe(400);
  });

  it("nie ostrzega, gdy rata jest wpisana jako rachunek", () => {
    const bill: Payment = { id: "b", name: "Rata pożyczki", amount: 410, dueDate: "2027-01-05", status: "Do opłacenia", currency: "PLN" };
    expect(listDebtsWithoutDueDate(profile([debt({})], [bill]), [], "2026-12-24")).toEqual([]);
  });
});
