// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { DebtItem, Payment, Profile, Transaction } from "../../types";
import { runDataAudit } from "../../services/dataAuditor";
import { calculateAccountBalance } from "../../services/accountBalances";
import { validateAndMigrateState } from "../../utils/stateMigration";
import { useTransactionActions } from "./useTransactionActions";

const payment: Payment = {
  id: "pay1", name: "Internet", amount: 80, dueDate: "2026-07-31", status: "Do opłacenia", currency: "PLN"
};

function setup(overrides: Partial<Profile> = {}) {
  let profile: Profile = {
    id: "p1", name: "Test", kind: "personal", currency: "PLN", budgets: {}, goals: [], investments: [],
    accounts: [
      { id: "a1", name: "ROR", bankName: "", hasCreditLimit: false, creditLimit: 0, openingBalance: 1000 },
      { id: "a2", name: "Karta", bankName: "", hasCreditLimit: true, creditLimit: 5000, openingBalance: -300 }
    ],
    transactions: [],
    payments: [payment],
    ...overrides
  };
  const { result } = renderHook(() =>
    useTransactionActions({
      activeProfile: profile,
      updateActiveProfile: (updater) => { profile = { ...profile, ...updater(profile) }; }
    })
  );
  return { actions: result.current, get: () => profile };
}

const settlement = { isoDate: "2026-07-29", amount: 82.5, account: "ROR", category: "Dom i rachunki" };

describe("opłacanie rachunków", () => {
  it("zapisuje wydatek z podaną kwotą, datą, kontem i kategorią z listy budżetu", () => {
    const { actions, get } = setup();
    act(() => actions.handlePayPayment("pay1", settlement));
    expect(get().transactions).toHaveLength(1);
    expect(get().transactions[0]).toMatchObject({ ...settlement, type: "expense", sourcePaymentId: "pay1" });
  });

  it("bez szczegółów używa kategorii z budżetu, a nie „Rachunki”", () => {
    const { actions, get } = setup();
    act(() => actions.handlePayPayment("pay1"));
    expect(get().transactions[0]).toMatchObject({ category: "Dom i rachunki", account: "ROR", amount: 80 });
  });

  it("spłata własnej karty jest przelewem i zmienia oba salda", () => {
    const { actions, get } = setup();
    act(() => actions.handlePayPayment("pay1", { ...settlement, amount: 300, toAccount: "Karta" }));
    const [tx] = get().transactions;
    expect(tx).toMatchObject({ type: "transfer", toAccount: "Karta", category: "Przelew własny" });
    expect(get().accounts!.map((acc) => calculateAccountBalance(get(), acc))).toEqual([700, 0]);
  });

  it("dodaje kolejny powtarzalny rachunek, a cofnięcie przywraca stan sprzed opłacenia", () => {
    const { actions, get } = setup({ payments: [{ ...payment, repeat: "monthly" }] });
    const before = get();
    act(() => actions.handlePayPayment("pay1", settlement));
    expect(get().payments.map((p) => [p.dueDate, p.status])).toEqual([
      ["2026-07-31", "Opłacono"],
      ["2026-08-31", "Do opłacenia"]
    ]);

    act(() => actions.handleUndoPayPayment("pay1"));
    expect(get().payments).toEqual(before.payments);
    expect(get().transactions).toEqual([]);
  });

  it("nie dodaje kolejnego, gdy jest już na liście, a cofnięcie zostawia opłacony następny", () => {
    const next = { ...payment, id: "pay2", dueDate: "2026-08-31", status: "Opłacono" as const, previousPaymentId: "pay1" };
    const { actions, get } = setup({ payments: [{ ...payment, repeat: "monthly" }, next] });
    act(() => actions.handlePayPayment("pay1", settlement));
    expect(get().payments).toHaveLength(2);
    act(() => actions.handleUndoPayPayment("pay1"));
    expect(get().payments.map((p) => p.id)).toEqual(["pay1", "pay2"]);
  });

  it("cofnięcie i usunięcie z transakcją przywracają saldo spłacanego długu", () => {
    const debt = { id: "d1", name: "Kredyt", balance: 900, interestRate: 0, monthlyPayment: 100, status: "active" } as DebtItem;
    const tx = { id: "t1", name: "Rata", amount: 100, type: "expense", category: "Raty", account: "ROR", isoDate: "2026-07-31", currency: "PLN", debtId: "d1", sourcePaymentId: "pay1" } as Transaction;
    const paid = { payments: [{ ...payment, status: "Opłacono" as const }], debts: [debt], transactions: [tx] };

    const undone = setup(paid);
    act(() => undone.actions.handleUndoPayPayment("pay1"));
    expect(undone.get().debts![0].balance).toBe(1000);

    const deleted = setup(paid);
    act(() => deleted.actions.handleDeletePayment("pay1", "payment-and-linked-transaction"));
    expect(deleted.get().debts![0].balance).toBe(1000);
  });

  it("kontrola danych nie zgłasza rachunku opłaconego inną kwotą lub przelewem", () => {
    const { actions, get } = setup();
    act(() => actions.handlePayPayment("pay1", { ...settlement, isoDate: "2026-08-02", toAccount: "Karta" }));
    expect(runDataAudit(get()).issues.filter((issue) => issue.type === "unlinked_payment")).toEqual([]);
  });
});

describe("import", () => {
  it("zapisuje wszystkie zaznaczone operacje, także identyczne", () => {
    const { actions, get } = setup();
    const coffee = { name: "Kawa", amount: 12, type: "expense", category: "Żywność", account: "ROR", isoDate: "2026-08-01", currency: "PLN" } as const;
    act(() => actions.handleImportTransactions([{ ...coffee, id: "1" }, { ...coffee, id: "2" }]));
    act(() => actions.handleImportTransactions([{ ...coffee, id: "2" }, { ...coffee, id: "3" }]));
    expect(get().transactions.map((t) => t.id).sort()).toEqual(["1", "2", "3"]);
  });
});

describe("migracja kategorii „Rachunki”", () => {
  it("poprawia tylko transakcje z opłaconych rachunków", () => {
    const base = { name: "Prąd", amount: 1, type: "expense", category: "Rachunki", account: "ROR", isoDate: "2026-08-01", currency: "PLN" };
    const state = validateAndMigrateState({
      profiles: [{ id: "p1", name: "T", kind: "personal", currency: "PLN", transactions: [{ ...base, id: "1", sourcePaymentId: "x" }, { ...base, id: "2" }] }],
      activeProfileId: "p1"
    });
    expect(state.profiles[0].transactions.map((t) => t.category)).toEqual(["Dom i rachunki", "Rachunki"]);
  });
});
