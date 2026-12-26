import { CustomCategory, Transaction, TransactionRule } from "../types";
import { autoCategorizeDetailed } from "../services/autoCategorizer";

const BUILT_IN_EXPENSE = ['Żywność', 'Dom i rachunki', 'Transport', 'Zdrowie', 'Rozrywka', 'Kredyt konsumencki', 'Raty', 'Kredyt hipoteczny', 'Spłata karty kredytowej', 'Inne'];
const BUILT_IN_INCOME = ['Wynagrodzenie', 'Premia', 'Działalność', 'Zwrot', 'Inne'];

/**
 * Kategorie wbudowane i własne aktywnego profilu. Listy podmienia `setCustomCategories`, a importujący widzą
 * zawsze bieżącą wartość, więc trzeba je czytać przy użyciu, a nie zapamiętywać w stałej modułu.
 */
export let expenseCategories = BUILT_IN_EXPENSE;
export let incomeCategories = BUILT_IN_INCOME;

/** Kategoria wpisu, którego nie udało się rozpoznać. */
export const FALLBACK_CATEGORY = 'Inne';

/** Kategorie do wyboru dla wydatku albo przychodu. */
export const categoriesForType = (type: "expense" | "income") => (type === "income" ? incomeCategories : expenseCategories);

/** Kategoria samych wpływów (np. Wynagrodzenie) nie może opisywać wydatku. */
export const isIncomeOnlyCategory = (category: string) => incomeCategories.includes(category) && !expenseCategories.includes(category);

/** Limit można ustawić dla każdej kategorii wydatków. */
export let budgetCategories = expenseCategories;

const BUILT_IN_ICONS: Record<string, string> = {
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

export let iconByCategory = BUILT_IN_ICONS;

let activeCustom: CustomCategory[] = [];

/** Ustawia własne kategorie profilu na wszystkich listach. „Inne” zostaje na końcu. */
export function setCustomCategories(custom: CustomCategory[] = []) {
  if (custom === activeCustom || (custom.length === 0 && activeCustom.length === 0)) return;
  activeCustom = custom;
  const withCustom = (builtIn: string[], type: CustomCategory["type"]) => [
    ...builtIn.slice(0, -1),
    ...custom.filter((category) => category.type === type).map((category) => category.name),
    FALLBACK_CATEGORY
  ];
  expenseCategories = withCustom(BUILT_IN_EXPENSE, "expense");
  incomeCategories = withCustom(BUILT_IN_INCOME, "income");
  budgetCategories = expenseCategories;
  iconByCategory = { ...BUILT_IN_ICONS, ...Object.fromEntries(custom.map((category) => [category.name, category.icon])) };
}

export const findCustomCategory = (name: string) => activeCustom.find((category) => category.name === name);

export const isBuiltInCategory = (name: string) =>
  Object.keys(BUILT_IN_ICONS).some((builtIn) => builtIn.toLowerCase() === name.trim().toLowerCase());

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
