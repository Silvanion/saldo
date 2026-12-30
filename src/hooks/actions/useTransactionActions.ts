import { useCallback } from "react";
import { Profile, Transaction, Payment } from "../../types";
import { autoCategorizeTransaction, getLocalDateIso, iconByCategory, DEFAULT_PAYMENT_CATEGORY, TRANSFER_CATEGORY } from "../../utils";
import { calculateDebtPaymentBreakdown, calculateDebtPaymentReversal } from "../../services/debtCalculations";
import { OUTSIDE_ACCOUNT, withBalanceDate, type StatedBalance } from "../../services/accountBalances";
import { getActiveWordRules } from "../../services/smartRules";
import { FALLBACK_CATEGORY } from "../../utils/categories";
import { generateEntityId } from "../../utils/id";
import { advanceDueDate } from "../../services/debtInstallments";
import type { ReplaceTransactions } from "../../utils/transactionUndo";

export interface PaymentSettlement {
  isoDate: string;
  amount: number;
  account: string;
  category: string;
  /** Własne konto, na które trafiają pieniądze (np. karta kredytowa). Zapis jest wtedy przelewem, nie wydatkiem. */
  toAccount?: string;
}

/** Salda długów po usunięciu wydatków, które je wcześniej zmniejszyły. */
function restoreDebtsAfterRemoval(debts: Profile["debts"], removed: Transaction[]): Profile["debts"] {
  const now = new Date().toISOString();
  return removed.reduce((current, tx) => {
    if (!tx.debtId || tx.type !== "expense" || !(tx.amount > 0)) return current;
    return current?.map((d) =>
      d.id === tx.debtId ? { ...d, balance: calculateDebtPaymentReversal(d, tx.amount), updatedAt: now } : d
    );
  }, debts);
}

/** Salda długów po dodaniu wydatków, które je spłacają. */
function applyDebtPayments(debts: Profile["debts"], added: Transaction[]): Profile["debts"] {
  const now = new Date().toISOString();
  return added.reduce((current, tx) => {
    if (!tx.debtId || tx.type !== "expense" || !(tx.amount > 0)) return current;
    return current?.map((d) =>
      d.id === tx.debtId && d.status !== "closed"
        ? { ...d, balance: calculateDebtPaymentBreakdown(d, tx.amount).closingBalance, updatedAt: now }
        : d
    );
  }, debts);
}

const hasSameDebtEffect = (a: Transaction, b: Transaction) =>
  a.debtId === b.debtId && a.type === b.type && a.amount === b.amount;

/** Usuwa z profilu transakcje opłacające rachunek i przywraca salda długów, które spłacały. */
function removeLinkedTransactions(p: Profile, paymentId: string): Partial<Profile> {
  const transactions = p.transactions || [];
  const removed = transactions.filter((tx) => tx.sourcePaymentId === paymentId);
  return {
    transactions: transactions.filter((tx) => tx.sourcePaymentId !== paymentId),
    ...(p.debts ? { debts: restoreDebtsAfterRemoval(p.debts, removed) } : {})
  };
}

const samePaymentName = (a: Payment, b: Payment) => a.name.trim().toLowerCase() === b.name.trim().toLowerCase();

/** Kolejny rachunek po opłaceniu powtarzalnego albo null, gdy się nie powtarza lub następny już jest na liście. */
function buildNextPayment(payment: Payment, payments: Payment[]): Payment | null {
  if (!payment.repeat || payment.repeat === "none" || !payment.dueDate) return null;
  if (payments.some((other) => samePaymentName(other, payment) && other.dueDate > payment.dueDate)) return null;
  return {
    ...payment,
    id: generateEntityId("payment"),
    dueDate: advanceDueDate(payment.dueDate, payment.repeat),
    status: "Do opłacenia",
    previousPaymentId: payment.id
  };
}

interface UseTransactionActionsProps {
  activeProfile: Profile | null;
  updateActiveProfile: (updater: (profile: Profile) => Partial<Profile>) => void;
}

export function useTransactionActions({
  activeProfile,
  updateActiveProfile
}: UseTransactionActionsProps) {
  
  // === TRANSACTIONS ===
  const handleAddTransaction = useCallback(
    (data: {
      name: string;
      amount: number;
      category: string;
      categoryIcon?: string;
      account: string;
      type: Transaction["type"];
      toAccount?: string;
      isoDate: string;
      paidBy?: "me" | "partner" | "joint";
      splitMode?: "none" | "equal";
      currency?: import("../../types").SupportedCurrency;
      debtId?: string;
      tags?: string[];
    }) => {
      if (!activeProfile) return;

      const rules = getActiveWordRules(activeProfile);
      const categorized = data.type === "transfer"
        ? { category: TRANSFER_CATEGORY, categoryIcon: iconByCategory[TRANSFER_CATEGORY] }
        : data.category && data.category !== FALLBACK_CATEGORY
          // Kategoria wybrana w formularzu wygrywa z regułą; podpowiedź z reguł widać tam przed zapisem.
          ? { category: data.category, categoryIcon: data.categoryIcon || iconByCategory[data.category] || "✨" }
          : autoCategorizeTransaction(data.name, rules, data.category, data.type);

      const newTx: Transaction = {
        id: generateEntityId('transaction'),
        ...data,
        category: categorized.category,
        categoryIcon: categorized.categoryIcon,
        currency: data.currency || activeProfile.currency || "PLN"
      };

      updateActiveProfile((p) => {
        const patch: Partial<Profile> = {
          transactions: [newTx, ...p.transactions]
        };

        if (newTx.debtId && newTx.type === "expense" && newTx.amount > 0 && Array.isArray(p.debts)) {
          const debt = p.debts.find((d) => d.id === newTx.debtId);
          if (debt && debt.status !== "closed") {
            const breakdown = calculateDebtPaymentBreakdown(debt, newTx.amount);
            patch.debts = p.debts.map((d) =>
              d.id === debt.id
                ? {
                    ...d,
                    balance: breakdown.closingBalance,
                    updatedAt: new Date().toISOString()
                  }
                : d
            );
          }
        }

        return patch;
      });
    },
    [activeProfile, updateActiveProfile]
  );

  const handleUpdateTransaction = useCallback(
    (txId: string, data: Partial<Transaction>) => {
      updateActiveProfile((p) => {
        const index = p.transactions.findIndex((t) => t.id === txId);
        if (index === -1) return {};

        const existing = p.transactions[index];
        const updated: Transaction = { ...existing, ...data };

        // Keep technical fields intact
        updated.id = existing.id;
        updated.isRecurring = existing.isRecurring;
        updated.recurringRuleId = existing.recurringRuleId;
        updated.sourcePaymentId = existing.sourcePaymentId;
        // Zapisanie kategorii w formularzu kończy sprawdzanie wpisu z importu.
        if (data.category) delete updated.needsReview;

        const newTransactions = [...p.transactions];
        newTransactions[index] = updated;

        const patch: Partial<Profile> = { transactions: newTransactions };

        if (Array.isArray(p.debts) && p.debts.length > 0) {
          let debts = [...p.debts];

          // 1. Reverse previous debt impact if old transaction was linked expense
          if (existing.debtId && existing.type === "expense" && existing.amount > 0) {
            const oldDebt = debts.find((d) => d.id === existing.debtId);
            if (oldDebt) {
              const restoredBalance = calculateDebtPaymentReversal(oldDebt, existing.amount);
              debts = debts.map((d) =>
                d.id === oldDebt.id
                  ? { ...d, balance: restoredBalance, updatedAt: new Date().toISOString() }
                  : d
              );
            }
          }

          // 2. Apply new debt impact if updated transaction is linked expense
          if (updated.debtId && updated.type === "expense" && updated.amount > 0) {
            const newDebt = debts.find((d) => d.id === updated.debtId);
            if (newDebt && newDebt.status !== "closed") {
              const breakdown = calculateDebtPaymentBreakdown(newDebt, updated.amount);
              debts = debts.map((d) =>
                d.id === newDebt.id
                  ? { ...d, balance: breakdown.closingBalance, updatedAt: new Date().toISOString() }
                  : d
              );
            }
          }

          patch.debts = debts;
        }

        return patch;
      });
    },
    [updateActiveProfile]
  );

  // Zapisuje wszystko, co zaznaczono w podglądzie. O duplikatach decyduje osoba w oknie importu, bo dwie
  // identyczne operacje jednego dnia (np. dwie kawy) to nie pomyłka. Tutaj odpada tylko powtórzone id.
  // `confirmed` to istniejące wpisy uzupełnione danymi z wyciągu; podmieniają się w miejscu po id.
  const handleImportTransactions = useCallback(
    (newTransactions: Transaction[], confirmed: Transaction[] = [], stated?: StatedBalance) => {
      updateActiveProfile((p) => {
        const confirmedById = new Map(confirmed.map((tx) => [tx.id, tx]));
        const current = confirmed.length > 0 ? p.transactions.map((tx) => confirmedById.get(tx.id) ?? tx) : p.transactions;
        const existingIds = new Set(p.transactions.map((t) => t.id));
        const validAndUnique: Transaction[] = [];

        for (const tx of newTransactions) {
          if (!tx || !tx.id || existingIds.has(tx.id)) {
            continue;
          }
          const numAmount = Number(tx.amount);
          if (!Number.isFinite(numAmount)) {
            continue;
          }

          let enrichedTx = tx;
          if (p.kind === "shared" && !tx.paidBy) {
            enrichedTx = {
              ...tx,
              paidBy: "me",
              splitMode: tx.type === "expense" ? "equal" : "none"
            };
          }

          existingIds.add(tx.id);
          validAndUnique.push(enrichedTx);
        }

        if (validAndUnique.length === 0 && confirmed.length === 0) {
          return {};
        }

        return {
          transactions: [...validAndUnique, ...current],
          ...(stated ? { accounts: withBalanceDate(p.accounts, stated) } : {})
        };
      });
    },
    [updateActiveProfile]
  );

  const handleReplaceTransactions: ReplaceTransactions = useCallback(
    (profileId, removedIds, added) => {
      updateActiveProfile((p) => {
        // „Cofnij” kliknięte po przełączeniu profilu nie może dopisać wpisów do innego.
        if (p.id !== profileId) return {};
        const removedSet = new Set(removedIds);
        const addedById = new Map<string, Transaction>(added.map((tx) => [tx.id, tx]));
        const currentById = new Map<string, Transaction>(p.transactions.map((tx) => [tx.id, tx]));

        const replaced = p.transactions.flatMap((tx) => {
          const replacement = addedById.get(tx.id);
          if (replacement) return [replacement];
          return removedSet.has(tx.id) ? [] : [tx];
        });
        const inserted = added.filter((tx) => !currentById.has(tx.id));

        const removed = p.transactions.filter((tx) => {
          const replacement = addedById.get(tx.id);
          return replacement ? !hasSameDebtEffect(tx, replacement) : removedSet.has(tx.id);
        });
        const applied = added.filter((tx) => {
          const current = currentById.get(tx.id);
          return !current || !hasSameDebtEffect(current, tx);
        });

        return {
          transactions: [...inserted, ...replaced],
          ...(p.debts ? { debts: applyDebtPayments(restoreDebtsAfterRemoval(p.debts, removed), applied) } : {})
        };
      });
    },
    [updateActiveProfile]
  );

  // === PAYMENTS ===
  const handleAddPayment = useCallback(
    (data: Pick<Payment, "name" | "amount" | "dueDate" | "category" | "account" | "repeat" | "paidBy" | "splitMode"> & { currency?: Payment["currency"] }) => {
      const newPayment: Payment = {
        id: generateEntityId('payment'),
        name: data.name,
        amount: data.amount,
        dueDate: data.dueDate,
        status: "Do opłacenia",
        category: data.category,
        account: data.account,
        repeat: data.repeat,
        paidBy: data.paidBy,
        splitMode: data.splitMode,
        currency: data.currency || activeProfile?.currency || "PLN"
      };
      updateActiveProfile((p) => ({ payments: [...p.payments, newPayment] }));
    },
    [updateActiveProfile, activeProfile?.currency]
  );

  const handleUpdatePayment = useCallback(
    (paymentId: string, data: Partial<Payment>) => {
      updateActiveProfile((p) => {
        const index = p.payments.findIndex((pay) => pay.id === paymentId);
        if (index === -1) return {};

        const existing = p.payments[index];
        const updated = { ...existing, ...data };

        // Keep technical fields intact
        updated.id = existing.id;
        updated.status = existing.status;
        updated.isRecurring = existing.isRecurring;
        updated.recurringRuleId = existing.recurringRuleId;

        const newPayments = [...p.payments];
        newPayments[index] = updated;

        return { payments: newPayments };
      });
    },
    [updateActiveProfile]
  );

  const handleDeletePayment = useCallback(
    (payId: string, mode: "payment-only" | "payment-and-linked-transaction" = "payment-only") => {
      updateActiveProfile((p) => {
        const index = p.payments.findIndex((pay) => pay.id === payId);
        if (index === -1) return {};

        const newPayments = p.payments.filter((pay) => pay.id !== payId);

        if (mode === "payment-and-linked-transaction") {
          return { payments: newPayments, ...removeLinkedTransactions(p, payId) };
        }

        return { payments: newPayments };
      });
    },
    [updateActiveProfile]
  );

  const handlePayPayment = useCallback(
    (paymentId: string, settlement?: PaymentSettlement) => {
      updateActiveProfile((p) => {
        const payment = p.payments.find((pay) => pay.id === paymentId);
        if (!payment || payment.status === "Opłacono") return {};

        const nextPayment = buildNextPayment(payment, p.payments);
        const payments = [
          ...p.payments.map((pay) => (pay.id === paymentId ? { ...pay, status: "Opłacono" as const } : pay)),
          ...(nextPayment ? [nextPayment] : [])
        ];

        if ((p.transactions || []).some((tx) => tx.sourcePaymentId === paymentId)) {
          return { payments };
        }

        const isTransfer = Boolean(settlement?.toAccount);
        const category = isTransfer
          ? TRANSFER_CATEGORY
          : settlement?.category || payment.category || DEFAULT_PAYMENT_CATEGORY;
        const newTx: Transaction = {
          id: generateEntityId('transaction'),
          name: payment.name,
          amount: settlement?.amount ?? payment.amount,
          category,
          categoryIcon: iconByCategory[category] || "✨",
          account: settlement?.account || payment.account || (p.kind === "shared" && payment.paidBy === "partner" ? OUTSIDE_ACCOUNT : p.accounts?.[0]?.name) || "Konto główne",
          type: isTransfer ? "transfer" : "expense",
          isoDate: settlement?.isoDate || getLocalDateIso(),
          sourcePaymentId: payment.id,
          currency: payment.currency,
          ...(isTransfer
            ? { toAccount: settlement?.toAccount }
            : { paidBy: payment.paidBy, splitMode: payment.splitMode })
        };

        return { payments, transactions: [newTx, ...(p.transactions || [])] };
      });
    },
    [updateActiveProfile]
  );

  /** Cofa opłacenie: usuwa powiązaną transakcję i nieopłacony kolejny rachunek, który przy nim powstał. */
  const handleUndoPayPayment = useCallback(
    (paymentId: string) => {
      updateActiveProfile((p) => {
        const payment = p.payments.find((pay) => pay.id === paymentId);
        if (!payment || payment.status !== "Opłacono") return {};
        return {
          payments: p.payments
            .filter((pay) => !(pay.previousPaymentId === paymentId && pay.status === "Do opłacenia"))
            .map((pay) => (pay.id === paymentId ? { ...pay, status: "Do opłacenia" as const } : pay)),
          ...removeLinkedTransactions(p, paymentId)
        };
      });
    },
    [updateActiveProfile]
  );

  return {
    handleAddTransaction,
    handleUpdateTransaction,
    handleImportTransactions,
    handleReplaceTransactions,
    handleAddPayment,
    handleUpdatePayment,
    handleDeletePayment,
    handlePayPayment,
    handleUndoPayPayment
  };
}
