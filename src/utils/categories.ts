import { Transaction, TransactionRule } from "../types";
import { autoCategorizeDetailed } from "../services/autoCategorizer";

export const expenseCategories = ['Żywność', 'Dom i rachunki', 'Transport', 'Zdrowie', 'Rozrywka', 'Kredyt konsumencki', 'Raty', 'Kredyt hipoteczny', 'Spłata karty kredytowej', 'Inne'];
export const incomeCategories = ['Wynagrodzenie', 'Premia', 'Działalność', 'Zwrot', 'Inne'];

/** Kategoria wpisu, którego nie udało się rozpoznać. */
export const FALLBACK_CATEGORY = 'Inne';

/** Kategorie do wyboru dla wydatku albo przychodu. */
export const categoriesForType = (type: "expense" | "income") => (type === "income" ? incomeCategories : expenseCategories);

/** Kategoria samych wpływów (np. Wynagrodzenie) nie może opisywać wydatku. */
export const isIncomeOnlyCategory = (category: string) => incomeCategories.includes(category) && !expenseCategories.includes(category);

/** Limit można ustawić dla każdej kategorii wydatków. */
export const budgetCategories = [...expenseCategories];

export const iconByCategory: Record<string, string> = {
  'Żywność': '🛒',
  'Dom i rachunki': '🏠',
  'Transport': '🚗',
  'Zdrowie': '❤️',
  'Rozrywka': '🎬',
  'Kredyt konsumencki': '💳',
  'Raty': '📉',
  'Kredyt hipoteczny': '🏦',
  'Spłata karty kredytowej': '💳',
  'Inne': '✨',
  'Wynagrodzenie': '💰',
  'Premia': '🎁',
  'Działalność': '💼',
  'Zwrot': '↩️',
  'Przelew własny': '🔁'
};

/** Kategoria rachunku, dla którego nie wybrano innej. Musi być na liście budżetu. */
export const DEFAULT_PAYMENT_CATEGORY = 'Dom i rachunki';

/** Kategoria przelewów własnych; ustawiana automatycznie, nie ma jej na listach wyboru. */
export const TRANSFER_CATEGORY = 'Przelew własny';

export function autoCategorizeTransaction(
  txName: string,
  rules: TransactionRule[],
  originalCategory: string,
  type?: Transaction["type"]
): { category: string; categoryIcon: string } {
  const result = autoCategorizeDetailed(txName, {
    rules,
    originalCategory,
    fallback: originalCategory || "Inne",
    type
  });
  return {
    category: result.category,
    categoryIcon: result.categoryIcon
  };
}
