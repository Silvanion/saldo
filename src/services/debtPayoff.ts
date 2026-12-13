import { Profile, DebtItem as PortfolioDebt } from "../types";
import { roundCurrency, getLocalDateIso } from "../utils";
import { convertAmountToCurrency } from "./currencyService";
import { calculatePortfolioPayoffStrategies } from "./debtCalculations";

/**
 * Pozycja planu spłaty w Analizie. Źródłem są wyłącznie aktywne kredyty z modułu „Kredyty i Hipoteka”
 * (profile.debts). Rachunki do opłacenia (czynsz, ubezpieczenie) nie są długiem, a przyznany, ale
 * niewykorzystany limit na koncie nie jest zadłużeniem — wcześniejsza wersja liczyła oba, przez co
 * symulator pokazywał np. 12 660 zł zamiast 390 300 zł widocznych w module kredytów.
 */
export interface DebtItem {
  id: string;
  name: string;
  amount: number;
  type: "debt";
  monthlyPayment: number;
  interestRate: number;
}

export interface DebtPayoffSummary {
  totalDebt: number;
  totalDebtLikeAmount: number;
  debtItemsCount: number;
  debtItems: DebtItem[];
  monthlyAvailableSurplus: number;
  extraPayment: number;
  baselineMonthlyPayment: number;
  acceleratedMonthlyPayment: number;
  baselineMonths: number | null;
  acceleratedMonths: number | null;
  monthsSaved: number;
  interestSaved: number;
  snowballQueue: { id: string; name: string; amount: number; type: "debt" }[];
  isDebtFree: boolean;
  isLowData: boolean;
  strategy: "snowball";
  strategyLabel: string;
}

const STRATEGY_LABEL = "Kula śnieżna (Snowball)";

function emptySummary(extraPayment: number, monthlyAvailableSurplus = 0): DebtPayoffSummary {
  return {
    totalDebt: 0,
    totalDebtLikeAmount: 0,
    debtItemsCount: 0,
    debtItems: [],
    monthlyAvailableSurplus,
    extraPayment,
    baselineMonthlyPayment: 0,
    acceleratedMonthlyPayment: extraPayment,
    baselineMonths: 0,
    acceleratedMonths: 0,
    monthsSaved: 0,
    interestSaved: 0,
    snowballQueue: [],
    isDebtFree: true,
    isLowData: true,
    strategy: "snowball",
    strategyLabel: STRATEGY_LABEL,
  };
}

/** Nadwyżka bieżącego miesiąca (przychody − wydatki) w walucie profilu, nie mniej niż 0. */
function monthlySurplus(profile: Profile, selectedDate: Date): number {
  const prefix = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, "0")}`;
  let income = 0;
  let expense = 0;
  for (const t of profile.transactions || []) {
    if (!t.isoDate || !t.isoDate.startsWith(prefix)) continue;
    const amount = convertAmountToCurrency(Number(t.amount) || 0, t.currency, profile.currency);
    if (!(amount > 0)) continue;
    if (t.type === "income") income += amount;
    else if (t.type === "expense") expense += amount;
  }
  return roundCurrency(Math.max(0, income - expense));
}

export function getDebtPayoffSummary(
  profile: Profile | null,
  options?: {
    selectedDate?: Date;
    extraPayment?: number;
  }
): DebtPayoffSummary {
  const extraPayment = Math.max(0, Number(options?.extraPayment) || 0);
  const selectedDate = options?.selectedDate || new Date();

  if (!profile) return emptySummary(extraPayment);

  const surplus = monthlySurplus(profile, selectedDate);

  // Kredyty w walucie profilu, żeby saldo EUR nie sumowało się „1:1” z PLN.
  const activeDebts: PortfolioDebt[] = (Array.isArray(profile.debts) ? profile.debts : [])
    .filter((d) => d && d.status !== "closed" && (Number(d.balance) || 0) > 0)
    .map((d) => ({
      ...d,
      balance: convertAmountToCurrency(Number(d.balance) || 0, d.currency, profile.currency),
      monthlyPayment: convertAmountToCurrency(Number(d.monthlyPayment) || 0, d.currency, profile.currency),
      currency: profile.currency,
    }));

  if (activeDebts.length === 0) return emptySummary(extraPayment, surplus);

  const startDate = getLocalDateIso(selectedDate);
  const strategies = calculatePortfolioPayoffStrategies(activeDebts, extraPayment, startDate);
  const baseline = strategies.baseline;
  const snowball = strategies.snowball;

  const debtItems: DebtItem[] = activeDebts.map((d) => ({
    id: d.id,
    name: d.name || "Kredyt",
    amount: roundCurrency(d.balance),
    type: "debt",
    monthlyPayment: roundCurrency(d.monthlyPayment),
    interestRate: Number(d.interestRate) || 0,
  }));

  const totalDebt = roundCurrency(debtItems.reduce((sum, item) => sum + item.amount, 0));
  const snowballQueue = [...debtItems]
    .sort((a, b) => a.amount - b.amount)
    .map((item) => ({ id: item.id, name: item.name, amount: item.amount, type: item.type }));

  return {
    totalDebt,
    totalDebtLikeAmount: totalDebt,
    debtItemsCount: debtItems.length,
    debtItems,
    monthlyAvailableSurplus: surplus,
    extraPayment,
    baselineMonthlyPayment: roundCurrency(baseline.totalMonthlyCommitment),
    acceleratedMonthlyPayment: roundCurrency(snowball.totalMonthlyCommitment),
    baselineMonths: baseline.totalMonths,
    acceleratedMonths: snowball.totalMonths,
    monthsSaved: Math.max(0, baseline.totalMonths - snowball.totalMonths),
    interestSaved: roundCurrency(Math.max(0, baseline.totalInterestPaid - snowball.totalInterestPaid)),
    snowballQueue,
    isDebtFree: false,
    isLowData: false,
    strategy: "snowball",
    strategyLabel: STRATEGY_LABEL,
  };
}

/**
 * Backward-compatible alias matching previous calculateDebtPayoffSimulator signature
 */
export function calculateDebtPayoffSimulator(
  profile: Profile | null,
  selectedDate: Date,
  extraPayment: number = 0
): DebtPayoffSummary {
  return getDebtPayoffSummary(profile, { selectedDate, extraPayment });
}
