import React, { useRef, useState } from "react";
import { motion } from "motion/react";
import { X } from "lucide-react";
import { useScrollLock } from "../hooks/useScrollLock";
import { useFocusTrap } from "../hooks/useFocusTrap";
import { PaymentSettlement } from "../hooks/actions/useTransactionActions";
import { OUTSIDE_ACCOUNT } from "../services/accountBalances";
import { advanceDueDate } from "../services/debtInstallments";
import { Payment, Profile } from "../types";
import { DEFAULT_PAYMENT_CATEGORY, expenseCategories, formatDate, getLocalDateIso, parseAmountInput } from "../utils";
import { backdropMotion, dialogMotion } from "./ui/dialogMotion";

interface PayPaymentModalProps {
  payment: Payment;
  profile: Profile;
  onClose: () => void;
  onConfirm: (settlement: PaymentSettlement) => void;
}

const CARD_REPAYMENT_CATEGORY = "Spłata karty kredytowej";
const fieldClass =
  "w-full text-sm rounded-xl border border-border p-2.5 focus-visible:ring-2 focus-visible:ring-focus-ring bg-surface text-text-main transition-colors";
const labelClass = "block text-xs font-bold text-text-main mb-1.5";

/** Własna karta, którą spłaca ten rachunek, gdy da się ją wskazać jednoznacznie. */
function suggestTargetAccount(payment: Payment, profile: Profile): string {
  if (payment.category !== CARD_REPAYMENT_CATEGORY) return "";
  const cards = (profile.accounts || []).filter((acc) => acc.hasCreditLimit && acc.name !== payment.account);
  return cards.length === 1 && (profile.accounts || []).length > 1 ? cards[0].name : "";
}

export function PayPaymentModal({ payment, profile, onClose, onConfirm }: PayPaymentModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  useScrollLock(true);
  useFocusTrap(modalRef, true, onClose);

  const accountNames = (profile.accounts || []).map((acc) => acc.name);
  const isPartnerPaying = profile.kind === "shared" && payment.paidBy === "partner";
  const [toAccount, setToAccount] = useState(() => (isPartnerPaying && !payment.account ? "" : suggestTargetAccount(payment, profile)));
  const [account, setAccount] = useState(
    payment.account || (isPartnerPaying ? OUTSIDE_ACCOUNT : undefined) || accountNames.find((name) => name !== toAccount) || "Konto główne"
  );
  const [amount, setAmount] = useState(String(payment.amount));
  const [isoDate, setIsoDate] = useState(getLocalDateIso());
  const [category, setCategory] = useState(payment.category || DEFAULT_PAYMENT_CATEGORY);

  const knownAccounts = isPartnerPaying ? [OUTSIDE_ACCOUNT, ...accountNames] : accountNames;
  const accountOptions = knownAccounts.includes(account) ? knownAccounts : [...knownAccounts, account];
  const categoryOptions = expenseCategories.includes(category) ? expenseCategories : [...expenseCategories, category];
  const numAmount = parseAmountInput(amount);
  const isValid = numAmount !== null && numAmount > 0 && Boolean(isoDate) && toAccount !== account;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    onConfirm({ isoDate, amount: numAmount, account, category, toAccount: toAccount || undefined });
  };

  return (
    <motion.div
      {...backdropMotion}
      className="dialog-backdrop z-[100]"
      id="pay-payment-modal"
    >
      <motion.div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pay-payment-title"
        {...dialogMotion}
        className="dialog-panel max-w-md bg-surface border border-border/70 flex flex-col overflow-hidden"
      >
        <div className="shrink-0 p-6 pb-4 border-b border-border/70 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="pay-payment-title" className="text-xl font-semibold text-text-main">Opłać rachunek</h2>
            <p className="text-sm text-text-muted truncate" title={payment.name}>{payment.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij"
            className="text-text-muted hover:text-text-main hover:bg-surface-offset p-2 rounded-xl transition-colors shrink-0 focus-visible:ring-2 focus-visible:ring-focus-ring cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass} htmlFor="input-pay-amount">Zapłacona kwota ({payment.currency})</label>
                <input
                  id="input-pay-amount"
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="input-pay-date">Data zapłaty</label>
                <input
                  id="input-pay-date"
                  required
                  type="date"
                  value={isoDate}
                  onChange={(e) => setIsoDate(e.target.value)}
                  className={fieldClass}
                />
              </div>
            </div>
            <div>
              <label className={labelClass} htmlFor="select-pay-account">Płacone z konta</label>
              <select
                id="select-pay-account"
                value={account}
                onChange={(e) => {
                  setAccount(e.target.value);
                  if (e.target.value === toAccount || e.target.value === OUTSIDE_ACCOUNT) setToAccount("");
                }}
                className={`${fieldClass} cursor-pointer`}
              >
                {accountOptions.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </div>
            {accountNames.length > 1 && account !== OUTSIDE_ACCOUNT && (
              <div>
                <label className={labelClass} htmlFor="select-pay-target">Dokąd trafiają pieniądze</label>
                <select
                  id="select-pay-target"
                  value={toAccount}
                  onChange={(e) => setToAccount(e.target.value)}
                  className={`${fieldClass} cursor-pointer`}
                >
                  <option value="">Do odbiorcy rachunku (wydatek)</option>
                  {accountNames.filter((name) => name !== account).map((name) => (
                    <option key={name} value={name}>Na moje konto: {name} (przelew własny)</option>
                  ))}
                </select>
                {toAccount && (
                  <p className="text-xs text-text-muted mt-1">
                    Przelew między własnymi kontami nie liczy się jako wydatek. Zakupy kartą są zapisane osobno.
                  </p>
                )}
              </div>
            )}
            {!toAccount && (
              <div>
                <label className={labelClass} htmlFor="select-pay-category">Kategoria</label>
                <select
                  id="select-pay-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className={`${fieldClass} cursor-pointer`}
                >
                  {categoryOptions.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            )}
            {payment.repeat && payment.repeat !== "none" && payment.dueDate && (
              <p className="text-xs text-text-muted" id="pay-next-due-hint">
                Kolejny rachunek będzie na liście z terminem {formatDate(advanceDueDate(payment.dueDate, payment.repeat))}.
              </p>
            )}
          </div>

          <div className="shrink-0 p-6 pt-4 border-t border-border flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 text-xs font-bold text-text-muted hover:text-text-main hover:bg-surface-offset border border-border rounded-xl transition-all cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              Anuluj
            </button>
            <button
              type="submit"
              disabled={!isValid}
              id="btn-pay-confirm"
              className="flex-1 bg-brand text-text-inverse hover:bg-brand-hover transition-all font-bold py-2.5 px-4 rounded-xl shadow-sm text-xs disabled:opacity-50 disabled:cursor-not-allowed focus-visible:ring-2 focus-visible:ring-focus-ring cursor-pointer"
            >
              Zapisz opłacenie
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}
