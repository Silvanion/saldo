import { Profile, RecurringRule, Transaction, Payment, SupportedCurrency } from "../types";
import { getLocalDateIso, addMonthsClamped, roundCurrency, getMonthName } from "../utils";
import { convertAmountToCurrency } from "./currencyService";
import { calculateExcludedBalance, calculateTotalBalance } from "./accountBalances";

export interface SafeToSpendBreakdown {
  /** Saldo wszystkich kont. */
  currentBalance: number;
  /** Saldo kont wyłączonych z wydawania (np. oszczędnościowych). */
  excludedBalance: number;
  unpaidPaymentsSum: number;
  futureRecurringExpensesSum: number;
  /** Raty kredytów, których nie ma jeszcze wśród płatności ani reguł cyklicznych. */
  debtInstallmentsSum: number;
  /** Część celów, której nie pokrywają konta wyłączone z wydawania. */
  reservedGoalsSum: number;
  /** Data najbliższej wypłaty; null = brak, liczymy do końca miesiąca. */
  nextIncomeDate: string | null;
  /** Ostatni dzień (włącznie), do którego rezerwujemy opłaty. */
  horizonDate: string;
  safeToSpend: number;
  isNegative: boolean;
}

export interface BudgetWarning {
  category: string;
  limit: number;
  spent: number;
  ratio: number;
  percent: number;
  status: "normal" | "warning" | "exceeded";
}

export type BudgetUsageStatus = "normal" | "warning" | "exceeded";

/**
 * Stan wykorzystania limitu kategorii. Limit jest przekroczony dopiero, gdy wydatki są WIĘKSZE od limitu
 * (porównanie w groszach, żeby suma typu 276.93000000000006 nie dawała fałszywego przekroczenia).
 * Wydanie dokładnie 100% limitu to „warning” (limit wykorzystany), nie przekroczenie.
 */
export function classifyBudgetUsage(spent: number, limit: number): BudgetUsageStatus {
  if (!(limit > 0)) return "normal";
  const spentCents = Math.round(roundCurrency(spent) * 100);
  const limitCents = Math.round(roundCurrency(limit) * 100);
  if (spentCents > limitCents) return "exceeded";
  if (spentCents >= limitCents * 0.8) return "warning";
  return "normal";
}

export function calculateBudgetWarnings(
  profile: Profile | null,
  todayIsoStr?: string
): BudgetWarning[] {
  if (!profile) return [];

  const todayStr = todayIsoStr || getLocalDateIso();
  const todayParts = todayStr.split("-");
  const currentMonthPrefix = `${todayParts[0]}-${todayParts[1]}`;

  const thisMonthExpenses = (profile.transactions || []).filter((t) => {
    if (t.type !== "expense") return false;
    if (!t.isoDate) return false;
    return t.isoDate.startsWith(currentMonthPrefix);
  });

  const categorySpentMap: Record<string, number> = {};
  for (const t of thisMonthExpenses) {
    const amount = convertAmountToCurrency(Number(t.amount) || 0, t.currency, profile.currency);
    categorySpentMap[t.category] = (categorySpentMap[t.category] || 0) + amount;
  }

  const warnings: BudgetWarning[] = [];
  const budgets = profile.budgets || {};

  for (const category of Object.keys(budgets)) {
    const limit = Number(budgets[category]) || 0;
    if (limit <= 0) continue;

    const spent = categorySpentMap[category] || 0;
    const ratio = spent / limit;
    // Rzeczywisty procent (np. 150%), żeby przekroczenie było widać w liczbie; pasek ogranicza szerokość sam.
    const percent = Math.round(ratio * 100);
    const status = classifyBudgetUsage(spent, limit);

    warnings.push({
      category,
      limit,
      spent: roundCurrency(spent),
      ratio,
      percent,
      status
    });
  }

  return warnings;
}

export interface ForecastBreakdown {
  currentBalance: number;
  unpaidPaymentsSum: number;
  futureRecurringIncomesSum: number;
  futureRecurringExpensesSum: number;
  forecastedBalance: number;
  isNegative: boolean;
  forecastDate: string;
}

function buildExistingRecurringInstances(profile: Profile): Set<string> {
  const existingRecurringInstances = new Set<string>();
  const transactions = Array.isArray(profile.transactions) ? profile.transactions : [];
  for (const tx of transactions) {
    if (tx.recurringRuleId && tx.isoDate) {
      existingRecurringInstances.add(`${tx.recurringRuleId}_${tx.isoDate}`);
    }
  }
  const payments = Array.isArray(profile.payments) ? profile.payments : [];
  for (const p of payments) {
    if (p.recurringRuleId && p.dueDate) {
      existingRecurringInstances.add(`${p.recurringRuleId}_${p.dueDate}`);
    }
  }
  return existingRecurringInstances;
}

function addDaysIso(isoDate: string, days: number): string {
  const date = new Date(isoDate + "T00:00:00");
  date.setDate(date.getDate() + days);
  return getLocalDateIso(date);
}

function advanceDueDate(isoDate: string, frequency: RecurringRule["frequency"]): string {
  if (frequency === "weekly") return addDaysIso(isoDate, 7);
  if (frequency === "biweekly") return addDaysIso(isoDate, 14);
  if (frequency === "quarterly") return addMonthsClamped(isoDate, 3);
  if (frequency === "yearly") return addMonthsClamped(isoDate, 12);
  return addMonthsClamped(isoDate, 1);
}

function calculateFutureRecurring(
  recurringRules: RecurringRule[],
  existingRecurringInstances: Set<string>,
  todayStr: string,
  endOfMonthStr: string,
  includeIncomes: boolean,
  targetCurrency: SupportedCurrency
): { incomesSum: number; expensesSum: number } {
  let incomesSum = 0;
  let expensesSum = 0;

  if (Array.isArray(recurringRules)) {
    for (const rule of recurringRules) {
      if (!rule || rule.isActive === false) continue;
      if (!includeIncomes && rule.type !== "expense") continue;

      const ruleAmount = convertAmountToCurrency(Number(rule.amount) || 0, rule.currency, targetCurrency);
      if (ruleAmount <= 0) continue;

      let currDueDate = rule.nextDueDate;
      let occurrences = 0;
      const MAX_OCCURRENCES = 100;

      while (currDueDate && currDueDate <= endOfMonthStr && occurrences < MAX_OCCURRENCES) {
        if (currDueDate >= todayStr) {
          const instanceKey = `${rule.id}_${currDueDate}`;
          if (!existingRecurringInstances.has(instanceKey)) {
            if (rule.type === "income") {
              incomesSum += ruleAmount;
            } else if (rule.type === "expense") {
              expensesSum += ruleAmount;
            }
          }
        }

        const prevDueDate = currDueDate;
        currDueDate = advanceDueDate(currDueDate, rule.frequency);
        if (currDueDate <= prevDueDate) break;
        occurrences++;
      }
    }
  }

  return { incomesSum, expensesSum };
}

export function calculateEndOfMonthForecast(
  profile: Profile | null,
  recurringRules: RecurringRule[] = [],
  todayIsoStr?: string
): ForecastBreakdown {
  const todayStr = todayIsoStr || getLocalDateIso();

  // 1. Calculate end of month ISO string in local time
  const todayParts = todayStr.split("-");
  const year = parseInt(todayParts[0], 10);
  const month = parseInt(todayParts[1], 10); // 1-indexed (e.g. 7 for July)

  const daysInMonth = new Date(year, month, 0).getDate();
  const endOfMonthStr = `${year}-${String(month).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;

  if (!profile) {
    return {
      currentBalance: 0,
      unpaidPaymentsSum: 0,
      futureRecurringIncomesSum: 0,
      futureRecurringExpensesSum: 0,
      forecastedBalance: 0,
      isNegative: false,
      forecastDate: endOfMonthStr
    };
  }

  // 2. Current total balance from all transactions
  const currentBalance = calculateTotalBalance(profile);

  // 3. Sum unpaid payments due up to end of current month (inclusive, including overdue)
  const payments = Array.isArray(profile.payments) ? profile.payments : [];
  const unpaidPaymentsSum = payments.reduce((sum, p) => {
    if (p.status === "Opłacono") return sum;
    if (p.dueDate && p.dueDate <= endOfMonthStr) {
      return sum + convertAmountToCurrency(Number(p.amount) || 0, p.currency, profile.currency);
    }
    return sum;
  }, 0);

  // Build a set of existing recurring instances to avoid double counting
  const existingRecurringInstances = buildExistingRecurringInstances(profile);

  // 4. Sum future mandatory recurring incomes and expenses from active rules until end of month
  const futureRecurring = calculateFutureRecurring(
    recurringRules,
    existingRecurringInstances,
    todayStr,
    endOfMonthStr,
    true,
    profile.currency
  );
  const futureRecurringIncomesSum = futureRecurring.incomesSum;
  const futureRecurringExpensesSum = futureRecurring.expensesSum;

  const rawForecast = currentBalance - unpaidPaymentsSum - futureRecurringExpensesSum + futureRecurringIncomesSum;
  const forecastedBalance = Number.isFinite(rawForecast) ? rawForecast : 0;

  return {
    currentBalance: roundCurrency(Number.isFinite(currentBalance) ? currentBalance : 0),
    unpaidPaymentsSum: roundCurrency(Number.isFinite(unpaidPaymentsSum) ? unpaidPaymentsSum : 0),
    futureRecurringIncomesSum: roundCurrency(Number.isFinite(futureRecurringIncomesSum) ? futureRecurringIncomesSum : 0),
    futureRecurringExpensesSum: roundCurrency(Number.isFinite(futureRecurringExpensesSum) ? futureRecurringExpensesSum : 0),
    forecastedBalance: roundCurrency(forecastedBalance),
    isNegative: forecastedBalance < 0,
    forecastDate: endOfMonthStr
  };
}

/** Dalej niż tyle dni nie szukamy wypłaty: rezerwowanie opłat na kwartał zaniżałoby kwotę. */
const MAX_INCOME_HORIZON_DAYS = 35;

/**
 * Data najbliższej wypłaty po dzisiaj, z aktywnych reguł przychodów.
 * Pensja ma pierwszeństwo, żeby drobny cykliczny zwrot nie skracał okresu.
 */
export function findNextIncomeDate(
  recurringRules: RecurringRule[] = [],
  todayIsoStr?: string
): string | null {
  const todayStr = todayIsoStr || getLocalDateIso();
  const lastDate = addDaysIso(todayStr, MAX_INCOME_HORIZON_DAYS);
  const incomes = (Array.isArray(recurringRules) ? recurringRules : []).filter(
    (rule) => rule && rule.isActive !== false && rule.type === "income" && Number(rule.amount) > 0 && rule.nextDueDate
  );
  const salaries = incomes.filter((rule) => rule.category === "Wynagrodzenie");

  let nearest: string | null = null;
  for (const rule of salaries.length > 0 ? salaries : incomes) {
    let date = rule.nextDueDate;
    for (let i = 0; date <= todayStr && i < 1000; i++) date = advanceDueDate(date, rule.frequency);
    if (date > todayStr && date <= lastDate && (!nearest || date < nearest)) nearest = date;
  }
  return nearest;
}

/**
 * Suma rat aktywnych kredytów od dziś do `horizonDate`. Pomija ratę już zapłaconą (powiązany wydatek
 * do 10 dni przed terminem lub później) oraz ratę wpisaną jako płatność albo reguła cykliczna
 * (ta sama kwota, termin różny o najwyżej 5 dni), żeby nie policzyć jej dwa razy.
 */
function sumDebtInstallments(
  profile: Profile,
  recurringRules: RecurringRule[],
  todayStr: string,
  horizonDate: string
): number {
  const debts = (Array.isArray(profile.debts) ? profile.debts : []).filter(
    (d) => d && d.status !== "closed" && d.nextPaymentDate && Number(d.monthlyPayment) > 0 && Number(d.balance) > 0
  );
  if (debts.length === 0) return 0;

  const planned: { amount: number; date: string }[] = (profile.payments || []).map((p) => ({
    amount: convertAmountToCurrency(Number(p.amount) || 0, p.currency, profile.currency),
    date: p.dueDate
  }));
  const plannedUntil = addDaysIso(horizonDate, 5);
  for (const rule of Array.isArray(recurringRules) ? recurringRules : []) {
    if (!rule || rule.isActive === false || rule.type !== "expense") continue;
    const amount = convertAmountToCurrency(Number(rule.amount) || 0, rule.currency, profile.currency);
    let date = rule.nextDueDate;
    for (let i = 0; date && date <= plannedUntil && i < 1000; i++) {
      planned.push({ amount, date });
      date = advanceDueDate(date, rule.frequency);
    }
  }
  // Reguła cykliczna, która już dopisała transakcję, ma termin przesunięty dalej.
  for (const tx of profile.transactions || []) {
    if (tx.type !== "expense" || !tx.recurringRuleId) continue;
    planned.push({
      amount: convertAmountToCurrency(Number(tx.amount) || 0, tx.currency, profile.currency),
      date: tx.isoDate
    });
  }

  let sum = 0;
  for (const debt of debts) {
    const amount = convertAmountToCurrency(
      Math.min(Number(debt.monthlyPayment), Number(debt.balance)),
      debt.currency,
      profile.currency
    );
    const firstDate = debt.nextPaymentDate as string;
    for (let i = 0; i < 600; i++) {
      const date = addMonthsClamped(firstDate, i);
      if (date > horizonDate) break;
      if (date < todayStr) continue;
      const isPaid = (profile.transactions || []).some(
        (tx) => tx.type === "expense" && tx.debtId === debt.id && tx.isoDate >= addDaysIso(date, -10) && tx.isoDate <= date
      );
      const isPlanned = planned.some(
        (p) =>
          p.date &&
          Math.abs(p.amount - amount) < 0.01 &&
          p.date >= addDaysIso(date, -5) &&
          p.date <= addDaysIso(date, 5)
      );
      if (!isPaid && !isPlanned) sum += amount;
    }
  }
  return sum;
}

/**
 * Ile można wydać do następnej wypłaty: saldo kont do wydawania minus opłaty, raty i cele.
 * Bez reguły przychodu okres kończy się z końcem miesiąca.
 */
export function calculateSafeToSpend(
  profile: Profile | null,
  recurringRules: RecurringRule[] = [],
  todayIsoStr?: string
): SafeToSpendBreakdown {
  const todayStr = todayIsoStr || getLocalDateIso();
  const [year, month] = todayStr.split("-").map(Number);
  const endOfMonthStr = getLocalDateIso(new Date(year, month, 0));
  const nextIncomeDate = findNextIncomeDate(recurringRules, todayStr);
  // Opłaty z dnia wypłaty pokryje już wypłata.
  const horizonDate = nextIncomeDate ? addDaysIso(nextIncomeDate, -1) : endOfMonthStr;

  if (!profile) {
    return {
      currentBalance: 0,
      excludedBalance: 0,
      unpaidPaymentsSum: 0,
      futureRecurringExpensesSum: 0,
      debtInstallmentsSum: 0,
      reservedGoalsSum: 0,
      nextIncomeDate,
      horizonDate,
      safeToSpend: 0,
      isNegative: false
    };
  }

  const currentBalance = calculateTotalBalance(profile);
  const excludedBalance = calculateExcludedBalance(profile);

  // Nieopłacone płatności do końca okresu, razem z zaległymi
  const payments = Array.isArray(profile.payments) ? profile.payments : [];
  const unpaidPaymentsSum = payments.reduce((sum, p) => {
    if (p.status === "Opłacono") return sum;
    if (p.dueDate && p.dueDate <= horizonDate) {
      return sum + convertAmountToCurrency(Number(p.amount) || 0, p.currency, profile.currency);
    }
    return sum;
  }, 0);

  const futureRecurringExpensesSum = calculateFutureRecurring(
    recurringRules,
    buildExistingRecurringInstances(profile),
    todayStr,
    horizonDate,
    false,
    profile.currency
  ).expensesSum;

  const debtInstallmentsSum = sumDebtInstallments(profile, recurringRules, todayStr, horizonDate);

  // Cele pokrywają najpierw konta wyłączone z wydawania; rezerwujemy tylko resztę.
  const goals = Array.isArray(profile.goals) ? profile.goals : [];
  const savedInGoals = goals.reduce((sum, g) => {
    const saved = convertAmountToCurrency(Number(g.saved) || 0, g.currency, profile.currency);
    return saved > 0 ? sum + saved : sum;
  }, 0);
  const reservedGoalsSum = Math.max(0, savedInGoals - Math.max(0, excludedBalance));

  const rawSafe =
    currentBalance -
    excludedBalance -
    unpaidPaymentsSum -
    futureRecurringExpensesSum -
    debtInstallmentsSum -
    reservedGoalsSum;
  const safeToSpend = Number.isFinite(rawSafe) ? rawSafe : 0;

  return {
    currentBalance: roundCurrency(Number.isFinite(currentBalance) ? currentBalance : 0),
    excludedBalance: roundCurrency(Number.isFinite(excludedBalance) ? excludedBalance : 0),
    unpaidPaymentsSum: roundCurrency(Number.isFinite(unpaidPaymentsSum) ? unpaidPaymentsSum : 0),
    futureRecurringExpensesSum: roundCurrency(Number.isFinite(futureRecurringExpensesSum) ? futureRecurringExpensesSum : 0),
    debtInstallmentsSum: roundCurrency(Number.isFinite(debtInstallmentsSum) ? debtInstallmentsSum : 0),
    reservedGoalsSum: roundCurrency(Number.isFinite(reservedGoalsSum) ? reservedGoalsSum : 0),
    nextIncomeDate,
    horizonDate,
    safeToSpend: roundCurrency(safeToSpend),
    isNegative: safeToSpend < 0
  };
}

export interface MonthlyTotals {
  totalIncome: number;
  totalExpense: number;
  balance: number;
  categorySpentMap: Record<string, number>;
}

export function calculateMonthlyTotals(
  transactions: Transaction[] = [],
  selectedDate: Date,
  targetCurrency: SupportedCurrency = transactions[0]?.currency || "PLN"
): MonthlyTotals {
  const currentYear = selectedDate.getFullYear();
  const currentMonthIdx = selectedDate.getMonth();
  const targetPrefix = `${currentYear}-${String(currentMonthIdx + 1).padStart(2, "0")}`;

  let totalIncome = 0;
  let totalExpense = 0;
  const categorySpentMap: Record<string, number> = {};

  const txs = transactions || [];
  for (let i = 0; i < txs.length; i++) {
    const t = txs[i];
    if (!t.isoDate || !t.isoDate.startsWith(targetPrefix)) continue;
    const amount = convertAmountToCurrency(Number(t.amount) || 0, t.currency, targetCurrency);
    if (t.type === "income") {
      totalIncome += amount;
    } else if (t.type === "expense") {
      totalExpense += amount;
      categorySpentMap[t.category] = (categorySpentMap[t.category] || 0) + amount;
    }
  }

  return {
    totalIncome,
    totalExpense,
    balance: totalIncome - totalExpense,
    categorySpentMap
  };
}

export function calculateEmergencyLimit(accounts: Profile["accounts"] = []): number {
  let emergencyLimit = 0;
  (accounts || []).forEach((a) => {
    if (a.hasCreditLimit && a.creditLimit) {
      emergencyLimit += Number(a.creditLimit) || 0;
    }
  });
  return emergencyLimit;
}

export function calculateInvestmentCushion(
  investments: Profile["investments"] = [],
  targetCurrency: SupportedCurrency = investments[0]?.currency || "PLN"
): number {
  let investmentCushion = 0;
  (investments || []).forEach((inv) => {
    if (inv.type === "Poduszka finansowa") {
      investmentCushion += convertAmountToCurrency(Number(inv.amount) || 0, inv.currency, targetCurrency);
    }
  });
  return investmentCushion;
}

export function getUnpaidAndUrgentPayments(payments: Payment[] = []): { unpaidPayments: Payment[]; urgentPaymentsCount: number } {
  const unpaidPayments = (payments || [])
    .filter((p) => p.status !== "Opłacono")
    .sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || ""));

  const urgentPaymentsCount = unpaidPayments.filter((p) => {
    if (!p.dueDate) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const pDate = new Date(`${p.dueDate}T00:00:00`);
    const diffTime = pDate.getTime() - today.getTime();
    const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
    return diffDays <= 3;
  }).length;

  return { unpaidPayments, urgentPaymentsCount };
}

export function calculateBudgetSummary(
  budgets: Record<string, number> = {},
  categorySpentMap: Record<string, number> = {},
  categories: readonly string[]
): { totalPlannedBudget: number; totalActualSpentInBudget: number } {
  let totalPlannedBudget = 0;
  let totalActualSpentInBudget = 0;
  categories.forEach((cat) => {
    totalPlannedBudget += Number(budgets[cat]) || 0;
    totalActualSpentInBudget += Number(categorySpentMap[cat]) || 0;
  });
  return { totalPlannedBudget, totalActualSpentInBudget };
}

export interface RunwayCalculation {
  liquidAssets: number;
  avgMonthlyExpenses: number;
  runwayMonths: number;
  status: "critical" | "warning" | "healthy" | "infinite";
}

/** Suma inwestycji pełniących rolę poduszki finansowej, w walucie profilu. */
function sumCushionInvestments(profile: Profile): number {
  const investments = Array.isArray(profile.investments) ? profile.investments : [];
  return investments.reduce((sum, inv) => {
    if (inv.type === "Poduszka finansowa" || /poduszka|oszczędn/i.test(inv.name || "")) {
      return sum + convertAmountToCurrency(Number(inv.amount) || 0, inv.currency, profile.currency);
    }
    return sum;
  }, 0);
}

export function calculateRunway(profile: Profile | null, monthsToAverage: number = 3): RunwayCalculation {
  if (!profile) {
    return { liquidAssets: 0, avgMonthlyExpenses: 0, runwayMonths: 0, status: "critical" };
  }

  const transactions = Array.isArray(profile.transactions) ? profile.transactions : [];
  const currentBalance = calculateTotalBalance(profile);

  // Środki na celach są częścią salda (wpłaty na cel nie tworzą transakcji), więc nie dodajemy ich
  // drugi raz, ale też ich nie odejmujemy: w sytuacji awaryjnej są dostępne.
  const liquidAssets = Math.max(0, roundCurrency(currentBalance + sumCushionInvestments(profile)));

  // Compute average monthly expenses across last N calendar months with data
  const monthExpenseMap: Record<string, number> = {};
  for (const tx of transactions) {
    if (tx.type === "expense" && tx.isoDate) {
      const monthKey = tx.isoDate.slice(0, 7); // "YYYY-MM"
      monthExpenseMap[monthKey] = (monthExpenseMap[monthKey] || 0) +
        convertAmountToCurrency(Number(tx.amount) || 0, tx.currency, profile.currency);
    }
  }

  const sortedMonths = Object.keys(monthExpenseMap).sort().reverse().slice(0, Math.max(1, monthsToAverage));
  let avgMonthlyExpenses = 0;
  if (sortedMonths.length > 0) {
    const sumExpenses = sortedMonths.reduce((sum, m) => sum + (monthExpenseMap[m] || 0), 0);
    avgMonthlyExpenses = roundCurrency(sumExpenses / sortedMonths.length);
  }

  if (avgMonthlyExpenses <= 0) {
    return {
      liquidAssets,
      avgMonthlyExpenses: 0,
      runwayMonths: Infinity,
      status: "infinite"
    };
  }

  const runwayMonths = roundCurrency(liquidAssets / avgMonthlyExpenses);
  let status: RunwayCalculation["status"] = "healthy";
  if (runwayMonths < 3) {
    status = "critical";
  } else if (runwayMonths < 6) {
    status = "warning";
  }

  return {
    liquidAssets,
    avgMonthlyExpenses,
    runwayMonths,
    status
  };
}

export interface MoMTrend {
  currentMonthExpenses: number;
  previousMonthExpenses: number;
  expensesDiffAmount: number;
  expensesDiffPercent: number;
  currentMonthIncome: number;
  previousMonthIncome: number;
  incomeDiffAmount: number;
  incomeDiffPercent: number;
}

export function calculateMoMTrends(
  transactions: Transaction[] = [],
  referenceDate: Date = new Date(),
  targetCurrency: SupportedCurrency = transactions[0]?.currency || "PLN"
): MoMTrend {
  const curYear = referenceDate.getFullYear();
  const curMonth = referenceDate.getMonth();

  const prevDate = new Date(curYear, curMonth - 1, 1);
  const prevYear = prevDate.getFullYear();
  const prevMonth = prevDate.getMonth();

  const curPrefix = `${curYear}-${String(curMonth + 1).padStart(2, "0")}`;
  const prevPrefix = `${prevYear}-${String(prevMonth + 1).padStart(2, "0")}`;

  let curExpenses = 0;
  let curIncome = 0;
  let prevExpenses = 0;
  let prevIncome = 0;

  for (const tx of transactions) {
    if (!tx.isoDate) continue;
    const isCur = tx.isoDate.startsWith(curPrefix);
    const isPrev = !isCur && tx.isoDate.startsWith(prevPrefix);
    if (!isCur && !isPrev) continue;

    const amt = convertAmountToCurrency(Number(tx.amount) || 0, tx.currency, targetCurrency);
    if (isCur) {
      if (tx.type === "expense") curExpenses += amt;
      if (tx.type === "income") curIncome += amt;
    } else {
      if (tx.type === "expense") prevExpenses += amt;
      if (tx.type === "income") prevIncome += amt;
    }
  }

  const expensesDiffAmount = roundCurrency(curExpenses - prevExpenses);
  const expensesDiffPercent = prevExpenses > 0 ? roundCurrency(((curExpenses - prevExpenses) / prevExpenses) * 100) : 0;

  const incomeDiffAmount = roundCurrency(curIncome - prevIncome);
  const incomeDiffPercent = prevIncome > 0 ? roundCurrency(((curIncome - prevIncome) / prevIncome) * 100) : 0;

  return {
    currentMonthExpenses: roundCurrency(curExpenses),
    previousMonthExpenses: roundCurrency(prevExpenses),
    expensesDiffAmount,
    expensesDiffPercent,
    currentMonthIncome: roundCurrency(curIncome),
    previousMonthIncome: roundCurrency(prevIncome),
    incomeDiffAmount,
    incomeDiffPercent
  };
}

export interface Breakdown503020 {
  needs: { amount: number; percentage: number; targetPercentage: 50 };
  wants: { amount: number; percentage: number; targetPercentage: 30 };
  savings: { amount: number; percentage: number; targetPercentage: 20 };
  totalExpense: number;
  monthlyIncome: number;
}

export function calculate503020(
  transactions: Transaction[] = [],
  selectedDate: Date = new Date(),
  targetCurrency: SupportedCurrency = transactions[0]?.currency || "PLN"
): Breakdown503020 {
  const curYear = selectedDate.getFullYear();
  const curMonth = selectedDate.getMonth();
  const curPrefix = `${curYear}-${String(curMonth + 1).padStart(2, "0")}`;

  let needsAmount = 0;
  let wantsAmount = 0;
  let savingsAmount = 0;
  let monthlyIncome = 0;

  const NEEDS_PATTERN = /żywność|jedzenie|zakupy spożywcze|dom|mieszkanie|rachunki|opłaty|czynsz|prąd|gaz|woda|transport|paliwo|bilet|zdrowie|leki|apteka|edukacja|dzieci|ubezpieczenie|podatki/i;
  const SAVINGS_PATTERN = /kredyt|raty|spłata|pożyczka|oszczędn|inwestycj|lokata|emerytur/i;

  for (const tx of transactions) {
    if (!tx.isoDate || !tx.isoDate.startsWith(curPrefix)) continue;

    const amt = convertAmountToCurrency(Number(tx.amount) || 0, tx.currency, targetCurrency);
    if (tx.type === "income") {
      monthlyIncome += amt;
      continue;
    }
    if (tx.type !== "expense") continue;

    const cat = (tx.category || "").toLowerCase();

    if (SAVINGS_PATTERN.test(cat)) {
      savingsAmount += amt;
    } else if (NEEDS_PATTERN.test(cat)) {
      needsAmount += amt;
    } else {
      wantsAmount += amt;
    }
  }

  const totalExpense = needsAmount + wantsAmount + savingsAmount;
  savingsAmount = monthlyIncome - needsAmount - wantsAmount;
  const toPercent = (amt: number) => (monthlyIncome > 0 ? Math.round((amt / monthlyIncome) * 100) : 0);

  return {
    needs: { amount: roundCurrency(needsAmount), percentage: toPercent(needsAmount), targetPercentage: 50 },
    wants: { amount: roundCurrency(wantsAmount), percentage: toPercent(wantsAmount), targetPercentage: 30 },
    savings: { amount: roundCurrency(savingsAmount), percentage: toPercent(savingsAmount), targetPercentage: 20 },
    totalExpense: roundCurrency(totalExpense),
    monthlyIncome: roundCurrency(monthlyIncome)
  };
}

export interface NetWorthAssetClass {
  name: string;
  amount: number;
  percent: number;
}

export interface NetWorthBreakdown {
  liquidAssets: number;
  goalsAssets: number;
  investmentsAssets: number;
  totalAssets: number;
  unpaidLiabilities: number;
  creditLiabilities: number;
  totalLiabilities: number;
  netWorth: number;
  assetClasses: NetWorthAssetClass[];
}

export function calculateNetWorth(profile: Profile | null): NetWorthBreakdown {
  if (!profile) {
    return {
      liquidAssets: 0,
      goalsAssets: 0,
      investmentsAssets: 0,
      totalAssets: 0,
      unpaidLiabilities: 0,
      creditLiabilities: 0,
      totalLiabilities: 0,
      netWorth: 0,
      assetClasses: [],
    };
  }

  const currentBalance = calculateTotalBalance(profile);
  const reservedGoals = (profile.goals || []).reduce(
    (sum, goal) => sum + convertAmountToCurrency(Number(goal.saved) || 0, goal.currency, profile.currency),
    0
  );
  const goalsAssets = roundCurrency(Math.min(Math.max(0, currentBalance), Math.max(0, reservedGoals)));
  const liquidAssets = Math.max(0, roundCurrency(currentBalance - goalsAssets));

  // 3. Investments capital:
  const investmentsAssets = roundCurrency(
    (profile.investments || []).reduce(
      (sum, inv) => sum + convertAmountToCurrency(Number(inv.amount) || 0, inv.currency, profile.currency),
      0
    )
  );

  const totalAssets = roundCurrency(liquidAssets + goalsAssets + investmentsAssets);

  // 4. Liabilities:
  const unpaidLiabilities = roundCurrency(
    (profile.payments || [])
      .filter((p) => p.status !== "Opłacono")
      .reduce((sum, p) => sum + convertAmountToCurrency(Number(p.amount) || 0, p.currency, profile.currency), 0)
  );

  let creditLiabilities = 0;
  if (profile.accounts && profile.accounts.length > 0) {
    creditLiabilities = roundCurrency(
      profile.accounts.reduce((sum, acc) => sum + (acc.hasCreditLimit ? Number(acc.creditLimit) || 0 : 0), 0)
    );
  }

  const totalLiabilities = roundCurrency(unpaidLiabilities + creditLiabilities);
  const netWorth = roundCurrency(totalAssets - totalLiabilities);

  // Asset classes breakdown
  const classMap: Record<string, number> = {};
  if (liquidAssets > 0) {
    classMap["Środki płynne"] = liquidAssets;
  }
  if (goalsAssets > 0) {
    classMap["Cele i Rezerwy"] = goalsAssets;
  }
  for (const inv of (profile.investments || [])) {
    const typeName = inv.type || "Inne inwestycje";
    classMap[typeName] = (classMap[typeName] || 0) +
      convertAmountToCurrency(Number(inv.amount) || 0, inv.currency, profile.currency);
  }

  const assetClasses: NetWorthAssetClass[] = Object.entries(classMap).map(([name, amount]) => ({
    name,
    amount: roundCurrency(amount),
    percent: totalAssets > 0 ? Math.round((amount / totalAssets) * 100) : 0,
  }));

  return {
    liquidAssets,
    goalsAssets,
    investmentsAssets,
    totalAssets,
    unpaidLiabilities,
    creditLiabilities,
    totalLiabilities,
    netWorth,
    assetClasses,
  };
}

export interface CategoryDriver {
  category: string;
  currentAmount: number;
  previousAmount: number;
  diffAmount: number;
  diffPercent: number;
}

export interface RollingTrendsResult {
  currentMonthExpense: number;
  lastMonthExpense: number;
  avg3MonthExpense: number;
  avg6MonthExpense: number;
  diffVsLastMonth: number;
  diffVs3MAvg: number;
  topGrowthCategory: CategoryDriver | null;
  topReductionCategory: CategoryDriver | null;
  historicalMonthsCount: number;
}

export function calculateRollingTrends(
  transactions: Transaction[],
  selectedDate: Date,
  targetCurrency: SupportedCurrency = transactions[0]?.currency || "PLN"
): RollingTrendsResult {
  const currentYear = selectedDate.getFullYear();
  const currentMonthIdx = selectedDate.getMonth();

  const getMonthExpenseData = (year: number, monthIdx: number) => {
    const targetPrefix = `${year}-${String(monthIdx + 1).padStart(2, "0")}`;
    const categoryMap: Record<string, number> = {};
    let total = 0;
    for (const t of transactions) {
      if (t.type !== "expense" || !t.isoDate || !t.isoDate.startsWith(targetPrefix)) continue;
      const amount = convertAmountToCurrency(Number(t.amount) || 0, t.currency, targetCurrency);
      total += amount;
      const cat = t.category || "Inne";
      categoryMap[cat] = (categoryMap[cat] || 0) + amount;
    }
    return { total: roundCurrency(total), categoryMap };
  };

  const currentData = getMonthExpenseData(currentYear, currentMonthIdx);
  const currentMonthExpense = currentData.total;

  const pastMonthsTotals: number[] = [];
  let prevMonthCategoryMap: Record<string, number> = {};

  for (let i = 1; i <= 6; i++) {
    let targetMonth = currentMonthIdx - i;
    let targetYear = currentYear;
    while (targetMonth < 0) {
      targetMonth += 12;
      targetYear -= 1;
    }
    const data = getMonthExpenseData(targetYear, targetMonth);
    if (i === 1) {
      prevMonthCategoryMap = data.categoryMap;
    }
    pastMonthsTotals.push(data.total);
  }

  const lastMonthExpense = pastMonthsTotals[0] || 0;

  const activePast3M = pastMonthsTotals.slice(0, 3).filter((amt) => amt > 0);
  const activePast6M = pastMonthsTotals.filter((amt) => amt > 0);

  const avg3MonthExpense = activePast3M.length > 0
    ? roundCurrency(activePast3M.reduce((sum, v) => sum + v, 0) / activePast3M.length)
    : currentMonthExpense;

  const avg6MonthExpense = activePast6M.length > 0
    ? roundCurrency(activePast6M.reduce((sum, v) => sum + v, 0) / activePast6M.length)
    : avg3MonthExpense;

  const diffVsLastMonth = lastMonthExpense > 0
    ? Math.round(((currentMonthExpense - lastMonthExpense) / lastMonthExpense) * 100)
    : 0;

  const diffVs3MAvg = avg3MonthExpense > 0
    ? Math.round(((currentMonthExpense - avg3MonthExpense) / avg3MonthExpense) * 100)
    : 0;

  const allCategories = Array.from(
    new Set([...Object.keys(currentData.categoryMap), ...Object.keys(prevMonthCategoryMap)])
  );

  const drivers: CategoryDriver[] = allCategories.map((cat) => {
    const cur = currentData.categoryMap[cat] || 0;
    const prev = prevMonthCategoryMap[cat] || 0;
    const diff = roundCurrency(cur - prev);
    const diffPct = prev > 0 ? Math.round((diff / prev) * 100) : (cur > 0 ? 100 : 0);
    return {
      category: cat,
      currentAmount: cur,
      previousAmount: prev,
      diffAmount: diff,
      diffPercent: diffPct,
    };
  });

  const growthDrivers = drivers.filter((d) => d.diffAmount > 0).sort((a, b) => b.diffAmount - a.diffAmount);
  const reductionDrivers = drivers.filter((d) => d.diffAmount < 0).sort((a, b) => a.diffAmount - b.diffAmount);

  return {
    currentMonthExpense,
    lastMonthExpense,
    avg3MonthExpense,
    avg6MonthExpense,
    diffVsLastMonth,
    diffVs3MAvg,
    topGrowthCategory: growthDrivers.length > 0 ? growthDrivers[0] : null,
    topReductionCategory: reductionDrivers.length > 0 ? reductionDrivers[0] : null,
    historicalMonthsCount: activePast6M.length,
  };
}

export interface EmergencySimulatorResult {
  targetMonths: number;
  monthlyBurnRate: number;
  requiredCapital: number;
  currentLiquidCapital: number;
  progressPercent: number;
  shortfall: number;
  currentMonthlySavings: number;
  monthsToTarget: number | null;
  status: "completed" | "on_track" | "no_savings" | "deficit";
}

export function calculateEmergencySimulator(
  profile: Profile,
  selectedDate: Date,
  targetMonths: 3 | 6 | 12
): EmergencySimulatorResult {
  const currentYear = selectedDate.getFullYear();
  const currentMonthIdx = selectedDate.getMonth();

  const targetPrefix = `${currentYear}-${String(currentMonthIdx + 1).padStart(2, "0")}`;
  let thisMonthIncome = 0;
  let thisMonthExpense = 0;
  let allIncomes = 0;
  let allExpenses = 0;

  const txs = profile.transactions || [];
  for (let i = 0; i < txs.length; i++) {
    const t = txs[i];
    const amt = convertAmountToCurrency(Number(t.amount) || 0, t.currency, profile.currency);
    const isThisMonth = Boolean(t.isoDate && t.isoDate.startsWith(targetPrefix));

    if (t.type === "income") {
      allIncomes += amt;
      if (isThisMonth) thisMonthIncome += amt;
    } else if (t.type === "expense") {
      allExpenses += amt;
      if (isThisMonth) thisMonthExpense += amt;
    }
  }

  const currentMonthlySavings = roundCurrency(thisMonthIncome - thisMonthExpense);

  const rolling = calculateRollingTrends(profile.transactions || [], selectedDate, profile.currency);
  const monthlyBurnRate = rolling.avg3MonthExpense > 0 ? rolling.avg3MonthExpense : (thisMonthExpense > 0 ? thisMonthExpense : 3000);

  const requiredCapital = roundCurrency(monthlyBurnRate * targetMonths);
  const liquidFunds = Math.max(0, allIncomes - allExpenses);

  // Jak w calculateRunway: saldo (z celami, liczonymi raz) plus inwestycje typu poduszka.
  const currentLiquidCapital = roundCurrency(liquidFunds + sumCushionInvestments(profile));

  const shortfall = roundCurrency(Math.max(0, requiredCapital - currentLiquidCapital));
  const progressPercent = requiredCapital > 0
    ? Math.min(100, Math.round((currentLiquidCapital / requiredCapital) * 100))
    : 100;

  let monthsToTarget: number | null = null;
  let status: "completed" | "on_track" | "no_savings" | "deficit" = "on_track";

  if (shortfall <= 0) {
    status = "completed";
    monthsToTarget = 0;
  } else if (currentMonthlySavings <= 0) {
    status = currentMonthlySavings < 0 ? "deficit" : "no_savings";
    monthsToTarget = null;
  } else {
    status = "on_track";
    monthsToTarget = Math.ceil(shortfall / currentMonthlySavings);
  }

  return {
    targetMonths,
    monthlyBurnRate,
    requiredCapital,
    currentLiquidCapital,
    progressPercent,
    shortfall,
    currentMonthlySavings,
    monthsToTarget,
    status,
  };
}

export {
  calculateDebtPayoffSimulator,
  type DebtItem,
  type DebtPayoffSummary as DebtPayoffSimulatorResult,
} from "./debtPayoff";

export interface PeriodComparisonItem {
  current: number;
  previous: number;
  diffAmount: number;
  diffPercent: number;
  direction: "up" | "down" | "flat";
}

export interface PeriodComparisonResult {
  currentPeriodLabel: string;
  previousPeriodLabel: string;
  income: PeriodComparisonItem;
  expense: PeriodComparisonItem;
  netFlow: PeriodComparisonItem;
  topCategories: Array<{
    category: string;
    current: number;
    previous: number;
    diffAmount: number;
    diffPercent: number;
    direction: "up" | "down" | "flat";
  }>;
}

export function calculatePeriodComparison(
  transactions: Transaction[],
  selectedDate: Date,
  targetCurrency: SupportedCurrency = transactions[0]?.currency || "PLN"
): PeriodComparisonResult {
  const currentYear = selectedDate.getFullYear();
  const currentMonthIdx = selectedDate.getMonth();

  let prevMonthIdx = currentMonthIdx - 1;
  let prevYear = currentYear;
  if (prevMonthIdx < 0) {
    prevMonthIdx = 11;
    prevYear -= 1;
  }

  const getPeriodData = (year: number, month: number) => {
    const targetPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;
    let income = 0;
    let expense = 0;
    const catExpenses: Record<string, number> = {};

    for (const t of transactions || []) {
      if (!t.isoDate || !t.isoDate.startsWith(targetPrefix) || !Number.isFinite(Number(t.amount))) continue;
      const amt = convertAmountToCurrency(Number(t.amount), t.currency, targetCurrency);
      if (t.type === "income") {
        income += amt;
      } else if (t.type === "expense") {
        expense += amt;
        const cat = t.category || "Inne";
        catExpenses[cat] = (catExpenses[cat] || 0) + amt;
      }
    }
    return {
      income: roundCurrency(income),
      expense: roundCurrency(expense),
      netFlow: roundCurrency(income - expense),
      catExpenses
    };
  };

  const current = getPeriodData(currentYear, currentMonthIdx);
  const previous = getPeriodData(prevYear, prevMonthIdx);

  const makeItem = (curr: number, prev: number): PeriodComparisonItem => {
    const diffAmount = roundCurrency(curr - prev);
    let diffPercent = 0;
    if (prev > 0) {
      diffPercent = Math.round((diffAmount / prev) * 100);
    } else if (prev === 0 && curr > 0) {
      diffPercent = 100;
    }
    const direction: "up" | "down" | "flat" = diffAmount > 0 ? "up" : diffAmount < 0 ? "down" : "flat";
    return { current: curr, previous: prev, diffAmount, diffPercent, direction };
  };

  const allCats = new Set([...Object.keys(current.catExpenses), ...Object.keys(previous.catExpenses)]);
  const topCategories: Array<{
    category: string;
    current: number;
    previous: number;
    diffAmount: number;
    diffPercent: number;
    direction: "up" | "down" | "flat";
  }> = Array.from(allCats)
    .map((cat) => {
      const c = current.catExpenses[cat] || 0;
      const p = previous.catExpenses[cat] || 0;
      const diffAmount = roundCurrency(c - p);
      let diffPercent = 0;
      if (p > 0) {
        diffPercent = Math.round((diffAmount / p) * 100);
      } else if (p === 0 && c > 0) {
        diffPercent = 100;
      }
      const direction: "up" | "down" | "flat" = diffAmount > 0 ? "up" : diffAmount < 0 ? "down" : "flat";
      return { category: cat, current: roundCurrency(c), previous: roundCurrency(p), diffAmount, diffPercent, direction };
    })
    .filter((cat) => cat.current > 0 || cat.previous > 0)
    .sort((a, b) => b.current - a.current)
    .slice(0, 5);

  return {
    currentPeriodLabel: `${getMonthName(currentMonthIdx)} ${currentYear}`,
    previousPeriodLabel: `${getMonthName(prevMonthIdx)} ${prevYear}`,
    income: makeItem(current.income, previous.income),
    expense: makeItem(current.expense, previous.expense),
    netFlow: makeItem(current.netFlow, previous.netFlow),
    topCategories
  };
}


