import type { Profile, Transaction } from "../types";
import { FALLBACK_CATEGORY, iconByCategory, TRANSFER_CATEGORY } from "../utils/categories";
import { normalizeText } from "../utils/text";
import { MBANK_GOALS_ACCOUNT } from "./bankLayouts";

/** Wpływ może się zaksięgować nawet kilka dni po wypływie (weekend, święta), a rzadko dzień przed nim. */
const MAX_DAYS_AFTER = 4;
const MAX_DAYS_BEFORE = 1;

export interface OwnTransferPair {
  expense: Transaction;
  income: Transaction;
}

export interface UncategorizedGroup {
  key: string;
  name: string;
  type: Transaction["type"];
  transactions: Transaction[];
}

const accountKey = (name?: string) => (name || "").trim().toLowerCase();
const cents = (amount: number) => Math.round(Math.abs(Number(amount) || 0) * 100);
const dayNumber = (iso: string) => Math.round(new Date(`${iso}T12:00:00Z`).getTime() / 86_400_000);

/** Dni od wypływu do wpływu, o ile obie daty mogą należeć do jednego przelewu. */
function transferDelay(expenseIso: string, incomeIso: string): number | null {
  const days = dayNumber(incomeIso) - dayNumber(expenseIso);
  return days >= -MAX_DAYS_BEFORE && days <= MAX_DAYS_AFTER ? days : null;
}

/**
 * Wydatek na jednym własnym koncie i wpływ tej samej kwoty na drugim: prawdopodobnie dwie strony jednego
 * przelewu, zaimportowane z dwóch wyciągów. To tylko propozycja, bo zgodność kwot bywa przypadkowa.
 */
export function findOwnTransferPairs(profile: Pick<Profile, "accounts" | "transactions">): OwnTransferPair[] {
  const ownAccounts = new Set((profile.accounts || []).map((acc) => accountKey(acc.name)));
  if (ownAccounts.size < 2) return [];

  const incomesByAmount = new Map<string, Transaction[]>();
  const amountKey = (tx: Transaction) => `${tx.currency}|${cents(tx.amount)}`;
  const isCandidate = (tx: Transaction) => cents(tx.amount) > 0 && Boolean(tx.isoDate) && ownAccounts.has(accountKey(tx.account));
  for (const tx of profile.transactions) {
    if (tx.type !== "income" || !isCandidate(tx)) continue;
    incomesByAmount.set(amountKey(tx), [...(incomesByAmount.get(amountKey(tx)) || []), tx]);
  }

  const candidates: (OwnTransferPair & { distance: number })[] = [];
  for (const expense of profile.transactions) {
    // Wydatek opłacający rachunek albo spłacający dług ma już znaczenie, którego przelew by nie zachował.
    if (expense.type !== "expense" || expense.debtId || expense.sourcePaymentId || !isCandidate(expense)) continue;
    for (const income of incomesByAmount.get(amountKey(expense)) || []) {
      const delay = transferDelay(expense.isoDate, income.isoDate);
      if (delay === null || accountKey(income.account) === accountKey(expense.account)) continue;
      if (expense.notTransferWith?.includes(income.id)) continue;
      candidates.push({ expense, income, distance: Math.abs(delay) });
    }
  }

  // Najbliższe daty wygrywają, a każdy wpis trafia najwyżej do jednej pary.
  const used = new Set<string>();
  return candidates
    .sort((a, b) => a.distance - b.distance)
    .filter(({ expense, income }) => {
      if (used.has(expense.id) || used.has(income.id)) return false;
      used.add(expense.id).add(income.id);
      return true;
    })
    .map(({ expense, income }) => ({ expense, income }))
    .sort((a, b) => b.expense.isoDate.localeCompare(a.expense.isoDate));
}

/** Jeden przelew własny zamiast wydatku i przychodu. */
export function mergeOwnTransfer({ expense, income }: OwnTransferPair): Transaction {
  const { paidBy: _paidBy, splitMode: _splitMode, needsReview: _needsReview, notTransferWith: _rejected, ...rest } = expense;
  const tags = [...new Set([...(expense.tags || []), ...(income.tags || [])])];
  return {
    ...rest,
    type: "transfer",
    category: TRANSFER_CATEGORY,
    categoryIcon: iconByCategory[TRANSFER_CATEGORY],
    toAccount: income.account,
    incomeSideDate: income.isoDate,
    ...(tags.length > 0 ? { tags } : {})
  };
}

/** Wpisy z importu, którym nie udało się dobrać kategorii, zebrane po nazwie, żeby poprawić je razem. */
export function groupUncategorized(transactions: Transaction[]): UncategorizedGroup[] {
  const groups = new Map<string, UncategorizedGroup>();
  for (const tx of transactions) {
    if (!tx.needsReview || tx.type === "transfer" || tx.category !== FALLBACK_CATEGORY) continue;
    const key = `${tx.type}|${normalizeText(tx.name) || tx.id}`;
    const group = groups.get(key);
    if (group) group.transactions.push(tx);
    else groups.set(key, { key, name: tx.name, type: tx.type, transactions: [tx] });
  }
  return [...groups.values()].sort((a, b) => b.transactions.length - a.transactions.length);
}

/** Zapisany już przelew własny, którego jedną ze stron jest ten wiersz wyciągu. */
export function findRecordedTransfer(row: Transaction, account: string, existing: Transaction[]): Transaction | undefined {
  if (row.type === "transfer" || !account) return undefined;
  return existing.find((tx) => {
    // Drobne przelewy na cele mBanku nie mają drugiej strony w żadnym wyciągu, a kwotą łatwo trafiają w zwykły zakup.
    if (tx.account === MBANK_GOALS_ACCOUNT || tx.toAccount === MBANK_GOALS_ACCOUNT) return false;
    if (tx.type !== "transfer" || tx.currency !== row.currency || cents(tx.amount) !== cents(row.amount)) return false;
    if (row.type === "expense") return accountKey(tx.account) === accountKey(account) && Math.abs(dayNumber(tx.isoDate) - dayNumber(row.isoDate)) <= 1;
    if (accountKey(tx.toAccount) !== accountKey(account)) return false;
    return tx.incomeSideDate
      ? Math.abs(dayNumber(tx.incomeSideDate) - dayNumber(row.isoDate)) <= 1
      : transferDelay(tx.isoDate, row.isoDate) !== null;
  });
}

/** Zapisany wpis podzielony na kategorie, którego całość jest tym wierszem wyciągu. */
export function findRecordedSplit(row: Transaction, account: string, existing: Transaction[]): Transaction | undefined {
  return existing.find(
    (tx) =>
      tx.splitFrom !== undefined &&
      tx.type === row.type &&
      tx.currency === row.currency &&
      accountKey(tx.account) === accountKey(account) &&
      cents(tx.splitFrom.amount) === cents(row.amount) &&
      Math.abs(dayNumber(tx.isoDate) - dayNumber(row.isoDate)) <= 1
  );
}

/**
 * Wpis, który Saldo zapisało samo (reguła cykliczna albo opłacony rachunek), odpowiadający temu wierszowi wyciągu.
 * Bank podaje inną nazwę, więc zostają kwota, konto i data, a ta przesuwa się o weekend albo święto.
 */
export function findAutoRecorded(
  row: Transaction,
  account: string,
  existing: Transaction[],
  alreadyMatched: ReadonlySet<string>
): Transaction | undefined {
  const daysApart = (tx: Transaction) => Math.abs(dayNumber(tx.isoDate) - dayNumber(row.isoDate));
  return existing
    .filter(
      (tx) =>
        Boolean(tx.recurringRuleId || tx.sourcePaymentId) &&
        !alreadyMatched.has(tx.id) &&
        tx.type === row.type &&
        tx.type !== "transfer" &&
        tx.currency === row.currency &&
        accountKey(tx.account) === accountKey(account) &&
        cents(tx.amount) === cents(row.amount) &&
        daysApart(tx) <= MAX_DAYS_AFTER
    )
    .sort((a, b) => daysApart(a) - daysApart(b))[0];
}
