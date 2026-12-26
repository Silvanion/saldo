import { describe, expect, it } from "vitest";
import type { BankAccount, Profile, Transaction } from "../types";
import { accountNameError, applyAccountsChange, calculateAccountBalance, calculateTotalBalance } from "./accountBalances";

const account = (id: string, name: string, openingBalance = 0): BankAccount => ({ id, name, bankName: "", hasCreditLimit: false, creditLimit: 0, openingBalance });
const tx = (over: Partial<Transaction>): Transaction => ({
  id: "t", name: "Wpis", category: "Inne", account: "Stare", amount: 100, type: "expense", isoDate: "2026-12-01", currency: "PLN", ...over
});
const profile: Profile = {
  id: "p", name: "Test", kind: "personal", currency: "PLN", budgets: {}, goals: [], investments: [],
  accounts: [account("a", "Stare", 1000), account("b", "Drugie", 500)],
  removedAccounts: ["Dawne"],
  transactions: [
    tx({ id: "1" }),
    tx({ id: "2", type: "transfer", account: "Drugie", toAccount: "stare", amount: 50 }),
    tx({ id: "3", account: "Dawne" })
  ],
  payments: [{ id: "r", name: "Prąd", amount: 10, dueDate: "2026-12-30", status: "Do opłacenia", account: "Stare", currency: "PLN" }],
  recurringRules: [{ id: "c", name: "Czynsz", amount: 10, type: "expense", category: "Inne", account: "Stare", frequency: "monthly", nextDueDate: "2027-01-01", isActive: true, currency: "PLN" }],
  smartRules: [{ id: "s", name: "x", enabled: true, priority: 1, createdAt: "", condition: { field: "account", operator: "equals", value: "Stare" }, action: { type: "setCategory", categoryId: "Inne" } }]
};
const rename = (name: string) => ({ ...profile, ...applyAccountsChange(profile, profile.accounts!.map((a) => (a.id === "a" ? { ...a, name } : a))) });

describe("zmiana nazwy konta", () => {
  it("przenosi wpisy, rachunki i reguły na nową nazwę, a sald nie zmienia", () => {
    const next = rename("Nowe");
    expect(next.transactions.map((t) => [t.account, t.toAccount])).toEqual([["Nowe", undefined], ["Drugie", "Nowe"], ["Dawne", undefined]]);
    expect(next.payments[0].account).toBe("Nowe");
    expect(next.recurringRules![0].account).toBe("Nowe");
    expect(next.smartRules![0].condition.value).toBe("Nowe");
    expect(next.removedAccounts).toEqual(["Dawne"]);
    expect(calculateAccountBalance(next, next.accounts![0])).toBe(950);
    expect(calculateTotalBalance(next)).toBe(calculateTotalBalance(profile));
  });

  it("nie łączy wpisów dwóch kont pod jedną nazwą", () => {
    const acc = profile.accounts![0];
    expect(accountNameError(profile, acc, "STARE")).toBeNull();
    expect(accountNameError(profile, acc, "Nowe")).toBeNull();
    expect(accountNameError(profile, acc, " ")).toMatch(/Podaj/);
    expect(accountNameError(profile, acc, "drugie")).toMatch(/już istnieje/);
    expect(accountNameError(profile, acc, "Dawne")).toMatch(/innego konta/);
    expect(accountNameError(profile, account("m", "Cele mBank"), "Cele")).toMatch(/mBanku/);
  });
});
