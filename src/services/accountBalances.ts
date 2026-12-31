import { BankAccount, Profile, SupportedCurrency, Transaction } from "../types";
import { roundCurrency } from "../utils";
import { convertAmountToCurrency } from "./currencyService";

/** Konto, na które import z mBanku zapisuje przelewy na cele. */
export const MBANK_GOALS_ACCOUNT = "Cele mBank";

/**
 * Konto wpisu, za który pieniądze nie wyszły z żadnego konta w Saldo ani na nie nie wpłynęły, np. partner zapłacił swoją
 * kartą. Wpis liczy się w wydatkach i w rozliczeniu, ale nie rusza stanu kont.
 */
export const OUTSIDE_ACCOUNT = "Poza kontami w Saldo";

type BalanceProfile = Pick<Profile, "accounts" | "transactions" | "currency" | "removedAccounts">;

const sameAccount = (a?: string, b?: string) =>
  (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();

/** Wpływ transakcji na łączne saldo profilu. Przelew własny przenosi pieniądze między kontami, więc daje 0. */
function totalEffect(tx: Transaction, currency: SupportedCurrency): number {
  if (sameAccount(tx.account, OUTSIDE_ACCOUNT)) return 0;
  const amount = convertAmountToCurrency(Number(tx.amount) || 0, tx.currency, currency);
  if (tx.type === "income") return amount;
  if (tx.type === "expense") return -amount;
  return 0;
}

/** Wpływ transakcji na jedno konto (konta są w transakcjach zapisane po nazwie). */
function accountEffect(tx: Transaction, accountName: string, currency: SupportedCurrency): number {
  const isSource = sameAccount(tx.account, accountName);
  if (tx.type !== "transfer") return isSource ? totalEffect(tx, currency) : 0;
  const amount = convertAmountToCurrency(Number(tx.amount) || 0, tx.currency, currency);
  return (sameAccount(tx.toAccount, accountName) ? amount : 0) - (isSource ? amount : 0);
}

function sumOpeningBalances(profile: BalanceProfile): number {
  return (profile.accounts || []).reduce(
    (sum, acc) =>
      sum + convertAmountToCurrency(Number(acc.openingBalance) || 0, acc.currency || profile.currency, profile.currency),
    0
  );
}

/**
 * Łączne saldo profilu w jego walucie: salda początkowe kont + przychody − wydatki, bez kont usuniętych.
 * Z `untilIso` liczy tylko transakcje do tego dnia włącznie.
 */
export function calculateTotalBalance(profile: BalanceProfile, untilIso?: string): number {
  const transactions = Array.isArray(profile.transactions) ? profile.transactions : [];
  const removed = profile.removedAccounts || [];
  return transactions.reduce((sum, tx) => {
    if (untilIso && !(tx.isoDate && tx.isoDate <= untilIso)) return sum;
    // Przelew na usunięte konto dalej zmniejsza to, z którego wyszedł, więc odejmujemy tylko stronę usuniętego.
    const removedEffect = removed.reduce((effect, name) => effect + accountEffect(tx, name, profile.currency), 0);
    return sum + totalEffect(tx, profile.currency) - removedEffect;
  }, sumOpeningBalances(profile));
}

/** Suma operacji na koncie bez salda początkowego, w walucie konta. */
function sumAccountMovements(profile: BalanceProfile, account: BankAccount): number {
  const currency = account.currency || profile.currency;
  return (profile.transactions || []).reduce((sum, tx) => sum + accountEffect(tx, account.name, currency), 0);
}

/** Lista usuniętych kont po zmianie kont: znikające dochodzą, a dodane ponownie pod tą samą nazwą wracają do salda. */
export function updateRemovedAccounts(profile: Pick<Profile, "accounts" | "removedAccounts">, accounts: BankAccount[]): string[] {
  const names = [...(profile.removedAccounts || []), ...(profile.accounts || []).map((acc) => acc.name)];
  return names.filter(
    (name, index) =>
      !accounts.some((acc) => sameAccount(acc.name, name)) && names.findIndex((other) => sameAccount(other, name)) === index
  );
}

/**
 * Zmiana listy kont. Wpisy, rachunki i reguły wskazują konto po nazwie, więc konto o tym samym id i nowej nazwie
 * zmienia ją też u nich.
 */
export function applyAccountsChange(profile: Profile, accounts: BankAccount[]): Partial<Profile> {
  const previous = profile.accounts || [];
  const renamed = previous.flatMap((acc) => {
    const next = accounts.find((other) => other.id === acc.id);
    return next && next.name !== acc.name ? [{ from: acc.name, to: next.name }] : [];
  });
  const nameOf = (name: string) => renamed.find(({ from }) => sameAccount(from, name))?.to ?? name;
  const removedAccounts = updateRemovedAccounts(
    { removedAccounts: profile.removedAccounts, accounts: previous.map((acc) => ({ ...acc, name: nameOf(acc.name) })) },
    accounts
  );
  if (renamed.length === 0) return { accounts, removedAccounts };

  const withNewName = <T extends { account?: string }>(item: T): T => (item.account ? { ...item, account: nameOf(item.account) } : item);
  return {
    accounts,
    removedAccounts,
    transactions: profile.transactions.map((tx) => ({ ...withNewName(tx), ...(tx.toAccount ? { toAccount: nameOf(tx.toAccount) } : {}) })),
    payments: profile.payments.map(withNewName),
    recurringRules: (profile.recurringRules || []).map(withNewName),
    smartRules: (profile.smartRules || []).map((rule) =>
      rule.condition?.field === "account" ? { ...rule, condition: { ...rule.condition, value: nameOf(rule.condition.value) } } : rule
    )
  };
}

/** Powód, dla którego konto nie może dostać tej nazwy, albo null. */
export function accountNameError(profile: Profile, account: BankAccount, name: string): string | null {
  if (!name.trim()) return "Podaj nazwę konta.";
  if (sameAccount(account.name, name)) return null;
  if (sameAccount(name, OUTSIDE_ACCOUNT)) return "Tej nazwy Saldo używa dla wpisów opłaconych spoza Twoich kont. Wybierz inną.";
  if (sameAccount(account.name, MBANK_GOALS_ACCOUNT)) {
    return "Import z mBanku rozpoznaje to konto po nazwie, więc nie można jej zmienić.";
  }
  if ((profile.accounts || []).some((acc) => sameAccount(acc.name, name))) return "Konto o tej nazwie już istnieje.";
  // Wpisy dwóch kont pod jedną nazwą nie dałyby się już rozdzielić.
  const isTaken =
    (profile.removedAccounts || []).some((other) => sameAccount(other, name)) ||
    profile.transactions.some((tx) => sameAccount(tx.account, name) || sameAccount(tx.toAccount, name));
  return isTaken ? "Tę nazwę mają już wpisy z innego konta. Wybierz inną." : null;
}

/** Bieżące saldo konta w walucie konta. */
export function calculateAccountBalance(profile: BalanceProfile, account: BankAccount): number {
  return roundCurrency((Number(account.openingBalance) || 0) + sumAccountMovements(profile, account));
}

/** Saldo początkowe, przy którym konto pokaże dziś podany stan (np. przepisany z banku). */
export function openingBalanceFor(profile: BalanceProfile, account: BankAccount, currentBalance: number): number {
  return roundCurrency(currentBalance - sumAccountMovements(profile, account));
}

/**
 * Stan przepisany z banku obejmuje wszystkie operacje do `balanceDate`. Gdy takie operacje są dodawane, usuwane albo
 * zmieniane, przesuwa się saldo początkowe, a dzisiejszy stan konta zostaje.
 */
export function keepStatedBalances(before: BalanceProfile, after: BalanceProfile): BankAccount[] | undefined {
  if (!after.accounts || before.transactions === after.transactions) return after.accounts;
  let hasChanges = false;
  const accounts = after.accounts.map((acc) => {
    if (!acc.balanceDate) return acc;
    const until = acc.balanceDate;
    const nameBefore = before.accounts?.find((other) => other.id === acc.id)?.name ?? acc.name;
    const coveredSum = (profile: BalanceProfile, name: string) =>
      sumAccountMovements(
        { ...profile, transactions: profile.transactions.filter((tx) => Boolean(tx.isoDate) && tx.isoDate <= until) },
        { ...acc, name }
      );
    const shift = roundCurrency(coveredSum(after, acc.name) - coveredSum(before, nameBefore));
    if (shift === 0) return acc;
    hasChanges = true;
    return { ...acc, openingBalance: roundCurrency((Number(acc.openingBalance) || 0) - shift) };
  });
  return hasChanges ? accounts : after.accounts;
}

/** Dzień stanu konta potwierdzony przy imporcie wyciągu. */
export interface StatedBalance {
  account: string;
  balanceDate: string;
}

export const withBalanceDate = (accounts: BankAccount[] | undefined, { account, balanceDate }: StatedBalance) =>
  accounts?.map((acc) => (sameAccount(acc.name, account) ? { ...acc, balanceDate } : acc));

/** Suma kont wyłączonych z kwoty do wydania (np. oszczędnościowych), w walucie profilu. */
export function calculateExcludedBalance(profile: BalanceProfile): number {
  return (profile.accounts || [])
    .filter((acc) => acc.excludeFromSpending)
    .reduce(
      (sum, acc) =>
        sum + convertAmountToCurrency(calculateAccountBalance(profile, acc), acc.currency || profile.currency, profile.currency),
      0
    );
}
