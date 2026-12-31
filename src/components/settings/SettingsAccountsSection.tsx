import React, { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { BankAccount, Profile, SupportedCurrency } from "../../types";
import { formatDate, getLocalDateIso } from "../../utils";
import { formatMoney, parseAmountInput } from "../../utils/format";
import { accountNameError, calculateAccountBalance, openingBalanceFor, OUTSIDE_ACCOUNT } from "../../services/accountBalances";
import { ConfirmModal } from "../ConfirmModal";
import { SettingsCard, fieldClass, iconButtonClass, labelClass, primaryButtonClass, secondaryButtonClass } from "./settingsUi";

const CURRENCIES: SupportedCurrency[] = ["PLN", "EUR", "USD", "GBP", "CHF"];

export function BankAccountsManager({
  accounts,
  onSaveAccounts,
  profile
}: {
  accounts: BankAccount[];
  onSaveAccounts: (accounts: BankAccount[]) => void;
  profile: Profile;
}) {
  const [accName, setAccName] = useState("");
  const [accBankName, setAccBankName] = useState("");
  const [accHasLimit, setAccHasLimit] = useState(false);
  const [accLimitAmount, setAccLimitAmount] = useState("");
  const [accBalance, setAccBalance] = useState("");
  const [accCurrency, setAccCurrency] = useState<SupportedCurrency>(profile.currency);
  const [accExcluded, setAccExcluded] = useState(false);
  const [formError, setFormError] = useState("");
  const [isAdding, setIsAdding] = useState(accounts.length === 0);
  const [accountToDelete, setAccountToDelete] = useState<BankAccount | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editError, setEditError] = useState("");
  const [editBalance, setEditBalance] = useState("");
  const [editCurrency, setEditCurrency] = useState<SupportedCurrency>(profile.currency);
  const [editExcluded, setEditExcluded] = useState(false);

  /**
   * Puste pole = nie ruszamy salda początkowego. Stan z banku na pewno obejmuje operacje do wczoraj;
   * dzisiejsze mogą dopiero dojść, więc dalej zmieniają saldo.
   */
  const withBalance = (acc: BankAccount, rawBalance: string): BankAccount => {
    const entered = parseAmountInput(rawBalance);
    if (entered === null) return acc;
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return { ...acc, openingBalance: openingBalanceFor(profile, acc, entered), balanceDate: getLocalDateIso(yesterday) };
  };

  const amountError = (raw: string, label: string) =>
    raw.trim() && parseAmountInput(raw) === null ? `${label} musi być liczbą, na przykład 2450,00.` : "";

  const balanceText = (acc: BankAccount) => calculateAccountBalance(profile, acc).toFixed(2).replace(".", ",");

  const startEdit = (acc: BankAccount) => {
    setEditingId(acc.id);
    setEditName(acc.name);
    setEditError("");
    setEditBalance(balanceText(acc));
    setEditCurrency(acc.currency || profile.currency);
    setEditExcluded(Boolean(acc.excludeFromSpending));
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    const edited = accounts.find((acc) => acc.id === editingId);
    if (!edited) return;
    const nameError = accountNameError(profile, edited, editName);
    if (nameError) {
      setEditError(nameError);
      return;
    }
    const balanceError = amountError(editBalance, "Stan konta");
    if (balanceError) {
      setEditError(balanceError);
      return;
    }
    // Saldo liczymy jeszcze po starej nazwie, bo pod nią są teraz zapisane wpisy.
    // Nietknięty stan zostaje przy swoim dniu: zmiana nazwy nie potwierdza stanu z banku.
    const isBalanceTouched = editBalance !== balanceText(edited) || editCurrency !== (edited.currency || profile.currency);
    const settings = { ...edited, currency: editCurrency, excludeFromSpending: editExcluded };
    const updated = { ...(isBalanceTouched ? withBalance(settings, editBalance) : settings), name: editName.trim() };
    onSaveAccounts(accounts.map((acc) => (acc.id === editingId ? updated : acc)));
    setEditingId(null);
  };

  const handleAddAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) return;
    // Transakcje wskazują konto po nazwie, więc dwa konta o tej samej nazwie miałyby to samo saldo.
    if (accounts.some((a) => a.name.trim().toLowerCase() === accName.trim().toLowerCase())) {
      setFormError("Konto o tej nazwie już istnieje.");
      return;
    }
    if (accName.trim().toLowerCase() === OUTSIDE_ACCOUNT.toLowerCase()) {
      setFormError("Tej nazwy Saldo używa dla wpisów opłaconych spoza Twoich kont. Wybierz inną.");
      return;
    }
    const balanceError = amountError(accBalance, "Stan konta") || (accHasLimit ? amountError(accLimitAmount, "Limit") : "");
    if (balanceError) {
      setFormError(balanceError);
      return;
    }
    setFormError("");
    const newAcc: BankAccount = {
      id: "acc-" + Date.now(),
      name: accName.trim(),
      bankName: accBankName.trim(),
      hasCreditLimit: accHasLimit,
      creditLimit: accHasLimit ? Math.max(0, parseAmountInput(accLimitAmount) ?? 0) : 0,
      currency: accCurrency,
      excludeFromSpending: accExcluded
    };
    onSaveAccounts([...accounts, withBalance(newAcc, accBalance)]);
    setAccBalance("");
    setAccCurrency(profile.currency);
    setAccExcluded(false);
    setAccName("");
    setAccBankName("");
    setAccHasLimit(false);
    setAccLimitAmount("");
    setIsAdding(false);
  };

  const handleDeleteAccount = (id: string) => {
    onSaveAccounts(accounts.filter((a) => a.id !== id));
  };

  const usedInTransactions = (name: string) =>
    profile.transactions?.filter((tx) => tx.account === name || tx.toAccount === name).length ?? 0;

  return (
    <SettingsCard
      id="settings-bank-accounts-card"
      title="Konta"
      description="Podaj stan każdego konta z banku, a Saldo będzie go aktualizować zapisanymi wpisami i przelewami własnymi. Pierwsze konto z listy podpowiada się przy nowym wpisie."
      action={
        !isAdding && (
          <button type="button" onClick={() => setIsAdding(true)} id="btn-open-add-account" className={secondaryButtonClass}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Dodaj konto
          </button>
        )
      }
    >
      {isAdding && (
        <form onSubmit={handleAddAccount} className="mb-4 space-y-4 rounded-xl border border-border/70 bg-surface-2/50 p-4" id="add-account-form">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={labelClass}>Nazwa konta</span>
              <input required autoFocus={accounts.length > 0} id="input-account-name" value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="np. Konto osobiste, Gotówka" className={fieldClass} />
            </label>
            <label className="block">
              <span className={labelClass}>Bank (opcjonalnie)</span>
              <input value={accBankName} onChange={(e) => setAccBankName(e.target.value)} className={fieldClass} />
            </label>
            <label className="block">
              <span className={labelClass}>Stan konta dziś (opcjonalnie)</span>
              <input id="input-account-balance" type="text" inputMode="decimal" value={accBalance} onChange={(e) => setAccBalance(e.target.value)} placeholder="np. 2450,00 (minus = zadłużenie)" className={`${fieldClass} tabular-nums`} />
            </label>
            <label className="block">
              <span className={labelClass}>Waluta konta</span>
              <select id="select-account-currency" value={accCurrency} onChange={(e) => setAccCurrency(e.target.value as SupportedCurrency)} className={fieldClass}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-text-main">
            <input id="checkbox-account-excluded" type="checkbox" checked={accExcluded} onChange={(e) => setAccExcluded(e.target.checked)} className="h-5 w-5 shrink-0 accent-brand" />
            Nie licz tego konta do kwoty do wydania (np. oszczędności)
          </label>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-text-main">
            <input type="checkbox" checked={accHasLimit} onChange={(e) => setAccHasLimit(e.target.checked)} className="h-5 w-5 shrink-0 accent-brand" />
            Konto ma limit (karta kredytowa, debet)
          </label>
          {accHasLimit && (
            <label className="block sm:max-w-xs">
              <span className={labelClass}>Kwota limitu</span>
              <input type="text" inputMode="decimal" value={accLimitAmount} onChange={(e) => setAccLimitAmount(e.target.value)} className={`${fieldClass} tabular-nums`} />
            </label>
          )}
          {formError && <p role="alert" className="text-sm font-medium text-danger">{formError}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" id="btn-save-new-account" className={primaryButtonClass}>Zapisz konto</button>
            {accounts.length > 0 && (
              <button type="button" onClick={() => { setIsAdding(false); setFormError(""); }} className={secondaryButtonClass}>Anuluj</button>
            )}
          </div>
        </form>
      )}

      {accounts.length > 0 && (
        <ul className="divide-y divide-border/60">
          {accounts.map((acc, index) => (
            <li key={acc.id} className="py-3">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-base font-medium text-text-main">{acc.name}</p>
                  <p className="text-sm text-text-muted">
                    {[
                      acc.bankName,
                      index === 0 && "domyślne",
                      acc.excludeFromSpending && "poza kwotą do wydania",
                      acc.hasCreditLimit && `limit ${formatMoney(acc.creditLimit, acc.currency || profile.currency)}`
                    ].filter(Boolean).join(" · ")}
                  </p>
                  {acc.balanceDate && (
                    <p className="text-sm text-text-muted">Stan obejmuje operacje do {formatDate(acc.balanceDate)}. Starsze wpisy go nie zmieniają.</p>
                  )}
                  {acc.openingBalance === undefined && (
                    <p className="text-sm text-warning">Podaj stan konta. Teraz to tylko suma zapisanych wpisów.</p>
                  )}
                </div>
                <p className="whitespace-nowrap text-base font-semibold tabular-nums text-text-main" id={`account-balance-${acc.id}`}>
                  {formatMoney(calculateAccountBalance(profile, acc), acc.currency || profile.currency)}
                </p>
                <div className="flex shrink-0 flex-col sm:flex-row">
                  <button type="button" onClick={() => startEdit(acc)} aria-label={`Edytuj konto ${acc.name}`} className={iconButtonClass}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => setAccountToDelete(acc)} aria-label={`Usuń konto bankowe ${acc.name}`} className={iconButtonClass}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
              {editingId === acc.id && (
                <form onSubmit={handleSaveEdit} className="mt-3 space-y-3 rounded-xl border border-border/70 bg-surface-2/50 p-4">
                  <label className="block">
                    <span className={labelClass}>Nazwa konta</span>
                    <input id="edit-account-name" required autoFocus type="text" value={editName} onChange={(e) => setEditName(e.target.value)} className={fieldClass} />
                  </label>
                  <div className="grid grid-cols-3 gap-3">
                    <label className="col-span-2 block">
                      <span className={labelClass}>Stan konta dziś</span>
                      <input id="edit-account-balance" type="text" inputMode="decimal" value={editBalance} onChange={(e) => setEditBalance(e.target.value)} className={`${fieldClass} tabular-nums`} />
                    </label>
                    <label className="block">
                      <span className={labelClass}>Waluta</span>
                      <select id="edit-account-currency" value={editCurrency} onChange={(e) => setEditCurrency(e.target.value as SupportedCurrency)} className={fieldClass}>
                        {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </label>
                  </div>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-text-main">
                    <input id="edit-account-excluded" type="checkbox" checked={editExcluded} onChange={(e) => setEditExcluded(e.target.checked)} className="h-5 w-5 shrink-0 accent-brand" />
                    Nie licz do kwoty do wydania
                  </label>
                  {editError && <p role="alert" className="text-sm font-medium text-danger">{editError}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button type="submit" id="btn-save-account-balance" className={primaryButtonClass}>Zapisz</button>
                    <button type="button" onClick={() => setEditingId(null)} className={secondaryButtonClass}>Anuluj</button>
                  </div>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmModal
        isOpen={accountToDelete !== null}
        onClose={() => setAccountToDelete(null)}
        payload={
          accountToDelete
            ? {
                title: `Usunąć konto „${accountToDelete.name}”?`,
                message:
                  usedInTransactions(accountToDelete.name) > 0
                    ? `Wpisy z tego konta zostaną (${usedInTransactions(accountToDelete.name)}), ale jego saldo przestanie się liczyć do majątku i kwoty do wydania.`
                    : "To konto nie ma jeszcze żadnych wpisów.",
                confirmLabel: "Usuń konto",
                cancelLabel: "Anuluj",
                tone: "danger",
                onConfirm: () => handleDeleteAccount(accountToDelete.id)
              }
            : null
        }
      />
    </SettingsCard>
  );
}

export function SettingsAccountsSection({
  accounts,
  onSaveAccounts,
  profile
}: {
  accounts: BankAccount[];
  onSaveAccounts: (accounts: BankAccount[]) => void;
  profile: Profile;
}) {
  return (
    <BankAccountsManager
      accounts={accounts}
      onSaveAccounts={onSaveAccounts}
      profile={profile}
    />
  );
}
