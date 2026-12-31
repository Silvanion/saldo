import { activeKeys, generateRandomSalt, deriveKeyFromPin } from "../services/crypto";
import { useCallback, useRef } from "react";
import { AppState, Profile, Transaction, Payment, Goal, Investment, CustomCategory, RecurringRule, TransactionRule, SmartRule, BankAccount, SettlementEntry, SupportedCurrency, OwnedAsset, DebtItem, DebtPayoffScenario, FinancialActionPlan } from "../types";
import { autoCategorizeTransaction, hashPin, getLocalDateIso } from "../utils";
import { applyGoalTransferToProfile } from "../services/goalTransfers";
import { changeProfileCurrency } from "../services/profileCurrency";
import { applySmartRulesToTransactions, getCategoryRules, saveListedRules } from "../services/smartRules";
import { applyCategoriesChange } from "../services/customCategories";
import type { ShowToast } from "./useToast";
import { applyAccountsChange, keepStatedBalances } from "../services/accountBalances";
import { recordNetWorth } from "../services/netWorthHistory";
import { applyRecurringRules } from "../services/recurringEngine";
import { useTransactionActions } from "./actions/useTransactionActions";
import { useDataSyncActions } from "./actions/useDataSyncActions";
import { generateEntityId } from "../utils/id";
import { explainPhoneBlock, isPairedPhone, PLAN_BLOCKED } from "../services/exchange/phone";

export type InvestmentInput = Pick<Investment, "name" | "amount" | "isoDate" | "type" | "currentValue" | "valueDate">;

interface UseAppActionsProps {
  state: AppState;
  saveState: (newState: AppState) => Promise<void>;
  /** Najnowszy stan przekazany do zapisu (może wyprzedzać `state` o jeden render). */
  getLatestState?: () => AppState;
  activeProfile: Profile | null;
  makeUndoBackup: () => void;
  undo?: () => Promise<boolean>;
  canUndo?: boolean;
  unlockProfile: (profileId: string) => void;
  lockProfile: () => void;
  setActiveView: (view: any) => void;
  setApiError?: (message: string | null) => void;
  showToast: ShowToast;
  openModal: (type: "confirm", payload: import("../uiTypes").ConfirmPayload) => void;
}

export function useAppActions({
  state,
  saveState,
  getLatestState,
  activeProfile,
  makeUndoBackup: makeSharedUndoBackup,
  undo,
  canUndo,
  unlockProfile,
  lockProfile,
  setActiveView,
  setApiError,
  showToast: showAnyToast,
  openModal
}: UseAppActionsProps) {
  // Telefon połączony z komputerem odrzuca zmiany planu; po odmowie nie może pojawić się „Zapisano”.
  const wasBlocked = useRef(false);
  const showToast = useCallback<typeof showAnyToast>(
    (...toast) => { if (!wasBlocked.current) showAnyToast(...toast); },
    [showAnyToast]
  );
  const persistState = useCallback(
    (nextState: AppState) => {
      try {
        void Promise.resolve(saveState(nextState)).catch((err) => {
          console.error("Failed to save application state:", err);
          setApiError?.("Nie udało się zapisać zmian na urządzeniu.");
        });
      } catch (err) {
        console.error("Failed to save application state:", err);
        setApiError?.("Nie udało się zapisać zmian na urządzeniu.");
      }
    },
    [saveState, setApiError]
  );

  const syncActions = useDataSyncActions({
    state,
    saveState,
    makeUndoBackup: makeSharedUndoBackup,
    undo,
    canUndo,
    lockProfile,
    setActiveView,
    showToast: showAnyToast,
    openModal
  });
  const { makeUndoBackup } = syncActions;

  /** Zmienia aktywny profil. `false` = telefon w parze nie może tego zmienić; `isTrusted` pomija to sprawdzenie. */
  const updateActiveProfile = useCallback(
    (updater: (profile: Profile) => Partial<Profile>, { isTrusted = false } = {}): boolean => {
      wasBlocked.current = false;
      if (!activeProfile) return true;
      const base = getLatestState ? getLatestState() : state;
      let hasChanges = false;
      const updatedProfiles = base.profiles.map((p) => {
        if (p.id === activeProfile.id) {
          const patch = updater(p);
          const keys = Object.keys(patch) as (keyof Profile)[];
          if (keys.length === 0) {
            return p;
          }
          let isChanged = false;
          for (const key of keys) {
            if (p[key] !== patch[key]) {
              isChanged = true;
              break;
            }
          }
          if (isChanged) {
            hasChanges = true;
            const patched = { ...p, ...patch };
            const updated = { ...patched, accounts: keepStatedBalances(p, patched) };
            // Bieżący miesiąc historii majątku nadąża za zmianami; pierwszy wpis tworzy handleRecordNetWorth.
            const today = getLocalDateIso();
            return updated.netWorthHistory?.some((snapshot) => snapshot.month === today.slice(0, 7))
              ? { ...updated, netWorthHistory: recordNetWorth(updated, today) }
              : updated;
          }
          return p;
        }
        return p;
      });

      if (!hasChanges) return true;
      const reason = isTrusted ? null : base.profiles.reduce<string | null>(
        (found, profile, index) => found ?? explainPhoneBlock(base, profile, updatedProfiles[index]), null
      );
      if (reason) {
        wasBlocked.current = true;
        showAnyToast(reason, "error");
        return false;
      }
      persistState({ ...base, profiles: updatedProfiles });
      return true;
    },
    [activeProfile, state, getLatestState, persistState, showAnyToast]
  );



  // === GOALS & INVESTMENTS ===
  const handleAddGoal = useCallback(
    (data: { name: string; target: number; targetDate?: string }) => {
      updateActiveProfile((p) => {
        const newGoal: Goal = {
          id: generateEntityId('goal'),
          name: data.name,
          target: data.target,
          targetDate: data.targetDate,
          saved: 0,
          currency: p.currency
        };
        return { goals: [...p.goals, newGoal] };
      });
    },
    [updateActiveProfile]
  );

  const handleUpdateGoal = useCallback(
    (goalId: string, data: { name: string; target: number; targetDate?: string }) => {
      updateActiveProfile((p) => ({
        goals: p.goals.map((g) =>
          g.id === goalId ? { ...g, name: data.name, target: data.target, targetDate: data.targetDate } : g
        )
      }));
    },
    [updateActiveProfile]
  );

  const handleDeleteGoal = useCallback(
    (goalId: string) => {
      const goal = activeProfile?.goals.find((g) => g.id === goalId);
      if (!goal) return;
      if ((Number(goal.saved) || 0) > 0) {
        setApiError?.("Nie można usunąć celu z wpłaconymi środkami. Najpierw wypłać oszczędności.");
        return;
      }
      openModal("confirm", {
        title: "Usunąć cel?",
        message: `Cel „${goal.name}” zniknie razem z historią wpłat.`,
        confirmLabel: "Usuń cel",
        tone: "danger",
        onConfirm: () =>
          updateActiveProfile((p) => ({
            // Wpłata mogła dojść, zanim padło potwierdzenie.
            goals: p.goals.filter((g) => g.id !== goalId || (Number(g.saved) || 0) > 0)
          }))
      });
    },
    [activeProfile, updateActiveProfile, setApiError, openModal]
  );

  const handleAddGoalDeposit = useCallback(
    (activeGoalForDeposit: Goal | null, amount: number, note?: string) => {
      if (!activeGoalForDeposit) return;
      const isoDate = getLocalDateIso();

      updateActiveProfile((p) =>
        applyGoalTransferToProfile(p, activeGoalForDeposit.id, amount, isoDate, { note })
      );
    },
    [updateActiveProfile]
  );

  const handleAddInvestment = useCallback(
    (data: InvestmentInput) => {
      updateActiveProfile((p) => ({
        investments: [{ ...data, id: generateEntityId('investment'), currency: p.currency }, ...p.investments]
      }));
    },
    [updateActiveProfile]
  );

  const handleUpdateInvestment = useCallback(
    (investmentId: string, data: InvestmentInput) => {
      updateActiveProfile((p) => ({
        investments: p.investments.map((i) => (i.id === investmentId ? { ...i, ...data } : i))
      }));
    },
    [updateActiveProfile]
  );

  const handleDeleteInvestment = useCallback(
    (investmentId: string) => {
      const investment = activeProfile?.investments.find((i) => i.id === investmentId);
      if (!investment) return;
      openModal("confirm", {
        title: "Usunąć wpis?",
        message: `Wpis „${investment.name}” zniknie z historii, a majątek zmniejszy się o jego kwotę.`,
        confirmLabel: "Usuń wpis",
        tone: "danger",
        onConfirm: () =>
          updateActiveProfile((p) => ({ investments: p.investments.filter((i) => i.id !== investmentId) }))
      });
    },
    [activeProfile, updateActiveProfile, openModal]
  );

  // === BUDGETS & RULES ===
  const handleSaveOwnedAsset = useCallback(
    (data: Omit<OwnedAsset, "id">, assetId?: string) => {
      updateActiveProfile((p) => {
        const assets = p.ownedAssets || [];
        return {
          ownedAssets: assetId
            ? assets.map((asset) => (asset.id === assetId ? { ...data, id: assetId } : asset))
            : [...assets, { ...data, id: generateEntityId("asset") }]
        };
      });
    },
    [updateActiveProfile]
  );

  const handleDeleteOwnedAsset = useCallback(
    (assetId: string) => {
      const asset = activeProfile?.ownedAssets?.find((item) => item.id === assetId);
      if (!asset) return;
      openModal("confirm", {
        title: "Usunąć z majątku?",
        message: `„${asset.name}” zniknie z listy, a majątek zmniejszy się o tę wartość.`,
        confirmLabel: "Usuń",
        tone: "danger",
        onConfirm: () => updateActiveProfile((p) => ({ ownedAssets: (p.ownedAssets || []).filter((item) => item.id !== assetId) }))
      });
    },
    [activeProfile, openModal, updateActiveProfile]
  );

  /** Zapisuje stan majątku za bieżący miesiąc. */
  const handleRecordNetWorth = useCallback(
    (todayStr: string = getLocalDateIso()) => {
      updateActiveProfile((p) => ({ netWorthHistory: recordNetWorth(p, todayStr) }));
    },
    [updateActiveProfile]
  );

  const handleSaveBudgets = useCallback(
    (budgets: Record<string, number>) => {
      updateActiveProfile(() => ({ budgets }));
    },
    [updateActiveProfile]
  );

  const handleSaveAccounts = useCallback(
    (accounts: BankAccount[]) => {
      updateActiveProfile((p) => applyAccountsChange(p, accounts));
    },
    [updateActiveProfile]
  );

  const handleSaveCategories = useCallback(
    (categories: CustomCategory[]) => {
      updateActiveProfile((p) => applyCategoriesChange(p, categories));
    },
    [updateActiveProfile]
  );

  const handleSaveRecurringRules = useCallback(
    (newRules: RecurringRule[]) => {
      updateActiveProfile(() => ({ recurringRules: newRules }));
    },
    [updateActiveProfile]
  );

  // Dopisuje transakcje z aktywnych reguł cyklicznych, których termin minął, bez nadrabiania wstecz
  // (terminy sprzed pierwszego uruchomienia reguły są tylko przesuwane). Identyfikatory transakcji są
  // deterministyczne (reguła + data), więc ponowne wywołanie niczego nie dubluje.
  const handleApplyDueRecurringRules = useCallback(
    (todayStr: string = getLocalDateIso()) => {
      updateActiveProfile((p) => {
        const rules = p.recurringRules || [];
        if (!rules.some((r) => r.isActive)) return {};
        const result = applyRecurringRules(rules, p.transactions || [], todayStr, { noBackfill: true });
        if (!result.hasChanges) return {};
        return {
          recurringRules: result.updatedRules,
          ...(result.generatedTransactions.length > 0
            ? { transactions: [...result.generatedTransactions, ...(p.transactions || [])] }
            : {})
        };
      }, { isTrusted: true });
    },
    [updateActiveProfile]
  );

  const handleSaveSmartRules = useCallback(
    (newRules: SmartRule[]) => {
      updateActiveProfile(() => ({ smartRules: newRules, transactionRules: [] }));
    },
    [updateActiveProfile]
  );

  const handleAddSmartRule = useCallback(
    (ruleData: Omit<SmartRule, "id" | "createdAt">) => {
      const newRule: SmartRule = {
        ...ruleData,
        id: generateEntityId('rule'),
        createdAt: new Date().toISOString()
      };
      updateActiveProfile((p) => ({
        smartRules: [...getCategoryRules(p), newRule],
        transactionRules: []
      }));
    },
    [updateActiveProfile]
  );

  const handleDeleteSmartRule = useCallback(
    (ruleId: string) => {
      updateActiveProfile((p) => ({
        smartRules: getCategoryRules(p).filter((r) => r.id !== ruleId),
        transactionRules: []
      }));
    },
    [updateActiveProfile]
  );

  const handleToggleSmartRule = useCallback(
    (ruleId: string) => {
      updateActiveProfile((p) => ({
        smartRules: getCategoryRules(p).map((r) =>
          r.id === ruleId ? { ...r, enabled: r.enabled === false } : r
        ),
        transactionRules: []
      }));
    },
    [updateActiveProfile]
  );

  const handleApplySmartRulesBulk = useCallback(
    (selectedTxIds?: string[]): { appliedCount: number } => {
      let appliedCount = 0;
      updateActiveProfile((p) => {
        const rules = getCategoryRules(p);
        const result = applySmartRulesToTransactions(p.transactions || [], rules, selectedTxIds);
        appliedCount = result.appliedCount;
        return {
          transactions: result.updatedTransactions
        };
      });
      return { appliedCount };
    },
    [updateActiveProfile]
  );

  const handleSaveTransactionRules = useCallback(
    (newRules: TransactionRule[]) => {
      updateActiveProfile((p) => ({ smartRules: saveListedRules(p, newRules), transactionRules: [] }));
    },
    [updateActiveProfile]
  );

  // === DEBT PORTFOLIO ACTIONS ===
  const handleAddDebt = useCallback(
    (debtData: Omit<DebtItem, "id" | "createdAt">) => {
      const newDebt: DebtItem = {
        ...debtData,
        id: generateEntityId('debt'),
        createdAt: new Date().toISOString()
      };
      updateActiveProfile((p) => ({
        debts: [newDebt, ...(p.debts || [])]
      }));
      showToast("Dodano nowe zobowiązanie do portfela", "success");
    },
    [updateActiveProfile, showToast]
  );

  const handleUpdateDebt = useCallback(
    (debtId: string, updates: Partial<DebtItem>) => {
      updateActiveProfile((p) => ({
        debts: (p.debts || []).map((d) =>
          d.id === debtId ? { ...d, ...updates, updatedAt: new Date().toISOString() } : d
        )
      }));
      showToast("Zaktualizowano dane zobowiązania", "success");
    },
    [updateActiveProfile, showToast]
  );

  const handleDeleteDebt = useCallback(
    (debtId: string) => {
      updateActiveProfile((p) => ({
        debts: (p.debts || []).filter((d) => d.id !== debtId)
      }));
      showToast("Usunięto zobowiązanie z portfela", "info");
    },
    [updateActiveProfile, showToast]
  );

  const handleToggleDebtStatus = useCallback(
    (debtId: string) => {
      let isNowClosed = false;
      updateActiveProfile((p) => ({
        debts: (p.debts || []).map((d) => {
          if (d.id === debtId) {
            const nextStatus = d.status === "closed" ? "active" : "closed";
            isNowClosed = nextStatus === "closed";
            return { ...d, status: nextStatus, updatedAt: new Date().toISOString() };
          }
          return d;
        })
      }));
      showToast(isNowClosed ? "Oznaczono jako spłacone / zamknięte" : "Przywrócono zobowiązanie jako aktywne", "info");
    },
    [updateActiveProfile, showToast]
  );

  const handleSavePayoffScenario = useCallback(
    (scenarioData: Omit<DebtPayoffScenario, "id" | "createdAt"> & { id?: string }) => {
      let isUpdate = false;
      let limitReached = false;

      updateActiveProfile((p) => {
        const existingScenarios = p.debtPayoffScenarios || [];
        if (scenarioData.id) {
          // Update existing
          isUpdate = true;
          return {
            debtPayoffScenarios: existingScenarios.map((s) =>
              s.id === scenarioData.id
                ? {
                    ...s,
                    ...scenarioData,
                    updatedAt: new Date().toISOString()
                  }
                : s
            )
          };
        }

        // New scenario: enforce max 5 limit
        if (existingScenarios.length >= 5) {
          limitReached = true;
          return {};
        }

        const newScenario: DebtPayoffScenario = {
          ...scenarioData,
          id: generateEntityId('scenario'),
          createdAt: new Date().toISOString()
        };

        return {
          debtPayoffScenarios: [newScenario, ...existingScenarios]
        };
      });

      if (limitReached) {
        showToast("Osiągnięto limit 5 zapisanych scenariuszy. Usuń jeden przed dodaniem nowego.", "error");
      } else if (isUpdate) {
        showToast("Zaktualizowano scenariusz spłaty", "success");
      } else {
        showToast("Zapisano nowy scenariusz spłaty", "success");
      }
    },
    [updateActiveProfile, showToast]
  );

  const handleDeletePayoffScenario = useCallback(
    (scenarioId: string) => {
      updateActiveProfile((p) => ({
        debtPayoffScenarios: (p.debtPayoffScenarios || []).filter((s) => s.id !== scenarioId)
      }));
      showToast("Usunięto scenariusz spłaty", "info");
    },
    [updateActiveProfile, showToast]
  );

  const handleAddSettlement = useCallback(
    (entry: { amount: number; isoDate: string; note?: string }) => {
      const newSettlement: SettlementEntry = {
        id: generateEntityId('settlement'),
        amount: entry.amount,
        isoDate: entry.isoDate,
        note: entry.note,
        createdAt: new Date().toISOString()
      };
      updateActiveProfile((p) => ({
        settlements: [newSettlement, ...(p.settlements || [])]
      }));
    },
    [updateActiveProfile]
  );

  const handleDeleteSettlement = useCallback(
    (settlementId: string) => {
      updateActiveProfile((p) => ({
        settlements: (p.settlements || []).filter((s) => s.id !== settlementId)
      }));
    },
    [updateActiveProfile]
  );

  const handleSaveFinancialPlan = useCallback(
    (plan: FinancialActionPlan) => {
      updateActiveProfile((p) => {
        const existing = p.financialPlans || [];
        const index = existing.findIndex((pl) => pl.id === plan.id);
        const updatedPlans =
          index >= 0
            ? existing.map((pl) => (pl.id === plan.id ? plan : pl))
            : [plan, ...existing];
        return { financialPlans: updatedPlans };
      });
      showToast?.("Zapisano plan działania.", "success");
    },
    [updateActiveProfile, showToast]
  );

  const handleTogglePlanItem = useCallback(
    (planId: string, itemId: string) => {
      updateActiveProfile((p) => {
        const plans = (p.financialPlans || []).map((plan) => {
          if (plan.id !== planId) return plan;
          const updatedItems = plan.items.map((it) => {
            if (it.id !== itemId) return it;
            const completed = !it.completed;
            return {
              ...it,
              completed,
              completedAt: completed ? new Date().toISOString() : undefined,
            };
          });
          const allCompleted = updatedItems.length > 0 && updatedItems.every((it) => it.completed);
          return {
            ...plan,
            items: updatedItems,
            status: allCompleted ? ("completed" as const) : ("in_progress" as const),
            updatedAt: new Date().toISOString(),
          };
        });
        return { financialPlans: plans };
      });
    },
    [updateActiveProfile]
  );

  const handleDeleteFinancialPlan = useCallback(
    (planId: string) => {
      updateActiveProfile((p) => ({
        financialPlans: (p.financialPlans || []).filter((pl) => pl.id !== planId),
      }));
      showToast?.("Usunięto plan działania.", "info");
    },
    [updateActiveProfile, showToast]
  );

  const handleUpdateFinancialPlanStatus = useCallback(
    (planId: string, status: "in_progress" | "completed" | "paused") => {
      updateActiveProfile((p) => ({
        financialPlans: (p.financialPlans || []).map((pl) =>
          pl.id === planId ? { ...pl, status, updatedAt: new Date().toISOString() } : pl
        ),
      }));
    },
    [updateActiveProfile]
  );

  const handleSelectProfile = useCallback(
    (profileId: string) => {
      const nextProfile = state.profiles.find((p) => p.id === profileId);
      if (nextProfile) {
        persistState({ ...state, activeProfileId: profileId });
        if (!nextProfile.pinHash) {
          unlockProfile(profileId);
        }
        setActiveView("dashboard");
      }
    },
    [state, persistState, unlockProfile, setActiveView]
  );

  const handleSwitchProfile = useCallback(() => {
    persistState({ ...state, activeProfileId: null });
    setActiveView("dashboard");
  }, [state, persistState, setActiveView]);

  const handleDeleteProfile = useCallback(
    (profileId: string) => {
      if (isPairedPhone(state)) {
        showAnyToast(PLAN_BLOCKED, "error");
        return;
      }
      const remainingProfiles = state.profiles.filter((p) => p.id !== profileId);
      
      let nextActiveId = state.activeProfileId;
      if (nextActiveId === profileId) {
        nextActiveId = remainingProfiles.length > 0 ? remainingProfiles[0].id : null;
      }

      const updatedState = {
        ...state,
        profiles: remainingProfiles,
        activeProfileId: nextActiveId
      };
      
      makeUndoBackup();
      persistState(updatedState);
      
      if (activeKeys[profileId]) {
         delete activeKeys[profileId];
      }
      
      if (nextActiveId) {
         setActiveView("dashboard");
      }
    },
    [state, persistState, makeUndoBackup, setActiveView, showAnyToast]
  );

  const handleUpdateProfile = useCallback(
    async (profileId: string, data: { name: string; kind: "personal" | "shared"; partnerName: string; avatar: string; color?: string; currency: SupportedCurrency }) => {
      if (isPairedPhone(state)) {
        showAnyToast(PLAN_BLOCKED, "error");
        return;
      }
      const profileIndex = state.profiles.findIndex((p) => p.id === profileId);
      if (profileIndex === -1) return;

      const updatedProfile = { ...changeProfileCurrency(state.profiles[profileIndex], data.currency) };
      updatedProfile.name = data.name;
      updatedProfile.kind = data.kind;
      updatedProfile.partnerName = data.partnerName;
      updatedProfile.avatar = data.avatar;
      updatedProfile.color = data.color;

      const updatedProfiles = [...state.profiles];
      updatedProfiles[profileIndex] = updatedProfile;

      const updatedState = { ...state, profiles: updatedProfiles };
      await saveState(updatedState);
    },
    [state, saveState, showAnyToast]
  );

  const handleApplyAuditRepair = useCallback(
    (repairedProfile: Profile) => {
      // „Cofnij” z komunikatu mogłoby trafić w inny profil, jeśli w międzyczasie zmieniono aktywny.
      updateActiveProfile((p) => (p.id === repairedProfile.id ? repairedProfile : {}));
    },
    [updateActiveProfile]
  );

  const handleAddProfile = useCallback(
    async (data: {
      name: string; kind: "personal" | "shared"; partnerName: string; pin: string; avatar: string;
      color?: string; currency?: SupportedCurrency; hasBiometrics?: boolean; passkeyCredentialId?: string; id?: string;
    }) => {
      if (isPairedPhone(state)) {
        showAnyToast(PLAN_BLOCKED, "error");
        return;
      }
      const newId = data.id || "profile-" + Date.now();
      const newSalt = generateRandomSalt();
      const newProfile: Profile = {
        id: newId,
        name: data.name,
        kind: data.kind,
        partnerName: data.partnerName,
        avatar: data.avatar,
        color: data.color,
        pinHash: "",
        salt: newSalt,
        transactions: [],
        payments: [],
        goals: [],
        investments: [],
        currency: data.currency ?? "PLN",
        hasBiometrics: data.hasBiometrics,
        passkeyCredentialId: data.passkeyCredentialId,
        budgets: {
          "Żywność": 0,
          "Dom i rachunki": 0,
          "Transport": 0,
          "Rozrywka": 0
        }
      };

      if (data.pin) {
        newProfile.pinHash = await hashPin(data.pin, newSalt);
        // Bez tego świeżo utworzony profil z PIN-em wyglądał jak "zablokowany" przy
        // pierwszym zapisie (brak klucza w activeKeys), mimo że użytkownik dopiero
        // co podał PIN i logicznie profil powinien być odblokowany.
        activeKeys[newId] = await deriveKeyFromPin(data.pin, newSalt);
      }

      const updatedState: AppState = {
        ...state,
        profiles: [...state.profiles, newProfile],
        activeProfileId: newId
      };
      try {
        await saveState(updatedState);
        unlockProfile(newId);
        setActiveView("dashboard");
      } catch (err) {
        console.error("Failed to save new profile:", err);
        setApiError?.("Nie udało się zapisać nowego profilu.");
      }
    },
    [state, saveState, unlockProfile, setActiveView, setApiError, showAnyToast]
  );

  const txActions = useTransactionActions({
    activeProfile,
    updateActiveProfile
  });

  return {
    ...txActions,
    ...syncActions,
    handleAddGoal,
    handleUpdateGoal,
    handleDeleteGoal,
    handleAddGoalDeposit,
    handleAddInvestment,
    handleUpdateInvestment,
    handleDeleteInvestment,
    handleSaveOwnedAsset,
    handleDeleteOwnedAsset,
    handleRecordNetWorth,
    handleSaveBudgets,
    handleSaveAccounts,
    handleSaveCategories,
    handleSaveRecurringRules,
    handleApplyDueRecurringRules,
    handleSaveTransactionRules,
    handleSaveSmartRules,
    handleAddSmartRule,
    handleDeleteSmartRule,
    handleToggleSmartRule,
    handleApplySmartRulesBulk,
    handleAddSettlement,
    handleDeleteSettlement,
    handleAddDebt,
    handleUpdateDebt,
    handleDeleteDebt,
    handleToggleDebtStatus,
    handleSavePayoffScenario,
    handleDeletePayoffScenario,
    handleSelectProfile,
    handleSwitchProfile,
    handleAddProfile,
    handleUpdateProfile,
    handleDeleteProfile,
    handleSaveFinancialPlan,
    handleTogglePlanItem,
    handleDeleteFinancialPlan,
    handleUpdateFinancialPlanStatus,
    handleApplyAuditRepair,
  };
}
