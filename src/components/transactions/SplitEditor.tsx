import React from "react";
import { Plus, X } from "lucide-react";
import { formatMoney, parseAmountInput } from "../../utils/format";
import { splitRemainder, type SplitPart } from "../../services/transactionSplit";
import type { SupportedCurrency } from "../../types";

/** Część w trakcie wpisywania; kwota jest jeszcze tekstem. */
export interface SplitDraft {
  category: string;
  amount: string;
}

/** Części gotowe do zapisu albo null, gdy kwoty są puste, błędne lub nic nie zostaje dla głównej kategorii. */
export function toSplitParts(drafts: SplitDraft[], total: number): SplitPart[] | null {
  const parts = drafts.map((draft) => ({ category: draft.category, amount: parseAmountInput(draft.amount) ?? 0 }));
  return parts.every((part) => part.amount >= 0.01) && splitRemainder(total, parts) > 0 ? parts : null;
}

interface SplitEditorProps {
  drafts: SplitDraft[];
  onChange: (drafts: SplitDraft[]) => void;
  total: number;
  currency: SupportedCurrency;
  mainCategory: string;
  categories: string[];
}

const FIELD_CLASS =
  "min-h-[48px] min-w-0 rounded-xl border border-border bg-surface px-3 text-base text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[42px] md:text-sm";

export function SplitEditor({ drafts, onChange, total, currency, mainCategory, categories }: SplitEditorProps) {
  const update = (index: number, patch: Partial<SplitDraft>) =>
    onChange(drafts.map((draft, i) => (i === index ? { ...draft, ...patch } : draft)));
  const addPart = () => {
    const used = new Set([mainCategory, ...drafts.map((draft) => draft.category)]);
    onChange([...drafts, { category: categories.find((category) => !used.has(category)) || categories[0], amount: "" }]);
  };

  const addButton = (label: string) => (
    <button
      type="button"
      id="btn-tx-split"
      onClick={addPart}
      className="inline-flex min-h-[48px] cursor-pointer items-center gap-1.5 rounded-xl text-sm font-medium text-brand hover:underline focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[36px]"
    >
      <Plus className="h-4 w-4" />
      {label}
    </button>
  );
  if (drafts.length === 0) return addButton("Podziel na kilka kategorii");

  const left = splitRemainder(
    total,
    drafts.map((draft) => ({ category: draft.category, amount: parseAmountInput(draft.amount) ?? 0 }))
  );

  return (
    <fieldset className="min-w-0 space-y-2 rounded-xl border border-border p-3" id="tx-split">
      <legend className="px-1 text-sm font-medium text-text-main">Podział kwoty</legend>
      <p className={`text-sm ${left > 0 ? "text-text-muted" : "text-danger"}`} aria-live="polite">
        {left > 0 ? (
          <>
            {mainCategory}: <strong className="tabular-nums text-text-main">{formatMoney(left, currency)}</strong> (reszta)
          </>
        ) : (
          `Części muszą być mniejsze niż cała kwota. Nic nie zostaje na „${mainCategory}”.`
        )}
      </p>
      {drafts.map((draft, index) => (
        <div key={index} className="flex gap-2">
          <select
            aria-label={`Kategoria części ${index + 1}`}
            value={draft.category}
            onChange={(e) => update(index, { category: e.target.value })}
            className={`${FIELD_CLASS} w-0 flex-1`}
          >
            {categories.map((category) => (
              <option key={category} value={category}>{category}</option>
            ))}
          </select>
          <input
            aria-label={`Kwota części ${index + 1}`}
            inputMode="decimal"
            placeholder="0,00"
            value={draft.amount}
            onChange={(e) => update(index, { amount: e.target.value })}
            className={`${FIELD_CLASS} w-24 text-right tabular-nums`}
          />
          <button
            type="button"
            onClick={() => onChange(drafts.filter((_, i) => i !== index))}
            aria-label={`Usuń część ${index + 1}`}
            className="flex w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-text-muted hover:bg-surface-2 hover:text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
      {addButton("Dodaj kolejną część")}
    </fieldset>
  );
}
