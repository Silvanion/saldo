import React, { memo } from "react";
import type { BudgetWarning } from "../../services/budgetCalculations";
import { formatMoney } from "../../utils/format";
import { WidgetCard, WidgetEmpty } from "./WidgetCard";
import type { AppView } from "../../uiTypes";

interface BudgetWarningsWidgetProps {
  currency: string;
  totalPlannedBudget: number;
  totalActualSpentInBudget: number;
  /** Kategorie z limitem, od najbardziej wykorzystanej. */
  budgetWarnings: BudgetWarning[];
  onChangeView: (view: AppView) => void;
  onOpenBudgetModal: () => void;
}

const VISIBLE_CATEGORIES = 5;

const BAR_COLORS: Record<BudgetWarning["status"], string> = {
  exceeded: "bg-danger",
  warning: "bg-warning",
  normal: "bg-brand"
};

export const BudgetWarningsWidget = memo(function BudgetWarningsWidget({
  currency,
  totalPlannedBudget,
  totalActualSpentInBudget,
  budgetWarnings,
  onChangeView,
  onOpenBudgetModal
}: BudgetWarningsWidgetProps) {
  const percent = totalPlannedBudget > 0 ? Math.round((totalActualSpentInBudget / totalPlannedBudget) * 100) : 0;
  const hiddenCount = budgetWarnings.length - VISIBLE_CATEGORIES;

  return (
    <WidgetCard
      id="widget-content-budget-box"
      title="Budżet"
      linkLabel="Szczegóły"
      linkAriaLabel="Szczegóły budżetu"
      onLinkClick={() => onChangeView("budget")}
      actionLabel="Ustaw limity"
      onAction={onOpenBudgetModal}
    >
      {totalPlannedBudget > 0 && (
        <p className="text-sm text-text-muted border-t border-border py-3 tabular-nums">
          Wydano {formatMoney(totalActualSpentInBudget, currency)} z {formatMoney(totalPlannedBudget, currency)},{" "}
          <strong className={`font-semibold ${percent > 100 ? "text-danger" : "text-text-main"}`}>{percent}% planu</strong>
        </p>
      )}
      {budgetWarnings.length === 0 ? (
        <WidgetEmpty title="Brak limitów" text="Ustaw limity kategorii, żeby śledzić wydatki." />
      ) : (
        <ul className="flex flex-col gap-4 pb-2">
          {budgetWarnings.slice(0, VISIBLE_CATEGORIES).map((w) => (
            <li key={w.category}>
              <div className="flex justify-between gap-3">
                <span className="font-medium text-text-main truncate" title={w.category}>{w.category}</span>
                <span
                  className={`text-sm tabular-nums whitespace-nowrap self-center ${
                    w.status === "exceeded" ? "text-danger font-semibold" : w.status === "warning" ? "text-warning font-semibold" : "text-text-muted"
                  }`}
                >
                  {w.status === "exceeded"
                    ? `Ponad limit o ${formatMoney(w.spent - w.limit, currency)}`
                    : `Zostało ${formatMoney(w.limit - w.spent, currency)}`}
                </span>
              </div>
              <div
                className="h-2.5 mt-1.5 bg-surface-offset rounded-full overflow-hidden"
                role="progressbar"
                aria-label={`Wykorzystanie limitu: ${w.category}`}
                aria-valuenow={w.percent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className={`h-full rounded-full ${BAR_COLORS[w.status]}`} style={{ width: `${Math.min(w.ratio * 100, 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {hiddenCount > 0 && <p className="text-sm text-text-muted pt-2">Pozostałe kategorie z limitem: {hiddenCount}</p>}
    </WidgetCard>
  );
});
