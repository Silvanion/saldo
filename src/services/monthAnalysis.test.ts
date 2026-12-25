import { describe, expect, it } from "vitest";
import type { Profile, Transaction } from "../types";
import { analyzeMonth, getMonthlyFlows, getSpendingTrends } from "./monthAnalysis";

let nextId = 0;
const tx = (isoDate: string, amount: number, category = "Żywność", overrides: Partial<Transaction> = {}): Transaction => ({
  id: `t${nextId++}`, name: category, amount, type: "expense", category, account: "Konto", isoDate, currency: "PLN", ...overrides
});
const profileWith = (transactions: Transaction[]): Profile => ({
  id: "p", name: "Test", kind: "personal", currency: "PLN", budgets: {}, transactions, payments: [], goals: [], investments: []
});
const september = new Date("2026-09-10T12:00:00");

describe("analyzeMonth", () => {
  it("trwający miesiąc porównuje z tymi samymi dniami poprzedniego", () => {
    const profile = profileWith([
      tx("2026-08-05", 300), tx("2026-08-25", 2000),
      tx("2026-09-03", 400),
      tx("2026-09-01", 5000, "Wynagrodzenie", { type: "income" })
    ]);
    const result = analyzeMonth(profile, september, "2026-09-10");
    expect(result.comparison).toEqual({ label: "sierpień 2026", throughDay: 10, incomeChange: 5000, expenseChange: 100 });
    expect(result.categories[0].change).toBe(100);
    expect(result.savingsRate).toBe(92);
  });

  it("zakończony miesiąc porównuje w całości i pokazuje kategorie, które zniknęły", () => {
    const profile = profileWith([tx("2026-07-31", 700, "Zdrowie"), tx("2026-08-25", 2000)]);
    const result = analyzeMonth(profile, new Date("2026-08-01T12:00:00"), "2026-09-10");
    expect(result.comparison?.throughDay).toBeNull();
    expect(result.categories.map(({ category, spent, change }) => [category, spent, change])).toEqual([
      ["Żywność", 2000, 2000],
      ["Zdrowie", 0, -700]
    ]);
  });

  it("bez poprzedniego miesiąca nie podaje zmiany, a przelew własny nie jest wydatkiem", () => {
    const profile = profileWith([
      tx("2026-08-02", 1000, "Przelew", { type: "transfer", toAccount: "Oszczędności" }),
      tx("2026-09-02", 1000, "Przelew", { type: "transfer", toAccount: "Oszczędności" }),
      tx("2026-09-03", 50)
    ]);
    const result = analyzeMonth(profile, september, "2026-09-10");
    expect(result).toMatchObject({ income: 0, expense: 50, balance: -50, savingsRate: null, comparison: null });
    expect(result.categories).toHaveLength(1);
    expect(result.categories[0].change).toBeNull();
  });

  it("styczeń porównuje z grudniem poprzedniego roku", () => {
    const profile = profileWith([tx("2026-12-05", 100), tx("2027-01-05", 150)]);
    const result = analyzeMonth(profile, new Date("2027-01-15T12:00:00"), "2027-02-01");
    expect(result.comparison).toMatchObject({ label: "grudzień 2026", expenseChange: 50 });
  });
});

describe("trendy", () => {
  it("zaczyna od pierwszego miesiąca z wpisami i zachowuje puste miesiące w środku", () => {
    const flows = getMonthlyFlows(profileWith([tx("2026-06-05", 100), tx("2026-08-05", 300)]), "2026-09-10");
    expect(flows.map((flow) => [flow.month, flow.expense])).toEqual([
      ["2026-06", 100], ["2026-07", 0], ["2026-08", 300], ["2026-09", 0]
    ]);
  });

  it("średnie liczy z pełnych miesięcy i porównuje z wcześniejszymi", () => {
    const flows = getMonthlyFlows(
      profileWith([
        tx("2026-05-05", 100),
        tx("2026-06-05", 200), tx("2026-07-05", 300), tx("2026-08-05", 400),
        tx("2026-09-05", 9999)
      ]),
      "2026-09-10"
    );
    const trends = getSpendingTrends(flows, "2026-09-10");
    expect(trends).toMatchObject({ recentMonths: 3, earlierMonths: 1, expense: 300 });
    expect(trends.changes).toEqual([{ category: "Żywność", recent: 300, earlier: 100, change: 200 }]);
  });

  it("nie porównuje, gdy brakuje wcześniejszych miesięcy, i działa bez danych", () => {
    const flows = getMonthlyFlows(profileWith([tx("2026-08-05", 400)]), "2026-09-10");
    expect(getSpendingTrends(flows, "2026-09-10")).toMatchObject({ recentMonths: 1, earlierMonths: 0, changes: [] });
    expect(getMonthlyFlows(profileWith([]), "2026-09-10")).toEqual([]);
  });
});
