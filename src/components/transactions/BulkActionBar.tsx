import React, { useState } from "react";
import { Tag, Trash2, X } from "lucide-react";
import type { Transaction } from "../../types";
import { categoriesForType } from "../../utils/categories";
import { countEntries } from "../../utils/format";

interface BulkActionBarProps {
  selected: Transaction[];
  accountNames: string[];
  onSetCategory: (category: string) => void;
  onSetAccount: (account: string) => void;
  onAddTag: (tag: string) => void;
  onDelete: () => void;
  onClear: () => void;
}

const SELECT_CLASS =
  "min-h-[48px] w-full min-w-0 cursor-pointer rounded-lg border border-border bg-surface px-2 text-base text-text-main disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[36px] md:w-auto md:text-sm";
const BUTTON_CLASS =
  "inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-base font-medium focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[36px] md:text-sm";

/** Działania na zaznaczonych wpisach. Przelewy własne mają stałą kategorię i dwa konta, więc te zmiany je omijają. */
export function BulkActionBar({ selected, accountNames, onSetCategory, onSetAccount, onAddTag, onDelete, onClear }: BulkActionBarProps) {
  const [tag, setTag] = useState("");
  const [isAddingTag, setIsAddingTag] = useState(false);

  const types = new Set(selected.flatMap((tx) => (tx.type === "transfer" ? [] : [tx.type])));
  const [onlyType] = types;
  const categories = types.size === 1 ? categoriesForType(onlyType) : [];
  const skippedTransfers = types.size > 0 ? selected.filter((tx) => tx.type === "transfer").length : 0;

  const submitTag = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = tag.trim().toLowerCase();
    if (!clean) return;
    onAddTag(clean);
    setTag("");
    setIsAddingTag(false);
  };

  return (
    <div
      role="region"
      aria-label="Działania na zaznaczonych wpisach"
      id="tx-bulk-bar"
      className="sticky top-0 z-20 space-y-2 rounded-xl border border-brand/30 bg-surface p-3 shadow-md"
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-base font-semibold text-text-main md:text-sm" aria-live="polite">
          Zaznaczono {countEntries(selected.length)}
        </p>
        <button type="button" onClick={onClear} className={`${BUTTON_CLASS} text-text-muted hover:bg-surface-2 md:order-last`}>
          <X className="h-4 w-4" />
          Zakończ
        </button>
        <div className="grid w-full grid-cols-2 gap-2 md:flex md:w-auto">
          <select
            aria-label="Zmień kategorię zaznaczonych"
            value=""
            disabled={categories.length === 0}
            onChange={(e) => onSetCategory(e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">Zmień kategorię</option>
            {categories.map((category) => (
              <option key={category} value={category}>{category}</option>
            ))}
          </select>
          <select
            aria-label="Zmień konto zaznaczonych"
            value=""
            disabled={types.size === 0 || accountNames.length === 0}
            onChange={(e) => onSetAccount(e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">Zmień konto</option>
            {accountNames.map((account) => (
              <option key={account} value={account}>{account}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setIsAddingTag((open) => !open)}
            aria-expanded={isAddingTag}
            className={`${BUTTON_CLASS} border border-border text-text-main hover:bg-surface-2`}
          >
            <Tag className="h-4 w-4" />
            Dodaj tag
          </button>
          <button
            type="button"
            onClick={onDelete}
            className={`${BUTTON_CLASS} border border-danger/30 text-danger hover:bg-danger-subtle`}
            id="btn-bulk-delete"
          >
            <Trash2 className="h-4 w-4" />
            Usuń
          </button>
        </div>
      </div>

      {isAddingTag && (
        <form onSubmit={submitTag} className="flex gap-2 md:justify-end">
          <input
            autoFocus
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            placeholder="np. wakacje"
            aria-label="Tag dla zaznaczonych wpisów"
            className="min-h-[48px] min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-base text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[36px] md:max-w-xs md:text-sm"
          />
          <button type="submit" disabled={!tag.trim()} className={`${BUTTON_CLASS} bg-brand text-text-inverse disabled:opacity-50`}>
            Dodaj
          </button>
        </form>
      )}

      {types.size > 1 && (
        <p className="text-sm text-text-muted">Kategorię można zmienić, gdy zaznaczysz same wydatki albo same przychody.</p>
      )}
      {skippedTransfers > 0 && (
        <p className="text-sm text-text-muted">Zmiana kategorii i konta pominie przelewy własne ({skippedTransfers}).</p>
      )}
    </div>
  );
}
