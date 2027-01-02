import { Settings, Lock, ArrowRight, Plus } from "lucide-react";
import { getLocalDateIso } from "../utils";
import { listWordRules } from "../services/smartRules";
import { SaldoMark } from "../components/ui/SaldoMark";
import { useApp } from "./providers/AppContext";
import React, { Suspense, useState, useEffect } from "react";
import { Profile, Payment, Goal } from "../types";
import { AppView } from "../uiTypes";
import type { SettingsTab } from "../components/settings/settingsTabs";
import { isPairedPhone } from "../services/exchange/phone";
import { PhoneExchangeStatus } from "../components/exchange/PhoneExchangeStatus";
import { DashboardView } from "../components/DashboardView";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { lazyView, preloadViewsWhenIdle } from "./lazyView";
import { ModernAvatar } from "../components/avatar/ModernAvatar";

const TransactionsView = lazyView(() => import("../components/TransactionsView").then(m => m.TransactionsView));
const PaymentsView = lazyView(() => import("../components/PaymentsView").then(m => m.PaymentsView));
const BudgetView = lazyView(() => import("../components/BudgetView").then(m => m.BudgetView));
const GoalsView = lazyView(() => import("../components/GoalsView").then(m => m.GoalsView));
const DebtsView = lazyView(() => import("../components/DebtsView").then(m => m.DebtsView));
const NetWorthView = lazyView(() => import("../components/wealth/NetWorthView").then(m => m.NetWorthView));
const AnalysisView = lazyView(() => import("../components/AnalysisView").then(m => m.AnalysisView));
const SettingsView = lazyView(() => import("../components/SettingsView").then(m => m.SettingsView));
const HelpView = lazyView(() => import("../components/HelpView").then(m => m.HelpView));

/** Widoki i działy ustawień, które w telefonie połączonym z komputerem są tylko podglądem. */
const PLAN_VIEWS: ReadonlySet<AppView> = new Set(["budget", "payments", "goals", "debts", "netWorth"]);
const PLAN_TABS: ReadonlySet<SettingsTab> = new Set(["profiles", "accounts", "categories", "automation"]);

function ViewFallback() {
  return (
    <div
      className="flex flex-col items-center justify-center py-24 min-h-[300px] text-center"
      role="status"
      aria-label="Ładowanie widoku..."
    >
      <div className="w-8 h-8 rounded-full border-2 border-brand/20 border-t-brand animate-spin mb-3" />
      <span className="text-xs font-bold text-text-muted">Ładowanie widoku...</span>
    </div>
  );
}

export function AppViewRouter({
  onOpenTxModal,
  onOpenBudgetModal,
  onOpenPaymentModal,
  onTriggerCalendarReminder,
  onOpenGoalModal,
  onOpenGoalDepositModal,
  onOpenProfileModal,
  onOpenPinModal,
  openModal
}: {
  onOpenTxModal: (tx?: import("../types").Transaction) => void;
  onOpenBudgetModal: () => void;
  onOpenPaymentModal: (payment?: Payment) => void;
  onTriggerCalendarReminder: (p: Payment) => void;
  onOpenGoalModal: () => void;
  onOpenGoalDepositModal: (goal: Goal, direction: "deposit" | "withdraw") => void;
  onOpenProfileModal: () => void;
  onOpenPinModal: () => void;
  openModal: import("../uiTypes").OpenModal;
}) {
  const {
    state, saveState,
    activeView, setActiveView,
    settingsTab, setSettingsTab,
    activeProfile,
    selectedDate, handlePrevMonth, handleNextMonth,
    handleUndoPayPayment,
    handleReplaceTransactions,
    handleUpdateTransaction,
    handleImportTransactions,
    makeUndoBackup,
    handleDeletePayment,
    handleAddPayment,
    handleAddInvestment,
    handleUpdateInvestment,
    handleDeleteInvestment,
    handleSaveOwnedAsset,
    handleDeleteOwnedAsset,
    handleDeleteGoal,
    handleSelectProfile,
    handleDeleteProfile,
    unlockedProfileId,
    handleSaveTransactionRules,
    handleSaveRecurringRules,
    handleAddSettlement,
    handleDeleteSettlement,
    handleSaveAccounts,
    handleSaveCategories,
    handleAddDebt,
    handleUpdateDebt,
    handleDeleteDebt,
    handleToggleDebtStatus,
    handleSavePayoffScenario,
    handleDeletePayoffScenario,
    handleExportData,
    handleResetData,
    handleImportLocalData,
    canUndoRestore,
    isDemoMode,
    handleUndoRestore,
    theme,
    handleThemeChange,
    handleUpdateProfile,
    handleApplySmartRulesBulk,
    handleTogglePlanItem,
    showToast,
    pendingImportFile, setPendingImportFile
  } = useApp();

  const onPrevMonth = handlePrevMonth;
  const onNextMonth = handleNextMonth;
  const onTogglePaymentStatus = (paymentId: string) => {
    const payment = activeProfile?.payments.find((p) => p.id === paymentId);
    if (!payment) return;
    if (payment.status !== "Opłacono") {
      openModal("payPayment", payment);
      return;
    }
    const hasTransaction = activeProfile?.transactions.some((tx) => tx.sourcePaymentId === paymentId);
    const hasNextPayment = activeProfile?.payments.some(
      (p) => p.previousPaymentId === paymentId && p.status === "Do opłacenia"
    );
    openModal("confirm", {
      title: "Cofnąć opłacenie?",
      message: [
        `Rachunek „${payment.name}” wróci na listę do opłacenia.`,
        hasTransaction ? "Powiązana transakcja zostanie usunięta, a saldo konta wróci do poprzedniego stanu." : "",
        hasNextPayment ? "Zniknie też kolejny rachunek, który powstał przy opłaceniu." : ""
      ].filter(Boolean).join(" "),
      confirmLabel: "Cofnij opłacenie",
      tone: "warning",
      onConfirm: () => handleUndoPayPayment(paymentId)
    });
  };
  const onChangeView = setActiveView;
  const onImportTransactions = handleImportTransactions;
  const onDeletePayment = handleDeletePayment;

  // SPRINT 36: Debt deep-link state
  const [targetDebtId, setTargetDebtId] = useState<string | undefined>(undefined);
  const [targetDebtTab, setTargetDebtTab] = useState<import("../components/debts/DebtDetailsModal").DebtDetailTab | undefined>(undefined);

  const handleNavigateToDebts = (debtId?: string, initialTab?: import("../components/debts/DebtDetailsModal").DebtDetailTab) => {
    setTargetDebtId(debtId);
    setTargetDebtTab(initialTab);
    setActiveView("debts");
  };
  const onAddInvestment = handleAddInvestment;
  const onDeleteGoal = handleDeleteGoal;
  const profiles = state.profiles;
  const activeProfileId = state.activeProfileId;
  // Zablokowany profil sam pokazuje okno odblokowania (AppContent).
  const onSelectProfile = handleSelectProfile;
  const onSaveTransactionRules = handleSaveTransactionRules;
  const onSaveRecurringRules = handleSaveRecurringRules;
  const onSaveAccounts = handleSaveAccounts;
  const onExportData = handleExportData;
  const onResetData = handleResetData;
  const onImportLocalData = handleImportLocalData;
  const onThemeChange = handleThemeChange;

  useEffect(() => preloadViewsWhenIdle(), []);

  useEffect(() => {
    if (isDemoMode || !window.electronAPI?.updateBadge || !activeProfile?.payments) return;
    
    // Obliczamy liczbę "zaległych" lub "na dziś" rachunków
    const todayStr = getLocalDateIso();
    const pendingCount = activeProfile.payments.filter(p => {
      if (p.status === "Opłacono") return false;
      return p.dueDate <= todayStr;
    }).length;

    window.electronAPI.updateBadge(pendingCount > 0 ? pendingCount.toString() : "");
  }, [activeProfile?.payments]);

  if (!activeProfile && activeView !== "settings") {
    if (profiles.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center p-12 text-center h-full min-h-[60vh] bg-surface/30 rounded-2xl m-4 border border-dashed border-border">
          <h2 className="text-2xl font-bold text-text-main mb-3">Rozpocznij z Saldo</h2>
          <p className="text-text-muted max-w-md mx-auto mb-8 text-sm">
            Nie masz jeszcze żadnego aktywnego profilu. Utwórz profil osobisty do własnych wydatków, lub profil wspólny, aby na bieżąco rozliczać się z partnerem.
          </p>
          <button 
            onClick={() => onOpenProfileModal()}
            className="bg-brand text-text-inverse px-6 py-3 rounded-xl font-bold hover:bg-brand-hover transition shadow-sm focus-visible:ring-2 focus-visible:ring-focus-ring cursor-pointer"
          >
            Utwórz nowy profil (Osobisty / Wspólny)
          </button>
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center justify-center p-6 sm:p-12 text-center h-full min-h-[60vh] max-w-4xl mx-auto">
        <div className="text-center space-y-2 mb-8">
          <div className="inline-flex p-3 bg-hero rounded-2xl mb-2">
            <SaldoMark className="w-10 h-10" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-text-main tracking-tight">Wybierz profil do pracy</h2>
          <p className="text-text-muted max-w-md mx-auto text-sm">
            Zalogowano pomyślnie. Wybierz profil z poniższej listy, z którego chcesz teraz korzystać:
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full max-w-2xl mx-auto mb-8">
          {profiles.map((p) => {
            const hasPin = Boolean(p.pinHash);
            const isShared = p.kind === "shared";
            return (
              <button
                key={p.id}
                onClick={() => onSelectProfile(p.id)}
                className="bg-surface hover:bg-surface-2 border border-border hover:border-brand/40 p-5 rounded-2xl text-left transition-all active:scale-[0.98] flex flex-col justify-between group shadow-xs hover:shadow-md cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <ModernAvatar iconId={p.avatar} colorId={p.color} size="md" className="group-hover:scale-105 transition-transform" />
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      {hasPin && (
                        <span className="px-2 py-0.5 bg-surface-2 border border-border rounded-lg text-xs font-medium text-text-muted flex items-center gap-1">
                          <Lock className="w-3 h-3 text-brand" /> PIN
                        </span>
                      )}
                      <span className={`px-2.5 py-0.5 rounded-lg text-xs font-bold ${
                        isShared 
                          ? "bg-brand-subtle text-brand border border-brand/20" 
                          : "bg-surface-2 text-text-muted border border-border"
                      }`}>
                        {isShared ? (p.partnerName ? `Wspólny (${p.partnerName})` : "Wspólny") : "Osobisty"}
                      </span>
                    </div>
                  </div>

                  <h3 className="text-lg font-bold text-text-main mt-4 group-hover:text-brand transition-colors truncate" title={p.name}>
                    {p.name}
                  </h3>
                  <p className="text-xs text-text-muted mt-1 truncate">
                    {p.transactions?.length || 0} transakcji • {p.currency || "PLN"}
                  </p>
                </div>

                <div className="mt-5 pt-3 border-t border-border/50 flex items-center justify-between text-xs font-bold text-brand">
                  <span>Otwórz ten profil</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </div>
              </button>
            );
          })}
        </div>

        <button
          onClick={() => onOpenProfileModal()}
          className="inline-flex items-center gap-2 bg-surface hover:bg-surface-2 border border-border text-text-main px-5 py-2.5 rounded-xl font-bold text-xs active:scale-[0.98] transition-all shadow-xs cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
          <Plus className="w-4 h-4 text-brand" />
          Utwórz nowy profil (Osobisty / Wspólny)
        </button>
      </div>
    );
  }

  const isPlanView = PLAN_VIEWS.has(activeView) || (activeView === "settings" && settingsTab !== null && PLAN_TABS.has(settingsTab));

  const renderView = () => {
    if (activeView === "settings") {
        return (
          <SettingsView
            tab={settingsTab}
            onTabChange={setSettingsTab}
            showToast={showToast}
            state={state}
            saveState={saveState}
            profiles={profiles}
            activeProfileId={activeProfileId}
            onSelectProfile={onSelectProfile}
            onUpdateProfile={handleUpdateProfile}
            onDeleteProfile={handleDeleteProfile}
            onOpenProfileModal={onOpenProfileModal}
            onOpenPinModal={onOpenPinModal}
            transactionRules={activeProfile ? listWordRules(activeProfile) : []}
            onSaveTransactionRules={handleSaveTransactionRules}
            recurringRules={activeProfile?.recurringRules || []}
            onSaveRecurringRules={handleSaveRecurringRules}
            onSaveAccounts={handleSaveAccounts}
            onSaveCategories={handleSaveCategories}
            onOpenExportReports={(tab) => openModal("exportReports", { initialTab: tab })}
            onOpenDataAuditor={() => openModal("dataAuditor")}
            onExportData={onExportData}
            onResetData={onResetData}
            onImportLocalData={onImportLocalData}
            isDemoMode={isDemoMode}
            onUndoRestore={canUndoRestore ? handleUndoRestore : undefined}
            theme={theme}
            onThemeChange={onThemeChange}
            unlockedProfileId={unlockedProfileId}
          />
        );
    }
    if (!activeProfile) return null;

    switch (activeView) {
      case "dashboard":
        return (
          <DashboardView
            profile={activeProfile}
            showToast={showToast}
            selectedDate={selectedDate}
            onPrevMonth={onPrevMonth}
            onNextMonth={onNextMonth}
            onTogglePaymentStatus={onTogglePaymentStatus}
            onOpenTxModal={onOpenTxModal}
            onOpenBudgetModal={onOpenBudgetModal}
            onOpenPaymentModal={onOpenPaymentModal}
            onOpenNetWorthModal={() => onChangeView("netWorth")}
            onOpenDataAuditor={() => openModal("dataAuditor")}
            onOpenFinancialSkills={() => openModal("financialSkills")}
            onTogglePlanItem={handleTogglePlanItem}
            onChangeView={onChangeView}
            onOpenBackupSettings={() => { setSettingsTab("backup"); onChangeView("settings"); }}
            recurringRules={activeProfile?.recurringRules || []}
            onAddSettlement={handleAddSettlement}
            onDeleteSettlement={handleDeleteSettlement}
            exchangeStatus={<PhoneExchangeStatus />}
          />
        );
      case "transactions":
        return (
          <TransactionsView
            profile={activeProfile}
            onOpenTxModal={onOpenTxModal}
            onReplaceTransactions={handleReplaceTransactions}
            onImportTransactions={onImportTransactions}
            onBeforeImport={makeUndoBackup}
            onApplySmartRulesBulk={handleApplySmartRulesBulk}
            onShowToast={showToast}
            onOpenSmartRulesManager={() => openModal("smartRulesManager")}
            onNavigateToDebts={handleNavigateToDebts}
            pendingImportFile={pendingImportFile}
            onConsumePendingImportFile={() => setPendingImportFile(null)}
          />
        );
      case "payments":
        return (
          <PaymentsView
            profile={activeProfile}
            selectedDate={selectedDate}
            recurringRules={state?.recurringRules || activeProfile?.recurringRules || []}
            onOpenPaymentModal={onOpenPaymentModal}
            onTogglePaymentStatus={onTogglePaymentStatus}
            onAddPayment={handleAddPayment}
            onDeletePayment={onDeletePayment}
            onTriggerCalendarReminder={onTriggerCalendarReminder}
          />
        );
      case "budget":
        return (
          <BudgetView
            profile={activeProfile}
            selectedDate={selectedDate}
            onPrevMonth={onPrevMonth}
            onNextMonth={onNextMonth}
            onOpenBudgetModal={onOpenBudgetModal}
          />
        );
      case "goals":
        return (
          <GoalsView
            profile={activeProfile}
            onOpenGoalModal={onOpenGoalModal}
            onOpenGoalDepositModal={onOpenGoalDepositModal}
            onDeleteGoal={onDeleteGoal}
            onEditGoal={(goal) => openModal("goal", goal)}
            onAddInvestment={onAddInvestment}
            onUpdateInvestment={handleUpdateInvestment}
            onDeleteInvestment={handleDeleteInvestment}
          />
        );
      case "debts":
        return (
          <DebtsView
            profile={activeProfile || undefined}
            initialDebtId={targetDebtId}
            initialDebtTab={targetDebtTab}
            onClearInitialDebt={() => {
              setTargetDebtId(undefined);
              setTargetDebtTab(undefined);
            }}
            onAddDebt={handleAddDebt}
            onUpdateDebt={handleUpdateDebt}
            onDeleteDebt={handleDeleteDebt}
            onToggleDebtStatus={handleToggleDebtStatus}
            onSavePayoffScenario={handleSavePayoffScenario}
            onDeletePayoffScenario={handleDeletePayoffScenario}
            onUpdateTransaction={handleUpdateTransaction}
            onOpenTxModal={onOpenTxModal}
            showToast={showToast}
          />
        );
      case "netWorth":
        return activeProfile ? (
          <NetWorthView
            profile={activeProfile}
            onChangeView={onChangeView}
            onSaveAsset={handleSaveOwnedAsset}
            onDeleteAsset={handleDeleteOwnedAsset}
            onOpenDebt={(debtId) => {
              handleNavigateToDebts(debtId);
            }}
          />
        ) : null;
      case "analysis":
        return (
          <AnalysisView
            profile={activeProfile}
            selectedDate={selectedDate}
            recurringRules={state?.recurringRules || activeProfile?.recurringRules || []}
            onPrevMonth={onPrevMonth}
            onNextMonth={onNextMonth}
            onChangeView={onChangeView}
            onOpenExportReports={() => openModal("exportReports", { initialTab: "pdf" })}
            onOpenFinancialSkills={() => openModal("financialSkills")}
            onOpenFinancialStory={(year, monthIdx) => openModal("financialStory", { year, monthIdx })}
            onOpenB2bTax={() => openModal("b2bTax")}
          />
        );
      case "help":
        return <HelpView onOpenTour={() => openModal("tour")} />;
      default:
        return null;
    }
  };

  // Bez animacji wyjścia: `AnimatePresence mode="wait"` przy szybkim klikaniu w menu potrafiło nie doczekać się jej końca
  // i zostawić na ekranie poprzedni widok. Wejście jest w CSS, więc nie przycina się, gdy widok jeszcze liczy.
  return (
    <div
      key={activeView}
      className="view-enter w-full min-h-full flex flex-col min-w-0"
    >
      <ErrorBoundary
        resetKeys={[activeView]}
        showHomeButton={activeView !== "dashboard"}
        onNavigateHome={() => setActiveView("dashboard")}
        title="Nie udało się załadować widoku"
        message="Wystąpił błąd podczas renderowania wybranego widoku. Twoje dane lokalne są bezpieczne."
      >
        {isPairedPhone(state) && isPlanView && (
          <p role="note" id="phone-plan-note" className="mb-4 rounded-xl bg-surface-2 p-3 text-sm text-text-main">
            Plan prowadzisz na komputerze. Tutaj możesz go obejrzeć{activeView === "payments" ? " i oznaczyć rachunek jako opłacony" : ""}.
          </p>
        )}
        <Suspense fallback={<ViewFallback />}>
          {renderView()}
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
