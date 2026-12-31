import type { Profile, Transaction } from "../types";
import { calculateDebtPaymentBreakdown, calculateDebtPaymentReversal } from "./debtCalculations";

/** Salda długów po usunięciu wydatków, które je wcześniej zmniejszyły. */
export function restoreDebtsAfterRemoval(debts: Profile["debts"], removed: Transaction[]): Profile["debts"] {
  const now = new Date().toISOString();
  return removed.reduce((current, tx) => {
    if (!tx.debtId || tx.type !== "expense" || !(tx.amount > 0)) return current;
    return current?.map((d) =>
      d.id === tx.debtId ? { ...d, balance: calculateDebtPaymentReversal(d, tx.amount), updatedAt: now } : d
    );
  }, debts);
}

/** Salda długów po dodaniu wydatków, które je spłacają. */
export function applyDebtPayments(debts: Profile["debts"], added: Transaction[]): Profile["debts"] {
  const now = new Date().toISOString();
  return added.reduce((current, tx) => {
    if (!tx.debtId || tx.type !== "expense" || !(tx.amount > 0)) return current;
    return current?.map((d) =>
      d.id === tx.debtId && d.status !== "closed"
        ? { ...d, balance: calculateDebtPaymentBreakdown(d, tx.amount).closingBalance, updatedAt: now }
        : d
    );
  }, debts);
}

export const hasSameDebtEffect = (a: Transaction, b: Transaction) =>
  a.debtId === b.debtId && a.type === b.type && a.amount === b.amount;
