import type { Profile, Transaction } from "../types";
import { convertAmountToCurrency } from "./currencyService";

/** Kategorie, w których są tylko raty, także te z importu bez powiązania z kredytem. */
const INSTALMENT_CATEGORIES = ["Kredyt hipoteczny", "Kredyt konsumencki", "Raty"];

/** Rata, rachunek z listy płatności albo wpis z reguły cyklicznej: wiadomo o nim z góry. */
export const isPlannedExpense = (tx: Transaction) =>
  tx.type === "expense" &&
  Boolean(tx.debtId || tx.sourcePaymentId || tx.recurringRuleId || INSTALMENT_CATEGORIES.includes(tx.category));

export interface SpendingAverage {
  /** Z ilu miesięcy policzono średnią; 0 oznacza brak danych. */
  months: number;
  byCategory: Record<string, number>;
}

/**
 * Średnie miesięczne wydatki kategorii z pełnych miesięcy przed podanym.
 * Miesiące sprzed pierwszego wpisu w profilu nie zaniżają średniej.
 */
export function averageMonthlySpending(profile: Profile, before: Date, maxMonths = 3): SpendingAverage {
  const keys = Array.from({ length: maxMonths }, (_, i) => {
    const month = new Date(before.getFullYear(), before.getMonth() - 1 - i, 1, 12);
    return `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
  });
  const firstMonth = profile.transactions.reduce((first, tx) => {
    const key = tx.isoDate.slice(0, 7);
    return !first || key < first ? key : first;
  }, "");
  const months = keys.filter((key) => firstMonth && key >= firstMonth);
  const byCategory: Record<string, number> = {};
  for (const tx of profile.transactions) {
    if (tx.type !== "expense" || !months.includes(tx.isoDate.slice(0, 7))) continue;
    const amount = convertAmountToCurrency(Number(tx.amount) || 0, tx.currency, profile.currency);
    byCategory[tx.category] = (byCategory[tx.category] || 0) + amount / months.length;
  }
  return { months: months.length, byCategory };
}

/** Średnia zaokrąglona w górę do pełnych 10, żeby limit był okrągły i nie za ciasny. */
export const suggestLimit = (average: number) => Math.ceil(average / 10) * 10;
