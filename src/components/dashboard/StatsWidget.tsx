import React, { memo } from "react";
import { DelayedTooltip } from "./DelayedTooltip";
import type { MoMTrend } from "../../services/budgetCalculations";
import { formatMoney } from "../../utils/format";
import { TrendingUp, TrendingDown, Wallet, ArrowRight } from "lucide-react";
import type { AppView } from "../../uiTypes";

interface StatsWidgetProps {
  currency: string;
  totalIncome: number;
  totalExpense: number;
  balance: number;
  emergencyLimit: number;
  investmentCushion: number;
  momTrends?: MoMTrend;
  onChangeView: (view: AppView) => void;
}

export const StatsWidget = memo(function StatsWidget({
  currency,
  totalIncome,
  totalExpense,
  balance,
  emergencyLimit,
  investmentCushion,
  momTrends,
  onChangeView
}: StatsWidgetProps) {
  return (
    <div className="flex flex-col gap-4 w-full">
      {/* LEVEL 1: Core Financial Metrics (3-column grid) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4" id="widget-content-stats-grid">
        {/* Income Card */}
        <div
          onClick={() => onChangeView("transactions")}
          className="bg-surface border border-border/70 rounded-xl p-4 sm:p-5 relative shadow-xs hover:border-brand/40 hover:bg-surface-2 transition-all cursor-pointer group min-w-0"
          title="Kliknij, aby przejść do listy transakcji"
        >
          <span className="absolute top-4 right-4 bg-brand-subtle text-brand p-2 rounded-xl shrink-0 border border-brand/20 shadow-xs group-hover:scale-105 transition-transform">
            <TrendingUp className="w-4 h-4 text-brand" strokeWidth={1.75} />
          </span>
          <div className="flex items-center gap-1 mb-1">
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider relative z-10 truncate pr-10" title="Przychody">Przychody</p>
            <ArrowRight className="w-3 h-3 text-text-faint opacity-0 group-hover:opacity-100 transition-opacity" strokeWidth={1.75} />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-brand mb-1.5 relative z-10 truncate pr-10 tabular-nums" id="dash-income-total" title={formatMoney(totalIncome, currency)}>
            {formatMoney(totalIncome, currency)}
          </h2>
          {momTrends && momTrends.previousMonthIncome > 0 ? (
            <div className="flex items-center gap-1.5 relative z-10">
              <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md border flex items-center gap-1 tabular-nums ${
                momTrends.incomeDiffPercent >= 0 
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/40" 
                  : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/40"
              }`}>
                {momTrends.incomeDiffPercent >= 0 ? (
                  <TrendingUp className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                ) : (
                  <TrendingDown className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                )}
                <span>{momTrends.incomeDiffPercent >= 0 ? `+${momTrends.incomeDiffPercent}%` : `${momTrends.incomeDiffPercent}%`}</span>
              </span>
              <small className="text-xs text-text-faint font-medium truncate">niż miesiąc wcześniej</small>
            </div>
          ) : (
            <small className="text-xs text-text-faint font-medium relative z-10 truncate block" title="W tym okresie rozliczeniowym">W tym okresie rozliczeniowym</small>
          )}
        </div>

        {/* Expense Card */}
        <div
          onClick={() => onChangeView("transactions")}
          className="bg-surface border border-border/70 rounded-xl p-4 sm:p-5 relative shadow-xs hover:border-rose-500/40 hover:bg-surface-2 transition-all cursor-pointer group min-w-0"
          title="Kliknij, aby przejść do listy transakcji"
        >
          <span className="absolute top-4 right-4 bg-danger-subtle text-danger p-2 rounded-xl shrink-0 border border-danger/20 shadow-xs group-hover:scale-105 transition-transform">
            <TrendingDown className="w-4 h-4 text-danger" strokeWidth={1.75} />
          </span>
          <div className="flex items-center gap-1 mb-1">
            <p className="text-xs font-semibold text-text-muted uppercase tracking-wider relative z-10 truncate pr-10" title="Wydatki">Wydatki</p>
            <ArrowRight className="w-3 h-3 text-text-faint opacity-0 group-hover:opacity-100 transition-opacity" strokeWidth={1.75} />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-danger mb-1.5 relative z-10 truncate pr-10 tabular-nums" id="dash-expense-total" title={formatMoney(totalExpense, currency)}>
            {formatMoney(totalExpense, currency)}
          </h2>
          {momTrends && momTrends.previousMonthExpenses > 0 ? (
            <div className="flex items-center gap-1.5 relative z-10">
              <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md border flex items-center gap-1 tabular-nums ${
                momTrends.expensesDiffPercent <= 0 
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/40" 
                  : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/40"
              }`}>
                {momTrends.expensesDiffPercent > 0 ? (
                  <TrendingUp className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                ) : (
                  <TrendingDown className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                )}
                <span>{momTrends.expensesDiffPercent > 0 ? `+${momTrends.expensesDiffPercent}%` : `${momTrends.expensesDiffPercent}%`}</span>
              </span>
              <small className="text-xs text-text-faint font-medium truncate">niż miesiąc wcześniej</small>
            </div>
          ) : (
            <small className="text-xs text-text-faint font-medium relative z-10 truncate block" title={totalExpense > 0 ? "Wydatki w wybranym miesiącu" : "Brak zarejestrowanych wydatków"}>
              {totalExpense > 0 ? "Wydatki w wybranym miesiącu" : "Brak zarejestrowanych wydatków"}
            </small>
          )}
        </div>

        {/* Balance Card */}
        <div
          onClick={() => onChangeView("analysis")}
          className="bg-surface border border-border/70 rounded-xl p-4 sm:p-5 relative shadow-xs hover:border-brand/40 hover:bg-surface-2 transition-all cursor-pointer group min-w-0"
          title="Kliknij, aby przejść do analizy"
        >
          <span className="absolute top-4 right-4 bg-brand-subtle text-brand p-2 rounded-xl shrink-0 border border-brand/20 shadow-xs group-hover:scale-105 transition-transform">
            <Wallet className="w-4 h-4 text-brand" strokeWidth={1.75} />
          </span>
          <div className="flex items-center gap-1 mb-1">
            <p className="text-xs font-semibold text-text-muted mb-1 uppercase tracking-wider relative z-10 truncate pr-10" title="Pozostaje (Bilans)">Pozostaje (Bilans)</p>
            <ArrowRight className="w-3 h-3 text-text-faint opacity-0 group-hover:opacity-100 transition-opacity" strokeWidth={1.75} />
          </div>

          <h2 className={`text-2xl font-semibold tracking-tight mb-1 relative z-10 truncate pr-10 tabular-nums ${balance >= 0 ? "text-brand" : "text-danger"}`} id="dash-balance-total" title={formatMoney(balance, currency)}>
            {formatMoney(balance, currency)}
          </h2>
          <DelayedTooltip
            className="block min-w-0 max-w-full"
            label="Aktualna nadwyżka finansowa (suma przychodów minus suma wydatków w wybranym miesiącu)."
            tooltipClassName="w-48 bg-surface border-border text-text-main"
          >
            <small className="text-xs text-text-muted font-medium cursor-help border-b border-dashed border-border relative z-10 pb-0.5 truncate max-w-full inline-block">
              Co to znaczy?
            </small>
          </DelayedTooltip>
          <div className="flex flex-col gap-1 mt-2 relative z-10 min-w-0">
            {emergencyLimit > 0 && (
              <div className="text-xs bg-brand-subtle text-brand px-2.5 py-0.5 rounded-md border border-brand/20 font-medium w-fit tracking-wide shadow-2xs truncate max-w-full" title={`Limit awaryjny: ${formatMoney(emergencyLimit, currency)}`}>
                Limit awaryjny: <span className="tabular-nums font-semibold">{formatMoney(emergencyLimit, currency)}</span>
              </div>
            )}
            {investmentCushion > 0 && (
              <div className="text-xs bg-surface-2 text-text-muted px-2.5 py-0.5 rounded-md border border-border font-medium w-fit tracking-wide shadow-2xs truncate max-w-full" title={`Poduszka fin.: ${formatMoney(investmentCushion, currency)}`}>
                Poduszka fin.: <span className="tabular-nums font-semibold">{formatMoney(investmentCushion, currency)}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
