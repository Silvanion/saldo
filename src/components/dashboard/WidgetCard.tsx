import React from "react";
import { Plus } from "lucide-react";

interface WidgetCardProps {
  id: string;
  title: string;
  badge?: React.ReactNode;
  /** Przejście do pełnego widoku, np. „Wszystkie”. */
  linkLabel: string;
  linkAriaLabel: string;
  linkId?: string;
  onLinkClick?: () => void;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
}

/** Wspólna rama list na Starcie: tytuł, przejście do całości, treść i jedno działanie. */
export function WidgetCard({ id, title, badge, linkLabel, linkAriaLabel, linkId, onLinkClick, actionLabel, onAction, children }: WidgetCardProps) {
  return (
    <section className="bg-surface border border-border rounded-2xl p-4 sm:p-5 flex flex-col h-full min-w-0" id={id} aria-label={title}>
      <div className="flex items-center justify-between gap-3 min-h-[44px] mb-1">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <h3 className="text-lg font-semibold text-text-main">{title}</h3>
          {badge}
        </div>
        {onLinkClick && (
          <button type="button" id={linkId} onClick={onLinkClick} aria-label={linkAriaLabel} className={linkClass}>
            {linkLabel}
          </button>
        )}
      </div>
      <div className="flex-1">{children}</div>
      {onAction && (
        <button type="button" onClick={onAction} className={`${linkClass} self-start mt-1 inline-flex items-center gap-1.5`}>
          <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
          {actionLabel}
        </button>
      )}
    </section>
  );
}

const linkClass =
  "min-h-[48px] px-2 -mx-2 shrink-0 rounded-lg text-[15px] font-semibold text-brand hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";

export function WidgetEmpty({ title, text }: { title: string; text: string }) {
  return (
    <div className="border-t border-border py-6">
      <p className="font-medium text-text-main">{title}</p>
      <p className="text-sm text-text-muted mt-0.5">{text}</p>
    </div>
  );
}

const PAID_BY_LABELS = { me: "Ja", partner: "Partner", joint: "Wspólne" } as const;

export function PaidByTag({ paidBy }: { paidBy?: keyof typeof PAID_BY_LABELS }) {
  if (!paidBy) return null;
  return <span className="text-xs font-medium px-1.5 py-0.5 rounded bg-surface-2 text-text-muted shrink-0">{PAID_BY_LABELS[paidBy]}</span>;
}
