import React, { memo } from "react";
import type { DashboardRecentTransaction } from "../../hooks/useDashboardMetrics";
import { formatDate } from "../../utils";
import { formatMoney, transactionSign } from "../../utils/format";
import { PaidByTag, WidgetCard, WidgetEmpty } from "./WidgetCard";
import type { AppView } from "../../uiTypes";

interface ActivityWidgetProps {
  currency: string;
  profileKind?: "personal" | "shared";
  recentTransactions: DashboardRecentTransaction[];
  onChangeView: (view: AppView) => void;
  onOpenTxModal: () => void;
}

export const ActivityWidget = memo(function ActivityWidget({
  currency,
  recentTransactions,
  onChangeView,
  onOpenTxModal,
  profileKind
}: ActivityWidgetProps) {
  return (
    <WidgetCard
      id="widget-content-activity-box"
      title="Ostatnie transakcje"
      linkLabel="Wszystkie"
      linkAriaLabel="Wszystkie transakcje"
      onLinkClick={() => onChangeView("transactions")}
      actionLabel="Dodaj transakcję"
      onAction={() => onOpenTxModal()}
    >
      {recentTransactions.length === 0 ? (
        <WidgetEmpty
          title={profileKind === "shared" ? "Brak wspólnych wydatków" : "Brak zarejestrowanych transakcji"}
          text="Dodaj pierwszy wydatek lub przychód."
        />
      ) : (
        <ul>
          {recentTransactions.map((t) => {
            const details = [formatDate(t.isoDate), t.name ? t.category : "", t.account].filter(Boolean).join(" · ");
            return (
              <li key={t.id} className="flex items-center gap-3 py-2 border-t border-border min-h-[64px]">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-text-main truncate" title={t.name || t.category}>{t.name || t.category}</span>
                    <PaidByTag paidBy={t.paidBy} />
                  </div>
                  <p className="text-sm text-text-muted truncate" title={details}>{details}</p>
                </div>
                <span className={`font-semibold tabular-nums whitespace-nowrap ${t.type === "income" ? "text-brand" : "text-text-main"}`}>
                  {transactionSign(t.type)}{formatMoney(t.amount, t.currency || currency)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </WidgetCard>
  );
});
