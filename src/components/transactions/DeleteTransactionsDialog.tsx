import React, { useRef } from "react";
import type { Transaction } from "../../types";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import { useScrollLock } from "../../hooks/useScrollLock";
import { formatDate } from "../../utils";
import { countEntries, formatMoney, transactionAccountLabel, transactionSign } from "../../utils/format";

interface DeleteTransactionsDialogProps {
  transactions: Transaction[];
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteTransactionsDialog({ transactions, onCancel, onConfirm }: DeleteTransactionsDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useScrollLock(true);
  useFocusTrap(dialogRef, true, onCancel);

  const [first] = transactions;
  const isSingle = transactions.length === 1;
  const paysDebt = transactions.some((tx) => tx.debtId && tx.type === "expense");

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
      <div onClick={onCancel} className="absolute inset-0 bg-black/60" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-tx-title"
        className="relative z-10 w-full max-w-md space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xl"
      >
        <h3 id="delete-tx-title" className="text-lg font-semibold text-text-main">
          {isSingle ? "Usunąć ten wpis?" : `Usunąć ${countEntries(transactions.length)}?`}
        </h3>
        {isSingle && (
          <div className="rounded-xl bg-surface-2 p-4">
            <div className="flex justify-between gap-3 text-base font-semibold text-text-main">
              <span className="min-w-0 break-words">{first.name}</span>
              <span className="shrink-0 tabular-nums">
                {transactionSign(first.type)}
                {formatMoney(first.amount, first.currency)}
              </span>
            </div>
            <p className="mt-1 text-sm text-text-muted">
              {formatDate(first.isoDate)} · {first.category} · {transactionAccountLabel(first)}
            </p>
          </div>
        )}
        <p className="text-sm text-text-muted">
          Salda kont przeliczą się od razu{paysDebt ? ", a saldo powiązanego długu wzrośnie" : ""}. Tuż po usunięciu możesz to cofnąć.
        </p>
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[48px] cursor-pointer rounded-xl border border-border px-4 text-base font-semibold text-text-main hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[40px] md:text-sm"
          >
            Anuluj
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-[48px] cursor-pointer rounded-xl bg-danger px-4 text-base font-semibold text-text-inverse hover:bg-danger/90 focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[40px] md:text-sm"
          >
            Usuń
          </button>
        </div>
      </div>
    </div>
  );
}
