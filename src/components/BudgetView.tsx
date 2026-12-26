import React, { useMemo, memo } from "react";
import { Profile, Transaction } from "../types";
import { iconByCategory, budgetCategories, formatDate } from "../utils";
import { countEntries, formatMoney, pluralize } from "../utils/format";
import { convertAmountToCurrency } from "../services/currencyService";
import { calculateBudgetSummary, classifyBudgetUsage, type BudgetUsageStatus } from "../services/budgetCalculations";
import { isPlannedExpense } from "../services/budgetPlanning";
import { MonthNav, type MonthNavigation } from "./ui/MonthNav";
import { ChevronDown, SlidersHorizontal } from "lucide-react";

interface BudgetViewProps extends MonthNavigation {
  profile: Profile;
  selectedDate: Date;
  onOpenBudgetModal: () => void;
}

interface CategoryRow {
  category: string;
  limit: number;
  spent: number;
  planned: number;
  entries: Transaction[];
}

const MAX_ENTRIES = 8;

const BAR_COLORS: Record<BudgetUsageStatus, string> = { normal: "bg-brand", warning: "bg-warning", exceeded: "bg-danger" };

const toCents = (amount: number) => Math.round(amount * 100);

function describeRemaining({ spent, limit }: CategoryRow, currency: Profile["currency"]): string {
  const left = toCents(limit) - toCents(spent);
  if (left < 0) return `${formatMoney(-left / 100, currency)} ponad limit`;
  return left === 0 ? "Limit wykorzystany w całości" : `Zostało ${formatMoney(left / 100, currency)}`;
}

function ProgressBar({ label, percent, status }: { label: string; percent: number; status: BudgetUsageStatus }) {
  const width = Math.min(100, Math.max(0, Math.round(percent)));
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-surface-2"
      role="progressbar"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div style={{ width: `${width}%` }} className={`h-full rounded-full ${BAR_COLORS[status]}`} />
    </div>
  );
}

const CategoryDetails: React.FC<{ row: CategoryRow; currency: Profile["currency"] }> = ({ row, currency }) => {
  const { category, limit, spent, planned, entries } = row;
  const status = classifyBudgetUsage(spent, limit, planned);
  return (
    <details className="group border-t border-border first:border-t-0" data-category={category}>
      <summary className="grid min-h-[56px] cursor-pointer list-none grid-cols-[2rem_minmax(0,1fr)_auto_1rem] items-center gap-x-3 gap-y-2 rounded-lg py-3 focus-visible:ring-2 focus-visible:ring-focus-ring">
        <span className="text-xl" aria-hidden="true">{iconByCategory[category] || "📂"}</span>
        <span className="min-w-0">
          <span className="block truncate text-base font-medium text-text-main">{category}</span>
          {limit > 0 && (
            <span
              className={`block text-sm tabular-nums ${status === "exceeded" ? "font-medium text-danger" : status === "warning" ? "font-medium text-warning" : "text-text-muted"}`}
            >
              {describeRemaining(row, currency)}
            </span>
          )}
        </span>
        <span className="text-right tabular-nums">
          <span className="block text-base font-semibold text-text-main">{formatMoney(spent, currency)}</span>
          {limit > 0 && <span className="block text-sm text-text-muted">z {formatMoney(limit, currency)}</span>}
        </span>
        <ChevronDown className="h-4 w-4 text-text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
        {limit > 0 && (
          <span className="col-span-3 col-start-2">
            <ProgressBar label={`Wykorzystanie limitu: ${category}`} percent={(spent / limit) * 100} status={status} />
          </span>
        )}
      </summary>
      <div className="pb-4 pl-11 text-sm">
        {planned > 0 && (
          <p className="mb-2 text-text-muted">
            W tym zaplanowane raty, rachunki i opłaty cykliczne: <strong className="tabular-nums text-text-main">{formatMoney(planned, currency)}</strong>
          </p>
        )}
        {entries.length === 0 ? (
          <p className="text-text-muted">Brak wydatków w tym miesiącu</p>
        ) : (
          <ul className="space-y-1.5">
            {entries.slice(0, MAX_ENTRIES).map((tx) => (
              <li key={tx.id} className="flex justify-between gap-3">
                <span className="min-w-0 truncate text-text-main">
                  {tx.name} <span className="text-text-muted">{formatDate(tx.isoDate)}</span>
                </span>
                <span className="shrink-0 tabular-nums text-text-main">{formatMoney(tx.amount, tx.currency || currency)}</span>
              </li>
            ))}
            {entries.length > MAX_ENTRIES && (
              <li className="text-text-muted">i jeszcze {countEntries(entries.length - MAX_ENTRIES)}</li>
            )}
          </ul>
        )}
      </div>
    </details>
  );
};

export const BudgetView = memo(function BudgetView({ profile, selectedDate, onPrevMonth, onNextMonth, onOpenBudgetModal }: BudgetViewProps) {
  const currency = profile.currency || "PLN";
  const monthKey = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, "0")}`;

  const { rows, spentMap } = useMemo(() => {
    const entriesByCategory = new Map<string, Transaction[]>();
    for (const tx of profile.transactions) {
      if (tx.type !== "expense" || !tx.isoDate.startsWith(monthKey)) continue;
      entriesByCategory.set(tx.category, [...(entriesByCategory.get(tx.category) || []), tx]);
    }
    const sum = (entries: Transaction[]) =>
      entries.reduce((total, tx) => total + convertAmountToCurrency(Number(tx.amount) || 0, tx.currency, currency), 0);
    // Kategorie spoza listy pokazujemy, gdy mają limit albo wydatki w tym miesiącu.
    const withLimit = Object.keys(profile.budgets).filter((category) => profile.budgets[category] > 0);
    const categories = [...new Set([...budgetCategories, ...withLimit, ...entriesByCategory.keys()])];
    const rows = categories.map((category): CategoryRow => {
      const entries = [...(entriesByCategory.get(category) || [])].sort((a, b) => b.isoDate.localeCompare(a.isoDate));
      return { category, limit: profile.budgets[category] || 0, spent: sum(entries), planned: sum(entries.filter(isPlannedExpense)), entries };
    });
    return { rows, spentMap: Object.fromEntries(rows.map((row) => [row.category, row.spent])) };
  }, [profile.transactions, profile.budgets, currency, monthKey]);

  const { totalPlannedBudget, totalActualSpentInBudget, totalSpentWithoutLimit } = calculateBudgetSummary(
    profile.budgets,
    spentMap,
    rows.map((row) => row.category)
  );
  const hasLimits = totalPlannedBudget > 0;
  const isOverBudget = toCents(totalActualSpentInBudget) > toCents(totalPlannedBudget);
  const remaining = totalPlannedBudget - totalActualSpentInBudget;

  // Najpierw kategorie najbliżej limitu, bo one wymagają uwagi.
  const limited = rows.filter((row) => row.limit > 0).sort((a, b) => b.spent / b.limit - a.spent / a.limit);
  const withoutLimit = rows.filter((row) => row.limit <= 0 && row.entries.length > 0).sort((a, b) => b.spent - a.spent);
  const unused = rows.filter((row) => row.limit <= 0 && row.entries.length === 0);

  return (
    <div className="space-y-4" id="budget-view-container">
      <MonthNav selectedDate={selectedDate} onPrevMonth={onPrevMonth} onNextMonth={onNextMonth} idPrefix="budget" />
      <section className="rounded-xl border border-border bg-surface p-4 sm:p-6" aria-labelledby="budget-summary-title">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 id="budget-summary-title" className="text-sm font-medium text-text-muted">
              {hasLimits ? (isOverBudget ? "Ponad limity w tym miesiącu" : "Zostało w limitach") : "Wydatki w tym miesiącu"}
            </h2>
            <p className={`text-3xl font-semibold tabular-nums ${hasLimits && isOverBudget ? "text-danger" : "text-text-main"}`} id="budget-total">
              {formatMoney(hasLimits ? Math.abs(remaining) : totalSpentWithoutLimit, currency)}
            </p>
          </div>
          <button
            onClick={onOpenBudgetModal}
            className="inline-flex min-h-[48px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-text-inverse hover:bg-brand-hover focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[44px]"
            id="btn-edit-budget-limits"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            {hasLimits ? "Zmień limity" : "Ustaw limity"}
          </button>
        </div>
        {hasLimits ? (
          <div className="mt-4 space-y-2">
            <ProgressBar
              label="Wykorzystanie wszystkich limitów"
              percent={(totalActualSpentInBudget / totalPlannedBudget) * 100}
              status={isOverBudget ? "exceeded" : "normal"}
            />
            <p className="text-sm text-text-muted">
              Wydano <strong className="tabular-nums text-text-main">{formatMoney(totalActualSpentInBudget, currency)}</strong> z{" "}
              <strong className="tabular-nums text-text-main">{formatMoney(totalPlannedBudget, currency)}</strong>
              {totalSpentWithoutLimit > 0 && (
                <>, a w kategoriach bez limitu <strong className="tabular-nums text-text-main">{formatMoney(totalSpentWithoutLimit, currency)}</strong></>
              )}
              .
            </p>
          </div>
        ) : (
          <p className="mt-2 text-sm text-text-muted">Limity pokażą, ile możesz jeszcze wydać w każdej kategorii.</p>
        )}
      </section>

      {limited.length > 0 && (
        <section className="rounded-xl border border-border bg-surface px-4 py-2 sm:px-6" aria-labelledby="budget-limited-title">
          <h3 id="budget-limited-title" className="pt-3 text-base font-semibold text-text-main">Kategorie z limitem</h3>
          {limited.map((row) => <CategoryDetails key={row.category} row={row} currency={currency} />)}
        </section>
      )}

      {withoutLimit.length > 0 && (
        <section className="rounded-xl border border-border bg-surface px-4 py-2 sm:px-6" aria-labelledby="budget-unlimited-title">
          <h3 id="budget-unlimited-title" className="pt-3 text-base font-semibold text-text-main">Wydatki bez limitu</h3>
          {withoutLimit.map((row) => <CategoryDetails key={row.category} row={row} currency={currency} />)}
        </section>
      )}

      {unused.length > 0 && (
        <p className="px-1 text-sm text-text-muted" id="budget-unused">
          {pluralize(unused.length, "kategoria", "kategorie", "kategorii")} bez limitu i wydatków w tym miesiącu: {unused.map((row) => row.category).join(", ")}.
        </p>
      )}
    </div>
  );
});
