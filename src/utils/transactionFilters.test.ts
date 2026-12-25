import { describe, expect, it } from "vitest";
import type { Transaction } from "../types";
import { convertAmountToCurrency } from "../services/currencyService";
import { pluralize } from "./format";
import { collectFilterOptions, countActiveFilters, EMPTY_FILTERS, filterTransactions, sumTransactions } from "./transactionFilters";

const tx = (id: string, patch: Partial<Transaction>): Transaction => ({
  id,
  name: "Zakup",
  amount: 100,
  type: "expense",
  category: "Żywność",
  account: "Osobiste",
  isoDate: "2026-12-10",
  currency: "PLN",
  ...patch
});
const transactions = [
  tx("stary", { isoDate: "2026-11-30" }),
  tx("jedzenie", { tags: ["Dom"], amount: 49.99 }),
  tx("pensja", { type: "income", amount: 5000, category: "Wynagrodzenie", isoDate: "2026-12-01" }),
  tx("przelew", { type: "transfer", account: "Osobiste", toAccount: "Oszczędności", category: "Przelew własny", isoDate: "2026-12-05" })
];
const idsFor = (patch: Partial<typeof EMPTY_FILTERS>, search = "") =>
  filterTransactions(transactions, { ...EMPTY_FILTERS, ...patch }, search).map((t) => t.id);

describe("filterTransactions", () => {
  it("bez filtrów pokazuje wszystko od najnowszych", () => {
    expect(idsFor({})).toEqual(["jedzenie", "przelew", "pensja", "stary"]);
  });

  it("filtruje po miesiącu, zakresie dat, koncie, kategorii, tagu i kwocie", () => {
    expect(idsFor({ month: "2026-11" })).toEqual(["stary"]);
    expect(idsFor({ month: "custom", dateFrom: "2026-12-01", dateTo: "2026-12-05" })).toEqual(["przelew", "pensja"]);
    expect(idsFor({ account: "Oszczędności" })).toEqual(["przelew"]);
    expect(idsFor({ category: "Wynagrodzenie" })).toEqual(["pensja"]);
    expect(idsFor({ tag: "dom" })).toEqual(["jedzenie"]);
    expect(idsFor({ minAmount: "49,99", maxAmount: "100" })).toEqual(["jedzenie", "przelew", "stary"]);
  });

  it("zakres dat nie działa, gdy wybrano inny okres", () => {
    expect(idsFor({ month: "all", dateFrom: "2030-01-01" })).toHaveLength(4);
  });

  it("szuka bez polskich znaków, także w koncie docelowym", () => {
    expect(idsFor({}, " oszczednosci ")).toEqual(["przelew"]);
  });
});

it("sumTransactions przelicza waluty i pomija przelewy własne", () => {
  const totals = sumTransactions([...transactions, tx("euro", { amount: 10, currency: "EUR" })], "PLN");
  expect(totals.income).toBe(5000);
  expect(totals.expenses).toBeCloseTo(149.99 + convertAmountToCurrency(10, "EUR", "PLN"));
  expect(totals.balance).toBeCloseTo(totals.income - totals.expenses);
});

it("collectFilterOptions i countActiveFilters", () => {
  expect(collectFilterOptions(transactions)).toEqual({
    months: ["2026-12", "2026-11"],
    accounts: ["Osobiste", "Oszczędności"],
    categories: ["Przelew własny", "Wynagrodzenie", "Żywność"],
    tags: ["dom"]
  });
  expect(countActiveFilters(EMPTY_FILTERS)).toBe(0);
  expect(countActiveFilters({ ...EMPTY_FILTERS, minAmount: "1", maxAmount: "2", month: "custom" })).toBe(1);
});

it("pluralize odmienia po polsku", () => {
  const forms = [1, 2, 5, 12, 22, 112].map((count) => pluralize(count, "wpis", "wpisy", "wpisów"));
  expect(forms).toEqual(["1 wpis", "2 wpisy", "5 wpisów", "12 wpisów", "22 wpisy", "112 wpisów"]);
});
