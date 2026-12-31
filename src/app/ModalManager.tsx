import { useApp } from "./providers/AppContext";
import { getCategoryRules } from "../services/smartRules";
import React, { Suspense, lazy } from "react";
import { AnimatePresence } from "motion/react";
import { Profile, Goal, Payment } from "../types";
import { getLocalDateIso } from "../utils";
import { applyGoalTransferToProfile } from "../services/goalTransfers";
import { calculateSafeToSpend } from "../services/budgetCalculations";
import { ModalState } from "../uiTypes";
import { replaceWithUndo } from "../utils/transactionUndo";
import { splitTransaction, type SplitPart } from "../services/transactionSplit";
import { averageMonthlySpending } from "../services/budgetPlanning";
import { countEntries } from "../utils/format";
import { ENTRY_BLOCKED, isEditableOnPhone } from "../services/exchange/phone";
import { generateEntityId } from "../utils/id";
import { iconByCategory } from "../utils/categories";
import {
  TransactionModal,
  PaymentModal,
  GoalModal,
  GoalDepositModal,
  ProfileModal,
  PinModal,
  BudgetModal,
} from "../components/Modals";
import { PayPaymentModal } from "../components/PayPaymentModal";
import { ConfirmModal } from "../components/ConfirmModal";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { ModalFallback } from "../components/ModalFallback";

const CalendarReminderModal = lazy(() => import("../components/CalendarReminderModal").then(m => ({ default: m.CalendarReminderModal })));
const ChangelogModal = lazy(() => import("../components/ChangelogModal").then(m => ({ default: m.ChangelogModal })));
const SmartRulesManagerModal = lazy(() => import("../components/modals/SmartRulesManagerModal").then(m => ({ default: m.SmartRulesManagerModal })));
const ExportReportsModal = lazy(() => import("../components/modals/ExportReportsModal").then(m => ({ default: m.ExportReportsModal })));
const FinancialSkillsModal = lazy(() => import("../components/modals/FinancialSkillsModal").then(m => ({ default: m.FinancialSkillsModal })));
const FinancialStoryModal = lazy(() => import("../components/modals/FinancialStoryModal").then(m => ({ default: m.FinancialStoryModal })));
const DataAuditorModal = lazy(() => import("../components/modals/DataAuditorModal").then(m => ({ default: m.DataAuditorModal })));
const B2bTaxModal = lazy(() => import("../components/tax/B2bTaxModal").then(m => ({ default: m.B2bTaxModal })));
const TourModal = lazy(() => import("../components/tour/TourModal").then(m => ({ default: m.TourModal })));
const BugReportModal = lazy(() => import("../components/BugReportModal").then(m => ({ default: m.BugReportModal })));

export function ModalManager() {
  const {
    state, modalState, closeModal, activeProfile, isProfileLocked, setActiveView, setSettingsTab,
    handleAddTransaction, handleUpdateTransaction, handleReplaceTransactions, handleAddPayment, handleUpdatePayment, handlePayPayment, handleAddGoal, handleUpdateGoal, handleAddGoalDeposit,
    handleAddProfile, handleSetProfilePin, handleSaveBudgets,
    handleExportData,
    showToast,
    handleToggleSmartRule,
    handleDeleteSmartRule,
    handleSaveFinancialPlan,
    handleTogglePlanItem,
    handleDeleteFinancialPlan,
    handleApplyAuditRepair
  } = useApp();

  const editedTransactionId = modalState.type === "transaction" ? modalState.payload?.id : undefined;

  const onSaveTransaction = (data: any, splitParts?: SplitPart[]) => {
    if (splitParts?.length && activeProfile) {
      const saved = activeProfile.transactions.find((tx) => tx.id === editedTransactionId);
      const { needsReview: _needsReview, ...whole } = { ...saved, ...data, id: saved?.id ?? generateEntityId("transaction") };
      const parts = splitTransaction(whole, splitParts);
      replaceWithUndo({
        replace: handleReplaceTransactions,
        showToast,
        profileId: activeProfile.id,
        removed: saved ? [saved] : [],
        added: parts,
        message: `Zapisano podział na ${countEntries(parts.length)}.`
      });
      closeModal();
      return;
    }
    // Brak "id" w payloadzie = nowy wpis wypełniony wstępnie, nie edycja.
    if (modalState.type === "transaction" && modalState.payload?.id) {
      handleUpdateTransaction(modalState.payload.id, data);
    } else {
      handleAddTransaction(data);
    }
    // Okno zamyka się samo, bo po zapisie może jeszcze zapytać o regułę dla tej nazwy.
  };

  const onDeleteTransaction = () => {
    // Usuwany jest zapisany wpis: payload okna może być niepełny.
    const saved = activeProfile?.transactions.find((tx) => tx.id === editedTransactionId);
    if (activeProfile && saved) {
      replaceWithUndo({
        replace: handleReplaceTransactions,
        showToast,
        profileId: activeProfile.id,
        removed: [saved],
        added: [],
        message: "Usunięto 1 wpis."
      });
    }
    closeModal();
  };

  const onSavePayment = (data: any) => {
    if (modalState.type === "payment" && modalState.payload?.id) {
      handleUpdatePayment(modalState.payload.id, data);
    } else {
      handleAddPayment(data);
    }
    closeModal();
  };
  const onSaveGoal = (data: { name: string; target: number; targetDate?: string }) => {
    if (modalState.type === "goal" && modalState.payload?.id) {
      handleUpdateGoal(modalState.payload.id, data);
    } else {
      handleAddGoal(data);
    }
    closeModal();
  };
  const onSaveGoalDeposit = (amount: number, goal: Goal) => { handleAddGoalDeposit(goal, amount); closeModal(); };
  const getSafeToSpendAfterDeposit = (goalId: string, amount: number) => {
    if (!activeProfile) return 0;
    const afterDeposit = applyGoalTransferToProfile(activeProfile, goalId, amount, getLocalDateIso());
    return calculateSafeToSpend(afterDeposit, activeProfile.recurringRules || []).safeToSpend;
  };
  const onSaveProfile = (data: any) => { handleAddProfile(data); closeModal(); };
  const onSavePin = async (pin: string) => {
    try {
      await handleSetProfilePin(pin);
    } catch (err) {
      // Profil zablokował się przy otwartym oknie: PIN-u nie zmieniamy, zostaje prośba o obecny.
      showToast(err instanceof Error ? err.message : "Nie udało się zapisać PIN-u.", "error");
    }
    closeModal();
  };
  const onSaveBudgets = (budgets: any) => { handleSaveBudgets(budgets); closeModal(); };

  const isLockedEntry =
    modalState.type === "transaction" && Boolean(modalState.payload?.id) && activeProfile !== null &&
    !isEditableOnPhone(state, activeProfile, modalState.payload!.id!);

  return (
    <AnimatePresence>
      {modalState.type === "transaction" && activeProfile && (
        <TransactionModal
          isOpen={true}
          onClose={closeModal}
          activeProfile={activeProfile}
          initialData={modalState.payload}
          onSave={onSaveTransaction}
          onDelete={onDeleteTransaction}
          lockedReason={isLockedEntry ? ENTRY_BLOCKED : undefined}
        />
      )}
      {modalState.type === "payment" && (
        <PaymentModal
          isOpen={true}
          onClose={closeModal}
          initialData={modalState.payload}
          onSave={onSavePayment}
        />
      )}
      {modalState.type === "payPayment" && activeProfile && (
        <PayPaymentModal
          payment={modalState.payload}
          profile={activeProfile}
          onClose={closeModal}
          onConfirm={(settlement) => {
            handlePayPayment(modalState.payload.id, settlement);
            closeModal();
          }}
        />
      )}
      {modalState.type === "goal" && (
        <GoalModal
          isOpen={true}
          onClose={closeModal}
          onSave={onSaveGoal}
          initialData={modalState.payload}
          currency={modalState.payload?.currency || activeProfile?.currency}
        />
      )}
      {modalState.type === "goalDeposit" && (
        <GoalDepositModal
          isOpen={true}
          initialDirection={modalState.payload.direction}
          goalName={modalState.payload.goal.name}
          saved={modalState.payload.goal.saved}
          target={modalState.payload.goal.target}
          currency={modalState.payload.goal.currency || activeProfile?.currency}
          profileCurrency={activeProfile?.currency}
          getSafeToSpendAfter={(amount) => getSafeToSpendAfterDeposit(modalState.payload.goal.id, amount)}
          onClose={closeModal}
          onSave={(amount) => onSaveGoalDeposit(amount, modalState.payload.goal)}
        />
      )}
      {modalState.type === "profile" && (
        <ProfileModal
          isOpen={true}
          onClose={closeModal}
          onSave={onSaveProfile}
          showToast={showToast}
        />
      )}
      {modalState.type === "pin" && (
        <PinModal
          isOpen={true}
          onClose={closeModal}
          onSave={onSavePin}
          onExportData={handleExportData}
        />
      )}
      {modalState.type === "budget" && activeProfile && (
        <BudgetModal
          isOpen={true}
          currentBudgets={activeProfile.budgets}
          currency={activeProfile.currency}
          averages={averageMonthlySpending(activeProfile, new Date())}
          onClose={closeModal}
          onSave={onSaveBudgets}
        />
      )}
      {modalState.type === "calendarReminder" && (
        <ErrorBoundary onReset={closeModal} title="Nie udało się załadować przypomnień kalendarza">
          <Suspense fallback={<ModalFallback />}>
            <CalendarReminderModal
              isOpen={true}
              payment={(modalState as any).payload ?? null}
              onClose={closeModal}
              onSaved={(message) => showToast(message, "success")}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {modalState.type === "smartRulesManager" && activeProfile && (
        <ErrorBoundary onReset={closeModal} title="Nie udało się załadować menedżera reguł">
          <Suspense fallback={<ModalFallback />}>
            <SmartRulesManagerModal
              isOpen={true}
              onClose={closeModal}
              rules={getCategoryRules(activeProfile)}
              onToggleRule={handleToggleSmartRule}
              onDeleteRule={handleDeleteSmartRule}
              getCategoryName={(id) => {
                const icon = iconByCategory[id];
                return icon ? `${icon} ${id}` : id;
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {modalState.type === "changelog" && (
        <ErrorBoundary onReset={closeModal} title="Nie udało się załadować historii zmian">
          <Suspense fallback={<ModalFallback />}>
            <ChangelogModal
              isOpen={true}
              onClose={closeModal}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {modalState.type === "confirm" && (
        <ConfirmModal
          isOpen={true}
          onClose={closeModal}
          payload={modalState.payload}
        />
      )}
      {modalState.type === "exportReports" && activeProfile && (
        <ErrorBoundary onReset={closeModal} title="Nie udało się załadować centrum raportów">
          <Suspense fallback={<ModalFallback />}>
            <ExportReportsModal
              isOpen={true}
              onClose={closeModal}
              activeProfile={activeProfile}
              initialTab={modalState.payload?.initialTab}
              onOpenBackupSettings={() => {
                closeModal();
                setSettingsTab("backup");
                setActiveView("settings");
              }}
              showToast={showToast}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {modalState.type === "financialSkills" && activeProfile && (
        <ErrorBoundary onReset={closeModal} title="Nie udało się załadować umiejętności finansowych">
          <Suspense fallback={<ModalFallback />}>
            <FinancialSkillsModal
              isOpen={true}
              onClose={closeModal}
              profile={activeProfile}
              onSavePlan={handleSaveFinancialPlan}
              onTogglePlanItem={handleTogglePlanItem}
              onDeletePlan={handleDeleteFinancialPlan}
              onCreateGoal={handleAddGoal}
              showToast={showToast}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {modalState.type === "financialStory" && activeProfile && (
        <ErrorBoundary onReset={closeModal} title="Nie udało się załadować podsumowania Saldo Wrapped">
          <Suspense fallback={<ModalFallback />}>
            <FinancialStoryModal
              isOpen={true}
              onClose={closeModal}
              profile={activeProfile}
              initialYear={modalState.payload?.year}
              initialMonthIdx={modalState.payload?.monthIdx}
              showToast={showToast}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {modalState.type === "dataAuditor" && activeProfile && (
        <ErrorBoundary onReset={closeModal} title="Nie udało się załadować audytora bazy danych">
          <Suspense fallback={<ModalFallback />}>
            <DataAuditorModal
              isOpen={true}
              onClose={closeModal}
              profile={activeProfile}
              onApplyRepair={handleApplyAuditRepair}
              showToast={showToast}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {modalState.type === "b2bTax" && activeProfile && (
        <ErrorBoundary onReset={closeModal} title="Nie udało się załadować kalkulatora podatkowego B2B">
          <Suspense fallback={<ModalFallback />}>
            <B2bTaxModal
              isOpen={true}
              onClose={closeModal}
              profile={activeProfile}
              initialRevenue={modalState.payload?.initialRevenue}
              initialCosts={modalState.payload?.initialCosts}
              showToast={showToast}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {modalState.type === "tour" && activeProfile && !isProfileLocked && (
        <ErrorBoundary onReset={closeModal} title="Nie udało się załadować samouczka">
          <Suspense fallback={<ModalFallback />}>
            <TourModal
              currency={activeProfile.currency || "PLN"}
              onClose={closeModal}
              onNavigate={(view, settingsTab) => {
                if (settingsTab) setSettingsTab(settingsTab);
                setActiveView(view);
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {modalState.type === "bugReport" && (
        <ErrorBoundary onReset={closeModal} title="Nie udało się załadować formularza zgłoszeń">
          <Suspense fallback={<ModalFallback />}>
            <BugReportModal
              isOpen={true}
              onClose={closeModal}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </AnimatePresence>
  );
}
