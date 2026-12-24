import { DebtItem, Profile, RecurringRule } from "../types";
import { addMonthsClamped, getLocalDateIso } from "../utils";
import { convertAmountToCurrency } from "./currencyService";

export function addDaysIso(isoDate: string, days: number): string {
  const date = new Date(isoDate + "T00:00:00");
  date.setDate(date.getDate() + days);
  return getLocalDateIso(date);
}

export function advanceDueDate(isoDate: string, frequency: RecurringRule["frequency"]): string {
  if (frequency === "weekly") return addDaysIso(isoDate, 7);
  if (frequency === "biweekly") return addDaysIso(isoDate, 14);
  if (frequency === "quarterly") return addMonthsClamped(isoDate, 3);
  if (frequency === "yearly") return addMonthsClamped(isoDate, 12);
  return addMonthsClamped(isoDate, 1);
}

export interface DebtInstallment {
  debt: DebtItem;
  /** Kwota w walucie profilu. */
  amount: number;
  date: string;
}

interface PlannedExpense {
  amount: number;
  date: string;
  isLoan: boolean;
}

/** Rata bywa wpisana jako rachunek z zaokrągloną kwotą lub z ubezpieczeniem. */
export const AMOUNT_TOLERANCE = 0.25;
const DATE_TOLERANCE_DAYS = 5;
export const LOAN_TEXT = /kredyt|hipote|po[zż]yczk|sp[łl]at|leasing|(^|[^\p{L}])rat(a|y|ę)(?!\p{L})/iu;

function collectPlannedExpenses(profile: Profile, recurringRules: RecurringRule[], untilIso: string): PlannedExpense[] {
  const planned: PlannedExpense[] = [];
  const add = (
    item: { name: string; category?: string; amount: number; currency?: Profile["currency"] },
    date: string
  ) =>
    planned.push({
      amount: convertAmountToCurrency(Number(item.amount) || 0, item.currency, profile.currency),
      date,
      isLoan: LOAN_TEXT.test(`${item.name || ""} ${item.category || ""}`)
    });

  for (const payment of profile.payments || []) {
    if (payment.dueDate) add(payment, payment.dueDate);
  }
  for (const rule of Array.isArray(recurringRules) ? recurringRules : []) {
    if (!rule || rule.isActive === false || rule.type !== "expense") continue;
    let date = rule.nextDueDate;
    for (let i = 0; date && date <= untilIso && i < 1000; i++) {
      add(rule, date);
      date = advanceDueDate(date, rule.frequency);
    }
  }
  // Rata już zapłacona zwykłym wydatkiem. Wydatek z opłaconego rachunku jest już wyżej, jako rachunek.
  for (const tx of profile.transactions || []) {
    if (tx.type === "expense" && !tx.sourcePaymentId && !tx.debtId && tx.isoDate) add(tx, tx.isoDate);
  }
  return planned;
}

/**
 * Raty aktywnych kredytów od dziś do `untilIso`, których nie ma jeszcze w danych. Pomija ratę:
 * - zapłaconą (wydatek powiązany z długiem, do 10 dni przed terminem),
 * - wpisaną jako rachunek, reguła cykliczna lub wydatek w terminie ±5 dni: o tej samej kwocie albo,
 *   gdy nazwa lub kategoria wskazuje na kredyt, o kwocie różnej o najwyżej 25%.
 * Jeden wpis pokrywa najwyżej jedną ratę.
 */
export function listDebtInstallments(
  profile: Profile,
  recurringRules: RecurringRule[],
  todayIso: string,
  untilIso: string
): DebtInstallment[] {
  const debts = (Array.isArray(profile.debts) ? profile.debts : []).filter(
    (d) => d && d.status !== "closed" && d.nextPaymentDate && Number(d.monthlyPayment) > 0 && Number(d.balance) > 0
  );
  if (debts.length === 0) return [];

  const installments: DebtInstallment[] = [];
  for (const debt of debts) {
    let remaining = Number(debt.balance);
    for (let i = 0; i < 600 && remaining > 0; i++) {
      const date = addMonthsClamped(debt.nextPaymentDate as string, i);
      if (date > untilIso) break;
      if (date < todayIso) continue;
      const isPaid = (profile.transactions || []).some(
        (tx) => tx.type === "expense" && tx.debtId === debt.id && tx.isoDate >= addDaysIso(date, -10) && tx.isoDate <= date
      );
      if (isPaid) continue;
      const amount = Math.min(Number(debt.monthlyPayment), remaining);
      remaining -= amount;
      installments.push({ debt, date, amount: convertAmountToCurrency(amount, debt.currency, profile.currency) });
    }
  }

  const planned = collectPlannedExpenses(profile, recurringRules, addDaysIso(untilIso, DATE_TOLERANCE_DAYS));
  const removeCovered = (left: DebtInstallment[], matches: (item: DebtInstallment, p: PlannedExpense) => boolean) =>
    left.filter((item) => {
      const from = addDaysIso(item.date, -DATE_TOLERANCE_DAYS);
      const to = addDaysIso(item.date, DATE_TOLERANCE_DAYS);
      const index = planned.findIndex((p) => p.date >= from && p.date <= to && matches(item, p));
      if (index === -1) return true;
      planned.splice(index, 1);
      return false;
    });

  // Najpierw dokładne kwoty, żeby przybliżone dopasowanie nie zabrało wpisu innej racie.
  const withoutExact = removeCovered(installments, (item, p) => Math.abs(p.amount - item.amount) < 0.01);
  return removeCovered(
    withoutExact,
    (item, p) => p.isLoan && Math.abs(p.amount - item.amount) <= item.amount * AMOUNT_TOLERANCE
  );
}

/**
 * Aktywne długi z ratą, ale bez terminu, których raty nie ma też w rachunkach ani regułach na najbliższe
 * 31 dni. Takiej raty nie da się doliczyć do kwoty do wydania ani prognozy, więc trzeba o niej powiedzieć.
 */
export function listDebtsWithoutDueDate(
  profile: Profile,
  recurringRules: RecurringRule[],
  todayIso: string = getLocalDateIso()
): DebtItem[] {
  const undated = (Array.isArray(profile.debts) ? profile.debts : []).filter(
    (d) => d && d.status !== "closed" && !d.nextPaymentDate && Number(d.monthlyPayment) > 0 && Number(d.balance) > 0
  );
  if (undated.length === 0) return [];
  const horizon = addDaysIso(todayIso, 31);
  const planned = collectPlannedExpenses(profile, recurringRules, horizon).filter(
    (p) => p.isLoan && p.date >= todayIso && p.date <= horizon
  );
  return undated.filter((debt) => {
    const amount = convertAmountToCurrency(Number(debt.monthlyPayment), debt.currency, profile.currency);
    const index = planned.findIndex((p) => Math.abs(p.amount - amount) <= amount * AMOUNT_TOLERANCE);
    if (index === -1) return true;
    planned.splice(index, 1);
    return false;
  });
}
