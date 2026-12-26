import React, { useMemo } from "react";
import { Check } from "lucide-react";
import type { Transaction } from "../../types";
import { getLocalDateIso, iconByCategory } from "../../utils";
import { formatMoney, transactionAccountLabel, transactionSign } from "../../utils/format";
import { DebtBadge, PayerBadge } from "./TransactionBadges";
import type { TransactionRowsProps } from "./transactionRowProps";

interface TransactionDayListProps extends TransactionRowsProps {
  /** W trybie zaznaczania dotknięcie wpisu go zaznacza, zamiast otwierać. */
  isSelecting: boolean;
}

const dayThisYear = new Intl.DateTimeFormat("pl-PL", { weekday: "short", day: "numeric", month: "long" });
const dayOtherYear = new Intl.DateTimeFormat("pl-PL", { weekday: "short", day: "numeric", month: "long", year: "numeric" });

function dayLabel(isoDate: string): string {
  const today = getLocalDateIso();
  const date = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "Bez daty";
  const yesterday = new Date(`${today}T12:00:00`);
  yesterday.setDate(yesterday.getDate() - 1);
  if (isoDate === today) return "Dzisiaj";
  if (isoDate === getLocalDateIso(yesterday)) return "Wczoraj";
  return (isoDate.slice(0, 4) === today.slice(0, 4) ? dayThisYear : dayOtherYear).format(date);
}

export function TransactionDayList({
  profile,
  transactions,
  debtsById,
  selectedIds,
  isSelecting,
  onToggleSelected,
  onOpen,
  onNavigateToDebts
}: TransactionDayListProps) {
  const days = useMemo(() => {
    const byDay = new Map<string, Transaction[]>();
    for (const tx of transactions) byDay.set(tx.isoDate, [...(byDay.get(tx.isoDate) || []), tx]);
    return [...byDay.entries()];
  }, [transactions]);

  return (
    <div id="tx-mobile-list" className="space-y-4">
      {days.map(([isoDate, dayTransactions]) => (
        <section key={isoDate} aria-label={dayLabel(isoDate)}>
          <h3 className="pb-1 text-sm font-semibold text-text-muted">{dayLabel(isoDate)}</h3>
          <ul className="divide-y divide-border/70 border-y border-border/70">
            {dayTransactions.map((tx) => {
              const isSelected = selectedIds.has(tx.id);
              return (
                <li key={tx.id} className={isSelecting && isSelected ? "bg-brand-subtle/60" : ""}>
                  <button
                    type="button"
                    onClick={() => (isSelecting ? onToggleSelected(tx.id) : onOpen(tx))}
                    aria-pressed={isSelecting ? isSelected : undefined}
                    className="flex min-h-[60px] w-full cursor-pointer items-center gap-3 py-2 text-left focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring"
                  >
                    {isSelecting ? (
                      <span
                        aria-hidden="true"
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                          isSelected ? "border-brand bg-brand text-text-inverse" : "border-text-faint bg-surface"
                        }`}
                      >
                        {isSelected && <Check className="h-4 w-4" />}
                      </span>
                    ) : (
                      <span aria-hidden="true" className="w-6 shrink-0 text-center text-xl">
                        {tx.categoryIcon || iconByCategory[tx.category] || "📂"}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-base font-semibold text-text-main">{tx.name}</span>
                        {profile.kind === "shared" && <PayerBadge tx={tx} />}
                      </span>
                      <span className="block truncate text-sm text-text-muted">
                        {[tx.type === "transfer" ? null : tx.category, transactionAccountLabel(tx), ...(tx.tags || []).map((tag) => `#${tag}`)]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 whitespace-nowrap text-base font-semibold tabular-nums ${
                        tx.type === "income" ? "text-success" : tx.type === "transfer" ? "text-text-muted" : "text-text-main"
                      }`}
                    >
                      {transactionSign(tx.type)}
                      {formatMoney(tx.amount, tx.currency || profile.currency)}
                    </span>
                  </button>
                  {tx.debtId && !isSelecting && (
                    <div className="pb-2 pl-9">
                      <DebtBadge debtId={tx.debtId} debtsById={debtsById} onNavigateToDebts={onNavigateToDebts} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
