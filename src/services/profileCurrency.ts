import { Profile, SupportedCurrency } from "../types";
import { convertAmountToCurrency } from "./currencyService";

/**
 * Zmienia walutę profilu bez zmiany wartości danych:
 * - limity, rozliczenia i nadpłaty w scenariuszach nie mają własnej waluty, więc są przeliczane po kursie,
 * - pozycje bez waluty dostają dotychczasową, bo inaczej 1000 zł stałoby się 1000 €.
 */
export function changeProfileCurrency(profile: Profile, currency: SupportedCurrency): Profile {
  const previous = profile.currency || "PLN";
  if (previous === currency) return profile;

  const convert = (amount: number) => convertAmountToCurrency(Number(amount) || 0, previous, currency);
  const keepCurrency = <T extends { currency?: SupportedCurrency }>(items: T[]): T[] =>
    items.map((item) => (item.currency ? item : { ...item, currency: previous }));

  return {
    ...profile,
    currency,
    budgets: Object.fromEntries(Object.entries(profile.budgets || {}).map(([category, limit]) => [category, convert(limit)])),
    transactions: keepCurrency(profile.transactions || []),
    payments: keepCurrency(profile.payments || []),
    goals: keepCurrency(profile.goals || []),
    investments: keepCurrency(profile.investments || []),
    accounts: profile.accounts && keepCurrency(profile.accounts),
    ownedAssets: profile.ownedAssets && keepCurrency(profile.ownedAssets),
    debts: profile.debts && keepCurrency(profile.debts),
    recurringRules: profile.recurringRules && keepCurrency(profile.recurringRules),
    settlements: profile.settlements?.map((s) => ({ ...s, amount: convert(s.amount) })),
    debtPayoffScenarios: profile.debtPayoffScenarios?.map((s) => ({
      ...s,
      extraMonthlyPayment: convert(s.extraMonthlyPayment)
    }))
  };
}
