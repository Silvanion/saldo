import React, { useEffect, useRef } from "react";
import { Pencil, Trash2 } from "lucide-react";
import type { Transaction } from "../../types";
import { formatDate, iconByCategory } from "../../utils";
import { formatMoney, transactionAccountLabel, transactionSign } from "../../utils/format";
import { DelayedTooltip } from "../dashboard/DelayedTooltip";
import { DebtBadge, PayerBadge } from "./TransactionBadges";
import type { TransactionRowsProps } from "./transactionRowProps";

interface TransactionTableProps extends TransactionRowsProps {
  /** Czy zaznaczono wszystkie, część czy żaden z wpisów pasujących do filtrów, także spoza widocznej strony. */
  selectionState: "all" | "some" | "none";
  onToggleAll: () => void;
  onDelete: (tx: Transaction) => void;
  onSelectTag: (tag: string) => void;
}

export function TransactionTable({
  profile,
  transactions,
  debtsById,
  selectedIds,
  selectionState,
  onToggleSelected,
  onToggleAll,
  onOpen,
  onDelete,
  onSelectTag,
  onNavigateToDebts
}: TransactionTableProps) {
  const headerCheckboxRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (headerCheckboxRef.current) headerCheckboxRef.current.indeterminate = selectionState === "some";
  }, [selectionState]);

  return (
    <table className="w-full table-fixed border-collapse text-left text-sm" id="tx-table">
      <thead>
        <tr className="border-b border-border text-xs font-semibold text-text-muted">
          <th className="w-11 py-1">
            <label className="flex h-9 w-9 cursor-pointer items-center justify-center">
              <input
                ref={headerCheckboxRef}
                type="checkbox"
                checked={selectionState === "all"}
                onChange={onToggleAll}
                aria-label="Zaznacz wszystkie wpisy na liście"
                className="h-4 w-4 cursor-pointer accent-brand"
              />
            </label>
          </th>
          <th className="px-2 py-2.5">Opis</th>
          <th className="w-28 px-2 py-2.5">Data</th>
          <th className="w-[19%] px-2 py-2.5">Kategoria</th>
          <th className="w-[19%] px-2 py-2.5">Konto</th>
          <th className="w-36 px-2 py-2.5 text-right">Kwota</th>
          <th className="w-24 py-2.5">
            <span className="sr-only">Akcje</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border/70">
        {transactions.map((tx) => {
          const isSelected = selectedIds.has(tx.id);
          return (
            <tr
              key={tx.id}
              onClick={() => onOpen(tx)}
              className={`cursor-pointer transition-colors ${isSelected ? "bg-brand-subtle/60" : "hover:bg-surface-offset"}`}
            >
              <td onClick={(e) => e.stopPropagation()}>
                <label className="flex h-9 w-9 cursor-pointer items-center justify-center">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelected(tx.id)}
                    aria-label={`Zaznacz ${tx.name}`}
                    className="h-4 w-4 cursor-pointer accent-brand"
                  />
                </label>
              </td>
              <td className="px-2 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-semibold text-text-main" title={tx.name}>
                    {tx.name}
                  </span>
                  {profile.kind === "shared" && <PayerBadge tx={tx} />}
                </div>
                {(tx.debtId || (tx.tags && tx.tags.length > 0)) && (
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    {tx.debtId && <DebtBadge debtId={tx.debtId} debtsById={debtsById} onNavigateToDebts={onNavigateToDebts} />}
                    {tx.tags?.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        title={`Pokaż tylko wpisy z tagiem ${tag}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTag(tag.trim().toLowerCase());
                        }}
                        className="cursor-pointer rounded-md border border-border bg-surface-2 px-1.5 py-0.5 text-xs text-text-muted hover:text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring"
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                )}
              </td>
              <td className="whitespace-nowrap px-2 py-3 text-text-muted">{formatDate(tx.isoDate)}</td>
              <td className="truncate px-2 py-3 text-text-muted" title={tx.category}>
                <span aria-hidden="true" className="mr-1.5">{tx.categoryIcon || iconByCategory[tx.category] || "📂"}</span>
                {tx.category}
              </td>
              <td className="truncate px-2 py-3 text-text-muted" title={transactionAccountLabel(tx)}>
                {transactionAccountLabel(tx)}
              </td>
              <td
                className={`whitespace-nowrap px-2 py-3 text-right font-semibold tabular-nums ${
                  tx.type === "income" ? "text-success" : tx.type === "transfer" ? "text-text-muted" : "text-text-main"
                }`}
              >
                {transactionSign(tx.type)}
                {formatMoney(tx.amount, tx.currency || profile.currency)}
              </td>
              <td className="py-1 text-right" onClick={(e) => e.stopPropagation()}>
                <div className="inline-flex items-center">
                  <DelayedTooltip label="Edytuj transakcję">
                    <button
                      type="button"
                      onClick={() => onOpen(tx)}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-text-muted hover:bg-brand-subtle hover:text-brand focus-visible:ring-2 focus-visible:ring-focus-ring"
                      aria-label={`Edytuj transakcję ${tx.name}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  </DelayedTooltip>
                  <DelayedTooltip label="Usuń transakcję">
                    <button
                      type="button"
                      onClick={() => onDelete(tx)}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-text-muted hover:bg-danger-subtle hover:text-danger focus-visible:ring-2 focus-visible:ring-focus-ring"
                      aria-label={`Usuń transakcję ${tx.name}`}
                      id={`btn-delete-tx-${tx.id}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </DelayedTooltip>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
