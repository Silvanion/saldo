import type { Transaction } from "../types";
import { generateEntityId } from "../utils/id";
import { iconByCategory } from "../utils/categories";

export interface SplitPart {
  category: string;
  amount: number;
}

const cents = (amount: number) => Math.round(amount * 100);

/** Ile z kwoty zostaje przy głównej kategorii po odjęciu wydzielonych części. */
export function splitRemainder(total: number, parts: SplitPart[]): number {
  return parts.reduce((left, part) => left - cents(part.amount), cents(total)) / 100;
}

/**
 * Dzieli wpis na kilka zwykłych wpisów, po jednym na kategorię. Dzięki temu budżet, wykresy i salda kont liczą
 * je bez osobnej obsługi. Pierwszy zachowuje id i dostaje resztę kwoty.
 */
export function splitTransaction(tx: Transaction, parts: SplitPart[]): Transaction[] {
  const splitFrom = tx.splitFrom ?? { id: tx.id, amount: tx.amount };
  // Saldo po operacji dotyczyło całej kwoty.
  const { balanceAfter: _balanceAfter, balanceContinuity: _balanceContinuity, ...shared } = tx;
  return [
    { ...shared, amount: splitRemainder(tx.amount, parts), splitFrom },
    ...parts.map((part) => ({
      ...shared,
      id: generateEntityId("transaction"),
      amount: cents(part.amount) / 100,
      category: part.category,
      categoryIcon: iconByCategory[part.category] || "✨",
      splitFrom
    }))
  ];
}
