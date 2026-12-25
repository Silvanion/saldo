import type { SupportedCurrency, Transaction } from "../types";
import { convertAmountToCurrency } from "../services/currencyService";
import { includesText } from "./text";
import { parseAmountInput } from "./format";

/** Miesiąc w postaci RRRR-MM, „all” (wszystkie) albo „custom” (zakres dat). */
export type MonthFilter = string;

export interface TransactionFilterValues {
  type: "all" | Transaction["type"];
  paidBy: "all" | "me" | "partner" | "joint";
  month: MonthFilter;
  dateFrom: string;
  dateTo: string;
  account: string;
  category: string;
  tag: string;
  minAmount: string;
  maxAmount: string;
}

export const EMPTY_FILTERS: TransactionFilterValues = {
  type: "all",
  paidBy: "all",
  month: "all",
  dateFrom: "",
  dateTo: "",
  account: "",
  category: "",
  tag: "",
  minAmount: "",
  maxAmount: ""
};

/** Ile filtrów poza wyszukiwaniem zawęża listę; zakres dat i zakres kwot liczą się po jednym. */
export function countActiveFilters(filters: TransactionFilterValues): number {
  return [
    filters.type !== "all",
    filters.paidBy !== "all",
    filters.month === "custom" ? Boolean(filters.dateFrom || filters.dateTo) : filters.month !== "all",
    Boolean(filters.account),
    Boolean(filters.category),
    Boolean(filters.tag),
    Boolean(filters.minAmount || filters.maxAmount)
  ].filter(Boolean).length;
}

function matchesPeriod(isoDate: string, { month, dateFrom, dateTo }: TransactionFilterValues): boolean {
  if (month === "all") return true;
  if (month === "custom") return (!dateFrom || isoDate >= dateFrom) && (!dateTo || isoDate <= dateTo);
  return isoDate.startsWith(month);
}

function matchesSearch(tx: Transaction, search: string): boolean {
  return [tx.name, tx.category, tx.account, tx.toAccount, ...(tx.tags || [])].some((text) => includesText(text, search));
}

/** Wpisy pasujące do filtrów, od najnowszych. */
export function filterTransactions(
  transactions: Transaction[],
  filters: TransactionFilterValues,
  search: string
): Transaction[] {
  const min = parseAmountInput(filters.minAmount);
  const max = parseAmountInput(filters.maxAmount);
  const query = search.trim();

  return transactions
    .filter(
      (tx) =>
        (filters.type === "all" || tx.type === filters.type) &&
        (filters.paidBy === "all" || tx.paidBy === filters.paidBy) &&
        matchesPeriod(tx.isoDate || "", filters) &&
        (!filters.account || tx.account === filters.account || tx.toAccount === filters.account) &&
        (!filters.category || tx.category === filters.category) &&
        (!filters.tag || (tx.tags || []).some((tag) => tag.trim().toLowerCase() === filters.tag)) &&
        (min === null || tx.amount >= min) &&
        (max === null || tx.amount <= max) &&
        (!query || matchesSearch(tx, query))
    )
    .sort((a, b) => (b.isoDate || "").localeCompare(a.isoDate || ""));
}

/** Suma wpływów i wydatków w walucie profilu. Przelewy własne się nie liczą, bo nie zmieniają majątku. */
export function sumTransactions(transactions: Transaction[], currency: SupportedCurrency) {
  let income = 0;
  let expenses = 0;
  for (const tx of transactions) {
    const amount = convertAmountToCurrency(Number(tx.amount) || 0, tx.currency, currency);
    if (tx.type === "income") income += amount;
    else if (tx.type === "expense") expenses += amount;
  }
  return { income, expenses, balance: income - expenses };
}

/** Wartości do list wyboru w filtrach, zebrane z zapisanych wpisów. */
export function collectFilterOptions(transactions: Transaction[]) {
  const months = new Set<string>();
  const accounts = new Set<string>();
  const categories = new Set<string>();
  const tags = new Set<string>();
  for (const tx of transactions) {
    if (tx.isoDate) months.add(tx.isoDate.slice(0, 7));
    if (tx.account) accounts.add(tx.account);
    if (tx.type === "transfer" && tx.toAccount) accounts.add(tx.toAccount);
    if (tx.category) categories.add(tx.category);
    for (const tag of tx.tags || []) {
      if (tag.trim()) tags.add(tag.trim().toLowerCase());
    }
  }
  const byName = (values: Set<string>) => [...values].sort((a, b) => a.localeCompare(b, "pl"));
  return {
    months: [...months].sort().reverse(),
    accounts: byName(accounts),
    categories: byName(categories),
    tags: byName(tags)
  };
}
