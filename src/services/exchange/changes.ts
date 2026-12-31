/**
 * Zmiany wpisów przesyłane z telefonu na komputer: rozpoznanie, zapis i zastosowanie na profilu.
 * Zasady: komputer jest jedynym miejscem, w którym dane się łączą; telefon numeruje zmiany i powtarza je,
 * dopóki komputer nie potwierdzi numeru.
 */
import type { ExchangeChange, ExchangeEntry, Profile, Transaction } from "../../types";
import { applyDebtPayments, hasSameDebtEffect, restoreDebtsAfterRemoval } from "../debtEffects";
import { buildNextPayment } from "../nextPayment";

const sameName = (a?: string, b?: string) => (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();
const accountIdOf = (profile: Profile, name?: string) =>
  name ? (profile.accounts || []).find((acc) => sameName(acc.name, name))?.id : undefined;
const categoryIdOf = (profile: Profile, name: string) =>
  (profile.customCategories || []).find((category) => sameName(category.name, name))?.id;

/** Treść wpisu niezależna od nazw kont i własnych kategorii: ich zmiana nie jest zmianą wpisu. */
export function entryFingerprint(tx: Transaction, profile: Profile): string {
  const accountRef = (name?: string) => accountIdOf(profile, name) ?? (name ? `=${name}` : "");
  return JSON.stringify([
    tx.name, tx.amount, tx.type, tx.isoDate, tx.currency, accountRef(tx.account), accountRef(tx.toAccount),
    categoryIdOf(profile, tx.category) ?? `=${tx.category}`, tx.debtId ?? "", tx.tags ?? [], tx.paidBy ?? "", tx.splitMode ?? ""
  ]);
}

export function packEntry(tx: Transaction, profile: Profile): ExchangeEntry {
  const accountId = accountIdOf(profile, tx.account);
  const toAccountId = accountIdOf(profile, tx.toAccount);
  const categoryId = categoryIdOf(profile, tx.category);
  return { tx, ...(accountId ? { accountId } : {}), ...(toAccountId ? { toAccountId } : {}), ...(categoryId ? { categoryId } : {}) };
}

/** Wpis z nazwami kont i kategorii obowiązującymi w tym profilu. */
export function unpackEntry(entry: ExchangeEntry, profile: Profile): Transaction {
  const accountName = (id: string | undefined, name: string) => profile.accounts?.find((acc) => acc.id === id)?.name ?? name;
  const category = profile.customCategories?.find((item) => item.id === entry.categoryId)?.name ?? entry.tx.category;
  return {
    ...entry.tx,
    category,
    account: accountName(entry.accountId, entry.tx.account),
    ...(entry.tx.toAccount ? { toAccount: accountName(entry.toAccountId, entry.tx.toAccount) } : {})
  };
}

/** Reguły cykliczne wykonują oba urządzenia, a wpis ma u obu to samo id, więc nie trzeba go przesyłać. */
const isGeneratedByRule = (tx: Transaction) => Boolean(tx.recurringRuleId) && tx.id.startsWith("tx-rec-");

/** Różnica wpisów między dwoma stanami profilu, jeszcze bez numerów. */
export function diffEntries(before: Profile, after: Profile): Omit<ExchangeChange, "no" | "isoDate">[] {
  if (before.transactions === after.transactions) return [];
  const previous = new Map(before.transactions.map((tx) => [tx.id, tx]));
  const nextIds = new Set(after.transactions.map((tx) => tx.id));

  const removed = before.transactions
    .filter((tx) => !nextIds.has(tx.id))
    .map((tx) => ({ entryId: tx.id, base: entryFingerprint(tx, before), entry: null }));
  // Lista zaczyna się od najnowszych, a zmiany numerujemy w kolejności dodawania.
  const changed = [...after.transactions].reverse().flatMap((tx) => {
    const old = previous.get(tx.id);
    if (old === tx || (!old && isGeneratedByRule(tx))) return [];
    const base = old ? entryFingerprint(old, before) : null;
    // Bez porównania treści zwykła zmiana nazwy konta wyglądałaby jak edycja wszystkich jego wpisów.
    if (old && base === entryFingerprint(tx, after) && old.rawSource === tx.rawSource) return [];
    return [{ entryId: tx.id, base, entry: packEntry(tx, after) }];
  });
  return [...removed, ...changed];
}

/** Kilka zmian jednego wpisu sprowadza do jednej: od pierwszego odcisku do ostatniej treści. */
export function foldChanges<T extends Pick<ExchangeChange, "entryId" | "base" | "entry">>(changes: T[]): T[] {
  const folded = new Map<string, T>();
  for (const change of changes) {
    const first = folded.get(change.entryId);
    folded.set(change.entryId, first ? { ...change, base: first.base } : change);
  }
  return [...folded.values()].filter((change) => change.base !== null || change.entry !== null);
}

/** Rachunki, kredyty i reguły zostają na urządzeniu, którego plan zastąpiono, więc wpis nie może na nie wskazywać. */
export function withoutPlanLinks({ sourcePaymentId: _p, debtId: _d, recurringRuleId: _r, ...tx }: Transaction): Transaction {
  return tx;
}

/** Dni, z których podano stany kont (id konta → dzień). */
export const balanceDaysOf = (profile: Profile): Record<string, string> =>
  Object.fromEntries((profile.accounts || []).flatMap((acc) => (acc.balanceDate ? [[acc.id, acc.balanceDate]] : [])));

/** Uzupełnia dzień stanu tam, gdzie go brak. Bez niego starsze wpisy z drugiego urządzenia zmieniłyby stan konta drugi raz. */
export const withBalanceDays = (profile: Profile, days: Record<string, string>): Profile =>
  profile.accounts?.some((acc) => !acc.balanceDate && days[acc.id])
    ? { ...profile, accounts: profile.accounts.map((acc) => (!acc.balanceDate && days[acc.id] ? { ...acc, balanceDate: days[acc.id] } : acc)) }
    : profile;

/** Zmiana jednego wpisu w profilu: `tx` null usuwa. Obejmuje saldo spłacanego długu i opłacany rachunek. */
export function putEntry(profile: Profile, entryId: string, tx: Transaction | null): Profile {
  const current = profile.transactions.find((item) => item.id === entryId);
  if (!current && !tx) return profile;

  let transactions = profile.transactions;
  if (!tx) transactions = transactions.filter((item) => item.id !== entryId);
  else if (current) transactions = transactions.map((item) => (item.id === entryId ? tx : item));
  else transactions = [tx, ...transactions];

  let { debts, payments } = profile;
  if (debts && !(current && tx && hasSameDebtEffect(current, tx))) {
    debts = applyDebtPayments(restoreDebtsAfterRemoval(debts, current ? [current] : []), tx ? [tx] : []);
  }
  if (current?.sourcePaymentId !== tx?.sourcePaymentId) {
    if (current?.sourcePaymentId) payments = reopenPayment(payments, current.sourcePaymentId);
    if (tx?.sourcePaymentId) payments = settlePayment(payments, tx.sourcePaymentId);
  }
  return { ...profile, transactions, debts, payments };
}

function settlePayment(payments: Profile["payments"], paymentId: string): Profile["payments"] {
  const payment = payments.find((item) => item.id === paymentId);
  if (!payment || payment.status === "Opłacono") return payments;
  const next = buildNextPayment(payment, payments);
  const paid = payments.map((item) => (item.id === paymentId ? { ...item, status: "Opłacono" as const } : item));
  return next ? [...paid, next] : paid;
}

function reopenPayment(payments: Profile["payments"], paymentId: string): Profile["payments"] {
  return payments
    .filter((item) => !(item.previousPaymentId === paymentId && item.status === "Do opłacenia"))
    .map((item) => (item.id === paymentId ? { ...item, status: "Do opłacenia" as const } : item));
}
