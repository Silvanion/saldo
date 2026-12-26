import { describe, expect, it } from "vitest";
import type { Goal, Investment, Profile, Transaction } from "../types";
import { classifyBudgetUsage } from "./budgetCalculations";
import { averageMonthlySpending, suggestLimit } from "./budgetPlanning";
import { getGoalPace, summarizeGoals } from "./goalPlan";
import { investmentValue, investmentValueAt } from "./investmentValue";

const tx = (isoDate: string, amount: number, category = "Transport"): Transaction => ({
  id: isoDate + amount, name: "x", amount, type: "expense", category, account: "a", isoDate, currency: "PLN"
});
const profile = { currency: "PLN", transactions: [], goals: [] } as unknown as Profile;

describe("średnie wydatków", () => {
  it("liczy tylko pełne miesiące od pierwszego wpisu", () => {
    const transactions = [tx("2026-10-20", 100), tx("2026-11-05", 300), tx("2026-12-01", 999)];
    const average = averageMonthlySpending({ ...profile, transactions }, new Date(2026, 11, 25));
    expect(average).toEqual({ months: 2, byCategory: { Transport: 200 } });
  });

  it("przechodzi przez przełom roku i nie dzieli przez zero", () => {
    const january = new Date(2027, 0, 5);
    expect(averageMonthlySpending({ ...profile, transactions: [tx("2026-12-01", 90)] }, january).byCategory.Transport).toBe(90);
    expect(averageMonthlySpending(profile, january)).toEqual({ months: 0, byCategory: {} });
    expect(suggestLimit(200)).toBe(200);
    expect(suggestLimit(200.01)).toBe(210);
  });
});

describe("ostrzeżenia o limicie", () => {
  it("pomijają zaplanowaną część, ale nie przekroczenie", () => {
    expect(classifyBudgetUsage(980, 1000)).toBe("warning");
    expect(classifyBudgetUsage(980, 1000, 980)).toBe("normal");
    expect(classifyBudgetUsage(980, 1000, 900)).toBe("warning");
    expect(classifyBudgetUsage(910, 1000, 900)).toBe("normal");
    expect(classifyBudgetUsage(1001, 1000, 1001)).toBe("exceeded");
  });
});

describe("tempo celów", () => {
  const goal: Goal = { id: "g", name: "Cel", target: 1200, saved: 200, currency: "PLN" };

  it("dzieli brakującą kwotę na miesiące do terminu", () => {
    expect(getGoalPace({ ...goal, targetDate: "2027-02-28" }, "2026-12-25")).toEqual({ remaining: 1000, monthsLeft: 2, monthlyNeeded: 500 });
    expect(getGoalPace({ ...goal, targetDate: "2026-12-31" }, "2026-12-25").monthlyNeeded).toBe(1000);
    expect(getGoalPace({ ...goal, targetDate: "2026-12-24" }, "2026-12-25")).toMatchObject({ monthsLeft: -1, monthlyNeeded: null });
  });

  it("nie dolicza celów bez terminu do kwoty miesięcznej", () => {
    const goals = [goal, { ...goal, targetDate: "2027-02-28" }, { ...goal, saved: 1300 }];
    expect(summarizeGoals({ ...profile, goals }, "2026-12-25")).toEqual({ saved: 1700, remaining: 2000, monthlyNeeded: 500, withoutDate: 1 });
  });
});

it("wartość inwestycji przed datą wyceny to wpłacony kapitał", () => {
  const investment: Investment = { id: "i", name: "ETF", amount: 100, isoDate: "2026-01-01", currentValue: 0, valueDate: "2026-06-15" };
  expect(investmentValue(investment)).toBe(0);
  expect(investmentValueAt(investment, "2026-05-31")).toBe(100);
  expect(investmentValueAt(investment, "2026-06-30")).toBe(0);
  expect(investmentValue({ ...investment, currentValue: undefined })).toBe(100);
});
