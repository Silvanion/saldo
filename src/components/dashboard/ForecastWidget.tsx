import React, { memo } from "react";
import { AlertTriangle, CalendarClock, ChevronRight, Hourglass } from "lucide-react";
import type { CalculationReason } from "../../types";
import type { RunwayCalculation, calculateEndOfMonthForecast } from "../../services/budgetCalculations";
import { formatNumber, formatMoney } from "../../utils/format";
import { ReasonCard } from "../shared/ReasonCard";
import type { AppView } from "../../uiTypes";

interface ForecastWidgetProps {
  currency: string;
  endOfMonthForecast: ReturnType<typeof calculateEndOfMonthForecast>;
  runway?: RunwayCalculation;
  onChangeView: (view: AppView) => void;
}

/** Prognoza salda na koniec miesiąca i na ile miesięcy wystarczą oszczędności. */
export const ForecastWidget = memo(function ForecastWidget({ currency, endOfMonthForecast, runway, onChangeView }: ForecastWidgetProps) {
  const forecastBillsSum =
    endOfMonthForecast.unpaidPaymentsSum +
    endOfMonthForecast.futureRecurringExpensesSum +
    (endOfMonthForecast.debtInstallmentsSum || 0);

  return (
      <div className="grid grid-cols-1 gap-4">
        {/* End of Month Forecast Card */}
        <div className="border border-border/70 bg-surface rounded-xl p-4 sm:p-5 shadow-xs relative overflow-hidden group hover:border-border transition min-w-0 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between relative z-10 min-w-0 gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-1 min-w-0">
                  <div className="p-1.5 rounded-lg bg-brand-subtle text-brand border border-brand/20 shrink-0">
                    <CalendarClock className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <h3 className="text-sm font-semibold text-text-main tracking-tight truncate" title="Prognoza na koniec miesiąca">Prognoza na koniec miesiąca</h3>
                </div>
                <p className="text-xs text-text-muted font-medium truncate" title={`Przewidywany stan kont na dzień ${endOfMonthForecast.forecastDate}`}>
                  Przewidywany stan kont na dzień <span className="tabular-nums font-semibold">{endOfMonthForecast.forecastDate}</span>
                </p>
                <p className="text-xs text-text-faint mt-0.5 font-medium truncate" title="Wyliczane na bazie salda minus oczekujące opłaty cykliczne i rachunki.">Wyliczane na bazie salda minus oczekujące opłaty cykliczne i rachunki.</p>
              </div>
              <button
                onClick={() => onChangeView("analysis")}
                className="text-xs font-medium text-text-muted hover:text-text-main hover:bg-surface-2 px-2.5 py-1.5 rounded-lg transition-colors shrink-0 flex items-center gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
                title="Przejdź do analizy przepływów"
                aria-label="Analiza: szczegóły prognozy"
              >
                <span>Analiza</span>
                <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4 pt-4 border-t border-border/60 relative z-10">
              <div className="bg-surface-2/60 p-3 rounded-lg border border-border/50 shadow-2xs min-w-0 flex flex-col">
                <span className="text-[11px] uppercase font-semibold text-text-muted block mb-0.5 truncate" title="Planowane Wydatki">Planowane Wydatki</span>
                <span className={`text-base font-semibold tabular-nums truncate ${(forecastBillsSum) > 0 ? "text-danger" : "text-text-main"}`} title={formatMoney(forecastBillsSum, currency)}>{formatMoney(forecastBillsSum, currency)}</span>
              </div>

              <div className="bg-surface-2/60 p-3 rounded-lg border border-border/50 shadow-2xs min-w-0 flex flex-col">
                <span className="text-[11px] uppercase font-semibold text-text-muted block mb-0.5 truncate" title="Plan. Przychody">Plan. Przychody</span>
                <span className="text-base font-semibold text-brand tabular-nums truncate" title={formatMoney(endOfMonthForecast.futureRecurringIncomesSum, currency)}>{formatMoney(endOfMonthForecast.futureRecurringIncomesSum, currency)}</span>
              </div>

              <div className="bg-surface-2 p-3 rounded-lg border border-border min-w-0 flex flex-col">
                <span className="text-[11px] uppercase font-semibold text-text-muted block mb-0.5 truncate" title="Prognozowane Saldo">Prognozowane Saldo</span>
                <span className={`text-base font-bold tabular-nums truncate ${endOfMonthForecast.forecastedBalance >= 0 ? "text-brand" : "text-danger"}`} title={formatMoney(endOfMonthForecast.forecastedBalance, currency)}>
                  {formatMoney(endOfMonthForecast.forecastedBalance, currency)}
                </span>
              </div>
            </div>
          </div>

          {endOfMonthForecast.isNegative && (
            <div className="mt-3 bg-danger-subtle border border-danger/30 rounded-lg p-2.5 text-xs text-danger flex items-start gap-2 relative z-10 min-w-0 shadow-2xs">
              <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" strokeWidth={1.75} />
              <span className="min-w-0"><strong>Uwaga:</strong> Zbliżasz się do debetu! Prognozowane wydatki w tym miesiącu przekroczą dostępne środki.</span>
            </div>
          )}
        </div>

        {/* Runway & Liquidity Cushion Card */}
        {runway && (
          <div className="border border-border/70 bg-surface rounded-xl p-4 sm:p-5 shadow-xs relative overflow-hidden group hover:border-border transition min-w-0">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 relative z-10">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-lg bg-brand-subtle text-brand flex items-center justify-center border border-brand/20 shrink-0 shadow-2xs">
                  <Hourglass className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                    <h3 className="text-sm font-semibold text-text-main tracking-tight truncate" title="Poduszka finansowa">
                      Poduszka finansowa
                    </h3>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border uppercase tracking-wider inline-flex items-center gap-1.5 ${
                        runway.status === "critical"
                          ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/40"
                          : runway.status === "warning"
                          ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/40"
                          : runway.status === "infinite"
                          ? "bg-surface-2 text-text-muted border-border"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/40"
                      }`}
                    >
                      {runway.status === "critical" && "Ryzyko płynności"}
                      {runway.status === "warning" && "Umiarkowana ochrona"}
                      {runway.status === "healthy" && "Wysoka ochrona"}
                      {runway.status === "infinite" && "Brak danych o wydatkach"}
                    </span>
                  </div>
                  <p className="text-xs text-text-muted font-medium truncate" title="Liczba miesięcy, na ile wystarczą Twoje rezerwy i oszczędności przy obecnym tempie wydatków.">
                    Liczba miesięcy, na ile wystarczą Twoje rezerwy i oszczędności przy obecnym tempie wydatków.
                  </p>
                </div>
              </div>
              <button
                onClick={() => onChangeView("analysis")}
                className="text-xs font-medium text-text-muted hover:text-text-main hover:bg-surface-2 px-2.5 py-1.5 rounded-lg transition-colors shrink-0 flex items-center gap-1 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
                title="Przejdź do symulatora poduszki"
                aria-label="Szczegóły płynności"
              >
                <span>Szczegóły płynności</span>
                <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>

            {runway.status === "infinite" ? (() => {
              const runwayReason: CalculationReason = {
                code: "runway-no-expense-history",
                severity: "info",
                title: "Za mało danych, by wyliczyć poduszkę płynności",
                message: `Masz zgromadzone ${formatMoney(runway.liquidAssets, currency)} płynnych środków, ale bez żadnych zarejestrowanych wydatków w ostatnich miesiącach aplikacja nie może policzyć średnich miesięcznych kosztów, więc nie podaje liczby miesięcy.`,
                actionLabel: "Dodaj pierwszą transakcję wydatku",
                onAction: () => onChangeView("transactions")
              };
              return (
              <div className="mt-4 pt-4 border-t border-border/60 relative z-10">
                <ReasonCard
                  reason={runwayReason}
                />
              </div>
              );
            })() : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-border/60 relative z-10">
              <div className="bg-surface-2/60 p-3 rounded-lg border border-border/50 min-w-0 flex flex-col">
                <span className="text-[11px] uppercase font-semibold text-text-muted block mb-0.5">Długość poduszki</span>
                <span className="text-lg font-bold text-text-main tabular-nums">
                  {runway.runwayMonths === Infinity ? "Nielimitowana" : `${formatNumber(runway.runwayMonths)} mies.`}
                </span>
              </div>
              <div className="bg-surface-2/60 p-3 rounded-lg border border-border/50 min-w-0 flex flex-col">
                <span className="text-[11px] uppercase font-semibold text-text-muted block mb-0.5">Płynne aktywa</span>
                <span className="text-base font-semibold text-brand tabular-nums truncate" title={formatMoney(runway.liquidAssets, currency)}>
                  {formatMoney(runway.liquidAssets, currency)}
                </span>
              </div>
              <div className="bg-surface-2/60 p-3 rounded-lg border border-border/50 min-w-0 flex flex-col">
                <span className="text-[11px] uppercase font-semibold text-text-muted block mb-0.5">Śr. miesięczne koszty</span>
                <span className="text-base font-semibold text-danger tabular-nums truncate" title={formatMoney(runway.avgMonthlyExpenses, currency)}>
                  {formatMoney(runway.avgMonthlyExpenses, currency)} / mies.
                </span>
              </div>
            </div>
            )}
          </div>
        )}
      </div>
  );
});

