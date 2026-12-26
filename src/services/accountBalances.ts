import { BankAccount, Profile, SupportedCurrency, Transaction } from "../types";
import { roundCurrency } from "../utils";
import { convertAmountToCurrency } from "./currencyService";

type BalanceProfile = Pick<Profile, "accounts" | "transactions" | "currency" | "removedAccounts">;

const sameAccount = (a?: string, b?: string) =>
  (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();

/** Wpływ transakcji na łączne saldo profilu. Przelew własny przenosi pieniądze między kontami, więc daje 0. */
function totalEffect(tx: Transaction, currency: SupportedCurrency): number {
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

/** Bieżące saldo konta w walucie konta. */
export function calculateAccountBalance(profile: BalanceProfile, account: BankAccount): number {
  return roundCurrency((Number(account.openingBalance) || 0) + sumAccountMovements(profile, account));
}

/** Saldo początkowe, przy którym konto pokaże dziś podany stan (np. przepisany z banku). */
export function openingBalanceFor(profile: BalanceProfile, account: BankAccount, currentBalance: number): number {
  return roundCurrency(currentBalance - sumAccountMovements(profile, account));
}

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
