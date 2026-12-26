import React, { useState } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import type { Profile } from "../../types";
import {
  collectFilterOptions,
  countActiveFilters,
  EMPTY_FILTERS,
  TransactionFilterValues
} from "../../utils/transactionFilters";

interface TransactionFiltersProps {
  profile: Profile;
  filters: TransactionFilterValues;
  onChange: (filters: TransactionFilterValues) => void;
  search: string;
  onSearchChange: (search: string) => void;
  options: ReturnType<typeof collectFilterOptions>;
}

const TYPE_OPTIONS: { value: TransactionFilterValues["type"]; label: string; id?: string }[] = [
  { value: "all", label: "Wszystkie" },
  { value: "expense", label: "Wydatki" },
  { value: "income", label: "Przychody" },
  { value: "transfer", label: "Przelewy", id: "btn-filter-transfer" }
];

const CONTROL_CLASS =
  "min-h-[48px] w-full rounded-xl border border-border bg-surface px-3 text-base text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[40px] md:text-sm";
const LABEL_CLASS = "block text-sm font-medium text-text-muted";

const monthAndYear = new Intl.DateTimeFormat("pl-PL", { month: "long", year: "numeric" });

function monthLabel(month: string): string {
  const date = new Date(`${month}-15T12:00:00`);
  const label = Number.isNaN(date.getTime()) ? month : monthAndYear.format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function TransactionFilters({ profile, filters, onChange, search, onSearchChange, options }: TransactionFiltersProps) {
  const [isOpenOnPhone, setIsOpenOnPhone] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const activeCount = countActiveFilters(filters);
  const moreCount = countActiveFilters({ ...EMPTY_FILTERS, tag: filters.tag, minAmount: filters.minAmount, maxAmount: filters.maxAmount, paidBy: filters.paidBy });
  const set = (patch: Partial<TransactionFilterValues>) => onChange({ ...filters, ...patch });

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <input
            type="search"
            placeholder="Szukaj wpisów"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className={`${CONTROL_CLASS} pl-9 pr-11 placeholder:text-text-muted [&::-webkit-search-cancel-button]:hidden`}
            id="tx-search-input"
            aria-label="Wyszukaj transakcje po nazwie, kategorii, koncie lub tagu"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute right-0 top-0 flex h-full w-11 cursor-pointer items-center justify-center rounded-xl text-text-muted hover:text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring"
              aria-label="Wyczyść wyszukiwanie"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setIsOpenOnPhone((open) => !open)}
          aria-expanded={isOpenOnPhone}
          aria-controls="tx-filters"
          className="flex min-h-[48px] shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-4 text-base font-medium text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring md:hidden"
          id="btn-toggle-filters"
        >
          <SlidersHorizontal className="h-4 w-4" />
          Filtry{activeCount > 0 ? ` (${activeCount})` : ""}
        </button>
      </div>

      <div id="tx-filters" className={`${isOpenOnPhone ? "block" : "hidden"} space-y-3 md:block`}>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 2xl:grid-cols-[auto_repeat(3,minmax(0,1fr))_auto]">
          <div className="space-y-1 md:col-span-3 2xl:col-span-1">
            <span className={LABEL_CLASS} id="tx-type-label">Rodzaj</span>
            <div role="group" aria-labelledby="tx-type-label" className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface-2 p-1 sm:inline-grid sm:grid-cols-4">
              {TYPE_OPTIONS.map(({ value, label, id }) => (
                <button
                  key={value}
                  id={id}
                  type="button"
                  aria-pressed={filters.type === value}
                  onClick={() => set({ type: value })}
                  className={`min-h-[44px] cursor-pointer rounded-lg px-3 text-base font-medium focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[30px] md:text-sm ${
                    filters.type === value ? "bg-surface text-text-main shadow-xs" : "text-text-muted hover:text-text-main"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <label className="space-y-1">
            <span className={LABEL_CLASS}>Miesiąc</span>
            <select id="tx-filter-month" value={filters.month} onChange={(e) => set({ month: e.target.value })} className={CONTROL_CLASS}>
              <option value="all">Wszystkie miesiące</option>
              {options.months.map((month) => (
                <option key={month} value={month}>{monthLabel(month)}</option>
              ))}
              <option value="custom">Własny zakres dat</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className={LABEL_CLASS}>Konto</span>
            <select id="tx-filter-account" value={filters.account} onChange={(e) => set({ account: e.target.value })} className={CONTROL_CLASS}>
              <option value="">Wszystkie konta</option>
              {options.accounts.map((account) => (
                <option key={account} value={account}>{account}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className={LABEL_CLASS}>Kategoria</span>
            <select id="tx-filter-category" value={filters.category} onChange={(e) => set({ category: e.target.value })} className={CONTROL_CLASS}>
              <option value="">Wszystkie kategorie</option>
              {options.categories.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setShowMore((shown) => !shown)}
            aria-expanded={showMore}
            aria-controls="tx-more-filters"
            className="min-h-[48px] cursor-pointer self-end justify-self-start whitespace-nowrap rounded-xl px-3 text-base font-medium text-brand hover:bg-brand-subtle focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[40px] md:text-sm"
          >
            {showMore ? "Mniej filtrów" : `Więcej filtrów${moreCount > 0 ? ` (${moreCount})` : ""}`}
          </button>
        </div>

        {filters.month === "custom" && (
          <div className="grid grid-cols-2 gap-3 md:max-w-md">
            <label className="space-y-1">
              <span className={LABEL_CLASS}>Od</span>
              <input type="date" value={filters.dateFrom} onChange={(e) => set({ dateFrom: e.target.value })} className={`${CONTROL_CLASS} min-w-0`} />
            </label>
            <label className="space-y-1">
              <span className={LABEL_CLASS}>Do</span>
              <input type="date" value={filters.dateTo} onChange={(e) => set({ dateTo: e.target.value })} className={`${CONTROL_CLASS} min-w-0`} />
            </label>
          </div>
        )}

        {showMore && (
          <div id="tx-more-filters" className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <label className="space-y-1">
              <span className={LABEL_CLASS}>Kwota od</span>
              <input inputMode="decimal" value={filters.minAmount} onChange={(e) => set({ minAmount: e.target.value })} className={CONTROL_CLASS} />
            </label>
            <label className="space-y-1">
              <span className={LABEL_CLASS}>Kwota do</span>
              <input inputMode="decimal" value={filters.maxAmount} onChange={(e) => set({ maxAmount: e.target.value })} className={CONTROL_CLASS} />
            </label>
            {options.tags.length > 0 && (
              <label className="space-y-1">
                <span className={LABEL_CLASS}>Tag</span>
                <select value={filters.tag} onChange={(e) => set({ tag: e.target.value })} className={CONTROL_CLASS}>
                  <option value="">Wszystkie tagi</option>
                  {options.tags.map((tag) => (
                    <option key={tag} value={tag}>{tag}</option>
                  ))}
                </select>
              </label>
            )}
            {profile.kind === "shared" && (
              <label className="space-y-1">
                <span className={LABEL_CLASS}>Kto zapłacił</span>
                <select
                  value={filters.paidBy}
                  onChange={(e) => set({ paidBy: e.target.value as TransactionFilterValues["paidBy"] })}
                  className={CONTROL_CLASS}
                >
                  <option value="all">Wszyscy</option>
                  <option value="me">Ja</option>
                  <option value="partner">Partner</option>
                  <option value="joint">Wspólne</option>
                </select>
              </label>
            )}
          </div>
        )}
      </div>

      {(activeCount > 0 || search) && (
        <div className="flex flex-wrap items-center gap-2">
          {filters.tag && (
            <button
              type="button"
              onClick={() => set({ tag: "" })}
              aria-label="Wyczyść filtr tagu"
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1 rounded-full border border-brand/30 bg-brand-subtle px-3 text-sm font-medium text-brand focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[32px]"
            >
              #{filters.tag}
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onChange(EMPTY_FILTERS);
              onSearchChange("");
            }}
            className="min-h-[44px] cursor-pointer rounded-lg px-2 text-sm font-medium text-brand underline focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[32px]"
          >
            Wyczyść filtry
          </button>
        </div>
      )}
    </div>
  );
}
