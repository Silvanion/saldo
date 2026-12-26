import { afterEach, describe, expect, it } from "vitest";
import type { CustomCategory, Profile, Transaction } from "../types";
import { categoriesForType, iconByCategory, isIncomeOnlyCategory, setCustomCategories } from "../utils/categories";
import { calculate503020 } from "./budgetCalculations";
import { applyCategoriesChange, categoryNameError } from "./customCategories";
import { validateAndMigrateState } from "../utils/stateMigration";

const restaurants: CustomCategory = { id: "r", name: "Restauracje", icon: "🍽️", type: "expense" };
const rent: CustomCategory = { id: "n", name: "Najem", icon: "💼", type: "income" };
const tx = (over: Partial<Transaction>): Transaction => ({
  id: "t", name: "Bistro", category: "Restauracje", categoryIcon: "🍽️", account: "Konto", amount: 100, type: "expense", isoDate: "2026-12-05", currency: "PLN", ...over
});
const profile: Profile = {
  id: "p", name: "Test", kind: "personal", currency: "PLN", goals: [], investments: [],
  customCategories: [restaurants, rent],
  budgets: { Restauracje: 300, Transport: 100 },
  transactions: [tx({ id: "1" }), tx({ id: "2", categoryIcon: "☕" }), tx({ id: "3", category: "Transport", categoryIcon: "🚗" })],
  payments: [{ id: "x", name: "Catering", amount: 1, dueDate: "2026-12-30", status: "Do opłacenia", category: "Restauracje", currency: "PLN" }],
  smartRules: [{ id: "s", name: "bistro", enabled: true, priority: 1, createdAt: "", condition: { field: "name", operator: "contains", value: "bistro" }, action: { type: "setCategory", categoryId: "Restauracje" } }],
  transactionRules: [{ id: "o", pattern: "pizza", category: "Restauracje" }]
};

afterEach(() => setCustomCategories([]));

describe("własne kategorie", () => {
  it("dochodzą do list i znikają po zmianie profilu", () => {
    setCustomCategories([restaurants, rent]);
    expect(categoriesForType("expense").slice(-2)).toEqual(["Restauracje", "Inne"]);
    expect(categoriesForType("income")).toContain("Najem");
    expect(isIncomeOnlyCategory("Najem")).toBe(true);
    expect(iconByCategory.Restauracje).toBe("🍽️");
    setCustomCategories(undefined);
    expect(categoriesForType("expense")).not.toContain("Restauracje");
    expect(iconByCategory.Restauracje).toBeUndefined();
  });

  it("zmiana nazwy i ikony obejmuje wpisy, rachunki, reguły i limity", () => {
    const next = { ...profile, ...applyCategoriesChange(profile, [{ ...restaurants, name: "Jedzenie na mieście", icon: "🍕" }, rent]) };
    expect(next.transactions.map((t) => [t.category, t.categoryIcon])).toEqual([
      ["Jedzenie na mieście", "🍕"], ["Jedzenie na mieście", "☕"], ["Transport", "🚗"]
    ]);
    expect(next.payments[0].category).toBe("Jedzenie na mieście");
    expect(next.smartRules![0].action.categoryId).toBe("Jedzenie na mieście");
    expect(next.transactionRules![0].category).toBe("Jedzenie na mieście");
    expect(next.budgets).toEqual({ "Jedzenie na mieście": 300, Transport: 100 });
  });

  it("usunięcie zostawia wpisy, a zabiera limit i reguły", () => {
    const next = { ...profile, ...applyCategoriesChange(profile, [rent]) };
    expect(next.transactions[0].category).toBe("Restauracje");
    expect(next.smartRules).toEqual([]);
    expect(next.transactionRules).toEqual([]);
    expect(next.budgets).toEqual({ Transport: 100 });
  });

  it("nie pozwala powtórzyć nazwy", () => {
    expect(categoryNameError([restaurants], "restauracje ")).toMatch(/już istnieje/);
    expect(categoryNameError([restaurants], "żywność")).toMatch(/już istnieje/);
    expect(categoryNameError([restaurants], "Restauracje", "r")).toBeNull();
  });

  it("o miejscu w podziale 50/30/20 decyduje ustawienie, a nie nazwa", () => {
    const list = [tx({ category: "Wizyty domowe" })];
    const day = new Date(2026, 11, 10);
    setCustomCategories([{ ...restaurants, name: "Wizyty domowe" }]);
    expect(calculate503020(list, day).wants.amount).toBe(100);
    setCustomCategories([{ ...restaurants, name: "Wizyty domowe", isNeed: true }]);
    expect(calculate503020(list, day).needs.amount).toBe(100);
  });

  it("przetrwają ponowne wczytanie danych", () => {
    const state = validateAndMigrateState({ profiles: [profile], activeProfileId: "p" });
    expect(state.profiles[0].customCategories).toEqual([restaurants, rent]);
  });
});
