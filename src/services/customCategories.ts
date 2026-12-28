import type { CustomCategory, Profile } from "../types";
import { isBuiltInCategory } from "../utils/categories";

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Powód, dla którego kategoria nie może dostać tej nazwy, albo null. */
export function categoryNameError(categories: CustomCategory[], name: string, editedId?: string): string | null {
  if (!name.trim()) return "Podaj nazwę kategorii.";
  const isTaken = isBuiltInCategory(name) || categories.some((category) => category.id !== editedId && sameName(category.name, name));
  return isTaken ? "Kategoria o tej nazwie już istnieje." : null;
}

/**
 * Zmiana listy własnych kategorii. Nowa nazwa i ikona obejmują też zapisane wpisy, rachunki, reguły i limity.
 * Po usunięciu wpisy zachowują kategorię, a znikają jej limit i reguły, które by ją dalej nadawały.
 */
export function applyCategoriesChange(profile: Profile, categories: CustomCategory[]): Partial<Profile> {
  const changed = new Map<string, { before: CustomCategory; after: CustomCategory }>();
  const removed = new Set<string>();
  for (const before of profile.customCategories || []) {
    const after = categories.find((category) => category.id === before.id);
    if (!after) removed.add(before.name);
    else if (after.name !== before.name || after.icon !== before.icon) changed.set(before.name, { before, after });
  }
  if (changed.size === 0 && removed.size === 0) return { customCategories: categories };

  const nameOf = (name: string) => changed.get(name)?.after.name ?? name;
  const update = <T extends { category?: string; categoryIcon?: string }>(item: T): T => {
    const change = item.category ? changed.get(item.category) : undefined;
    if (!change) return item;
    // Ikona wybrana ręcznie dla pojedynczego wpisu zostaje.
    const hasCategoryIcon = item.categoryIcon === change.before.icon;
    return { ...item, category: change.after.name, ...(hasCategoryIcon ? { categoryIcon: change.after.icon } : {}) };
  };
  return {
    customCategories: categories,
    transactions: profile.transactions.map(update),
    payments: profile.payments.map(update),
    recurringRules: (profile.recurringRules || []).map(update),
    transactionRules: (profile.transactionRules || []).filter((rule) => !removed.has(rule.category)).map(update),
    smartRules: (profile.smartRules || [])
      .filter((rule) => !removed.has(rule.action?.categoryId))
      .map((rule) => (rule.action ? { ...rule, action: { ...rule.action, categoryId: nameOf(rule.action.categoryId) } } : rule)),
    budgets: Object.fromEntries(
      Object.entries(profile.budgets)
        .filter(([name]) => !removed.has(name))
        .map(([name, limit]) => [nameOf(name), limit])
    )
  };
}
