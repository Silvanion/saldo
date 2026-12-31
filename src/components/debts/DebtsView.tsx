import { TabMarker } from "../ui/TabMarker";
import React, { useState, useMemo, useEffect } from "react";
import { convertAmountToCurrency } from "../../services/currencyService";
import { listDebtsWithoutDueDate } from "../../services/debtInstallments";
import { DebtItem, Profile, DebtPayoffScenario, SupportedCurrency, Transaction } from "../../types";
import {
  calculatePortfolioDebtKpis,
  calculateDebtPortfolioAnalytics,
  estimateRemainingMonths,
  DebtPayoffStrategyType
} from "../../services/debtCalculations";
import { useDebtStrategyAnalytics } from "../../hooks/useDebtStrategyAnalytics";
import {
  DebtPortfolioCard,
  calculateDebtRepaymentProgress,
  getNewlyCrossedDebtMilestone,
  calculateNextDebtMilestoneForecast,
  formatMilestoneForecastDate
} from "./DebtPortfolioCard";
import {
  DebtDetailsModal,
  DebtDetailTab,
  DebtPaymentHistorySessionFilters,
  DEFAULT_DEBT_PAYMENT_HISTORY_FILTERS
} from "./DebtDetailsModal";
import { OverpaymentSimulatorModal } from "./OverpaymentSimulatorModal";
import { RefinanceComparisonModal } from "./RefinanceComparisonModal";
import { MortgageProModal } from "./MortgageProModal";
import { DebtFormModal } from "./DebtFormModal";
import { DebtImportModal } from "./DebtImportModal";
import { DebtStrategyGuidanceCard } from "./DebtStrategyGuidanceCard";
import { DebtStrategyContextHint } from "./DebtStrategyContextHint";
import { DebtPayoffChart } from "./DebtPayoffChart";
import { DebtStrategyDecisionSummary } from "./DebtStrategyDecisionSummary";
import { DebtScenarioFallbackState } from "./DebtScenarioFallbackState";
import { DebtScenarioConfigSection } from "./DebtScenarioConfigSection";
import { DebtStrategyResultsSection } from "./DebtStrategyResultsSection";
import { DebtScenarioModals } from "./DebtScenarioModals";
import { PayoffStrategiesKnowledgeCenter } from "./PayoffStrategiesKnowledgeCenter";
import { KnowledgeAndBenchmarksTab } from "./KnowledgeAndBenchmarksTab";
import { formatNumber, formatMoney } from "../../utils/format";
import { Plus, FileSpreadsheet, Scale, ArrowRight, Landmark, RotateCcw } from "lucide-react";

export interface DebtsViewProps {
  profile?: Profile;
  initialDebtId?: string;
  initialDebtTab?: DebtDetailTab;
  onClearInitialDebt?: () => void;
  onAddDebt?: (debt: Omit<DebtItem, "id" | "createdAt">) => void;
  onUpdateDebt?: (debtId: string, updates: Partial<DebtItem>) => void;
  onDeleteDebt?: (debtId: string) => void;
  onToggleDebtStatus?: (debtId: string) => void;
  onSavePayoffScenario?: (scenario: Omit<DebtPayoffScenario, "id" | "createdAt"> & { id?: string }) => void;
  onDeletePayoffScenario?: (scenarioId: string) => void;
  onUpdateTransaction?: (id: string, updates: Partial<Transaction>) => void;
  onOpenTxModal?: (tx: Transaction) => void;
  showToast?: (msg: string, type?: "success" | "error" | "info") => void;
}

export interface PortfolioNearestMilestoneCandidate {
  debt: DebtItem;
  nextMilestone: number;
  estimatedMonthCount: number;
  estimatedDate: string;
  repaidPercent: number;
}

export function findPortfolioNearestMilestone(
  debts: DebtItem[] | undefined | null
): PortfolioNearestMilestoneCandidate | null {
  if (!debts || debts.length === 0) return null;

  const candidates: PortfolioNearestMilestoneCandidate[] = [];

  for (const debt of debts) {
    if (!debt || debt.status === "closed") continue;
    if (debt.type === "credit_card" || debt.type === "revolving") continue;

    const progress = calculateDebtRepaymentProgress(debt);
    if (!progress.hasUsableReferenceAmount || progress.isComplete) continue;

    const forecast = calculateNextDebtMilestoneForecast(debt);
    if (!forecast) continue;

    candidates.push({
      debt,
      nextMilestone: forecast.nextMilestone,
      estimatedMonthCount: forecast.estimatedMonthCount,
      estimatedDate: forecast.estimatedDate,
      repaidPercent: progress.repaidPercent
    });
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    // 1. Smallest forecast distance (in months)
    if (a.estimatedMonthCount !== b.estimatedMonthCount) {
      return a.estimatedMonthCount - b.estimatedMonthCount;
    }
    // 2. Highest current progress percentage
    if (b.repaidPercent !== a.repaidPercent) {
      return b.repaidPercent - a.repaidPercent;
    }
    // 3. Deterministic debt identity/name
    return a.debt.name.localeCompare(b.debt.name);
  });

  return candidates[0];
}

/** Kwoty długu przeliczone na wskazaną walutę. */
export function convertDebtToCurrency(debt: DebtItem, currency: SupportedCurrency): DebtItem {
  if (!debt.currency || debt.currency === currency) return debt;
  const convert = (amount: number | undefined) =>
    amount === undefined ? undefined : convertAmountToCurrency(amount, debt.currency, currency);
  return {
    ...debt,
    currency,
    balance: convert(debt.balance) ?? 0,
    monthlyPayment: convert(debt.monthlyPayment) ?? 0,
    originalAmount: convert(debt.originalAmount),
    creditLimit: convert(debt.creditLimit),
    propertyValue: convert(debt.propertyValue)
  };
}

export function formatMonthCountPlural(months: number): string {
  if (months === 1) return "za około 1 miesiąc";
  const mod10 = months % 10;
  const mod100 = months % 100;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) {
    return `za około ${months} miesiące`;
  }
  return `za około ${months} miesięcy`;
}

export function sortDebtsByNearestMilestone(debts: DebtItem[]): DebtItem[] {
  if (!debts || debts.length === 0) return [];
  const items = [...debts];

  const decorated = items.map((debt, index) => {
    const isClosed = debt.status === "closed";
    const isRevolving = debt.type === "credit_card" || debt.type === "revolving";
    const progress = calculateDebtRepaymentProgress(debt);
    const isEligible = !isClosed && !isRevolving && progress.hasUsableReferenceAmount && !progress.isComplete;
    const forecast = isEligible ? calculateNextDebtMilestoneForecast(debt) : null;

    return {
      debt,
      index,
      hasValidForecast: forecast !== null,
      estimatedMonthCount: forecast?.estimatedMonthCount ?? null,
      repaidPercent: progress.repaidPercent
    };
  });

  decorated.sort((a, b) => {
    // 1. Forecastable eligible debts come first
    if (a.hasValidForecast && !b.hasValidForecast) return -1;
    if (!a.hasValidForecast && b.hasValidForecast) return 1;

    // 2. Both forecastable
    if (a.hasValidForecast && b.hasValidForecast) {
      if (a.estimatedMonthCount !== b.estimatedMonthCount) {
        return (a.estimatedMonthCount ?? 0) - (b.estimatedMonthCount ?? 0);
      }
      if (b.repaidPercent !== a.repaidPercent) {
        return b.repaidPercent - a.repaidPercent;
      }
      const nameCompare = a.debt.name.localeCompare(b.debt.name);
      if (nameCompare !== 0) return nameCompare;
      return a.debt.id.localeCompare(b.debt.id);
    }

    // 3. Neither forecastable -> preserve original relative order
    return a.index - b.index;
  });

  return decorated.map((d) => d.debt);
}

type MainTab = "portfolio" | "scenarios" | "offers" | "knowledge";

const MAIN_TABS: { id: MainTab; label: string }[] = [
  { id: "portfolio", label: "Twoje kredyty" },
  { id: "scenarios", label: "Plan spłaty" },
  { id: "offers", label: "Refinansowanie" },
  { id: "knowledge", label: "Stopy i wiedza" }
];

type FilterType = "all" | "mortgage" | "cash_loan" | "cards_and_limits" | "bnpl" | "other" | "closed";

const FILTERS: { id: FilterType; label: string }[] = [
  { id: "mortgage", label: "Hipoteczne" },
  { id: "cash_loan", label: "Gotówkowe" },
  { id: "cards_and_limits", label: "Karty i limity" },
  { id: "bnpl", label: "Ratalne" },
  { id: "other", label: "Inne" },
  { id: "closed", label: "Spłacone" }
];

function matchesFilter(debt: DebtItem, filter: FilterType): boolean {
  if (filter === "all") return true;
  if (filter === "closed") return debt.status === "closed";
  if (debt.status === "closed") return false;
  if (filter === "cards_and_limits") return debt.type === "credit_card" || debt.type === "revolving";
  return debt.type === filter;
}

const selectClass =
  "min-h-12 min-w-0 cursor-pointer rounded-xl border border-border bg-surface px-3 text-base text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";

const formatPercent = (value: number) => `${value.toLocaleString("pl-PL", { maximumFractionDigits: 1 })}%`;

export type SortOption = "apr" | "payment" | "cost" | "payoff_date" | "balance" | "nearest_milestone";

export function DebtsView({
  profile,
  initialDebtId,
  initialDebtTab,
  onClearInitialDebt,
  onAddDebt,
  onUpdateDebt,
  onDeleteDebt,
  onToggleDebtStatus,
  onSavePayoffScenario,
  onDeletePayoffScenario,
  onUpdateTransaction,
  onOpenTxModal,
  showToast
}: DebtsViewProps) {
  const [activeMainTab, setActiveMainTab] = useState<MainTab>("portfolio");
  const [selectedFilter, setSelectedFilter] = useState<FilterType>("all");
  const [sortBy, setSortBy] = useState<SortOption>("apr");

  // Modals state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [debtToEdit, setDebtToEdit] = useState<DebtItem | null>(null);
  const [selectedDebtForDetails, setSelectedDebtForDetails] = useState<DebtItem | null>(null);
  const [initialDetailsTab, setInitialDetailsTab] = useState<DebtDetailTab>("overview");
  const [selectedDebtForOverpayment, setSelectedDebtForOverpayment] = useState<DebtItem | null>(null);
  const [overpaymentInitialAmount, setOverpaymentInitialAmount] = useState<number | undefined>(undefined);
  const [selectedDebtForRefinance, setSelectedDebtForRefinance] = useState<DebtItem | null>(null);
  const [isMortgageProOpen, setIsMortgageProOpen] = useState<boolean>(false);
  const [mortgageProDebtId, setMortgageProDebtId] = useState<string | undefined>(undefined);

  // SPRINT 39: Per-debt in-memory payment history filter preset / session persistence
  const [historySessionFiltersByDebt, setHistorySessionFiltersByDebt] = useState<
    Record<string, DebtPaymentHistorySessionFilters>
  >({});

  // SPRINT 36: Deep-link context router to auto-open debt details
  useEffect(() => {
    if (!initialDebtId || !profile?.debts) return;
    const targetDebt = profile.debts.find((d) => d.id === initialDebtId);
    if (targetDebt) {
      setSelectedDebtForDetails(targetDebt);
      if (initialDebtTab) {
        setInitialDetailsTab(initialDebtTab);
      }
    } else if (showToast) {
      showToast("Nie znaleziono powiązanego zobowiązania.", "info");
    }
    onClearInitialDebt?.();
  }, [initialDebtId, initialDebtTab, profile?.debts, onClearInitialDebt, showToast]);

  // Sprint 7 & 9: Saved Payoff Scenarios & Comparison state
  const savedScenarios = useMemo(() => {
    return profile?.debtPayoffScenarios || [];
  }, [profile?.debtPayoffScenarios]);

  const [isSaveScenarioModalOpen, setIsSaveScenarioModalOpen] = useState(false);
  const [scenarioNameInput, setScenarioNameInput] = useState("");
  const [editingScenarioId, setEditingScenarioId] = useState<string | null>(null);

  // Sprint 9: Scenario Comparison state
  const [selectedScenarioIdsForCompare, setSelectedScenarioIdsForCompare] = useState<string[]>([]);
  const [isCompareScenariosModalOpen, setIsCompareScenariosModalOpen] = useState(false);

  // Sprint 10: Scenario Rename & Duplicate state
  const [renameModalScenario, setRenameModalScenario] = useState<DebtPayoffScenario | null>(null);
  const [renameScenarioInput, setRenameScenarioInput] = useState("");

  const [duplicateModalScenario, setDuplicateModalScenario] = useState<DebtPayoffScenario | null>(null);
  const [duplicateScenarioInput, setDuplicateScenarioInput] = useState("");

  const validSelectedScenarioIds = useMemo(() => {
    const existingIds = new Set(savedScenarios.map((s) => s.id));
    return selectedScenarioIdsForCompare.filter((id) => existingIds.has(id));
  }, [selectedScenarioIdsForCompare, savedScenarios]);

  const handleToggleSelectScenario = (scenarioId: string) => {
    setSelectedScenarioIdsForCompare((prev) => {
      const existing = prev.filter((id) => savedScenarios.some((s) => s.id === id));
      if (existing.includes(scenarioId)) {
        return existing.filter((id) => id !== scenarioId);
      }
      if (existing.length >= 2) {
        return existing; // Maximum 2 scenarios
      }
      return [...existing, scenarioId];
    });
  };

  const debts = useMemo(() => {
    return profile?.debts || [];
  }, [profile?.debts]);

  const currency = profile?.currency || "PLN";

  // Sumy i plan spłaty łączą kredyty, więc liczą się w walucie profilu. Karty pokazują waluty umów.
  const convertedDebts = useMemo(() => debts.map((debt) => convertDebtToCurrency(debt, currency)), [debts, currency]);

  const kpiData = useMemo(() => calculatePortfolioDebtKpis(convertedDebts), [convertedDebts]);

  const analytics = useMemo(() => calculateDebtPortfolioAnalytics(convertedDebts), [convertedDebts]);

  // Sprint 13: Calculate portfolio payoff progress
  const portfolioProgress = useMemo(() => {
    let totalOriginal = 0;
    let totalCurrent = 0;
    convertedDebts.forEach((d) => {
      const orig = Number(d.originalAmount) || Number(d.creditLimit) || Number(d.balance) || 0;
      totalOriginal += orig;
      totalCurrent += Number(d.balance) || 0;
    });
    const paidPct =
      totalOriginal > 0
        ? Math.max(0, Math.min(100, ((totalOriginal - totalCurrent) / totalOriginal) * 100))
        : 0;
    return {
      totalOriginal,
      totalCurrent,
      paidPct
    };
  }, [convertedDebts]);

  // SPRINT 45: Portfolio Nearest Milestone Hero Card Candidate
  const nearestMilestoneCandidate = useMemo(() => {
    return findPortfolioNearestMilestone(debts);
  }, [debts]);

  // Sprint 4 & 5: Portfolio Payoff Strategy Simulator (including Custom Order)
  const [extraMonthlyPayoff, setExtraMonthlyPayoff] = useState<number>(500);
  const [selectedPayoffStrategy, setSelectedPayoffStrategy] = useState<DebtPayoffStrategyType>("avalanche");
  const [customDebtOrder, setCustomDebtOrder] = useState<string[]>([]);

  // Sprint 14: What-If simulation parameters (Transient local state)
  const [oneTimeOverpayments, setOneTimeOverpayments] = useState<{ month: number; amount: number }[]>([]);
  const [previewStrategy, setPreviewStrategy] = useState<DebtPayoffStrategyType | null>(null);
  const [isWhatIfExpanded, setIsWhatIfExpanded] = useState<boolean>(false);

  // Analytics derivation hook
  const {
    activeDebts,
    validatedCustomOrder,
    payoffComparison,
    whatIfImpact,
    savedScenarioPreviews,
    selectedPayoffResult
  } = useDebtStrategyAnalytics({
    debts: convertedDebts,
    selectedPayoffStrategy,
    extraMonthlyPayoff,
    customDebtOrder,
    oneTimeOverpayments,
    previewStrategy,
    savedScenarios
  });

  const handleMoveDebtUp = (debtId: string) => {
    const current = [...validatedCustomOrder];
    const idx = current.indexOf(debtId);
    if (idx > 0) {
      const temp = current[idx];
      current[idx] = current[idx - 1];
      current[idx - 1] = temp;
      setCustomDebtOrder(current);
    }
  };

  const handleMoveDebtDown = (debtId: string) => {
    const current = [...validatedCustomOrder];
    const idx = current.indexOf(debtId);
    if (idx !== -1 && idx < current.length - 1) {
      const temp = current[idx];
      current[idx] = current[idx + 1];
      current[idx + 1] = temp;
      setCustomDebtOrder(current);
    }
  };

  const handleOpenSaveScenarioModal = (existingScenario?: DebtPayoffScenario) => {
    if (existingScenario && typeof existingScenario === "object" && "name" in existingScenario) {
      setEditingScenarioId(existingScenario.id);
      setScenarioNameInput(existingScenario.name || "");
    } else {
      setEditingScenarioId(null);
      const strategyLabel =
        selectedPayoffStrategy === "avalanche"
          ? "Lawina"
          : selectedPayoffStrategy === "snowball"
          ? "Kula Śnieżna"
          : selectedPayoffStrategy === "custom"
          ? "Własna kolejność"
          : "Same raty";
      setScenarioNameInput(`Plan ${strategyLabel} (+${formatMoney(extraMonthlyPayoff, currency)})`);
    }
    setIsSaveScenarioModalOpen(true);
  };

  const handleSaveScenarioSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = scenarioNameInput.trim();
    if (trimmed.length < 2) return;

    if (onSavePayoffScenario) {
      onSavePayoffScenario({
        id: editingScenarioId || undefined,
        name: trimmed,
        strategy: selectedPayoffStrategy,
        extraMonthlyPayment: extraMonthlyPayoff,
        oneTimeOverpayments: oneTimeOverpayments,
        customDebtOrder: selectedPayoffStrategy === "custom" ? [...validatedCustomOrder] : undefined
      });
    }

    setIsSaveScenarioModalOpen(false);
    setScenarioNameInput("");
    setEditingScenarioId(null);
  };

  const handleLoadScenario = (scenarioToLoad: DebtPayoffScenario) => {
    setSelectedPayoffStrategy(scenarioToLoad.strategy);
    setExtraMonthlyPayoff(scenarioToLoad.extraMonthlyPayment || 0);
    setOneTimeOverpayments(scenarioToLoad.oneTimeOverpayments || []);
    
    if (scenarioToLoad.strategy === "custom" && scenarioToLoad.customDebtOrder) {
      setCustomDebtOrder(scenarioToLoad.customDebtOrder);
    } else {
      setCustomDebtOrder([]);
    }

    setPreviewStrategy(null);
    showToast?.(`Wczytano scenariusz: ${scenarioToLoad.name}`, "info");
  };

  const handleOpenRenameModal = (scenario: DebtPayoffScenario) => {
    setRenameModalScenario(scenario);
    setRenameScenarioInput(scenario.name);
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = renameScenarioInput.trim();
    if (!trimmed || trimmed.length < 2 || !renameModalScenario) return;

    if (onSavePayoffScenario) {
      onSavePayoffScenario({
        ...renameModalScenario,
        name: trimmed
      });
    }

    setRenameModalScenario(null);
    setRenameScenarioInput("");
  };

  const handleOpenDuplicateModal = (scenario: DebtPayoffScenario) => {
    if (savedScenarios.length >= 5) {
      showToast?.("Osiągnięto limit 5 zapisanych scenariuszy", "error");
      return;
    }
    setDuplicateModalScenario(scenario);
    setDuplicateScenarioInput(`${scenario.name} — kopia`);
  };

  const handleDuplicateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = duplicateScenarioInput.trim();
    if (!trimmed || trimmed.length < 2 || !duplicateModalScenario) return;

    if (savedScenarios.length >= 5) {
      showToast?.("Osiągnięto limit 5 zapisanych scenariuszy", "error");
      setDuplicateModalScenario(null);
      return;
    }

    if (onSavePayoffScenario) {
      onSavePayoffScenario({
        name: trimmed,
        strategy: duplicateModalScenario.strategy,
        extraMonthlyPayment: duplicateModalScenario.extraMonthlyPayment,
        customDebtOrder: duplicateModalScenario.customDebtOrder
      });
    }

    setDuplicateModalScenario(null);
    setDuplicateScenarioInput("");
  };



  // Filter and sort debts
  const filteredDebts = useMemo(() => {
    let list = [...debts];

    if (selectedFilter !== "all") list = list.filter((debt) => matchesFilter(debt, selectedFilter));

    if (sortBy === "nearest_milestone") {
      return sortDebtsByNearestMilestone(list);
    }

    list.sort((a, b) => {
      switch (sortBy) {
        case "apr":
          return (b.interestRate || 0) - (a.interestRate || 0);
        case "payment":
          return (b.monthlyPayment || 0) - (a.monthlyPayment || 0);
        case "balance":
          return (b.balance || 0) - (a.balance || 0);
        case "cost":
          return (b.balance * b.interestRate) - (a.balance * a.interestRate);
        case "payoff_date":
        default:
          return (estimateRemainingMonths(a) ?? 999) - (estimateRemainingMonths(b) ?? 999);
      }
    });

    return list;
  }, [debts, selectedFilter, sortBy]);

  const handleOpenAddModal = () => {
    setDebtToEdit(null);
    setIsFormModalOpen(true);
  };

  const debtsWithoutDueDate = useMemo(
    () => (profile ? listDebtsWithoutDueDate(profile, profile.recurringRules || []) : []),
    [profile]
  );

  const handleOpenEditModal = (debt: DebtItem) => {
    setDebtToEdit(debt);
    setIsFormModalOpen(true);
  };

  const handleSaveForm = (data: Omit<DebtItem, "id" | "createdAt">) => {
    if (debtToEdit) {
      const prevProgress = calculateDebtRepaymentProgress(debtToEdit);
      const updatedDebt: DebtItem = { ...debtToEdit, ...data };
      const newProgress = calculateDebtRepaymentProgress(updatedDebt);
      const milestone = getNewlyCrossedDebtMilestone(prevProgress, newProgress);

      onUpdateDebt?.(debtToEdit.id, data);
      setIsFormModalOpen(false);
      setDebtToEdit(null);

      if (milestone) {
        if (milestone === 100) {
          showToast?.("Dług spłacony — gratulacje!", "success");
        } else {
          showToast?.(`Osiągnięto ${milestone}% spłaty długu.`, "success");
        }
      }
    } else {
      onAddDebt?.(data);
      setIsFormModalOpen(false);
    }
  };

  const handleToggleDebtStatus = (debtId: string) => {
    const debt = profile?.debts?.find((d) => d.id === debtId);
    if (debt) {
      const prevProgress = calculateDebtRepaymentProgress(debt);
      const nextStatus = debt.status === "active" ? "closed" : "active";
      const updatedDebt: DebtItem = {
        ...debt,
        status: nextStatus,
        balance: nextStatus === "closed" ? 0 : debt.balance
      };
      const newProgress = calculateDebtRepaymentProgress(updatedDebt);
      const milestone = getNewlyCrossedDebtMilestone(prevProgress, newProgress);

      onToggleDebtStatus?.(debtId);

      if (milestone) {
        if (milestone === 100) {
          showToast?.("Dług spłacony — gratulacje!", "success");
        } else {
          showToast?.(`Osiągnięto ${milestone}% spłaty długu.`, "success");
        }
      }
    } else {
      onToggleDebtStatus?.(debtId);
    }
  };

  const handleOpenDetails = (debt: DebtItem, tab: DebtDetailTab = "overview") => {
    setInitialDetailsTab(tab);
    setSelectedDebtForDetails(debt);
  };

  return (
    <div className="space-y-6" id="debts-view-container">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-text-main">Kredyty</h2>
        <div className="flex gap-2">
          <button
            onClick={() => setIsImportModalOpen(true)}
            className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-4 text-base font-medium text-text-main hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            id="btn-import-debts"
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            Importuj
          </button>
          <button
            onClick={handleOpenAddModal}
            className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl bg-brand px-4 text-base font-semibold text-text-inverse hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            id="btn-add-debt"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Dodaj kredyt
          </button>
        </div>
      </div>

      {debtsWithoutDueDate.length > 0 && (
        <div className="bg-warning-subtle border border-warning/30 rounded-xl p-4 text-sm text-text-main" id="debts-without-due-date" role="status">
          <p className="font-semibold">Raty bez terminu nie wchodzą do kwoty do wydania ani do prognozy</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {debtsWithoutDueDate.map((debt) => (
              <button
                key={debt.id}
                type="button"
                onClick={() => handleOpenEditModal(debt)}
                className="min-h-[44px] px-3 rounded-xl bg-surface border border-border text-xs font-semibold hover:bg-surface-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                Uzupełnij termin: {debt.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {kpiData.activeCount > 0 && (
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3" id="portfolio-kpis-grid">
          {[
            { label: "Do spłaty", value: formatMoney(kpiData.totalBalance, currency) },
            { label: "Miesięczne raty", value: formatMoney(kpiData.monthlyDebtService, currency) },
            { label: "Średni koszt długu", value: `${formatPercent(kpiData.weightedInterestRate)} rocznie` }
          ].map((item) => (
            <div key={item.label} className="flex items-baseline justify-between gap-3 sm:block">
              <dt className="text-base text-text-muted">{item.label}</dt>
              <dd className="text-xl font-semibold tabular-nums text-text-main sm:text-2xl">{item.value}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="flex gap-1 overflow-x-auto border-b border-border" role="tablist" aria-label="Kredyty">
        {MAIN_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeMainTab === tab.id}
            onClick={() => setActiveMainTab(tab.id)}
            id={`tab-btn-${tab.id}`}
            className={`relative min-h-12 cursor-pointer whitespace-nowrap px-3 text-base font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring ${
              activeMainTab === tab.id ? "text-brand" : "text-text-muted hover:text-text-main"
            }`}
          >
            {tab.label}
            {activeMainTab === tab.id && <TabMarker group="debts" />}
          </button>
        ))}
      </div>

      {/* 4. TAB CONTENT 1: PORTFOLIO LIST */}
      {activeMainTab === "portfolio" && (
        <div className="space-y-4 animate-fade-in">
          {debts.length > 1 && (
            <div className="flex flex-wrap gap-3">
              <select
                value={selectedFilter}
                onChange={(e) => setSelectedFilter(e.target.value as FilterType)}
                aria-label="Rodzaj kredytu"
                className={selectClass}
                id="debts-filter"
              >
                <option value="all">Wszystkie ({debts.length})</option>
                {FILTERS.map((filter) => ({ ...filter, count: debts.filter((debt) => matchesFilter(debt, filter.id)).length }))
                  .filter((filter) => filter.count > 0 || filter.id === selectedFilter)
                  .map((filter) => (
                    <option key={filter.id} value={filter.id}>{filter.label} ({filter.count})</option>
                  ))}
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sortuj zobowiązania"
                className={selectClass}
              >
                <option value="apr">Najdroższe najpierw</option>
                <option value="payment">Najwyższa rata</option>
                <option value="balance">Najwięcej do spłaty</option>
                <option value="payoff_date">Najwcześniej spłacone</option>
                <option value="nearest_milestone">Najbliżej kolejnego progu spłaty</option>
              </select>
            </div>
          )}

          {/* Cards Grid / Empty State */}
          {filteredDebts.length === 0 ? (
            debts.length === 0 ? (
              <div className="text-center py-12 px-6 bg-surface rounded-xl border border-dashed border-border/70 shadow-xs flex flex-col items-center justify-center space-y-4" id="debts-empty-state">
                <div className="w-16 h-16 rounded-xl bg-brand-subtle flex items-center justify-center border border-brand/20 shadow-xs text-brand">
                  <Landmark className="w-8 h-8" />
                </div>
                <div className="max-w-md space-y-1.5">
                  <h3 className="text-base sm:text-lg font-bold text-text-main">
                    Nie masz tu jeszcze żadnego kredytu
                  </h3>
                  <p className="text-xs text-text-muted leading-relaxed">
                    Dodaj kredyt, kartę lub pożyczkę, a zobaczysz ich koszt, datę spłaty i to, ile daje nadpłata.
                  </p>
                </div>

                <button
                  onClick={handleOpenAddModal}
                  className="inline-flex items-center gap-2 text-xs font-bold text-text-inverse bg-brand hover:bg-brand-hover px-4 py-2.5 rounded-xl active:scale-[0.98] transition-all shadow-xs focus-visible:ring-2 focus-visible:ring-focus-ring cursor-pointer"
                  id="btn-empty-add-debt"
                >
                  <Plus className="w-4 h-4" />
                  <span>Dodaj pierwszy kredyt</span>
                </button>
              </div>
            ) : (
              <div className="text-center py-12 px-6 bg-surface rounded-xl border border-dashed border-border/70 shadow-xs flex flex-col items-center justify-center space-y-3">
                <div className="w-12 h-12 rounded-xl bg-surface-2 flex items-center justify-center border border-border/70 text-text-muted">
                  <Landmark className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-text-main">
                  Brak wyników dla wybranych filtrów
                </h3>
                <p className="text-xs text-text-muted max-w-md leading-relaxed">
                  Zmień kryteria filtrowania lub wyszukiwania, aby zobaczyć zobowiązania.
                </p>
                <button
                  onClick={() => {
                    setSelectedFilter("all");
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-brand bg-brand-subtle hover:bg-brand hover:text-text-inverse border border-brand/20 px-3.5 py-2 rounded-xl transition-all cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none active:scale-[0.98] shadow-xs"
                >
                  <span>Wyczyść filtry</span>
                </button>
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 gap-4" id="debt-cards-list">
              {filteredDebts.map((debt) => (
                <DebtPortfolioCard
                  key={debt.id}
                  debt={debt}
                  onOpenDetails={handleOpenDetails}
                  onOpenOverpayment={(d) => setSelectedDebtForOverpayment(d)}
                  onOpenRefinance={(d) => setSelectedDebtForRefinance(d)}
                  onEdit={handleOpenEditModal}
                  onDelete={(id) => onDeleteDebt?.(id)}
                  onToggleStatus={handleToggleDebtStatus}
                  onOpenMortgageCalculator={(d) => {
                    setMortgageProDebtId(d.id);
                    setIsMortgageProOpen(true);
                  }}
                />
              ))}
            </div>
          )}

          {kpiData.activeCount > 0 && (
            <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5" id="debt-payoff-progress-block">
              <h3 className="text-lg font-semibold text-text-main">Koszt i postęp spłaty</h3>
              <dl className="mt-2 divide-y divide-border text-base">
                <div className="flex items-baseline justify-between gap-3 py-3">
                  <dt className="text-text-muted">Odsetki, które jeszcze zapłacisz</dt>
                  <dd className="whitespace-nowrap font-semibold tabular-nums text-text-main">ok. {formatMoney(Math.round(kpiData.remainingInterest), currency)}</dd>
                </div>
                {portfolioProgress.totalOriginal > 0 && (
                  <div className="py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-text-muted">Spłacone z {formatMoney(portfolioProgress.totalOriginal, currency)}</dt>
                      <dd className="font-semibold tabular-nums text-text-main">{formatPercent(portfolioProgress.paidPct)}</dd>
                    </div>
                    <div
                      className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-offset"
                      role="progressbar"
                      aria-valuenow={Math.round(portfolioProgress.paidPct)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Procent spłaconego zadłużenia"
                    >
                      <div className="h-full rounded-full bg-brand" style={{ width: `${portfolioProgress.paidPct}%` }} />
                    </div>
                  </div>
                )}
                {nearestMilestoneCandidate && (
                  <div className="py-3" id="portfolio-nearest-milestone-card">
                    <dt className="text-text-muted">Najbliższy próg spłaty</dt>
                    <dd className="text-text-main">
                      <span title={nearestMilestoneCandidate.debt.name}>{nearestMilestoneCandidate.debt.name}</span>: <strong>{nearestMilestoneCandidate.nextMilestone}%</strong> {formatMonthCountPlural(nearestMilestoneCandidate.estimatedMonthCount)} ({formatMilestoneForecastDate(nearestMilestoneCandidate.estimatedDate)})
                    </dd>
                  </div>
                )}
              </dl>
              <p className="mt-1 text-sm text-text-muted">Odsetki policzone przy obecnym oprocentowaniu i ratach, bez nadpłat.</p>
            </section>
          )}
        </div>
      )}

      {/* 5. TAB CONTENT 2: SCENARIOS & STRATEGIES (Sprint 4 Real Engine) */}
      {activeMainTab === "scenarios" && (
        <div className="space-y-6 animate-fade-in" id="payoff-strategies-container">
          {debts.filter((d) => d.status !== "closed" && d.balance > 0).length === 0 ? (
            debts.length > 0 ? (
              <DebtScenarioFallbackState type="all_paid" />
            ) : (
              <DebtScenarioFallbackState
                type="no_debts"
                onAddDebt={handleOpenAddModal}
                onOpenKnowledgeCenter={() => setActiveMainTab("knowledge")}
              />
            )
          ) : (
            <>
              {/* Extra Payment Budget Config, What-If & Saved Scenarios */}
              <DebtScenarioConfigSection
                monthlyDebtService={kpiData.monthlyDebtService}
                extraMonthlyPayoff={extraMonthlyPayoff}
                onExtraMonthlyPayoffChange={setExtraMonthlyPayoff}
                currency={currency}
                selectedPayoffStrategy={selectedPayoffStrategy}
                oneTimeOverpayments={oneTimeOverpayments}
                onOneTimeOverpaymentsChange={setOneTimeOverpayments}
                previewStrategy={previewStrategy}
                onPreviewStrategyChange={setPreviewStrategy}
                isWhatIfExpanded={isWhatIfExpanded}
                onToggleWhatIfExpanded={() => setIsWhatIfExpanded(!isWhatIfExpanded)}
                onResetWhatIf={() => {
                  setOneTimeOverpayments([]);
                  setPreviewStrategy(null);
                }}
                whatIfImpact={whatIfImpact}
                savedScenarios={savedScenarios}
                savedScenarioPreviews={savedScenarioPreviews}
                validSelectedScenarioIds={validSelectedScenarioIds}
                onToggleSelectScenario={handleToggleSelectScenario}
                onOpenCompareScenarios={() => setIsCompareScenariosModalOpen(true)}
                onOpenSaveScenario={() => handleOpenSaveScenarioModal()}
                onLoadScenario={handleLoadScenario}
                onOpenRenameScenario={handleOpenRenameModal}
                onOpenDuplicateScenario={handleOpenDuplicateModal}
                onDeleteScenario={onDeletePayoffScenario}
              />

              {/* Sprint 15: Debt Payoff Chart */}
              <DebtPayoffChart 
                comparison={payoffComparison} 
                activeStrategy={previewStrategy || selectedPayoffStrategy} 
              />

              {/* Strategy Guidance Card */}
              <DebtStrategyGuidanceCard
                selectedStrategy={selectedPayoffStrategy}
                onSelectStrategy={(strat) => setSelectedPayoffStrategy(strat)}
              />

              {/* Strategy Context Hint */}
              <DebtStrategyContextHint
                selectedStrategy={selectedPayoffStrategy}
                onOpenKnowledgeCenter={() => setActiveMainTab("knowledge")}
              />

              {/* Strategy Decision Summary (Sprint 71) */}
              <DebtStrategyDecisionSummary
                selectedStrategy={selectedPayoffStrategy}
                payoffResult={selectedPayoffResult}
                currency={currency}
              />

              {/* Reset Custom Order Action */}
              {selectedPayoffStrategy === "custom" && customDebtOrder.length > 0 && (
                <div className="flex justify-end pt-2 pb-1">
                  <button
                    type="button"
                    onClick={() => setCustomDebtOrder([])}
                    aria-label="Resetuj kolejność spłaty do domyślnej"
                    className="text-xs font-bold text-text-muted hover:text-text-main flex items-center gap-1.5 transition-all focus-visible:ring-2 focus-visible:ring-focus-ring rounded-lg px-3 py-2 bg-surface hover:bg-surface-hover border border-transparent hover:border-border cursor-pointer shadow-none active:scale-95"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Resetuj kolejność</span>
                  </button>
                </div>
              )}

              {/* Payoff Strategy Results: Comparison Cards, Milestone Card, Knowledge Center, Custom Reorder & Roadmap */}
              <DebtStrategyResultsSection
                payoffComparison={payoffComparison}
                selectedPayoffStrategy={selectedPayoffStrategy}
                onSelectStrategy={(strategy) => setSelectedPayoffStrategy(strategy)}
                currency={currency}
                activeDebts={activeDebts}
                validatedCustomOrder={validatedCustomOrder}
                onMoveDebtUp={handleMoveDebtUp}
                onMoveDebtDown={handleMoveDebtDown}
              />
            </>
          )}
        </div>
      )}

      {/* 6. TAB CONTENT 3: OFFERS & REFINANCING */}
      {activeMainTab === "offers" && (
        <div className="space-y-6 animate-fade-in">
          <div className="bg-surface p-5 sm:p-6 rounded-xl border border-border/70 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-text-main mb-1">
                Porównanie z ofertą innego banku
              </h3>
              <p className="text-xs text-text-muted">
                Wpisz warunki nowej oferty, a Saldo policzy, po jakim czasie zwrócą się koszty przeniesienia. Ofert nie pobiera z internetu.
              </p>
            </div>
            {debts.length > 0 && (
              <button
                onClick={() => {
                  const candidate = debts.find((d) => d.id === analytics.refinanceCandidates[0]?.debt.id) || activeDebts.find((d) => d.type === "mortgage") || activeDebts[0];
                  setSelectedDebtForRefinance(candidate);
                }}
                className="px-4 py-2.5 bg-brand text-text-inverse text-xs font-bold rounded-xl hover:bg-brand-hover active:scale-[0.98] transition cursor-pointer self-start sm:self-auto shrink-0 shadow-xs flex items-center gap-1.5"
              >
                <Scale className="w-3.5 h-3.5" />
                <span>Porównaj ofertę</span>
              </button>
            )}
          </div>

          {/* Refinance Candidates List */}
          {analytics.refinanceCandidates.length > 0 && (
            <div className="space-y-3">
              <span className="block text-base font-semibold text-text-main">
                Tu warto zapytać o ofertę
              </span>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {analytics.refinanceCandidates.map((cand) => (
                  <div key={cand.debt.id} className="p-4 bg-surface rounded-xl border border-border/70 hover:border-brand/40 shadow-xs flex flex-col justify-between transition-colors">
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-bold text-text-main">{cand.debt.name}</span>
                        <span className="text-xs font-black text-brand tabular-nums">{formatNumber(cand.debt.interestRate, 2)}%</span>
                      </div>
                      <p className="text-xs text-text-muted leading-relaxed mb-3">{cand.reason}</p>
                    </div>
                    <button
                      onClick={() => setSelectedDebtForRefinance(debts.find((d) => d.id === cand.debt.id) || null)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:text-brand-hover cursor-pointer px-2 py-1 rounded-lg hover:bg-brand-subtle/30 transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none"
                    >
                      <span>Przelicz refinansowanie</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 7. TAB CONTENT 4: KNOWLEDGE & BENCHMARKS */}
      {activeMainTab === "knowledge" && (
        <div className="space-y-6 animate-fade-in">
          <KnowledgeAndBenchmarksTab 
            activeDebts={activeDebts}
            onNavigateToTools={(target) => {
              if (target === "debt-details" && activeDebts.length > 0) {
                 handleOpenDetails(activeDebts.find(d => d.type === "mortgage") || activeDebts[0]);
              } else if (target === "scenario-editor") {
                 setActiveMainTab("scenarios");
              } else if (target === "overpayment-calculator") {
                 setActiveMainTab("scenarios");
              }
            }}
          />
          <div className="pt-4 border-t border-border/60">
            <h3 className="text-base font-bold text-text-main mb-4">Strategie spłaty</h3>
            <PayoffStrategiesKnowledgeCenter
              selectedStrategy={selectedPayoffStrategy}
              recommendedStrategy={payoffComparison.recommendedStrategy}
              defaultOpen={true}
              onSelectStrategy={(strat) => {
                setSelectedPayoffStrategy(strat);
                setActiveMainTab("scenarios");
              }}
            />
          </div>
        </div>
      )}

      {/* MODAL 1: ADD / EDIT DEBT */}
      {isFormModalOpen && (
        <DebtFormModal
          isOpen={true}
          onClose={() => setIsFormModalOpen(false)}
          onSave={handleSaveForm}
          initialData={debtToEdit}
          currency={currency}
        />
      )}

      {/* MODAL 2: DEBT DETAILS */}
      {selectedDebtForDetails && (
        <DebtDetailsModal
          key={selectedDebtForDetails.id}
          isOpen={true}
          debt={selectedDebtForDetails}
          transactions={profile?.transactions}
          initialTab={initialDetailsTab}
          initialHistoryFilters={
            selectedDebtForDetails
              ? historySessionFiltersByDebt[selectedDebtForDetails.id] || DEFAULT_DEBT_PAYMENT_HISTORY_FILTERS
              : DEFAULT_DEBT_PAYMENT_HISTORY_FILTERS
          }
          onSaveHistoryFilters={(debtId, filters) => {
            setHistorySessionFiltersByDebt((prev) => ({
              ...prev,
              [debtId]: filters
            }));
          }}
          onClose={() => setSelectedDebtForDetails(null)}
          onUpdateTransaction={onUpdateTransaction}
          onOpenTxModal={onOpenTxModal}
          showToast={showToast}
          onOpenOverpaymentModal={(d, amount) => {
            setSelectedDebtForDetails(null);
            setOverpaymentInitialAmount(amount);
            setSelectedDebtForOverpayment(d);
          }}
          onOpenRefinanceModal={(d) => {
            setSelectedDebtForDetails(null);
            setSelectedDebtForRefinance(d);
          }}
          onOpenMortgagePro={(id) => {
            setMortgageProDebtId(id);
            setIsMortgageProOpen(true);
          }}
        />
      )}

      {/* MODAL 3: OVERPAYMENT SIMULATOR */}
      {selectedDebtForOverpayment && (
        <OverpaymentSimulatorModal
          isOpen={true}
          debt={selectedDebtForOverpayment}
          initialAmount={overpaymentInitialAmount}
          onClose={() => {
            setSelectedDebtForOverpayment(null);
            setOverpaymentInitialAmount(undefined);
          }}
        />
      )}

      {/* MODAL 4: REFINANCE COMPARISON */}
      {selectedDebtForRefinance && (
        <RefinanceComparisonModal
          isOpen={true}
          debt={selectedDebtForRefinance}
          onClose={() => setSelectedDebtForRefinance(null)}
        />
      )}

      <DebtScenarioModals
          currency={currency}
          isSaveScenarioModalOpen={isSaveScenarioModalOpen}
          scenarioNameInput={scenarioNameInput}
          onScenarioNameChange={setScenarioNameInput}
          onSaveScenarioSubmit={handleSaveScenarioSubmit}
          onCloseSaveScenario={() => setIsSaveScenarioModalOpen(false)}
          selectedPayoffStrategy={selectedPayoffStrategy}
          extraMonthlyPayoff={extraMonthlyPayoff}
          validatedCustomOrder={validatedCustomOrder}
          isCompareScenariosModalOpen={isCompareScenariosModalOpen}
          savedScenarios={savedScenarios}
          validSelectedScenarioIds={validSelectedScenarioIds}
          activeDebts={activeDebts}
          onLoadScenario={handleLoadScenario}
          onCloseCompareScenarios={() => setIsCompareScenariosModalOpen(false)}
          renameModalScenario={renameModalScenario}
          renameScenarioInput={renameScenarioInput}
          onRenameScenarioInputChange={setRenameScenarioInput}
          onRenameSubmit={handleRenameSubmit}
          onCloseRenameScenario={() => setRenameModalScenario(null)}
          duplicateModalScenario={duplicateModalScenario}
          duplicateScenarioInput={duplicateScenarioInput}
          onDuplicateScenarioInputChange={setDuplicateScenarioInput}
          onDuplicateSubmit={handleDuplicateSubmit}
          onCloseDuplicateScenario={() => setDuplicateModalScenario(null)}
        />

      {/* MODAL 9: CSV DEBT IMPORT */}
      {isImportModalOpen && (
        <DebtImportModal
          isOpen={true}
          onClose={() => setIsImportModalOpen(false)}
          currency={currency}
          showToast={showToast}
          onImport={(newDebts) => {
            newDebts.forEach((debt) => onAddDebt?.(debt));
          }}
        />
      )}

      {/* MODAL 10: MORTGAGE PRO */}
      <MortgageProModal
        isOpen={isMortgageProOpen}
        onClose={() => setIsMortgageProOpen(false)}
        debts={debts}
        initialDebtId={mortgageProDebtId}
        onUpdateDebt={onUpdateDebt}
      />
    </div>
  );
}
export default DebtsView;
