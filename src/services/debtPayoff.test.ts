import { describe, it, expect } from "vitest";
import { getDebtPayoffSummary, calculateDebtPayoffSimulator } from "./debtPayoff";
import { Profile } from "../types";

describe("debtPayoff service", () => {
  const baseDate = new Date("2026-08-15T12:00:00");

  const createMockProfile = (overrides: Partial<Profile> = {}): Profile => ({
    id: "p1",
    name: "Profil Testowy",
    kind: "personal",
    currency: "PLN",
    transactions: [],
    payments: [],
    accounts: [],
    goals: [],
    budgets: {},
    investments: [],
    ...overrides,
  });

  it("returns safe empty and low-data state for null profile", () => {
    const result = getDebtPayoffSummary(null);

    expect(result.totalDebt).toBe(0);
    expect(result.totalDebtLikeAmount).toBe(0);
    expect(result.debtItemsCount).toBe(0);
    expect(result.debtItems).toEqual([]);
    expect(result.snowballQueue).toEqual([]);
    expect(result.isDebtFree).toBe(true);
    expect(result.isLowData).toBe(true);
    expect(result.baselineMonths).toBe(0);
    expect(result.acceleratedMonths).toBe(0);
    expect(result.monthsSaved).toBe(0);
    expect(result.strategy).toBe("snowball");
  });

  it("returns safe empty state for profile with no unpaid obligations or credit limits", () => {
    const profile = createMockProfile({
      payments: [
        { id: "p1", name: "Opłacony prąd", amount: 250, dueDate: "2026-08-10", status: "Opłacono", currency: "PLN" }
      ],
      accounts: [
        { id: "a1", name: "Konto osobiste", bankName: "PKO BP", hasCreditLimit: false, creditLimit: 0 }
      ]
    });

    const result = getDebtPayoffSummary(profile, { selectedDate: baseDate });

    expect(result.totalDebt).toBe(0);
    expect(result.debtItemsCount).toBe(0);
    expect(result.isDebtFree).toBe(true);
    expect(result.isLowData).toBe(true);
    expect(result.snowballQueue).toEqual([]);
  });

  const debt = (id: string, name: string, balance: number, monthlyPayment: number, extra: Record<string, unknown> = {}) => ({
    id, name, institution: "Bank", type: "cash_loan" as const, currency: "PLN" as const,
    balance, monthlyPayment, interestRate: 0, status: "active" as const, createdAt: "2026-01-01T00:00:00.000Z", ...extra,
  });

  it("ignores unpaid bills and unused credit limits: only active loans count as debt", () => {
    const profile = createMockProfile({
      payments: [
        { id: "pay1", name: "Czynsz", amount: 2000, dueDate: "2026-08-30", status: "Do opłacenia", currency: "PLN" }
      ],
      accounts: [
        { id: "acc1", name: "Karta mBank", bankName: "mBank", hasCreditLimit: true, creditLimit: 3850 }
      ],
    });

    const result = getDebtPayoffSummary(profile, { selectedDate: baseDate });

    expect(result.totalDebt).toBe(0);
    expect(result.isDebtFree).toBe(true);
    expect(result.snowballQueue).toEqual([]);
  });

  it("uses loan balances and installments from the debts module, smallest balance first", () => {
    const profile = createMockProfile({
      transactions: [
        { id: "t1", name: "Pensja", amount: 6000, type: "income", category: "Wynagrodzenie", account: "Główne", isoDate: "2026-08-01", currency: "PLN" },
        { id: "t2", name: "Wydatki", amount: 5000, type: "expense", category: "Żywność", account: "Główne", isoDate: "2026-08-05", currency: "PLN" }
      ],
      debts: [
        debt("d1", "Pożyczka", 4000, 500),
        debt("d2", "Raty AGD", 2000, 500),
        debt("d3", "Spłacony", 0, 100),
        debt("d4", "Zamknięty", 900, 100, { status: "closed" }),
      ],
    });

    // Bez nadpłat każdy kredyt idzie swoją ratą: 2000/500 = 4 mies., 4000/500 = 8 mies. -> 8 miesięcy.
    // Kula śnieżna z +1000 zł: 2000 zł miesięcznie na 6000 zł -> 3 miesiące.
    const result = getDebtPayoffSummary(profile, { selectedDate: baseDate, extraPayment: 1000 });

    expect(result.totalDebt).toBe(6000);
    expect(result.debtItemsCount).toBe(2);
    expect(result.isDebtFree).toBe(false);
    expect(result.monthlyAvailableSurplus).toBe(1000);
    expect(result.baselineMonthlyPayment).toBe(1000);
    expect(result.acceleratedMonthlyPayment).toBe(2000);
    expect(result.baselineMonths).toBe(8);
    expect(result.acceleratedMonths).toBe(3);
    expect(result.monthsSaved).toBe(5);
    expect(result.snowballQueue.map((q) => q.name)).toEqual(["Raty AGD", "Pożyczka"]);
  });

  it("includes interest: a loan with interest takes longer than balance / installment", () => {
    const profile = createMockProfile({
      debts: [debt("d1", "Kredyt", 12000, 1000, { interestRate: 12 })],
    });

    const result = getDebtPayoffSummary(profile, { selectedDate: baseDate, extraPayment: 0 });

    expect(result.baselineMonths).toBeGreaterThan(12);
  });

  it("converts foreign-currency loans to the profile currency", () => {
    const profile = createMockProfile({
      debts: [debt("d1", "Kredyt EUR", 1000, 100, { currency: "EUR" })],
    });

    const result = getDebtPayoffSummary(profile, { selectedDate: baseDate });

    expect(result.totalDebt).toBe(4250); // kurs zapasowy 4,25
  });

  it("handles negative extraPayment by clamping to 0 without breaking calculations", () => {
    const profile = createMockProfile({ debts: [debt("d1", "Pożyczka", 600, 300)] });

    const result = getDebtPayoffSummary(profile, { selectedDate: baseDate, extraPayment: -500 });

    expect(result.extraPayment).toBe(0);
    expect(result.acceleratedMonthlyPayment).toBe(300);
    expect(result.baselineMonths).toBe(2);
    expect(result.acceleratedMonths).toBe(2);
    expect(result.monthsSaved).toBe(0);
  });

  it("backward-compatible calculateDebtPayoffSimulator wrapper returns exact same result", () => {
    const profile = createMockProfile({ debts: [debt("d1", "Zobowiązanie A", 1200, 200)] });

    const summary1 = getDebtPayoffSummary(profile, { selectedDate: baseDate, extraPayment: 100 });
    const summary2 = calculateDebtPayoffSimulator(profile, baseDate, 100);

    expect(summary1).toEqual(summary2);
  });
});
