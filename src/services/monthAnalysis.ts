import type { Profile, Transaction } from "../types";
import { getMonthName, roundCurrency } from "../utils";
import { convertAmountToCurrency } from "./currencyService";

const monthKeyOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

const shiftMonth = (month: string, by: number) => {
  const [year, number] = month.split("-").map(Number);
  return monthKeyOf(new Date(year, number - 1 + by, 1, 12));
};

export interface MonthFlow {
  /** RRRR-MM */
  month: string;
  income: number;
  expense: number;
  byCategory: Record<string, number>;
}

/** Przychody i wydatki w walucie profilu. Przelewy własne się nie liczą. */
function sumFlow(profile: Profile, month: string, transactions: Transaction[]): MonthFlow {
  const flow: MonthFlow = { month, income: 0, expense: 0, byCategory: {} };
  for (const tx of transactions) {
    if (tx.type !== "income" && tx.type !== "expense") continue;
    const amount = convertAmountToCurrency(Number(tx.amount) || 0, tx.currency, profile.currency);
    if (tx.type === "income") flow.income += amount;
    else {
      flow.expense += amount;
      const category = tx.category || "Inne";
      flow.byCategory[category] = (flow.byCategory[category] || 0) + amount;
    }
  }
  flow.income = roundCurrency(flow.income);
  flow.expense = roundCurrency(flow.expense);
  return flow;
}

export interface MonthCategory {
  category: string;
  spent: number;
  /** Udział w wydatkach miesiąca, w procentach. */
  share: number;
  /** Zmiana względem tego samego okresu poprzedniego miesiąca; null, gdy nie ma z czym porównać. */
  change: number | null;
  entries: Transaction[];
}

export interface MonthComparison {
  label: string;
  /** Ostatni porównywany dzień, gdy oglądany miesiąc jeszcze trwa. */
  throughDay: number | null;
  incomeChange: number;
  expenseChange: number;
}

export interface MonthAnalysis {
  income: number;
  expense: number;
  balance: number;
  /** Część przychodów, która została, w procentach; null bez przychodów. */
  savingsRate: number | null;
  isCurrentMonth: boolean;
  comparison: MonthComparison | null;
  categories: MonthCategory[];
}

/**
 * Podsumowanie miesiąca. Trwający miesiąc porównujemy z tymi samymi dniami poprzedniego:
 * dziesięć dni zestawione z całym miesiącem zawsze wyglądałoby na spadek wydatków.
 */
export function analyzeMonth(profile: Profile, selectedDate: Date, todayIso: string): MonthAnalysis {
  const month = monthKeyOf(selectedDate);
  const previousMonth = shiftMonth(month, -1);
  const isCurrentMonth = todayIso.startsWith(month);
  const throughDay = isCurrentMonth ? todayIso.slice(8, 10) : "31";

  const inMonth = (key: string) => profile.transactions.filter((tx) => tx.isoDate?.startsWith(key));
  const comparable = (transactions: Transaction[]) => transactions.filter((tx) => tx.isoDate.slice(8, 10) <= throughDay);

  const transactions = inMonth(month);
  const previousTransactions = inMonth(previousMonth).filter((tx) => tx.type !== "transfer");
  const flow = sumFlow(profile, month, transactions);
  const current = sumFlow(profile, month, comparable(transactions));
  const previous = sumFlow(profile, previousMonth, comparable(previousTransactions));
  const hasComparison = previousTransactions.length > 0 && month <= todayIso.slice(0, 7);

  const names = new Set([...Object.keys(flow.byCategory), ...(hasComparison ? Object.keys(previous.byCategory) : [])]);
  const categories = [...names]
    .map((category): MonthCategory => {
      const spent = roundCurrency(flow.byCategory[category] || 0);
      return {
        category,
        spent,
        share: flow.expense > 0 ? Math.round((spent / flow.expense) * 100) : 0,
        change: hasComparison
          ? roundCurrency((current.byCategory[category] || 0) - (previous.byCategory[category] || 0))
          : null,
        entries: transactions
          .filter((tx) => tx.type === "expense" && (tx.category || "Inne") === category)
          .sort((a, b) => b.isoDate.localeCompare(a.isoDate))
      };
    })
    .sort((a, b) => b.spent - a.spent || a.category.localeCompare(b.category, "pl"));

  const [previousYear, previousNumber] = previousMonth.split("-").map(Number);
  const balance = roundCurrency(flow.income - flow.expense);
  return {
    income: flow.income,
    expense: flow.expense,
    balance,
    savingsRate: flow.income > 0 ? Math.round((balance / flow.income) * 100) : null,
    isCurrentMonth,
    comparison: hasComparison
      ? {
          label: `${getMonthName(previousNumber - 1).toLowerCase()} ${previousYear}`,
          throughDay: isCurrentMonth ? Number(throughDay) : null,
          incomeChange: roundCurrency(current.income - previous.income),
          expenseChange: roundCurrency(current.expense - previous.expense)
        }
      : null,
    categories
  };
}

/** Kolejne miesiące aż do bieżącego, od pierwszego z wpisami, najwyżej `maxMonths`. */
export function getMonthlyFlows(profile: Profile, todayIso: string, maxMonths = 12): MonthFlow[] {
  const byMonth = new Map<string, Transaction[]>();
  for (const tx of profile.transactions) {
    if (!tx.isoDate) continue;
    const month = tx.isoDate.slice(0, 7);
    const entries = byMonth.get(month);
    if (entries) entries.push(tx);
    else byMonth.set(month, [tx]);
  }
  const currentMonth = todayIso.slice(0, 7);
  const months = Array.from({ length: maxMonths }, (_, i) => shiftMonth(currentMonth, i + 1 - maxMonths));
  const first = [...byMonth.keys()].sort()[0];
  return months
    .filter((month) => first !== undefined && month >= first)
    .map((month) => sumFlow(profile, month, byMonth.get(month) || []));
}

const average = (values: number[]) =>
  values.length === 0 ? 0 : roundCurrency(values.reduce((sum, value) => sum + value, 0) / values.length);

export interface CategoryTrend {
  category: string;
  recent: number;
  earlier: number;
  change: number;
}

export interface SpendingTrends {
  /** Ile pełnych miesięcy złożyło się na średnie. */
  recentMonths: number;
  earlierMonths: number;
  income: number;
  expense: number;
  /** Zmiany średnich od największej; puste, gdy nie ma wcześniejszych miesięcy. */
  changes: CategoryTrend[];
}

/**
 * Średnie z ostatnich 3 pełnych miesięcy i ich porównanie z maksymalnie 3 wcześniejszymi.
 * Trwający miesiąc pomijamy, bo jest niepełny. Pierwszy miesiąc w profilu też może być niepełny.
 */
export function getSpendingTrends(flows: MonthFlow[], todayIso: string): SpendingTrends {
  const full = flows.filter((flow) => flow.month < todayIso.slice(0, 7));
  const recent = full.slice(-3);
  const earlier = full.slice(-6, -3);
  const categories = new Set([...recent, ...earlier].flatMap((flow) => Object.keys(flow.byCategory)));
  const averageOf = (list: MonthFlow[], category: string) => average(list.map((flow) => flow.byCategory[category] || 0));
  const changes =
    earlier.length === 0
      ? []
      : [...categories]
          .map((category): CategoryTrend => {
            const now = averageOf(recent, category);
            const before = averageOf(earlier, category);
            return { category, recent: now, earlier: before, change: roundCurrency(now - before) };
          })
          .filter((trend) => trend.change !== 0)
          .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  return {
    recentMonths: recent.length,
    earlierMonths: earlier.length,
    income: average(recent.map((flow) => flow.income)),
    expense: average(recent.map((flow) => flow.expense)),
    changes
  };
}
