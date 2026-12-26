import { Profile, RecurringRule, Payment } from "../types";
import { DEFAULT_PAYMENT_CATEGORY, getLocalDateIso, addMonthsClamped, roundCurrency } from "../utils";
import { convertAmountToCurrency } from "./currencyService";
import { calculateTotalBalance } from "./accountBalances";
import { listDebtInstallments } from "./debtInstallments";

export interface CashflowEvent {
  id: string;
  name: string;
  amount: number;
  type: "income" | "expense";
  date: string;
  category?: string;
  source: "payment" | "recurring" | "debt" | "runrate";
}

export interface DailyCashflowPoint {
  date: string;
  dayOffset: number;
  incomes: number;
  expenses: number;
  netChange: number;
  projectedBalance: number;
  isRiskDip: boolean;
  events: CashflowEvent[];
}

export interface CashflowHorizonSummary {
  horizonDays: 30 | 60 | 90;
  targetDate: string;
  projectedBalance: number;
  netChange: number;
  totalIncomes: number;
  totalExpenses: number;
  totalBills: number;
  totalVariableSpend: number;
  riskDaysCount: number;
  lowestPoint: {
    amount: number;
    date: string;
    dayOffset: number;
  };
  highestPoint: {
    amount: number;
    date: string;
    dayOffset: number;
  };
}

export interface CashflowForecastResult {
  currentBalance: number;
  todayIso: string;
  safetyBuffer: number;
  dailyBurnRate: number;
  everydaySpending: EverydaySpending;
  timeline: DailyCashflowPoint[];
  upcomingEvents: CashflowEvent[];
  summary30: CashflowHorizonSummary;
  summary60: CashflowHorizonSummary;
  summary90: CashflowHorizonSummary;
  hasRiskDip: boolean;
}

export interface CashflowForecastOptions {
  todayIsoStr?: string;
  safetyBuffer?: number;
  includeDailyRunRate?: boolean;
}

const LOAN_BUDGET_CATEGORIES = new Set(["Kredyt konsumencki", "Raty", "Kredyt hipoteczny", "Spłata karty kredytowej"]);

function buildExistingRecurringInstances(profile: Profile): Set<string> {
  const instances = new Set<string>();
  const transactions = Array.isArray(profile.transactions) ? profile.transactions : [];
  for (const tx of transactions) {
    if (tx.recurringRuleId && tx.isoDate) {
      instances.add(`${tx.recurringRuleId}_${tx.isoDate}`);
    }
  }
  const payments = Array.isArray(profile.payments) ? profile.payments : [];
  for (const p of payments) {
    if (p.recurringRuleId && p.dueDate) {
      instances.add(`${p.recurringRuleId}_${p.dueDate}`);
    }
  }
  return instances;
}

function addDaysToIso(baseIso: string, days: number): string {
  const d = new Date(baseIso + "T00:00:00");
  d.setDate(d.getDate() + days);
  return getLocalDateIso(d);
}

export interface EverydaySpending {
  /** Przewidywane miesięczne wydatki ponad rachunki, reguły i raty z prognozy. */
  monthlyAmount: number;
  basis: "limits" | "history" | "both" | "none";
}

/** Środkowa z kwot, a przy parzystej liczbie niższa z dwóch, żeby jednorazowy zakup nie zawyżał prognozy. */
const lowerMedian = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)] || 0;

/**
 * Codzienne wydatki według limitu kategorii, a bez limitu według typowego z ostatnich 3 pełnych miesięcy.
 * Od każdej kategorii odejmujemy jej opłaty z najbliższych 30 dni, bo prognoza ma je już osobno:
 * czynsz mieszczący się w limicie „Dom i rachunki” liczyłby się inaczej dwa razy.
 */
function estimateEverydaySpending(
  profile: Profile,
  events: CashflowEvent[],
  todayIso: string
): EverydaySpending {
  const hasScheduledDebts = (profile.debts || []).some(
    (d) => d.status !== "closed" && d.nextPaymentDate && Number(d.monthlyPayment) > 0
  );
  const [year, month] = todayIso.split("-").map(Number);
  const pastMonths = [1, 2, 3].map((offset) => getLocalDateIso(new Date(year, month - 1 - offset, 1, 12)).slice(0, 7));
  const firstMonth = (profile.transactions || []).reduce(
    (first, tx) => (tx.isoDate && (!first || tx.isoDate < first) ? tx.isoDate : first),
    ""
  ).slice(0, 7);
  const months = pastMonths.filter((key) => firstMonth && key >= firstMonth);

  const history = new Map<string, number[]>();
  for (const tx of profile.transactions || []) {
    const index = tx.type === "expense" ? months.indexOf(tx.isoDate?.slice(0, 7)) : -1;
    if (index < 0 || tx.debtId) continue;
    const category = tx.category || "Inne";
    const totals = history.get(category) || months.map(() => 0);
    totals[index] += convertAmountToCurrency(Number(tx.amount) || 0, tx.currency, profile.currency);
    history.set(category, totals);
  }

  const untilIso = addDaysToIso(todayIso, 30);
  const scheduled = new Map<string, number>();
  for (const event of events) {
    if (event.type !== "expense" || event.source === "debt" || event.date > untilIso) continue;
    const category = event.category || DEFAULT_PAYMENT_CATEGORY;
    scheduled.set(category, (scheduled.get(category) || 0) + event.amount);
  }

  let fromLimits = 0;
  let fromHistory = 0;
  const budgets = profile.budgets || {};
  for (const category of new Set([...Object.keys(budgets), ...history.keys()])) {
    // Raty z modułu kredytów są osobnymi zdarzeniami.
    if (hasScheduledDebts && LOAN_BUDGET_CATEGORIES.has(category)) continue;
    const limit = Number(budgets[category]) || 0;
    const expected = limit > 0 ? limit : lowerMedian(history.get(category) || []);
    const rest = Math.max(0, expected - (scheduled.get(category) || 0));
    if (limit > 0) fromLimits += rest;
    else fromHistory += rest;
  }
  return {
    monthlyAmount: roundCurrency(fromLimits + fromHistory),
    basis: fromLimits > 0 ? (fromHistory > 0 ? "both" : "limits") : fromHistory > 0 ? "history" : "none"
  };
}

export function calculateCashflowForecast(
  profile: Profile | null,
  recurringRules: RecurringRule[] = [],
  options: CashflowForecastOptions = {}
): CashflowForecastResult {
  const todayStr = options.todayIsoStr || getLocalDateIso();
  const safetyBuffer = typeof options.safetyBuffer === "number" ? Math.max(0, options.safetyBuffer) : 500;
  const includeDailyRunRate = options.includeDailyRunRate !== false;

  if (!profile) {
    const emptySummary = (days: 30 | 60 | 90): CashflowHorizonSummary => ({
      horizonDays: days,
      targetDate: addDaysToIso(todayStr, days),
      projectedBalance: 0,
      netChange: 0,
      totalIncomes: 0,
      totalExpenses: 0,
      totalBills: 0,
      totalVariableSpend: 0,
      riskDaysCount: 0,
      lowestPoint: { amount: 0, date: todayStr, dayOffset: 0 },
      highestPoint: { amount: 0, date: todayStr, dayOffset: 0 }
    });

    return {
      currentBalance: 0,
      todayIso: todayStr,
      safetyBuffer,
      dailyBurnRate: 0,
      everydaySpending: { monthlyAmount: 0, basis: "none" },
      timeline: [],
      upcomingEvents: [],
      summary30: emptySummary(30),
      summary60: emptySummary(60),
      summary90: emptySummary(90),
      hasRiskDip: false
    };
  }

  // 1. Initial starting balance from all transactions
  const transactions = Array.isArray(profile.transactions) ? profile.transactions : [];
  const currentBalance = roundCurrency(calculateTotalBalance(profile));

  // 2. Map future discrete events (90 days horizon)
  const maxDays = 90;
  const endDateStr = addDaysToIso(todayStr, maxDays);
  const eventsByDate = new Map<string, CashflowEvent[]>();

  const addEvent = (event: CashflowEvent) => {
    if (!eventsByDate.has(event.date)) {
      eventsByDate.set(event.date, []);
    }
    eventsByDate.get(event.date)!.push(event);
  };

  // A. Unpaid single or recurring payments within horizon
  const payments = Array.isArray(profile.payments) ? profile.payments : [];
  for (const p of payments) {
    if (!p || p.status === "Opłacono") continue;
    const dueDate = p.dueDate;
    const amount = convertAmountToCurrency(Number(p.amount) || 0, p.currency, profile.currency);
    if (amount <= 0 || !dueDate) continue;

    // Zaległy rachunek dalej czeka na zapłatę, więc obciąża prognozę od dziś (tak samo liczy kwota do wydania).
    if (dueDate <= endDateStr) {
      addEvent({
        id: `payment_${p.id}`,
        name: p.name || "Rachunek",
        amount: roundCurrency(amount),
        type: "expense",
        date: dueDate < todayStr ? todayStr : dueDate,
        category: p.category,
        source: "payment"
      });
    }
  }

  // B. Recurring rules instances within horizon (incomes & expenses)
  const existingInstances = buildExistingRecurringInstances(profile);
  const activeRules = Array.isArray(recurringRules) && recurringRules.length > 0
    ? recurringRules
    : (Array.isArray(profile.recurringRules) ? profile.recurringRules : []);

  for (const rule of activeRules) {
    if (!rule || rule.isActive === false) continue;
    const ruleAmount = convertAmountToCurrency(Number(rule.amount) || 0, rule.currency, profile.currency);
    if (ruleAmount <= 0) continue;

    let currDate = rule.nextDueDate;
    let occurrences = 0;
    const MAX_OCCURRENCES = 120;

    while (currDate && currDate <= endDateStr && occurrences < MAX_OCCURRENCES) {
      if (currDate >= todayStr) {
        const instanceKey = `${rule.id}_${currDate}`;
        if (!existingInstances.has(instanceKey)) {
          addEvent({
            id: `rule_${rule.id}_${currDate}`,
            name: rule.name || (rule.type === "income" ? "Przychód cykliczny" : "Wydatek cykliczny"),
            amount: roundCurrency(ruleAmount),
            type: rule.type,
            date: currDate,
            category: rule.category,
            source: "recurring"
          });
        }
      }

      const prevDate = currDate;
      if (rule.frequency === "weekly") {
        const nextD = new Date(currDate + "T00:00:00");
        nextD.setDate(nextD.getDate() + 7);
        currDate = getLocalDateIso(nextD);
      } else if (rule.frequency === "biweekly") {
        const nextD = new Date(currDate + "T00:00:00");
        nextD.setDate(nextD.getDate() + 14);
        currDate = getLocalDateIso(nextD);
      } else if (rule.frequency === "monthly") {
        currDate = addMonthsClamped(currDate, 1);
      } else if (rule.frequency === "quarterly") {
        currDate = addMonthsClamped(currDate, 3);
      } else if (rule.frequency === "yearly") {
        currDate = addMonthsClamped(currDate, 12);
      } else {
        currDate = addMonthsClamped(currDate, 1);
      }

      if (currDate <= prevDate) break;
      occurrences++;
    }
  }

  // C. Raty kredytów, których nie ma wśród płatności ani reguł
  for (const { debt, amount, date } of listDebtInstallments(profile, activeRules, todayStr, endDateStr)) {
    addEvent({
      id: `debt_${debt.id}_${date}`,
      name: `Rata: ${debt.name}`,
      amount: roundCurrency(amount),
      type: "expense",
      date,
      source: "debt"
    });
  }

  // 3. Codzienne wydatki, których nie ma wśród zaplanowanych opłat
  const everyday = estimateEverydaySpending(profile, [...eventsByDate.values()].flat(), todayStr);
  const dailyBurnRate = includeDailyRunRate ? roundCurrency(everyday.monthlyAmount / 30) : 0;

  // 4. Construct the current-day point and the next 90 days
  const timeline: DailyCashflowPoint[] = [];
  const todayEvents = eventsByDate.get(todayStr) || [];
  const allDiscreteEvents: CashflowEvent[] = [...todayEvents];

  const hasAnyActivity = transactions.length > 0 || eventsByDate.size > 0 || dailyBurnRate > 0;
  let todayIncomes = 0;
  let todayExpenses = 0;
  for (const event of todayEvents) {
    if (event.type === "income") todayIncomes += event.amount;
    else todayExpenses += event.amount;
  }
  let runningBalance = roundCurrency(currentBalance + todayIncomes - todayExpenses);

  timeline.push({
    date: todayStr,
    dayOffset: 0,
    incomes: roundCurrency(todayIncomes),
    expenses: roundCurrency(todayExpenses),
    netChange: roundCurrency(todayIncomes - todayExpenses),
    projectedBalance: runningBalance,
    isRiskDip: hasAnyActivity && runningBalance < safetyBuffer,
    events: todayEvents,
  });

  for (let day = 1; day <= maxDays; day++) {
    const dateStr = addDaysToIso(todayStr, day);
    const dayEvents = eventsByDate.get(dateStr) || [];

    let dayIncomes = 0;
    let dayDiscreteExpenses = 0;

    for (const ev of dayEvents) {
      allDiscreteEvents.push(ev);
      if (ev.type === "income") {
        dayIncomes += ev.amount;
      } else {
        dayDiscreteExpenses += ev.amount;
      }
    }

    const totalDayExpenses = roundCurrency(dayDiscreteExpenses + dailyBurnRate);
    const netChange = roundCurrency(dayIncomes - totalDayExpenses);
    runningBalance = roundCurrency(runningBalance + netChange);

    timeline.push({
      date: dateStr,
      dayOffset: day,
      incomes: roundCurrency(dayIncomes),
      expenses: totalDayExpenses,
      netChange,
      projectedBalance: runningBalance,
      isRiskDip: hasAnyActivity && runningBalance < safetyBuffer,
      events: dayEvents
    });
  }

  // 5. Build summary metrics for 30, 60, 90 days
  const computeSummary = (days: 30 | 60 | 90): CashflowHorizonSummary => {
    const slice = timeline.filter((point) => point.dayOffset <= days);
    const targetDate = addDaysToIso(todayStr, days);
    const projectedBalance = slice.at(-1)?.projectedBalance ?? currentBalance;
    const netChange = roundCurrency(projectedBalance - currentBalance);

    let totalIncomes = 0;
    let totalExpenses = 0;
    let totalBills = 0;
    let riskDaysCount = 0;

    let lowestPoint = {
      amount: currentBalance,
      date: todayStr,
      dayOffset: 0
    };
    let highestPoint = {
      amount: currentBalance,
      date: todayStr,
      dayOffset: 0
    };

    slice.forEach((pt, idx) => {
      totalIncomes += pt.incomes;
      totalExpenses += pt.expenses;
      if (pt.isRiskDip) {
        riskDaysCount++;
      }

      pt.events.forEach((ev) => {
        if (ev.type === "expense") {
          totalBills += ev.amount;
        }
      });

      if (idx === 0 || pt.projectedBalance < lowestPoint.amount) {
        lowestPoint = {
          amount: pt.projectedBalance,
          date: pt.date,
          dayOffset: pt.dayOffset
        };
      }

      if (idx === 0 || pt.projectedBalance > highestPoint.amount) {
        highestPoint = {
          amount: pt.projectedBalance,
          date: pt.date,
          dayOffset: pt.dayOffset
        };
      }
    });

    const totalVariableSpend = roundCurrency(dailyBurnRate * days);

    return {
      horizonDays: days,
      targetDate,
      projectedBalance,
      netChange,
      totalIncomes: roundCurrency(totalIncomes),
      totalExpenses: roundCurrency(totalExpenses),
      totalBills: roundCurrency(totalBills),
      totalVariableSpend,
      riskDaysCount,
      lowestPoint,
      highestPoint
    };
  };

  const summary30 = computeSummary(30);
  const summary60 = computeSummary(60);
  const summary90 = computeSummary(90);

  const hasRiskDip = summary90.riskDaysCount > 0;

  // Sort upcoming discrete events by date
  allDiscreteEvents.sort((a, b) => a.date.localeCompare(b.date));

  return {
    currentBalance,
    todayIso: todayStr,
    safetyBuffer,
    dailyBurnRate,
    everydaySpending: everyday,
    timeline,
    upcomingEvents: allDiscreteEvents,
    summary30,
    summary60,
    summary90,
    hasRiskDip
  };
}
