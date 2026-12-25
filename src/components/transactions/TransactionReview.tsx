import React, { useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import type { Transaction } from "../../types";
import type { OwnTransferPair, UncategorizedGroup } from "../../services/transactionReview";
import { formatDate } from "../../utils";
import { categoriesForType, FALLBACK_CATEGORY } from "../../utils/categories";
import { countEntries, formatMoney, transactionSign } from "../../utils/format";

interface TransactionReviewProps {
  pairs: OwnTransferPair[];
  groups: UncategorizedGroup[];
  onMergePair: (pair: OwnTransferPair) => void;
  onRejectPair: (pair: OwnTransferPair) => void;
  onSetCategory: (transactions: Transaction[], category: string) => void;
  onOpen: (tx: Transaction) => void;
}

const PAGE_SIZE = 20;
const BUTTON_CLASS =
  "min-h-[48px] cursor-pointer rounded-xl px-4 text-base font-semibold focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[40px] md:text-sm";

function PairSide({ label, tx, onOpen }: { label: string; tx: Transaction; onOpen: (tx: Transaction) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(tx)}
      className="min-w-0 flex-1 cursor-pointer rounded-lg bg-surface-2 p-3 text-left hover:bg-surface-offset focus-visible:ring-2 focus-visible:ring-focus-ring"
    >
      <span className="block text-sm text-text-muted">{label}</span>
      <span className="block truncate text-base font-semibold text-text-main">{tx.account}</span>
      <span className="block truncate text-sm text-text-muted">
        {formatDate(tx.isoDate)} · {tx.name}
      </span>
    </button>
  );
}

export function TransactionReview({ pairs, groups, onMergePair, onRejectPair, onSetCategory, onOpen }: TransactionReviewProps) {
  const [visiblePairs, setVisiblePairs] = useState(PAGE_SIZE);
  const [visibleGroups, setVisibleGroups] = useState(PAGE_SIZE);

  if (pairs.length === 0 && groups.length === 0) {
    return (
      <div className="flex flex-col items-center py-14 text-center" id="tx-review-empty">
        <CheckCircle2 className="mb-3 h-8 w-8 text-success" />
        <p className="text-base font-semibold text-text-main">Wszystko sprawdzone</p>
        <p className="mt-1 text-sm text-text-muted">Kolejne wpisy mogą się tu pojawić po imporcie wyciągu.</p>
      </div>
    );
  }

  const showMore = (shown: number, total: number, onClick: () => void) =>
    total > shown && (
      <button type="button" onClick={onClick} className={`${BUTTON_CLASS} w-full text-brand hover:bg-brand-subtle`}>
        Pokaż więcej ({total - shown} pozostało)
      </button>
    );

  return (
    <div className="space-y-8" id="tx-review">
      {pairs.length > 0 && (
        <section aria-labelledby="review-pairs-title" className="space-y-3">
          <div>
            <h3 id="review-pairs-title" className="text-lg font-semibold text-text-main">
              Możliwe przelewy między Twoimi kontami ({pairs.length})
            </h3>
            <p className="mt-1 max-w-prose text-sm text-text-muted">
              Ta sama kwota wyszła z jednego konta i wpłynęła na drugie. Połączone wpisy przestaną zawyżać wydatki i przychody,
              a salda kont się nie zmienią.
            </p>
          </div>
          <ul className="space-y-3">
            {pairs.slice(0, visiblePairs).map((pair) => (
              <li key={pair.expense.id} className="space-y-3 rounded-xl border border-border p-4">
                <p className="text-xl font-semibold tabular-nums text-text-main">
                  {formatMoney(pair.expense.amount, pair.expense.currency)}
                </p>
                <div className="flex flex-col items-stretch gap-2 md:flex-row md:items-center">
                  <PairSide label="Wyszło z konta" tx={pair.expense} onOpen={onOpen} />
                  <ArrowRight aria-hidden="true" className="h-5 w-5 shrink-0 rotate-90 self-center text-text-muted md:rotate-0" />
                  <PairSide label="Wpłynęło na konto" tx={pair.income} onOpen={onOpen} />
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button type="button" onClick={() => onMergePair(pair)} className={`${BUTTON_CLASS} bg-brand text-text-inverse hover:bg-brand-hover`}>
                    Połącz w przelew
                  </button>
                  <button type="button" onClick={() => onRejectPair(pair)} className={`${BUTTON_CLASS} border border-border text-text-main hover:bg-surface-2`}>
                    To nie przelew
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {showMore(visiblePairs, pairs.length, () => setVisiblePairs((count) => count + PAGE_SIZE))}
        </section>
      )}

      {groups.length > 0 && (
        <section aria-labelledby="review-categories-title" className="space-y-3">
          <div>
            <h3 id="review-categories-title" className="text-lg font-semibold text-text-main">
              Bez rozpoznanej kategorii ({groups.length})
            </h3>
            <p className="mt-1 max-w-prose text-sm text-text-muted">
              Wybrana kategoria obejmie wszystkie wpisy z grupy.
            </p>
          </div>
          <ul className="divide-y divide-border/70 border-y border-border/70">
            {groups.slice(0, visibleGroups).map((group) => {
              const [first] = group.transactions;
              const isSingle = group.transactions.length === 1;
              return (
                <li key={group.key} className="flex flex-col gap-3 py-3 md:flex-row md:items-center">
                  <button
                    type="button"
                    onClick={() => onOpen(first)}
                    className="min-w-0 flex-1 cursor-pointer rounded-lg py-1 text-left focus-visible:ring-2 focus-visible:ring-focus-ring"
                  >
                    <span className="block truncate text-base font-semibold text-text-main" title={group.name}>{group.name}</span>
                    <span className="block truncate text-sm text-text-muted">
                      {isSingle
                        ? `${formatDate(first.isoDate)} · ${first.account} · ${transactionSign(first.type)}${formatMoney(first.amount, first.currency)}`
                        : `${countEntries(group.transactions.length)} · ${group.type === "income" ? "przychody" : "wydatki"}`}
                    </span>
                  </button>
                  <div className="flex gap-2">
                    <select
                      aria-label={`Kategoria dla ${group.name}`}
                      value=""
                      onChange={(e) => onSetCategory(group.transactions, e.target.value)}
                      className="min-h-[48px] min-w-0 flex-1 cursor-pointer rounded-xl border border-border bg-surface px-3 text-base text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[40px] md:w-56 md:text-sm"
                    >
                      <option value="">Wybierz kategorię</option>
                      {categoriesForType(first.type === "income" ? "income" : "expense")
                        .filter((category) => category !== FALLBACK_CATEGORY)
                        .map((category) => (
                          <option key={category} value={category}>{category}</option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => onSetCategory(group.transactions, FALLBACK_CATEGORY)}
                      aria-label={`Zostaw „${FALLBACK_CATEGORY}” dla ${group.name}`}
                      className={`${BUTTON_CLASS} shrink-0 border border-border text-text-main hover:bg-surface-2`}
                    >
                      Zostaw „{FALLBACK_CATEGORY}”
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {showMore(visibleGroups, groups.length, () => setVisibleGroups((count) => count + PAGE_SIZE))}
        </section>
      )}
    </div>
  );
}
