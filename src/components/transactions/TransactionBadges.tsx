import React from "react";
import { Link2 } from "lucide-react";
import type { DebtItem, Transaction } from "../../types";

const PAYER_LABELS = { me: "Ja", partner: "Partner", joint: "Wspólne" } as const;

/** Kto zapłacił, w profilu wspólnym. */
export function PayerBadge({ tx }: { tx: Transaction }) {
  if (!tx.paidBy) return null;
  return (
    <span className="shrink-0 rounded-md border border-border bg-surface-2 px-1.5 py-0.5 text-xs font-medium text-text-muted">
      {PAYER_LABELS[tx.paidBy]}
      {tx.splitMode === "equal" ? " (50-50)" : ""}
    </span>
  );
}

interface DebtBadgeProps {
  debtId: string;
  debtsById: Map<string, DebtItem>;
  onNavigateToDebts?: (debtId?: string) => void;
}

/** Kredyt lub dług, który spłaca ten wydatek. */
export function DebtBadge({ debtId, debtsById, onNavigateToDebts }: DebtBadgeProps) {
  const debt = debtsById.get(debtId);
  const className = "inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium";
  if (!debt) {
    return (
      <span className={`${className} border-border bg-surface-2 text-text-muted`}>
        <Link2 className="h-3 w-3 shrink-0" />
        <span>Powiązany dług nie jest już dostępny.</span>
      </span>
    );
  }

  const content = (
    <>
      <Link2 className="h-3 w-3 shrink-0" />
      <span className="truncate">Powiązany kredyt lub dług: {debt.name}</span>
    </>
  );
  const linkedClassName = `${className} border-brand/20 bg-brand-subtle text-brand`;
  if (!onNavigateToDebts) return <span className={linkedClassName}>{content}</span>;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onNavigateToDebts(debt.id);
      }}
      className={`${linkedClassName} cursor-pointer hover:border-brand/40 focus-visible:ring-2 focus-visible:ring-focus-ring`}
      aria-label={`Zobacz szczegóły długu ${debt.name}`}
    >
      {content}
    </button>
  );
}
