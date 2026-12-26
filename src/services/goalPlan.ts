import type { Goal, Profile } from "../types";
import { convertAmountToCurrency } from "./currencyService";

export interface GoalPace {
  remaining: number;
  /** Pełne miesiące do terminu; 0 to bieżący miesiąc, wartość ujemna to termin miniony. Brak terminu: null. */
  monthsLeft: number | null;
  /** Ile odkładać co miesiąc, żeby zdążyć. Null bez terminu, po terminie i po osiągnięciu celu. */
  monthlyNeeded: number | null;
}

export function getGoalPace(goal: Goal, todayIso: string): GoalPace {
  const remaining = Math.max(0, Math.round((goal.target - goal.saved) * 100) / 100);
  if (!goal.targetDate) return { remaining, monthsLeft: null, monthlyNeeded: null };
  const [year, month] = goal.targetDate.split("-").map(Number);
  const [currentYear, currentMonth] = todayIso.split("-").map(Number);
  const isPast = goal.targetDate < todayIso;
  const monthsLeft = isPast ? -1 : (year - currentYear) * 12 + month - currentMonth;
  const monthlyNeeded = remaining === 0 || isPast ? null : remaining / Math.max(1, monthsLeft);
  return { remaining, monthsLeft, monthlyNeeded };
}

/** Suma celów w walucie profilu. */
export function summarizeGoals(profile: Profile, todayIso: string) {
  const summary = { saved: 0, remaining: 0, monthlyNeeded: 0, withoutDate: 0 };
  for (const goal of profile.goals) {
    const toProfile = (amount: number) => convertAmountToCurrency(amount, goal.currency, profile.currency);
    const pace = getGoalPace(goal, todayIso);
    summary.saved += toProfile(goal.saved);
    summary.remaining += toProfile(pace.remaining);
    summary.monthlyNeeded += toProfile(pace.monthlyNeeded ?? 0);
    // Cel bez terminu lub po terminie nie wchodzi do kwoty miesięcznej.
    if (pace.remaining > 0 && pace.monthlyNeeded === null) summary.withoutDate++;
  }
  return summary;
}
