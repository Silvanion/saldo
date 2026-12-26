import React, { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import type { Profile } from "../../types";
import type { AppView } from "../../uiTypes";
import { calculate503020, classifyBudgetUsage } from "../../services/budgetCalculations";
import { analyzeMonth, type MonthAnalysis, type MonthCategory } from "../../services/monthAnalysis";
import { formatDate, formatMoney, getLocalDateIso, iconByCategory } from "../../utils";
import { countEntries } from "../../utils/format";
import { MonthNav, type MonthNavigation } from "../ui/MonthNav";

const MAX_ENTRIES = 10;

const cardClass = "rounded-xl border border-border bg-surface p-4 sm:p-6";
const linkClass =
  "min-h-11 cursor-pointer rounded-lg text-sm font-medium text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";

const signed = (amount: number, currency: Profile["currency"]) => `${amount > 0 ? "+" : ""}${formatMoney(amount, currency)}`;

/** Zdania o zmianie bez „Ty”, żeby pasowały do każdej osoby i do profilu wspólnego. */
function describeChange({ comparison }: MonthAnalysis, currency: Profile["currency"]): string {
  if (!comparison) return "Brak wpisów z poprzedniego miesiąca, więc nie ma z czym porównać.";
  const { expenseChange, incomeChange, label, throughDay } = comparison;
  const describe = (change: number, up: string, down: string, same: string) =>
    change === 0 ? same : `${change > 0 ? up : down} o ${formatMoney(Math.abs(change), currency)}`;
  const period = throughDay ? `do ${throughDay}. dnia miesiąca, w porównaniu z tymi samymi dniami (${label})` : `w porównaniu z poprzednim miesiącem (${label})`;
  return `Wydatki ${describe(expenseChange, "wzrosły", "spadły", "bez zmian")}, a przychody ${describe(incomeChange, "wzrosły", "spadły", "bez zmian")} ${period}.`;
}

const CategoryRow: React.FC<{ row: MonthCategory; currency: Profile["currency"] }> = ({ row, currency }) => (
  <details className="group border-t border-border first-of-type:border-t-0" data-category={row.category}>
    <summary className="grid min-h-[56px] cursor-pointer list-none grid-cols-[2rem_minmax(0,1fr)_auto_1rem] items-center gap-x-3 gap-y-2 rounded-lg py-3 focus-visible:ring-2 focus-visible:ring-focus-ring">
      <span className="text-xl" aria-hidden="true">{iconByCategory[row.category] || "📂"}</span>
      <span className="min-w-0">
        <span className="block truncate text-base font-medium text-text-main">{row.category}</span>
        <span className="block text-sm tabular-nums text-text-muted">{row.share}% wydatków</span>
      </span>
      <span className="text-right tabular-nums">
        <span className="block text-base font-semibold text-text-main">{formatMoney(row.spent, currency)}</span>
        {row.change !== null && (
          <span className="block text-sm text-text-muted">{row.change === 0 ? "bez zmian" : signed(row.change, currency)}</span>
        )}
      </span>
      <ChevronDown className="h-4 w-4 text-text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      <span className="col-span-3 col-start-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        <span className="block h-full rounded-full bg-brand" style={{ width: `${row.share}%` }} />
      </span>
    </summary>
    <div className="pb-4 pl-11 text-sm">
      {row.entries.length === 0 ? (
        <p className="text-text-muted">Brak wydatków w tym miesiącu</p>
      ) : (
        <ul className="space-y-1.5">
          {row.entries.slice(0, MAX_ENTRIES).map((tx) => (
            <li key={tx.id} className="flex justify-between gap-3">
              <span className="min-w-0 truncate text-text-main">
                {tx.name} <span className="text-text-muted">{formatDate(tx.isoDate)}</span>
              </span>
              <span className="shrink-0 tabular-nums text-text-main">{formatMoney(tx.amount, tx.currency || currency)}</span>
            </li>
          ))}
          {row.entries.length > MAX_ENTRIES && (
            <li className="text-text-muted">i jeszcze {countEntries(row.entries.length - MAX_ENTRIES)}</li>
          )}
        </ul>
      )}
    </div>
  </details>
);

interface MonthSectionProps extends MonthNavigation {
  profile: Profile;
  selectedDate: Date;
  onChangeView: (view: AppView) => void;
}

export function MonthSection({ profile, selectedDate, onPrevMonth, onNextMonth, onChangeView }: MonthSectionProps) {
  const currency = profile.currency || "PLN";
  const todayIso = getLocalDateIso();
  const analysis = useMemo(() => analyzeMonth(profile, selectedDate, todayIso), [profile, selectedDate, todayIso]);
  const rule = useMemo(() => calculate503020(profile.transactions, selectedDate, currency), [profile.transactions, selectedDate, currency]);
  const { income, expense, balance, savingsRate, categories, comparison } = analysis;
  const isEmpty = income === 0 && expense === 0;
  const overLimit = categories.filter((row) => classifyBudgetUsage(row.spent, Number(profile.budgets[row.category]) || 0) === "exceeded");

  const ruleRows = [
    { label: "Potrzeby", hint: "dom, jedzenie, transport, zdrowie, raty", target: 50, ...rule.needs },
    { label: "Zachcianki", hint: "pozostałe wydatki", target: 30, ...rule.wants },
    { label: "Oszczędności", hint: "to, co zostało z przychodów", target: 20, ...rule.savings }
  ];

  return (
    <>
      <MonthNav selectedDate={selectedDate} onPrevMonth={onPrevMonth} onNextMonth={onNextMonth} idPrefix="analysis" />

      {isEmpty ? (
        <section className={cardClass} id="analysis-month-empty">
          <p className="text-base text-text-main">W tym miesiącu nie ma jeszcze przychodów ani wydatków.</p>
          <button type="button" className={linkClass} onClick={() => onChangeView("transactions")}>Przejdź do Transakcji</button>
        </section>
      ) : (
        <>
          <section className={cardClass} aria-labelledby="analysis-balance-title">
            <h3 id="analysis-balance-title" className="text-sm font-medium text-text-muted">
              {balance < 0 ? "Wydatki większe od przychodów o" : analysis.isCurrentMonth ? "Zostało z przychodów do dziś" : "Zostało z przychodów"}
            </h3>
            <p id="analysis-balance" className={`text-3xl font-semibold tabular-nums ${balance < 0 ? "text-danger" : "text-text-main"}`}>
              {formatMoney(Math.abs(balance), currency)}
            </p>
            <dl className="mt-4 grid gap-2 sm:grid-cols-3 sm:gap-4">
              {[
                { label: "Przychody", value: formatMoney(income, currency) },
                { label: "Wydatki", value: formatMoney(expense, currency) },
                { label: "Stopa oszczędności", value: savingsRate === null ? "brak przychodów" : `${savingsRate}%` }
              ].map((item) => (
                <div key={item.label} className="flex items-baseline justify-between gap-3 sm:block">
                  <dt className="text-sm text-text-muted">{item.label}</dt>
                  <dd className="text-lg font-semibold tabular-nums text-text-main">{item.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-sm text-text-muted" id="analysis-comparison">{describeChange(analysis, currency)}</p>
            {overLimit.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 rounded-xl bg-danger-subtle px-4 py-2 text-sm text-text-main" id="analysis-over-limit">
                <span><strong>Ponad limit:</strong> {overLimit.map((row) => row.category).join(", ")}</span>
                <button type="button" className={linkClass} onClick={() => onChangeView("budget")}>Zobacz w Budżecie</button>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-border bg-surface px-4 py-2 sm:px-6" aria-labelledby="analysis-categories-title">
            <h3 id="analysis-categories-title" className="pt-3 text-base font-semibold text-text-main">Na co poszły pieniądze</h3>
            {comparison && (
              <p className="pb-2 text-sm text-text-muted">
                Druga kwota to zmiana względem poprzedniego miesiąca{comparison.throughDay ? `, liczona do ${comparison.throughDay}. dnia` : ""}.
              </p>
            )}
            {categories.length === 0 ? (
              <p className="py-3 text-sm text-text-muted">Brak wydatków w tym miesiącu.</p>
            ) : (
              categories.map((row) => <CategoryRow key={row.category} row={row} currency={currency} />)
            )}
          </section>

          <section className={cardClass} aria-labelledby="analysis-rule-title" id="breakdown-50-30-20-card">
            <h3 id="analysis-rule-title" className="text-base font-semibold text-text-main">Podział 50/30/20</h3>
            {rule.monthlyIncome <= 0 ? (
              <p className="mt-1 text-sm text-text-muted">Podział liczy się od przychodów, a w tym miesiącu jeszcze ich nie ma.</p>
            ) : (
              <>
                <p className="mt-1 text-sm text-text-muted">
                  Popularna reguła, a nie norma. Udział w przychodach{analysis.isCurrentMonth ? "; miesiąc jeszcze trwa, więc liczby się zmienią" : ""}.
                </p>
                <ul className="mt-4 space-y-4">
                  {ruleRows.map((row) => (
                    <li key={row.label}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-base font-medium text-text-main">
                          {row.label} <span className="text-sm font-normal text-text-muted">{row.hint}</span>
                        </span>
                        <span className="shrink-0 text-base font-semibold tabular-nums text-text-main">{row.percentage}%</span>
                      </div>
                      <div
                        className="relative mt-1.5 h-2 rounded-full bg-surface-2"
                        role="progressbar"
                        aria-label={`${row.label}, wzorzec ${row.target}%`}
                        aria-valuenow={Math.min(100, Math.max(0, row.percentage))}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, Math.max(0, row.percentage))}%` }} />
                        <span className="absolute -top-1 h-4 w-0.5 bg-text-main" style={{ left: `${row.target}%` }} aria-hidden="true" />
                      </div>
                      <p className="mt-1.5 flex justify-between text-sm tabular-nums text-text-muted">
                        <span>{formatMoney(row.amount, currency)}</span>
                        <span>wzorzec {row.target}%</span>
                      </p>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </>
      )}
    </>
  );
}
