import React, { memo } from "react";
import type { Payment } from "../../types";
import { formatDate } from "../../utils";
import { formatMoney } from "../../utils/format";
import { PaidByTag, WidgetCard, WidgetEmpty } from "./WidgetCard";
import type { AppView } from "../../uiTypes";

interface BillsWidgetProps {
  currency: string;
  unpaidPayments: Payment[];
  urgentPaymentsCount: number;
  onTogglePaymentStatus: (id: string) => void;
  onChangeView: (view: AppView) => void;
  onOpenPaymentModal: () => void;
}

const VISIBLE_BILLS = 5;

/** Podpis terminu; pilny = po terminie albo w ciągu 3 dni. */
function getDueLabel(dueDate: string): { text: string; tone: "danger" | "warning" } | null {
  if (!dueDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(`${dueDate}T00:00:00`).getTime() - today.getTime()) / 86_400_000);
  if (days < 0) return { text: "Po terminie", tone: "danger" };
  if (days === 0) return { text: "Dzisiaj", tone: "danger" };
  if (days === 1) return { text: "Jutro", tone: "warning" };
  if (days <= 3) return { text: `Za ${days} dni`, tone: "warning" };
  return null;
}

export const BillsWidget = memo(function BillsWidget({
  currency,
  unpaidPayments,
  urgentPaymentsCount,
  onTogglePaymentStatus,
  onChangeView,
  onOpenPaymentModal
}: BillsWidgetProps) {
  const hiddenCount = unpaidPayments.length - VISIBLE_BILLS;
  return (
    <WidgetCard
      id="widget-content-bills-box"
      title="Najbliższe opłaty"
      badge={
        urgentPaymentsCount > 0 && (
          <span className="text-[13px] font-semibold bg-danger-subtle text-danger px-2.5 py-0.5 rounded-full">Pilne: {urgentPaymentsCount}</span>
        )
      }
      linkLabel="Wszystkie"
      linkAriaLabel="Wszystkie opłaty"
      onLinkClick={() => onChangeView("payments")}
      actionLabel="Dodaj opłatę"
      onAction={onOpenPaymentModal}
    >
      {unpaidPayments.length === 0 ? (
        <WidgetEmpty title="Brak rachunków do opłacenia" text="Wszystkie zapisane opłaty są uregulowane." />
      ) : (
        <ul>
          {unpaidPayments.slice(0, VISIBLE_BILLS).map((p) => {
            const due = getDueLabel(p.dueDate);
            return (
              <li key={p.id} className="flex items-center gap-3 py-2 border-t border-border min-h-[64px]">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-text-main truncate" title={p.name}>{p.name}</span>
                    <PaidByTag paidBy={p.paidBy} />
                  </div>
                  <p className="text-sm text-text-muted">
                    {formatDate(p.dueDate)}
                    {due && (
                      <span id={`due-badge-${p.id}`} className={`ml-2 font-semibold ${due.tone === "danger" ? "text-danger" : "text-warning"}`}>
                        {due.text}
                      </span>
                    )}
                  </p>
                </div>
                <span className="font-semibold tabular-nums whitespace-nowrap text-text-main">{formatMoney(p.amount, p.currency || currency)}</span>
                <button
                  type="button"
                  onClick={() => onTogglePaymentStatus(p.id)}
                  aria-label={`Opłać rachunek: ${p.name}`}
                  className="min-h-[48px] px-3.5 rounded-xl border border-border text-[15px] font-semibold text-text-main hover:bg-surface-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                >
                  Opłać
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {hiddenCount > 0 && <p className="text-sm text-text-muted pt-2 border-t border-border">Dalsze opłaty: {hiddenCount}</p>}
    </WidgetCard>
  );
});
