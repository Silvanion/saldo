import React, { useRef, useState } from "react";
import { X } from "lucide-react";
import type { DebtItem, OwnedAsset, OwnedAssetType, SupportedCurrency } from "../../types";
import { OWNED_ASSET_LABELS } from "../../services/ownedAssets";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import { useScrollLock } from "../../hooks/useScrollLock";
import { getLocalDateIso, parseAmountInput } from "../../utils";

const fieldClass =
  "w-full min-h-12 rounded-xl border border-border bg-surface px-3 text-base text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";
const labelClass = "mb-1 block text-sm font-medium text-text-muted";
const CURRENCIES: SupportedCurrency[] = ["PLN", "EUR", "USD", "GBP", "CHF"];

export type OwnedAssetDraft = Partial<OwnedAsset>;

interface OwnedAssetModalProps {
  /** Dane z „id” oznaczają edycję istniejącego wpisu. */
  initialData: OwnedAssetDraft;
  profileCurrency: SupportedCurrency;
  /** Kredyty, które można powiązać z rzeczą. */
  debts: DebtItem[];
  /** Kredyt z wpisaną wartością nieruchomości, której nie ma jeszcze na liście. */
  suggestedDebtId?: string;
  onClose: () => void;
  onSave: (data: Omit<OwnedAsset, "id">, assetId?: string) => void;
}

export function OwnedAssetModal({ initialData, profileCurrency, debts, suggestedDebtId = "", onClose, onSave }: OwnedAssetModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useScrollLock(true);
  useFocusTrap(modalRef, true, onClose);

  const today = getLocalDateIso();
  const [name, setName] = useState(initialData.name || "");
  const [type, setType] = useState<OwnedAssetType>(initialData.type || "property");
  const [value, setValue] = useState(initialData.value ? String(initialData.value) : "");
  const [currency, setCurrency] = useState<SupportedCurrency>(initialData.currency || profileCurrency);
  const [valueDate, setValueDate] = useState(initialData.valueDate || today);
  const [debtId, setDebtId] = useState(initialData.debtId ?? (initialData.id ? "" : suggestedDebtId));

  const numericValue = parseAmountInput(value);
  const linkedDebt = debts.find((debt) => debt.id === debtId);

  // Nowa nieruchomość to zwykle ta z kredytu: bez powiązania liczyłaby się dwa razy.
  const changeType = (next: OwnedAssetType) => {
    setType(next);
    if (!initialData.id) setDebtId(next === "property" ? suggestedDebtId : "");
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || numericValue === null || numericValue <= 0) return;
    onSave(
      { name: name.trim(), type, value: numericValue, currency, valueDate, ...(debtId ? { debtId } : {}) },
      initialData.id
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" id="owned-asset-modal">
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="owned-asset-title"
        className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border bg-bg-base"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border p-5">
          <h2 id="owned-asset-title" className="text-xl font-semibold text-text-main">
            {initialData.id ? "Edytuj wartość" : "Dodaj do majątku"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij"
            className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-xl text-text-muted hover:bg-surface-offset focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form id="owned-asset-form" onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5">
          <div>
            <label className={labelClass} htmlFor="input-asset-type">Rodzaj</label>
            <select id="input-asset-type" className={fieldClass} value={type} onChange={(e) => changeType(e.target.value as OwnedAssetType)}>
              {Object.entries(OWNED_ASSET_LABELS).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="input-asset-name">Nazwa</label>
            <input
              id="input-asset-name"
              required
              maxLength={120}
              placeholder="np. Mieszkanie, Skoda Fabia"
              className={fieldClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <div className="min-w-0">
              <label className={labelClass} htmlFor="input-asset-value">Wartość</label>
              <input
                id="input-asset-value"
                required
                inputMode="decimal"
                aria-describedby="asset-value-hint"
                aria-invalid={value !== "" && (numericValue === null || numericValue <= 0)}
                className={`${fieldClass} tabular-nums`}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="input-asset-currency">Waluta</label>
              <select id="input-asset-currency" className={fieldClass} value={currency} onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}>
                {CURRENCIES.map((code) => <option key={code}>{code}</option>)}
              </select>
            </div>
          </div>
          <p id="asset-value-hint" className="text-sm text-text-muted">
            Wpisz kwotę, za którą realnie da się to dziś sprzedać. Saldo nie pobiera wycen.
          </p>
          <div>
            <label className={labelClass} htmlFor="input-asset-date">Wartość z dnia</label>
            <input
              id="input-asset-date"
              type="date"
              required
              max={today}
              className={fieldClass}
              value={valueDate}
              onChange={(e) => setValueDate(e.target.value)}
            />
          </div>
          {debts.length > 0 && (
            <div>
              <label className={labelClass} htmlFor="input-asset-debt">Kredyt na tę rzecz</label>
              <select id="input-asset-debt" className={fieldClass} value={debtId} onChange={(e) => setDebtId(e.target.value)}>
                <option value="">Bez kredytu</option>
                {debts.map((debt) => <option key={debt.id} value={debt.id}>{debt.name}</option>)}
              </select>
              {Number(linkedDebt?.propertyValue) > 0 && (
                <p className="mt-1 text-sm text-text-muted">
                  Ta wartość zastąpi w majątku kwotę nieruchomości wpisaną przy kredycie.
                </p>
              )}
            </div>
          )}
        </form>

        <div className="border-t border-border p-5">
          <button
            type="submit"
            form="owned-asset-form"
            id="btn-asset-submit"
            className="min-h-12 w-full cursor-pointer rounded-xl bg-brand px-4 text-base font-semibold text-text-inverse hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            {initialData.id ? "Zapisz zmiany" : "Dodaj"}
          </button>
        </div>
      </div>
    </div>
  );
}
