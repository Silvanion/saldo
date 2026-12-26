import { Profile, Transaction, Payment, Goal, BankAccount } from "../types";
import { checkDuplicate } from "./duplicateDetector";
import { autoCategorizeDetailed } from "./autoCategorizer";
import { findMatchingRule, getCategoryRules } from "./smartRules";
import { formatDate } from "../utils/date";
import { formatMoney } from "../utils/format";
import { generateEntityId } from "../utils/id";

export type AuditIssueType =
  | "duplicate"
  | "orphaned_account"
  | "missing_category"
  | "date_anomaly"
  | "unlinked_payment"
  | "goal_desync";

export type AuditSeverity = "critical" | "warning" | "info";

export interface DataAuditIssue {
  id: string;
  type: AuditIssueType;
  severity: AuditSeverity;
  title: string;
  description: string;
  suggestedActionLabel: string;
  targetEntityId: string;
  metadata?: Record<string, any>;
}

export interface DataAuditReport {
  healthScore: number; // 0..100
  status: "perfect" | "good" | "needs_attention" | "critical";
  issues: DataAuditIssue[];
  issuesCount: number;
  scannedCounts: {
    transactions: number;
    payments: number;
    accounts: number;
    goals: number;
  };
}

const hasNoCategory = (tx: Transaction) =>
  ["", "brak", "bez kategorii"].includes(tx.category?.trim().toLowerCase() || "");

/** Duplikat i datę rozstrzyga człowiek: dwa takie same zakupy mogą być prawdziwe, a właściwej daty Saldo nie zna. */
export const needsDecision = (issue: DataAuditIssue) => issue.type === "duplicate" || issue.type === "date_anomaly";

export function runDataAudit(profile: Profile): DataAuditReport {
  const issues: DataAuditIssue[] = [];
  const transactions = profile.transactions || [];
  const payments = profile.payments || [];
  const accounts = profile.accounts || [];
  const goals = profile.goals || [];

  const knownAccountNames = new Set<string>();
  // Wpisy usuniętego konta zostały w historii celowo; przypisanie ich do innego zmieniłoby jego saldo.
  (profile.removedAccounts || []).forEach((name) => knownAccountNames.add(name.trim().toLowerCase()));
  accounts.forEach((acc) => {
    if (acc.name) knownAccountNames.add(acc.name.trim().toLowerCase());
  });

  // 1. Audit Transactions: Duplicates, Orphaned Accounts, Missing Categories, Date Anomalies
  const seenTxIds = new Set<string>();
  const duplicatePairIds = new Set<string>();

  // Pre-index transactions by currency, type, and rounded amount to eliminate O(N^2) full-array scans
  interface IndexedTx {
    tx: Transaction;
    index: number;
  }
  const txCandidatesByBucket = new Map<string, IndexedTx[]>();
  for (let idx = 0; idx < transactions.length; idx++) {
    const t = transactions[idx];
    const amt = Math.round((Number(t.amount) || 0) * 100);
    const bucketKey = `${t.currency || "PLN"}_${t.type}_${amt}`;
    const list = txCandidatesByBucket.get(bucketKey);
    if (!list) {
      txCandidatesByBucket.set(bucketKey, [{ tx: t, index: idx }]);
    } else {
      list.push({ tx: t, index: idx });
    }
  }

  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i];
    seenTxIds.add(tx.id);

    // Duplicate check using O(1) bucket candidates
    if (!duplicatePairIds.has(tx.id)) {
      const amt = Math.round((Number(tx.amount) || 0) * 100);
      const bucketKey = `${tx.currency || "PLN"}_${tx.type}_${amt}`;
      const bucket = txCandidatesByBucket.get(bucketKey);

      if (bucket && bucket.length > 1) {
        const remaining = bucket.filter(item => item.index > i).map(item => item.tx);
        if (remaining.length > 0) {
          const dupResult = checkDuplicate(tx, remaining);
          if (dupResult.isLikelyDuplicate && dupResult.matchedTransactionId) {
            duplicatePairIds.add(dupResult.matchedTransactionId);
            issues.push({
              id: `dup-${tx.id}-${dupResult.matchedTransactionId}`,
              type: "duplicate",
              severity: "warning",
              title: `Możliwy duplikat: ${tx.name}`,
              description: `Dwa podobne wpisy na ${formatMoney(Number(tx.amount) || 0, tx.currency || profile.currency)}, ${formatDate(tx.isoDate)}. Jeśli to dwa osobne zakupy, wybierz „To nie błąd”.`,
              suggestedActionLabel: "Usuń drugi wpis",
              targetEntityId: dupResult.matchedTransactionId,
              metadata: {
                originalTxId: tx.id,
                duplicateTxId: dupResult.matchedTransactionId,
                amount: tx.amount
              }
            });
          }
        }
      }
    }

    // Orphaned Account check
    const txAccount = tx.account?.trim() || "";
    if (!txAccount || (accounts.length > 0 && !knownAccountNames.has(txAccount.toLowerCase()))) {
      issues.push({
        id: `orphan-acc-${tx.id}`,
        type: "orphaned_account",
        severity: "warning",
        title: `Wpis bez istniejącego konta: ${tx.name}`,
        description: txAccount
          ? `Konta „${txAccount}” nie ma na liście kont.`
          : "Wpis nie ma konta.",
        suggestedActionLabel: accounts[0] ? `Przypisz do: ${accounts[0].name}` : "Utwórz konto i przypisz",
        targetEntityId: tx.id,
        metadata: {
          currentAccount: txAccount
        }
      });
    }

    // Missing Category check
    if (tx.type !== "transfer" && hasNoCategory(tx)) {
      issues.push({
        id: `cat-${tx.id}`,
        type: "missing_category",
        severity: "info",
        title: `Wpis bez kategorii: ${tx.name}`,
        description: "Nie wejdzie do budżetu ani do podziału wydatków.",
        suggestedActionLabel: "Dopasuj kategorię",
        targetEntityId: tx.id,
        metadata: {
          txName: tx.name
        }
      });
    }

    // Date Anomaly check
    if (!tx.isoDate) {
      issues.push({
        id: `date-empty-${tx.id}`,
        type: "date_anomaly",
        severity: "critical",
        title: `Wpis bez daty: ${tx.name}`,
        description: "Bez daty wpis nie trafi do żadnego miesiąca.",
        suggestedActionLabel: "Ustaw dzisiejszą datę",
        targetEntityId: tx.id
      });
    } else {
      const year = new Date(`${tx.isoDate}T12:00:00`).getFullYear();
      const currentYear = new Date().getFullYear();
      if (isNaN(year) || year < 2000 || year > currentYear + 1) {
        issues.push({
          id: `date-invalid-${tx.id}`,
          type: "date_anomaly",
          severity: "warning",
          title: `Nietypowa data: ${tx.name} (${tx.isoDate})`,
          description: "Rok wygląda na pomyłkę.",
          suggestedActionLabel: "Ustaw bieżący rok",
          targetEntityId: tx.id,
          metadata: {
            invalidYear: year,
            isoDate: tx.isoDate
          }
        });
      }
    }
  }

  // 2. Audit Payments: Paid bills without matching expense transaction in that month
  for (const payment of payments) {
    if (payment.status === "Opłacono" && payment.dueDate) {
      const pYearMonth = payment.dueDate.slice(0, 7); // "YYYY-MM"
      const pAmount = Math.abs(Number(payment.amount)) || 0;

      const hasMatchingTx = transactions.some((tx) => {
        // Kwota, data i typ mogą się różnić od rachunku (inna kwota, zapłata w innym miesiącu, spłata własnej karty).
        if (tx.sourcePaymentId === payment.id) return true;
        if (tx.type !== "expense") return false;
        if (!tx.isoDate || !tx.isoDate.startsWith(pYearMonth)) return false;
        const txAmt = Math.abs(Number(tx.amount)) || 0;
        return Math.abs(txAmt - pAmount) < 0.01;
      });

      if (!hasMatchingTx && pAmount > 0) {
        issues.push({
          id: `unlinked-pay-${payment.id}`,
          type: "unlinked_payment",
          severity: "info",
          title: `Opłacony rachunek bez wydatku: ${payment.name}`,
          description: `${formatMoney(pAmount, payment.currency || profile.currency)}, termin ${formatDate(payment.dueDate)}. W Transakcjach nie ma takiego wydatku.`,
          suggestedActionLabel: "Dodaj wydatek",
          targetEntityId: payment.id,
          metadata: {
            paymentName: payment.name,
            amount: pAmount,
            dueDate: payment.dueDate,
            category: payment.category || "Dom i rachunki"
          }
        });
      }
    }
  }

  // 3. Audit Goals: Desynchronized savings vs sum of transfers
  for (const goal of goals) {
    if (goal.transfers && goal.transfers.length > 0) {
      const transfersSum = goal.transfers.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
      const currentSaved = Number(goal.saved) || 0;
      if (Math.abs(transfersSum - currentSaved) > 0.01) {
        issues.push({
          id: `goal-desync-${goal.id}`,
          type: "goal_desync",
          severity: "info",
          title: `Kwota celu nie zgadza się z historią: ${goal.name}`,
          description: `Zapisano ${formatMoney(currentSaved, goal.currency || profile.currency)}, a suma wpłat i wypłat to ${formatMoney(transfersSum, goal.currency || profile.currency)}.`,
          suggestedActionLabel: "Ustaw sumę z historii",
          targetEntityId: goal.id,
          metadata: {
            transfersSum,
            currentSaved
          }
        });
      }
    }
  }

  // Calculate Health Score
  // Base 100, critical -15, warning -5, info -2
  let penalty = 0;
  for (const issue of issues) {
    if (issue.severity === "critical") penalty += 15;
    else if (issue.severity === "warning") penalty += 5;
    else if (issue.severity === "info") penalty += 2;
  }

  const healthScore = Math.max(0, Math.min(100, 100 - penalty));

  let status: DataAuditReport["status"] = "perfect";
  if (healthScore >= 95) status = "perfect";
  else if (healthScore >= 80) status = "good";
  else if (healthScore >= 50) status = "needs_attention";
  else status = "critical";

  return {
    healthScore,
    status,
    issues,
    issuesCount: issues.length,
    scannedCounts: {
      transactions: transactions.length,
      payments: payments.length,
      accounts: accounts.length,
      goals: goals.length
    }
  };
}

/**
 * Naprawia pojedynczą wykrytą anomalię w profilu.
 */
export function repairAuditIssue(profile: Profile, issueId: string): Profile {
  const report = runDataAudit(profile);
  const issue = report.issues.find((i) => i.id === issueId);
  if (!issue) return profile;

  let newTransactions = [...(profile.transactions || [])];
  let newPayments = [...(profile.payments || [])];
  let newGoals = [...(profile.goals || [])];
  let newAccounts = [...(profile.accounts || [])];

  const defaultAccountName =
    newAccounts[0]?.name || "Główne";

  if (issue.type === "duplicate") {
    // Target is duplicateTxId to delete
    newTransactions = newTransactions.filter((t) => t.id !== issue.targetEntityId);
  } else if (issue.type === "orphaned_account") {
    // If user has 0 accounts, create a default one
    if (newAccounts.length === 0) {
      newAccounts = [
        {
          id: "acc-default",
          name: "Główne",
          bankName: "Konto Główne",
          hasCreditLimit: false,
          creditLimit: 0
        }
      ];
    }
    newTransactions = newTransactions.map((t) => {
      if (t.id === issue.targetEntityId) {
        return { ...t, account: defaultAccountName };
      }
      return t;
    });
  } else if (issue.type === "missing_category") {
    // Smart categorize using rules or heuristics
    newTransactions = newTransactions.map((t) => {
      if (t.id === issue.targetEntityId) {
        const smartRule = findMatchingRule(t, getCategoryRules(profile));
        const category = smartRule?.action?.categoryId || autoCategorizeDetailed(t.name || "", {
          history: profile.transactions.filter((other) => other.id !== t.id && !hasNoCategory(other)),
          fallback: "Inne",
          type: t.type
        }).category;
        return { ...t, category };
      }
      return t;
    });
  } else if (issue.type === "date_anomaly") {
    const today = new Date().toISOString().slice(0, 10);
    newTransactions = newTransactions.map((t) => {
      if (t.id === issue.targetEntityId) {
        if (!t.isoDate) return { ...t, isoDate: today };
        const parts = t.isoDate.split("-");
        const curYear = new Date().getFullYear();
        if (parts.length === 3) {
          return { ...t, isoDate: `${curYear}-${parts[1]}-${parts[2]}` };
        }
        return { ...t, isoDate: today };
      }
      return t;
    });
  } else if (issue.type === "unlinked_payment") {
    const payment = newPayments.find((p) => p.id === issue.targetEntityId);
    if (payment) {
      const newTx: Transaction = {
        id: generateEntityId('heal'),
        name: `Opłata: ${payment.name}`,
        amount: Math.abs(Number(payment.amount)) || 0,
        type: "expense",
        category: payment.category || "Dom i rachunki",
        isoDate: payment.dueDate || new Date().toISOString().slice(0, 10),
        account: defaultAccountName,
        currency: payment.currency || profile.currency || "PLN",
        sourcePaymentId: payment.id
      };
      newTransactions.push(newTx);
    }
  } else if (issue.type === "goal_desync") {
    const goal = newGoals.find((g) => g.id === issue.targetEntityId);
    if (goal && goal.transfers) {
      const sum = goal.transfers.reduce((s, t) => s + (Number(t.amount) || 0), 0);
      newGoals = newGoals.map((g) => {
        if (g.id === goal.id) {
          return { ...g, saved: sum };
        }
        return g;
      });
    }
  }

  return {
    ...profile,
    transactions: newTransactions,
    payments: newPayments,
    goals: newGoals,
    accounts: newAccounts
  };
}

/** Poprawia wskazane problemy naraz, bez tych, które wymagają decyzji (`needsDecision`). */
export function repairAuditIssues(profile: Profile, issues: DataAuditIssue[]): { updatedProfile: Profile; repairedCount: number } {
  const repairable = issues.filter((issue) => !needsDecision(issue));
  return {
    updatedProfile: repairable.reduce((current, issue) => repairAuditIssue(current, issue.id), profile),
    repairedCount: repairable.length
  };
}
