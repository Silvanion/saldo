import { describe, it, expect } from "vitest";
import { BankAccount, DebtItem, Profile, RecurringRule, Transaction } from "../types";
import { calculateAccountBalance, calculateTotalBalance, openingBalanceFor } from "./accountBalances";
import { calculateSafeToSpend, calculateMonthlyTotals, calculateRunway, findNextIncomeDate } from "./budgetCalculations";
import { calculateAssetBreakdown, generateNetWorthTimeline } from "./netWorthCalculations";
import { calculateCashflowForecast } from "./cashflowForecast";
import { generateCsvContent } from "../utils/csv";
import { parseAndMapCsv } from "./parseCsv";
import { validateAndMigrateState } from "../utils/stateMigration";

const acc = (name: string, extra: Partial<BankAccount> = {}): BankAccount => ({
  id: name, name, bankName: "", hasCreditLimit: false, creditLimit: 0, ...extra
});
let n = 0;
const tx = (extra: Partial<Transaction>): Transaction => ({
  id: `t${++n}`, name: "Wpis", category: "Inne", account: "Konto", amount: 100, type: "expense",
  isoDate: "2026-12-10", currency: "PLN", ...extra
});
const profile = (extra: Partial<Profile> = {}): Profile => ({
  id: "p", name: "Test", kind: "personal", transactions: [], payments: [], goals: [], investments: [],
  budgets: {}, currency: "PLN", ...extra
});
const rule = (extra: Partial<RecurringRule>): RecurringRule => ({
  id: "r", name: "Reguła", amount: 100, type: "expense", category: "Inne", account: "Konto",
  frequency: "monthly", nextDueDate: "2027-01-10", isActive: true, currency: "PLN", ...extra
});
const debt = (extra: Partial<DebtItem> = {}): DebtItem => ({
  id: "d", name: "Hipoteka", institution: "Bank", type: "mortgage", currency: "PLN", balance: 300000,
  monthlyPayment: 2650, interestRate: 6, nextPaymentDate: "2027-01-05", status: "active",
  createdAt: "2026-01-01", ...extra
});

describe("salda kont", () => {
  const p = profile({
    accounts: [acc("Konto", { openingBalance: 1000 }), acc("Oszczędności", { openingBalance: 5000, excludeFromSpending: true })],
    transactions: [
      tx({ type: "income", amount: 3000 }),
      tx({ amount: 500 }),
      tx({ type: "transfer", amount: 700, toAccount: "Oszczędności" })
    ]
  });

  it("przelew własny przenosi pieniądze między kontami i nie zmienia sumy", () => {
    expect(calculateAccountBalance(p, p.accounts![0])).toBe(2800);
    expect(calculateAccountBalance(p, p.accounts![1])).toBe(5700);
    expect(calculateTotalBalance(p)).toBe(8500);
  });

  it("przelew własny nie jest przychodem ani wydatkiem", () => {
    const totals = calculateMonthlyTotals(p.transactions, new Date(2026, 11, 15), "PLN");
    expect(totals.totalIncome).toBe(3000);
    expect(totals.totalExpense).toBe(500);
  });

  it("majątek, poduszka i prognoza zaczynają od tego samego salda", () => {
    expect(calculateAssetBreakdown(p).totalAssets).toBe(8500);
    expect(calculateRunway(p).liquidAssets).toBe(8500);
    expect(calculateCashflowForecast(p, [], { todayIsoStr: "2026-12-24" }).currentBalance).toBe(8500);
    const timeline = generateNetWorthTimeline(p, 2, new Date(2026, 11, 24));
    expect(timeline.map((t) => t.netWorth)).toEqual([6000, 8500]);
  });

  it("bez podanego salda początkowego wynik jest sumą transakcji, jak dotąd", () => {
    expect(calculateTotalBalance(profile({ accounts: [acc("Konto")], transactions: p.transactions }))).toBe(2500);
  });

  it("stan przepisany z banku ustawia saldo początkowe, a kolejne wpisy je zmieniają", () => {
    const account = { ...p.accounts![0], openingBalance: openingBalanceFor(p, p.accounts![0], -150.25) };
    expect(calculateAccountBalance(p, account)).toBe(-150.25);
    const next = { ...p, transactions: [...p.transactions, tx({ amount: 49.75 })] };
    expect(calculateAccountBalance(next, account)).toBe(-200);
  });

  it("konto walutowe ma saldo w swojej walucie", () => {
    const eur = acc("EUR", { currency: "EUR", openingBalance: 100 });
    const q = profile({ accounts: [eur], transactions: [tx({ account: "EUR", currency: "EUR", amount: 40 })] });
    expect(calculateAccountBalance(q, eur)).toBe(60);
    expect(calculateTotalBalance(q)).toBeGreaterThan(60);
  });

  it("migracja stanu zachowuje salda kont i przelewy własne", () => {
    const migrated = validateAndMigrateState(JSON.parse(JSON.stringify({ profiles: [p], activeProfileId: "p" })));
    expect(migrated.profiles[0].accounts).toEqual(p.accounts);
    expect(migrated.profiles[0].transactions[2]).toMatchObject({ type: "transfer", toAccount: "Oszczędności" });
  });

  it("eksport CSV i ponowny import zachowują przelew własny", () => {
    const result = parseAndMapCsv({ rawCsvText: generateCsvContent(p.transactions), defaultAccount: "Inne konto" });
    expect(result.transactions[2]).toMatchObject({ type: "transfer", account: "Konto", toAccount: "Oszczędności", amount: 700 });
    expect(result.transactions[1]).toMatchObject({ type: "expense", account: "Inne konto" });
  });
});

describe("kwota do wydania do wypłaty", () => {
  const today = "2026-12-24";
  const salary = rule({ id: "pay", type: "income", category: "Wynagrodzenie", amount: 8000 });
  const base = profile({ accounts: [acc("Konto", { openingBalance: 5000 })] });

  it("rezerwuje opłaty z kolejnego miesiąca, jeśli wypadają przed wypłatą", () => {
    const p = {
      ...base,
      payments: [
        { id: "a", name: "Prąd", amount: 200, dueDate: "2027-01-08", status: "Do opłacenia" as const, currency: "PLN" as const },
        { id: "b", name: "Po wypłacie", amount: 999, dueDate: "2027-01-10", status: "Do opłacenia" as const, currency: "PLN" as const }
      ],
      debts: [debt()]
    };
    const res = calculateSafeToSpend(p, [salary], today);
    expect(res).toMatchObject({
      nextIncomeDate: "2027-01-10", horizonDate: "2027-01-09",
      unpaidPaymentsSum: 200, debtInstallmentsSum: 2650, safeToSpend: 2150
    });
  });

  it("bez reguły wypłaty liczy do końca miesiąca", () => {
    const res = calculateSafeToSpend({ ...base, debts: [debt()] }, [], today);
    expect(res).toMatchObject({ nextIncomeDate: null, horizonDate: "2026-12-31", debtInstallmentsSum: 0, safeToSpend: 5000 });
  });

  it("pensja ma pierwszeństwo przed innym przychodem, a odległy przychód nie wydłuża okresu", () => {
    const refund = rule({ id: "x", type: "income", category: "Zwrot", nextDueDate: "2026-12-27" });
    expect(findNextIncomeDate([refund, salary], today)).toBe("2027-01-10");
    expect(findNextIncomeDate([refund], today)).toBe("2026-12-27");
    expect(findNextIncomeDate([rule({ type: "income", frequency: "quarterly", nextDueDate: "2027-03-20" })], today)).toBeNull();
  });

  it("nie liczy raty dwa razy, gdy jest też płatnością, regułą albo została zapłacona", () => {
    const withDebt = { ...base, debts: [debt()] };
    const sum = (p: Profile, rules: RecurringRule[] = []) => calculateSafeToSpend(p, [salary, ...rules], today).safeToSpend;
    expect(sum({ ...withDebt, payments: [{ id: "a", name: "Rata", amount: 2650, dueDate: "2027-01-05", status: "Do opłacenia", currency: "PLN" }] })).toBe(2350);
    expect(sum(withDebt, [rule({ amount: 2650, nextDueDate: "2027-01-04" })])).toBe(2350);
    expect(sum({ ...withDebt, transactions: [tx({ amount: 2650, debtId: "d", isoDate: "2026-12-28" })] })).toBe(2350);
  });

  it("przesuwa nieaktualną datę raty o pełne miesiące i pomija zamknięte długi", () => {
    const old = calculateSafeToSpend({ ...base, debts: [debt({ nextPaymentDate: "2026-08-05" })] }, [salary], today);
    expect(old.debtInstallmentsSum).toBe(2650);
    const closed = calculateSafeToSpend({ ...base, debts: [debt({ status: "closed" })] }, [salary], today);
    expect(closed.debtInstallmentsSum).toBe(0);
  });

  it("konto oszczędnościowe nie wchodzi do kwoty i najpierw pokrywa cele", () => {
    const p = profile({
      accounts: [acc("Konto", { openingBalance: 5000 }), acc("Oszczędności", { openingBalance: 3000, excludeFromSpending: true })],
      goals: [{ id: "g", name: "Wakacje", target: 9000, saved: 3500 }]
    });
    expect(calculateSafeToSpend(p, [], today)).toMatchObject({
      currentBalance: 8000, excludedBalance: 3000, reservedGoalsSum: 500, safeToSpend: 4500
    });
  });
});
