import React, { useState, useEffect, useMemo, Suspense, lazy, memo } from "react";
import { Download, MoreHorizontal, ReceiptText, Settings, Sparkles, Tag, UploadCloud } from "lucide-react";
import { DebtItem, Profile, Transaction } from "../types";
import { getLocalDateIso } from "../utils";
import { iconByCategory } from "../utils/categories";
import { countEntries, formatMoney } from "../utils/format";
import {
  collectFilterOptions,
  EMPTY_FILTERS,
  filterTransactions,
  sumTransactions,
  TransactionFilterValues
} from "../utils/transactionFilters";
import { ReplaceTransactions, replaceWithUndo } from "../utils/transactionUndo";
import { convertLegacyRulesToSmartRules } from "../services/smartRules";
import { findOwnTransferPairs, groupUncategorized, mergeOwnTransfer, OwnTransferPair } from "../services/transactionReview";
import type { ShowToast } from "../hooks/useToast";
import { ErrorBoundary } from "./ErrorBoundary";
import { ModalFallback } from "./ModalFallback";
import { SmartRulesPreviewModal } from "./modals/SmartRulesPreviewModal";
import { TransactionsTagsAnalysis } from "./TransactionsTagsAnalysis";
import { BulkActionBar } from "./transactions/BulkActionBar";
import { DeleteTransactionsDialog } from "./transactions/DeleteTransactionsDialog";
import { TransactionDayList } from "./transactions/TransactionDayList";
import { TransactionFilters } from "./transactions/TransactionFilters";
import { TransactionReview } from "./transactions/TransactionReview";
import { TransactionTable } from "./transactions/TransactionTable";

const ImportTransactionsModal = lazy(() => import("./ImportTransactionsModal").then(m => ({ default: m.ImportTransactionsModal })));

const PAGE_SIZE = 50;

interface TransactionsViewProps {
  profile: Profile;
  onOpenTxModal: (tx?: Transaction) => void;
  onReplaceTransactions: ReplaceTransactions;
  onImportTransactions: (newTransactions: Transaction[]) => void;
  onBeforeImport?: () => void;
  onApplySmartRulesBulk?: (selectedTxIds?: string[]) => { appliedCount: number };
  onShowToast?: ShowToast;
  onOpenSmartRulesManager?: () => void;
  onNavigateToDebts?: (debtId?: string) => void;
  pendingImportFile?: File | null;
  onConsumePendingImportFile?: () => void;
}

const TOOLBAR_BUTTON =
  "inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 text-base font-medium text-text-main hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[40px] md:px-3 md:text-sm";

export const TransactionsView = memo(function TransactionsView({
  profile,
  onOpenTxModal,
  onReplaceTransactions,
  onImportTransactions,
  onBeforeImport,
  onApplySmartRulesBulk,
  onShowToast,
  onOpenSmartRulesManager,
  onNavigateToDebts,
  pendingImportFile,
  onConsumePendingImportFile
}: TransactionsViewProps) {
  const [tab, setTab] = useState<"all" | "review">("all");
  const [filters, setFilters] = useState<TransactionFilterValues>(EMPTY_FILTERS);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");
  const [itemsToShow, setItemsToShow] = useState(PAGE_SIZE);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isSelecting, setIsSelecting] = useState(false);
  const [transactionsToDelete, setTransactionsToDelete] = useState<Transaction[]>([]);
  const [showTags, setShowTags] = useState(false);
  const [showMoreActions, setShowMoreActions] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isSmartRulesModalOpen, setIsSmartRulesModalOpen] = useState(false);

  const debtsById = useMemo(() => new Map<string, DebtItem>((profile.debts || []).map((debt) => [debt.id, debt])), [profile.debts]);

  // Debounce search term to prevent keyboard delay
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedSearchTerm(searchTerm), 250);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  useEffect(() => {
    setItemsToShow(PAGE_SIZE);
  }, [filters, debouncedSearchTerm]);

  // A statement file dropped on the OS window/Dock icon, or opened via
  // "Open with Saldo", arrives here as a global signal — open the import
  // modal to process it, same as clicking "Importuj" would.
  useEffect(() => {
    if (pendingImportFile) setIsImportOpen(true);
  }, [pendingImportFile]);

  const smartRules = useMemo(
    () => (profile.smartRules?.length ? profile.smartRules : convertLegacyRulesToSmartRules(profile.transactionRules || [])),
    [profile.smartRules, profile.transactionRules]
  );

  const filterOptions = useMemo(() => collectFilterOptions(profile.transactions), [profile.transactions]);
  const filteredTransactions = useMemo(
    () => filterTransactions(profile.transactions, filters, debouncedSearchTerm),
    [profile.transactions, filters, debouncedSearchTerm]
  );
  const visibleTransactions = useMemo(() => filteredTransactions.slice(0, itemsToShow), [filteredTransactions, itemsToShow]);
  const totals = useMemo(() => sumTransactions(filteredTransactions, profile.currency), [filteredTransactions, profile.currency]);

  const review = useMemo(() => {
    const pairs = findOwnTransferPairs(profile);
    const inPairs = new Set(pairs.flatMap(({ expense, income }) => [expense.id, income.id]));
    return { pairs, groups: groupUncategorized(profile.transactions.filter((tx) => !inPairs.has(tx.id))) };
  }, [profile]);
  const reviewCount = review.pairs.length + review.groups.length;

  // Działania zbiorcze dotyczą tylko tego, co widać w wynikach: zmiana filtra zawęża też zaznaczenie.
  const selectedTransactions = useMemo(
    () => (selectedIds.size === 0 ? [] : filteredTransactions.filter((tx) => selectedIds.has(tx.id))),
    [filteredTransactions, selectedIds]
  );
  const selectionState =
    selectedTransactions.length === 0 ? "none" : selectedTransactions.length === filteredTransactions.length ? "all" : "some";

  const clearSelection = () => {
    setSelectedIds(new Set());
    setIsSelecting(false);
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const toggleAll = () =>
    setSelectedIds(selectionState === "all" ? new Set() : new Set(filteredTransactions.map((tx) => tx.id)));

  const replace = (removed: Transaction[], added: Transaction[], message: string) =>
    replaceWithUndo({ replace: onReplaceTransactions, showToast: onShowToast, profileId: profile.id, removed, added, message });

  const editTransactions = (transactions: Transaction[], edit: (tx: Transaction) => Transaction, message: string) => {
    if (transactions.length > 0) replace(transactions, transactions.map(edit), message);
  };

  const setCategory = (transactions: Transaction[], category: string) => {
    const editable = transactions.filter((tx) => tx.type !== "transfer");
    editTransactions(
      editable,
      ({ needsReview: _needsReview, ...tx }) => ({ ...tx, category, categoryIcon: iconByCategory[category] || "✨" }),
      `Kategoria „${category}”: ${countEntries(editable.length)}.`
    );
  };

  const setAccount = (account: string) => {
    const editable = selectedTransactions.filter((tx) => tx.type !== "transfer");
    editTransactions(editable, (tx) => ({ ...tx, account }), `Konto „${account}”: ${countEntries(editable.length)}.`);
  };

  const addTag = (tag: string) => {
    const untagged = selectedTransactions.filter((tx) => !tx.tags?.includes(tag));
    editTransactions(untagged, (tx) => ({ ...tx, tags: [...(tx.tags || []), tag] }), `Tag „${tag}”: ${countEntries(untagged.length)}.`);
  };

  const confirmDelete = () => {
    replace(transactionsToDelete, [], `Usunięto ${countEntries(transactionsToDelete.length)}.`);
    setTransactionsToDelete([]);
    clearSelection();
  };

  const mergePair = (pair: OwnTransferPair) =>
    replace([pair.expense, pair.income], [mergeOwnTransfer(pair)], "Połączono dwa wpisy w przelew własny.");

  const rejectPair = ({ expense, income }: OwnTransferPair) =>
    editTransactions(
      [expense],
      (tx) => ({ ...tx, notTransferWith: [...(tx.notTransferWith || []), income.id] }),
      "Wpisy zostają osobno."
    );

  const exportCsv = async () => {
    const { generateCsvContent, downloadFile } = await import("../utils");
    downloadFile(generateCsvContent(filteredTransactions), `transakcje_${getLocalDateIso()}.csv`, "text/csv;charset=utf-8;");
  };

  const selectTag = (tag: string | null) => setFilters((current) => ({ ...current, tag: tag || "" }));

  const rowsProps = {
    profile,
    transactions: visibleTransactions,
    debtsById,
    selectedIds,
    onToggleSelected: toggleSelected,
    onOpen: onOpenTxModal,
    onNavigateToDebts
  };

  const hasTransactions = profile.transactions.length > 0;

  return (
    <div className="animate-fade-in space-y-5" id="transactions-page-layout">
      <div className="space-y-5 rounded-xl border border-border/70 bg-surface p-4 shadow-xs sm:p-6" id="transactions-view-container">
        <div className="flex flex-wrap items-center gap-2">
          {(reviewCount > 0 || tab === "review") && (
            <div role="group" aria-label="Widok wpisów" className="flex w-full gap-1 rounded-xl border border-border bg-surface-2 p-1 md:mr-auto md:w-auto">
              {([
                ["all", "Historia"],
                ["review", `Do sprawdzenia (${reviewCount})`]
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  id={`btn-tx-tab-${value}`}
                  aria-pressed={tab === value}
                  onClick={() => setTab(value)}
                  className={`min-h-[44px] flex-auto cursor-pointer whitespace-nowrap rounded-lg px-3 text-base font-medium focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[32px] md:text-sm ${
                    tab === value ? "bg-surface text-text-main shadow-xs" : "text-text-muted hover:text-text-main"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <button type="button" onClick={() => setIsImportOpen(true)} className={`${TOOLBAR_BUTTON} flex-1 md:flex-none`} id="btn-import-csv">
            <UploadCloud className="h-4 w-4" />
            Importuj wyciąg
          </button>
          <button
            type="button"
            onClick={() => setShowMoreActions((shown) => !shown)}
            aria-expanded={showMoreActions}
            aria-controls="tx-more-actions"
            className={`${TOOLBAR_BUTTON} md:hidden`}
          >
            <MoreHorizontal className="h-4 w-4" />
            Więcej
          </button>
          <div id="tx-more-actions" className={`${showMoreActions ? "grid" : "hidden"} w-full grid-cols-2 gap-2 md:flex md:w-auto`}>
            <button type="button" onClick={exportCsv} className={TOOLBAR_BUTTON} id="btn-export-csv" title="Zapisz wpisy z listy do pliku CSV">
              <Download className="h-4 w-4" />
              Eksportuj
            </button>
            {filterOptions.tags.length > 0 && (
              <button
                type="button"
                onClick={() => setShowTags((shown) => !shown)}
                aria-expanded={showTags}
                className={TOOLBAR_BUTTON}
                id="btn-toggle-tags"
              >
                <Tag className="h-4 w-4" />
                Tagi
              </button>
            )}
            {smartRules.length > 0 && onApplySmartRulesBulk && (
              <button
                type="button"
                onClick={() => setIsSmartRulesModalOpen(true)}
                className={TOOLBAR_BUTTON}
                title="Sprawdź i zastosuj reguły kategorii"
                id="btn-smart-rules-preview"
              >
                <Sparkles className="h-4 w-4" />
                Reguły ({smartRules.length})
              </button>
            )}
            {onOpenSmartRulesManager && (
              <button type="button" onClick={onOpenSmartRulesManager} className={TOOLBAR_BUTTON} id="btn-smart-rules-manager">
                <Settings className="h-4 w-4" />
                Edytuj reguły
              </button>
            )}
          </div>
        </div>

        {tab === "review" ? (
          <TransactionReview
            pairs={review.pairs}
            groups={review.groups}
            onMergePair={mergePair}
            onRejectPair={rejectPair}
            onSetCategory={setCategory}
            onOpen={onOpenTxModal}
          />
        ) : (
          <>
            <TransactionFilters
              profile={profile}
              filters={filters}
              onChange={setFilters}
              search={searchTerm}
              onSearchChange={setSearchTerm}
              options={filterOptions}
            />

            {hasTransactions && (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-border/70 py-3" id="tx-totals">
                <div className="flex w-full items-center justify-between md:w-auto">
                  <span className="text-sm text-text-muted">{countEntries(filteredTransactions.length)}</span>
                  {filteredTransactions.length > 0 && !isSelecting && (
                    <button
                      type="button"
                      onClick={() => setIsSelecting(true)}
                      className="-my-2 min-h-[48px] cursor-pointer rounded-lg px-2 text-base font-medium text-brand focus-visible:ring-2 focus-visible:ring-focus-ring md:hidden"
                      id="btn-select-mode"
                    >
                      Zaznacz
                    </button>
                  )}
                </div>
                {([
                  ["Wpływy", totals.income, "text-success"],
                  ["Wydatki", totals.expenses, "text-text-main"],
                  ["Różnica", totals.balance, "text-text-main"]
                ] as const).map(([label, amount, color]) => (
                  <span key={label} className="text-sm text-text-muted">
                    {label} <strong className={`whitespace-nowrap font-semibold tabular-nums ${color}`}>{formatMoney(amount, profile.currency)}</strong>
                  </span>
                ))}
              </div>
            )}

            {(selectedTransactions.length > 0 || isSelecting) && (
              <BulkActionBar
                selected={selectedTransactions}
                accountNames={(profile.accounts || []).map((account) => account.name)}
                onSetCategory={(category) => {
                  setCategory(selectedTransactions, category);
                  clearSelection();
                }}
                onSetAccount={(account) => {
                  setAccount(account);
                  clearSelection();
                }}
                onAddTag={(tag) => {
                  addTag(tag);
                  clearSelection();
                }}
                onDelete={() => setTransactionsToDelete(selectedTransactions)}
                onClear={clearSelection}
              />
            )}

            {visibleTransactions.length === 0 ? (
              <div className="flex flex-col items-center py-12 text-center">
                <ReceiptText className="mb-3 h-8 w-8 text-text-muted" />
                <p className="text-base font-semibold text-text-main">
                  {hasTransactions ? "Brak transakcji pasujących do filtrów" : "Brak zarejestrowanych transakcji"}
                </p>
                <p className="mt-1 text-sm text-text-muted">
                  {hasTransactions ? "Zmień wyszukiwanie lub wyczyść filtry." : "Dodaj wydatek lub przychód albo zaimportuj wyciąg z banku."}
                </p>
                {!hasTransactions && (
                  <button
                    type="button"
                    onClick={() => onOpenTxModal()}
                    className="mt-4 min-h-[48px] cursor-pointer rounded-xl bg-brand px-4 text-base font-semibold text-text-inverse hover:bg-brand-hover focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[40px] md:text-sm"
                  >
                    + Dodaj pierwszą transakcję
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="hidden md:block">
                  <TransactionTable
                    {...rowsProps}
                    selectionState={selectionState}
                    onToggleAll={toggleAll}
                    onDelete={(tx) => setTransactionsToDelete([tx])}
                    onSelectTag={selectTag}
                  />
                </div>
                <div className="md:hidden">
                  <TransactionDayList {...rowsProps} isSelecting={isSelecting} />
                </div>
              </>
            )}

            {filteredTransactions.length > itemsToShow && (
              <div className="flex justify-center" id="pagination-panel">
                <button
                  type="button"
                  onClick={() => setItemsToShow((count) => count + PAGE_SIZE)}
                  className={TOOLBAR_BUTTON}
                  id="btn-load-more"
                >
                  Pokaż więcej ({filteredTransactions.length - itemsToShow} pozostało)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {showTags && (
        <TransactionsTagsAnalysis
          currency={profile.currency}
          transactions={profile.transactions}
          selectedTag={filters.tag || null}
          onSelectTag={selectTag}
        />
      )}

      {transactionsToDelete.length > 0 && (
        <DeleteTransactionsDialog
          transactions={transactionsToDelete}
          onCancel={() => setTransactionsToDelete([])}
          onConfirm={confirmDelete}
        />
      )}

      {isImportOpen && (
        <ErrorBoundary
          onReset={() => {
            setIsImportOpen(false);
            onConsumePendingImportFile?.();
          }}
          title="Nie udało się załadować modułu importu"
        >
          <Suspense fallback={<ModalFallback label="Ładowanie modułu importu..." />}>
            <ImportTransactionsModal
              isOpen={true}
              onClose={() => {
                setIsImportOpen(false);
                onConsumePendingImportFile?.();
              }}
              onImport={onImportTransactions}
              onBeforeImport={onBeforeImport}
              initialFile={pendingImportFile}
              onConsumeInitialFile={onConsumePendingImportFile}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {isSmartRulesModalOpen && (
        <SmartRulesPreviewModal
          isOpen={isSmartRulesModalOpen}
          onClose={() => setIsSmartRulesModalOpen(false)}
          transactions={profile.transactions}
          rules={smartRules}
          currency={profile.currency}
          onApply={(selectedTxIds) => {
            if (onApplySmartRulesBulk) {
              const { appliedCount } = onApplySmartRulesBulk(selectedTxIds);
              if (onShowToast) {
                onShowToast(
                  appliedCount > 0
                    ? `Zaktualizowano kategorie w ${appliedCount} ${appliedCount === 1 ? "transakcji" : "transakcjach"}`
                    : "Brak zmian w kategoriach",
                  "success"
                );
              }
            }
          }}
        />
      )}
    </div>
  );
});
