import { Profile, RecurringRule } from "../types";
import { getLocalDateIso, roundCurrency } from "../utils";
import type { SafeToSpendBreakdown } from "./budgetCalculations";
import { calculateCashflowForecast } from "./cashflowForecast";

export interface SafeToSpendPoint {
  date: string;
  dayOffset: number;
  /** Ile zostaje po opłatach znanych do końca tego dnia. */
  amount: number;
}

/**
 * Droga od dzisiejszych wolnych pieniędzy do kwoty do wydania: spadek w dniu każdej znanej opłaty.
 * Liczona od końca okresu, żeby ostatni punkt zawsze równał się kwocie do wydania. Pomija codzienne
 * zakupy i przychody, bo kwota do wydania też ich nie uwzględnia.
 */
export function buildSafeToSpendTimeline(
  profile: Profile,
  recurringRules: RecurringRule[],
  breakdown: SafeToSpendBreakdown,
  todayIso: string = getLocalDateIso()
): SafeToSpendPoint[] {
  const forecast = calculateCashflowForecast(profile, recurringRules, { todayIsoStr: todayIso, includeDailyRunRate: false });
  const days = forecast.timeline.filter((day) => day.date <= breakdown.horizonDate);
  const points: SafeToSpendPoint[] = [];
  let amount = breakdown.safeToSpend;
  for (const day of days.reverse()) {
    points.unshift({ date: day.date, dayOffset: day.dayOffset, amount: roundCurrency(amount) });
    amount += day.expenses;
  }
  return points;
}
