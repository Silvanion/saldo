import React, { memo, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown } from "lucide-react";
import type { Profile, RecurringRule } from "../../types";
import type { SafeToSpendBreakdown } from "../../services/budgetCalculations";
import { buildSafeToSpendTimeline, type SafeToSpendPoint } from "../../services/safeToSpendTimeline";
import { getLocalDateIso } from "../../utils";
import { formatMoney } from "../../utils/format";
import type { AppView } from "../../uiTypes";

interface SafeToSpendHeroProps {
  profile: Profile;
  recurringRules: RecurringRule[];
  breakdown: SafeToSpendBreakdown;
  onChangeView: (view: AppView) => void;
}

const formatDay = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("pl-PL", { day: "numeric", month: "long" });

const countDays = (fromIso: string, toIso: string) =>
  Math.round((new Date(`${toIso}T12:00:00`).getTime() - new Date(`${fromIso}T12:00:00`).getTime()) / 86_400_000) + 1;

const CHART_WIDTH = 600;
const CHART_HEIGHT = 150;

/** Linia schodkowa: kwota zmienia się w dniu opłaty, a nie stopniowo między dniami. */
function buildPath(points: SafeToSpendPoint[]) {
  const amounts = points.map((p) => p.amount);
  const max = Math.max(...amounts, 0);
  const min = Math.min(...amounts, 0);
  const y = (amount: number) => (4 + ((max - amount) / (max - min || 1)) * (CHART_HEIGHT - 8)).toFixed(1);
  const step = CHART_WIDTH / points.length;
  const line = points.map((p, i) => `${i === 0 ? `M0 ${y(p.amount)}` : `V${y(p.amount)}`} H${((i + 1) * step).toFixed(1)}`).join(" ");
  return { line, zeroY: y(0) };
}

export const SafeToSpendHero = memo(function SafeToSpendHero({ profile, recurringRules, breakdown, onChangeView }: SafeToSpendHeroProps) {
  const [isExplained, setIsExplained] = useState(false);
  const todayIso = getLocalDateIso();
  const money = (amount: number) => formatMoney(amount, profile.currency || "PLN");
  const points = useMemo(
    () => buildSafeToSpendTimeline(profile, recurringRules, breakdown, todayIso),
    [profile, recurringRules, breakdown, todayIso]
  );
  const hasUpcomingBills = points.length > 1 && points.some((p) => p.amount !== points[0].amount);
  const chart = hasUpcomingBills ? buildPath(points) : null;

  const { safeToSpend, isNegative, nextIncomeDate, horizonDate } = breakdown;
  const days = Math.max(1, countDays(todayIso, horizonDate));
  const dayWord = days === 1 ? "dzień" : "dni";
  const undated = breakdown.undatedInstallmentsSum || 0;

  const rows = [
    { label: "Wszystkie konta", amount: breakdown.currentBalance, always: true },
    { label: "Konta poza bieżącymi wydatkami", amount: -breakdown.excludedBalance },
    { label: "Rachunki i opłaty cykliczne", amount: -(breakdown.unpaidPaymentsSum + breakdown.futureRecurringExpensesSum), always: true },
    { label: "Raty kredytów", amount: -breakdown.debtInstallmentsSum },
    { label: "Odłożone na cele", amount: -breakdown.reservedGoalsSum }
  ].filter((row) => row.always || Math.abs(row.amount) >= 0.01);

  return (
    <section
      id="safe-amount-to-spend-card"
      aria-labelledby="safe-to-spend-title"
      className="bg-hero text-white rounded-[20px] p-5 sm:p-7"
    >
      <div className={`grid gap-6 ${chart ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-10" : ""}`}>
        <div className="flex flex-col gap-2.5 min-w-0">
          <h2 id="safe-to-spend-title" className="text-lg font-medium">
            {isNegative ? "Brakuje na znane opłaty" : nextIncomeDate ? "Do wypłaty możesz wydać" : "Do końca miesiąca możesz wydać"}
          </h2>
          <p className="text-[40px] sm:text-[52px] leading-none font-semibold tracking-tight tabular-nums whitespace-nowrap" id="safe-amount-value">
            {money(Math.abs(safeToSpend))}
          </p>
          <p className="text-base text-hero-muted" id="safe-horizon-label">
            {isNegative ? (
              <>Tyle zabraknie do {formatDay(horizonDate)}, gdy opłacisz wszystko i nie ruszysz pieniędzy na cele.</>
            ) : (
              <>
                Około <strong className="text-white font-semibold tabular-nums">{money(Math.floor(safeToSpend / days))}</strong> dziennie przez {days} {dayWord},
                do {formatDay(horizonDate)}. Znane opłaty są już odjęte.
              </>
            )}
          </p>
          {!nextIncomeDate && (
            <p className="text-sm text-hero-muted">Dodaj cykliczną wypłatę w Ustawieniach, a policzymy kwotę do dnia wypłaty.</p>
          )}
          <button
            type="button"
            onClick={() => setIsExplained((prev) => !prev)}
            aria-expanded={isExplained}
            aria-controls="safe-to-spend-explanation"
            className="self-start -ml-2 px-2 min-h-[48px] inline-flex items-center gap-1.5 rounded-lg font-semibold text-hero-accent hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hero-accent"
          >
            Jak to policzyliśmy?
            <ChevronDown className={`w-4 h-4 transition-transform ${isExplained ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
        </div>

        {chart && (
          <div className="hidden sm:flex flex-col gap-2 min-w-0 text-sm text-hero-muted">
            <svg
              viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
              preserveAspectRatio="none"
              className="w-full h-[150px] block"
              role="img"
              aria-label={`Po znanych opłatach kwota spada z ${money(points[0].amount)} do ${money(safeToSpend)}`}
            >
              <path d={`${chart.line} V${chart.zeroY} H0 Z`} fill="var(--color-hero-accent)" opacity="0.2" />
              <path d={chart.line} fill="none" stroke="var(--color-hero-accent)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
              <path d={`M0 ${chart.zeroY}H${CHART_WIDTH}`} stroke="#ffffff66" vectorEffect="non-scaling-stroke" />
            </svg>
            <div className="flex justify-between gap-3">
              <span>Dziś</span>
              <span>{formatDay(horizonDate)}</span>
            </div>
            <p>Linia pokazuje, ile zostaje po kolejnych opłatach, bez codziennych zakupów.</p>
          </div>
        )}
      </div>

      {isExplained && (
        <div id="safe-to-spend-explanation" className="mt-4 pt-4 border-t border-white/20">
          <dl className="max-w-md flex flex-col gap-2">
            {rows.map((row) => (
              <div key={row.label} className="flex justify-between gap-4">
                <dt className="text-hero-muted">{row.label}</dt>
                <dd className="font-semibold tabular-nums whitespace-nowrap">{money(row.amount)}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 pt-2 border-t border-white/20">
              <dt>{isNegative ? "Brakuje" : "Zostaje"}</dt>
              <dd className="font-semibold tabular-nums whitespace-nowrap">{money(Math.abs(safeToSpend))}</dd>
            </div>
          </dl>
        </div>
      )}

      {undated > 0 && (
        <button
          type="button"
          onClick={() => onChangeView("debts")}
          className="mt-4 w-full min-h-[48px] text-left bg-white/10 hover:bg-white/15 rounded-xl px-4 py-3 text-sm flex items-center gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hero-accent"
          id="safe-undated-installments"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 text-[#f0a35e]" strokeWidth={1.9} aria-hidden="true" />
          <span>Nie odjęto rat bez terminu: {money(undated)} miesięcznie. Uzupełnij daty w Kredytach.</span>
        </button>
      )}
    </section>
  );
});
