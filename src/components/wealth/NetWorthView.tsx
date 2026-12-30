import React, { useMemo, useState } from "react";
import { ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import type { OwnedAsset, Profile } from "../../types";
import { calculateNetWorthSummary, listCountedDebts } from "../../services/netWorthCalculations";
import { convertAmountToCurrency } from "../../services/currencyService";
import { listOwnedAssets, OWNED_ASSET_LABELS, type OwnedAssetRow } from "../../services/ownedAssets";
import { formatDate, formatMoney, getLocalDateIso } from "../../utils";
import { NetWorthHistoryCard } from "./NetWorthHistoryCard";
import { OwnedAssetModal, type OwnedAssetDraft } from "./OwnedAssetModal";
import type { AppView } from "../../uiTypes";

export interface NetWorthViewProps {
  profile: Profile;
  onChangeView?: (view: AppView) => void;
  onSaveAsset?: (data: Omit<OwnedAsset, "id">, assetId?: string) => void;
  onDeleteAsset?: (assetId: string) => void;
  onOpenDebt?: (debtId: string) => void;
}

const iconButtonClass =
  "flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-xl text-text-muted hover:bg-surface-2 hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";
const textButtonClass =
  "min-h-12 cursor-pointer rounded-xl px-3 text-base font-medium text-brand hover:bg-brand-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";

const LinkRow: React.FC<{ label: string; value: string; note?: string; onClick?: () => void }> = ({ label, value, note, onClick }) => {
  const content = (
    <>
      <span className="min-w-0 flex-1 text-left">
        <span className="block text-base text-text-main">{label}</span>
        {note && <span className="block text-sm text-text-muted">{note}</span>}
      </span>
      <span className="whitespace-nowrap text-base font-semibold tabular-nums text-text-main">{value}</span>
      {onClick && <ChevronRight className="h-4 w-4 shrink-0 text-text-faint" aria-hidden="true" />}
    </>
  );
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-lg py-2 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
    >
      {content}
    </button>
  ) : (
    <div className="flex min-h-14 items-center gap-3 py-2">{content}</div>
  );
};

export function NetWorthView({ profile, onChangeView, onSaveAsset, onDeleteAsset, onOpenDebt }: NetWorthViewProps) {
  const [draft, setDraft] = useState<OwnedAssetDraft | null>(null);
  const summary = useMemo(() => calculateNetWorthSummary(profile), [profile]);
  const ownedAssets = useMemo(() => listOwnedAssets(profile), [profile]);
  const { assets, liabilities, momChange } = summary;
  const currency = profile.currency || "PLN";
  const money = (value: number) => formatMoney(value, currency);
  const countedDebts = useMemo(() => listCountedDebts(profile), [profile]);
  const isEmpty = assets.totalAssets === 0 && liabilities.totalLiabilities === 0;
  const goTo = (view: AppView) => (onChangeView ? () => onChangeView(view) : undefined);

  const openNewAsset = () => setDraft({});

  return (
    <div className="w-full max-w-5xl space-y-5" id="net-worth-view">
      <div>
        <h2 id="net-worth-title" className="text-base font-medium text-text-muted">Majątek netto</h2>
        <p className={`text-4xl font-semibold tabular-nums ${summary.netWorth < 0 ? "text-danger" : "text-text-main"}`} data-testid="net-worth-total">
          {money(summary.netWorth)}
        </p>
        {momChange.absolute !== 0 && (
          <p className={`text-base font-medium tabular-nums ${momChange.absolute > 0 ? "text-success" : "text-danger"}`}>
            {momChange.absolute > 0 ? "+" : ""}{money(momChange.absolute)} od zeszłego miesiąca
          </p>
        )}
        <p className="mt-1 text-base text-text-muted">
          Wszystko, co masz, minus wszystko, co masz do spłaty.
        </p>
      </div>

      {isEmpty ? (
        <div className="space-y-3 rounded-2xl border border-dashed border-border bg-surface p-6" id="net-worth-empty-state">
          <h3 className="text-lg font-semibold text-text-main">Nie ma jeszcze czego wyliczyć</h3>
          <p className="text-base text-text-muted">
            Podaj stan kont, dopisz mieszkanie lub samochód i kredyty. Kolejność nie ma znaczenia.
          </p>
          <div className="flex flex-wrap gap-2">
            {onSaveAsset && <button type="button" className={textButtonClass} onClick={openNewAsset}>Dodaj mieszkanie lub samochód</button>}
            {onChangeView && (
              <>
                <button type="button" className={textButtonClass} onClick={() => onChangeView("settings")}>Podaj stan kont</button>
                <button type="button" className={textButtonClass} onClick={() => onChangeView("debts")}>Dodaj kredyt</button>
              </>
            )}
          </div>
        </div>
      ) : (
        <>
          <NetWorthHistoryCard profile={profile} />

          <div className="grid items-start gap-5 md:grid-cols-2">
            <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5" id="net-worth-assets">
              <h3 className="flex items-baseline justify-between gap-3 text-lg font-semibold text-text-main">
                <span>Co masz</span>
                <span className="tabular-nums">{money(assets.totalAssets)}</span>
              </h3>
              <div className="mt-2 divide-y divide-border">
                <LinkRow label="Pieniądze na kontach" note={assets.savings > 0 ? "Bez odłożonych na cele" : undefined} value={money(assets.liquidCash)} onClick={goTo("settings")} />
                <LinkRow label="Odłożone na cele" value={money(assets.savings)} onClick={goTo("goals")} />
                <LinkRow label="Inwestycje" value={money(assets.investments)} onClick={goTo("goals")} />
                {ownedAssets.map((row) => (
                  <OwnedAssetLine
                    key={row.id}
                    row={row}
                    value={money(convertAmountToCurrency(row.value, row.currency, currency))}
                    onEdit={onSaveAsset && (() => setDraft(row.asset || draftFromDebt(row)))}
                    onDelete={row.asset && onDeleteAsset ? () => onDeleteAsset(row.id) : undefined}
                  />
                ))}
              </div>
              {onSaveAsset && (
                <button
                  type="button"
                  id="btn-add-owned-asset"
                  onClick={openNewAsset}
                  className="mt-3 flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border px-4 text-base font-medium text-brand hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                  Dodaj rzecz do majątku
                </button>
              )}
            </section>

            <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5" id="net-worth-liabilities">
              <h3 className="flex items-baseline justify-between gap-3 text-lg font-semibold text-text-main">
                <span>Co masz do spłaty</span>
                <span className="tabular-nums">{money(liabilities.totalLiabilities)}</span>
              </h3>
              <div className="mt-2 divide-y divide-border">
                {countedDebts.map(({ debt, amount }) => (
                  <LinkRow
                    key={debt.id}
                    label={debt.name}
                    note={amount === 0 && Number(debt.balance) > 0 ? "Liczy się już w saldzie konta" : debt.institution}
                    value={money(amount)}
                    onClick={onOpenDebt && (() => onOpenDebt(debt.id))}
                  />
                ))}
                {countedDebts.length === 0 && <LinkRow label="Kredyty i pożyczki" value={money(0)} onClick={goTo("debts")} />}
                <LinkRow label="Nieopłacone rachunki" value={money(liabilities.unpaidBills)} onClick={goTo("payments")} />
              </div>
              {summary.debtToAssetsRatio > 0 && (
                <p className="mt-3 text-sm text-text-muted">
                  Zobowiązania to {summary.debtToAssetsRatio.toLocaleString("pl-PL", { maximumFractionDigits: 0 })}% wartości tego, co masz.
                </p>
              )}
            </section>
          </div>
        </>
      )}

      {draft && onSaveAsset && (
        <OwnedAssetModal
          initialData={draft}
          profileCurrency={currency}
          debts={countedDebts.map(({ debt }) => debt).filter((debt) => debt.type !== "credit_card" && debt.type !== "revolving")}
          suggestedDebtId={ownedAssets.find((row) => !row.asset)?.debt?.id}
          onClose={() => setDraft(null)}
          onSave={onSaveAsset}
        />
      )}
    </div>
  );
}

/** Wpis na liście majątku utworzony z wartości podanej przy kredycie. */
function draftFromDebt(row: OwnedAssetRow): OwnedAssetDraft {
  return { type: "property", value: row.value, currency: row.currency, debtId: row.debt?.id, valueDate: getLocalDateIso() };
}

const OwnedAssetLine: React.FC<{ row: OwnedAssetRow; value: string; onEdit?: () => void; onDelete?: () => void }> = ({
  row,
  value,
  onEdit,
  onDelete
}) => (
  <div className="py-2">
    <div className="flex min-h-12 items-center gap-1">
      <span className="min-w-0 flex-1">
        <span className="block break-words text-base text-text-main">{row.name}</span>
        <span className="block text-sm text-text-muted">
          {row.asset
            ? `${OWNED_ASSET_LABELS[row.type]}, wartość z ${formatDate(row.valueDate || "")}`
            : row.debt?.name}
        </span>
      </span>
      <span className="whitespace-nowrap pl-2 text-base font-semibold tabular-nums text-text-main">{value}</span>
      {onEdit && (
        <button type="button" onClick={onEdit} className={iconButtonClass} aria-label={row.asset ? `Edytuj: ${row.name}` : `Dodaj do listy: ${row.debt?.name}`}>
          {row.asset ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
        </button>
      )}
      {onDelete && (
        <button type="button" onClick={onDelete} className={iconButtonClass} aria-label={`Usuń: ${row.name}`}>
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </div>
    {!row.asset && onEdit && (
      <p className="text-sm text-text-muted">Dodaj ją do listy, a zostanie w majątku także po spłacie kredytu.</p>
    )}
  </div>
);
