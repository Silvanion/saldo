export interface SavingsTransfer {
  id: string;
  amount: number; // dodatnia dla wpłaty, ujemna dla wypłaty
  isoDate: string;
  note?: string;
}

export interface Transaction {
  id: string;
  name: string;
  category: string;
  categoryIcon?: string;
  account: string;
  amount: number;
  /** "transfer" = przelew własny z `account` na `toAccount`; nie jest przychodem ani wydatkiem. */
  type: "income" | "expense" | "transfer";
  toAccount?: string;
  isoDate: string;
  tags?: string[];
  isRecurring?: boolean;
  recurringRuleId?: string;
  sourcePaymentId?: string;
  debtId?: string;
  paidBy?: "me" | "partner" | "joint";
  splitMode?: "none" | "equal";
  currency: SupportedCurrency;
  balanceAfter?: number;
  rawSource?: string;
  sourceFile?: string;
  sourceRow?: number;
  validationStatus?: "VALID" | "NEEDS_REVIEW" | "VALIDATION_ERROR";
  balanceContinuity?: BalanceContinuityStatus;
  /** Wpis z importu bez rozpoznanej kategorii, czeka w „Do sprawdzenia”. */
  needsReview?: boolean;
  /** Id wpływów, o których wiadomo, że nie są drugą stroną tego wydatku. */
  notTransferWith?: string[];
  /** Data wpływu na konto docelowe w przelewie połączonym z dwóch wpisów. Rozpoznaje tę stronę przy ponownym imporcie. */
  incomeSideDate?: string;
  /** Wpis powstał z podziału większego; kwota całości pozwala rozpoznać go przy ponownym imporcie. */
  splitFrom?: { id: string; amount: number };
}

export type BalanceContinuityStatus =
  | "VALID"
  | "UNKNOWN"
  | "CONTINUITY_UNVERIFIABLE"
  | "BALANCE_CONTINUITY_WARNING"
  | "BALANCE_CONTINUITY_ERROR";

export interface Payment {
  id: string;
  name: string;
  amount: number;
  dueDate: string;
  status: "Opłacono" | "Do opłacenia";
  category?: string;
  /** Nazwa konta, z którego rachunek jest zwykle płacony. */
  account?: string;
  /** Jak często rachunek się powtarza. Brak = rachunek sprzed tego pola, częstotliwość nieznana. */
  repeat?: "none" | RecurringRule["frequency"];
  /** Rachunek, po którego opłaceniu ten powstał. */
  previousPaymentId?: string;
  isRecurring?: boolean;
  recurringRuleId?: string;
  paidBy?: "me" | "partner" | "joint";
  splitMode?: "none" | "equal";
  currency: SupportedCurrency;
}

export interface Goal {
  id: string;
  name: string;
  target: number;
  saved: number;
  transfers?: SavingsTransfer[]; // Historia wpłat/wypłat
  targetDate?: string; // Opcjonalna data docelowa
  currency?: SupportedCurrency;
}

export interface Investment {
  id: string;
  name: string;
  amount: number;
  isoDate: string;
  type?: string;
  notes?: string;
  currency?: SupportedCurrency;
  /** Wartość wpisana ręcznie na dzień valueDate; bez niej liczy się wpłacony kapitał. */
  currentValue?: number;
  valueDate?: string;
}

export interface RecurringRule {
  id: string;
  name: string;
  amount: number;
  type: "income" | "expense";
  category: string;
  categoryIcon?: string;
  account: string;
  frequency: "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";
  nextDueDate: string;
  lastGeneratedDate?: string;
  /** Od tego dnia reguła dopisuje transakcje; terminy wcześniejsze są pomijane (bez nadrabiania wstecz). */
  generationStartDate?: string;
  tags?: string[];
  isActive: boolean;
  paidBy?: "me" | "partner" | "joint";
  splitMode?: "none" | "equal";
  currency: SupportedCurrency;
}

export interface TransactionRule {
  id: string;
  pattern: string; // np. "Biedronka" -> dopasowanie po nazwie/opisie
  category: string;
  categoryIcon?: string;
  profileId?: string;
  /** Brak = włączona. */
  enabled?: boolean;
}

export type SmartRuleField = "name" | "description" | "account" | "amount";
export type SmartRuleOperator = "contains" | "equals" | "startsWith" | "greaterThan" | "lessThan";

export interface SmartRuleCondition {
  field: SmartRuleField;
  operator: SmartRuleOperator;
  value: string;
}

export interface SmartRuleAction {
  type: "setCategory" | "suggestCategory";
  categoryId: string;
}

export interface SmartRule {
  id: string;
  name: string;
  enabled: boolean;
  priority: number; // niższa liczba = wyższy priorytet (1 > 2 > 3)
  condition: SmartRuleCondition;
  action: SmartRuleAction;
  createdAt: string;
}

/** Kategoria dodana przez użytkownika. Wpisy wskazują ją po nazwie, tak samo jak wbudowane. */
export interface CustomCategory {
  id: string;
  name: string;
  icon: string;
  type: "expense" | "income";
  /** Wydatek konieczny w podziale 50/30/20. */
  isNeed?: boolean;
}

export interface BudgetAlert {
  id: string;
  type: "threshold_80" | "threshold_100" | "payment_due";
  message: string;
  category?: string;
  paymentId?: string;
  isoDate: string;
  isRead: boolean;
}

export interface BankAccount {
  id: string;
  name: string;
  bankName: string;
  hasCreditLimit: boolean;
  creditLimit: number;
  /** Stan konta przed pierwszą zapisaną transakcją, w walucie konta. Brak = 0. */
  openingBalance?: number;
  /** Ostatni dzień, którego operacje podany stan konta już obejmuje. Zmiany wpisów do tego dnia nie ruszają salda. */
  balanceDate?: string;
  /** Brak = waluta profilu. */
  currency?: SupportedCurrency;
  /** Konto nie wchodzi do kwoty do wydania (np. oszczędnościowe). */
  excludeFromSpending?: boolean;
}

export interface SettlementEntry {
  id: string;
  amount: number; // amount > 0: partner oddał mi (partner paid me), amount < 0: ja oddałem partnerowi (I paid partner)
  /** Brak = waluta profilu. Zapisywana przy zmianie waluty profilu, żeby rozliczone saldo nie zmieniało się z kursem. */
  currency?: SupportedCurrency;
  isoDate: string;
  note?: string;
  createdAt: string;
}

export type DebtType = "mortgage" | "credit_card" | "cash_loan" | "revolving" | "bnpl" | "other";

export interface DebtItem {
  id: string;
  name: string;
  institution: string;
  type: DebtType;
  currency: SupportedCurrency;
  balance: number;
  originalAmount?: number;
  monthlyPayment: number;
  interestRate: number; // annual interest rate in % e.g. 6.85
  baseRate?: number;
  margin?: number;
  rateType?: "fixed" | "variable";
  startDate?: string;
  endDate?: string;
  remainingMonths?: number;
  fixedRateEndDate?: string;
  nextPaymentDate?: string;
  propertyValue?: number;
  creditLimit?: number;
  status: "active" | "closed";
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface DebtPayoffScenario {
  id: string;
  name: string;
  strategy: "avalanche" | "snowball" | "baseline" | "custom";
  extraMonthlyPayment: number;
  oneTimeOverpayments?: { month: number; amount: number }[];
  customDebtOrder?: string[];
  createdAt: string;
  updatedAt?: string;
}

export interface FinancialActionPlanItem {
  id: string;
  title: string;
  description?: string;
  category: "cushion" | "debt" | "budget" | "investment" | "subscription" | "custom";
  targetAmount?: number;
  completed: boolean;
  completedAt?: string;
}

export interface FinancialActionPlan {
  id: string;
  skillId: string;
  title: string;
  description: string;
  status: "in_progress" | "completed" | "paused";
  createdAt: string;
  updatedAt?: string;
  targetDate?: string;
  targetAmount?: number;
  estimatedSavings?: number;
  items: FinancialActionPlanItem[];
}

export type OwnedAssetType = "property" | "vehicle" | "other";

/** Rzecz liczona do majątku: mieszkanie, samochód, inne. Wartość wpisywana ręcznie. */
export interface OwnedAsset {
  id: string;
  name: string;
  type: OwnedAssetType;
  value: number;
  currency?: SupportedCurrency;
  /** Dzień, z którego pochodzi wartość. */
  valueDate: string;
  /** Kredyt na tę rzecz; jej wartość z kredytu nie liczy się wtedy drugi raz. */
  debtId?: string;
}

/** Stan majątku zapisany raz w miesiącu. */
export interface NetWorthSnapshot {
  /** „RRRR-MM” */
  month: string;
  isoDate: string;
  assets: number;
  liabilities: number;
  currency: SupportedCurrency;
}

export interface Profile {
  id: string;
  name: string;
  kind: "personal" | "shared";
  partnerName?: string;
  avatar?: string;
  color?: string; // Akcent kolorystyczny profilu (np. brand, emerald, violet, sky, amber)
  is_demo?: boolean; // Flaga profilu demonstracyjnego/gościa (sandbox)
  pinHash?: string;
  salt?: string;
  hasBiometrics?: boolean; // Czy profil ma aktywną autoryzację biometryczną (Touch ID / Windows Hello)
  passkeyCredentialId?: string; // Identyfikator poświadczenia FIDO2 / WebAuthn Passkey
  failedAttempts?: number; // Liczba kolejnych błędnych prób wprowadzenia PIN
  lockedUntil?: string | null; // Znacznik czasu ISO do kiedy profil jest zablokowany (antibrute-force)
  encryptedPayload?: string;
  /** 2 = dane zaszyfrowane kluczem z hasła głównego (format v2, patrz services/vaultV2.ts). Brak = PIN (v1) lub bez szyfrowania. */
  cryptoVersion?: 2;
  accounts?: BankAccount[];
  /** Nazwy usuniętych kont. Ich wpisy zostają w historii, ale nie liczą się do salda. */
  removedAccounts?: string[];
  customCategories?: CustomCategory[];
  transactions: Transaction[];
  payments: Payment[];
  goals: Goal[];
  investments: Investment[];
  budgets: Record<string, number>;
  recurringRules?: RecurringRule[];
  transactionRules?: TransactionRule[];
  smartRules?: SmartRule[];
  settlements?: SettlementEntry[];
  debts?: DebtItem[];
  debtPayoffScenarios?: DebtPayoffScenario[];
  financialPlans?: FinancialActionPlan[];
  ownedAssets?: OwnedAsset[];
  netWorthHistory?: NetWorthSnapshot[];
  /** Telefon w parze z komputerem: ponumerowane zmiany wpisów do wysłania (services/exchange). */
  exchangeJournal?: ExchangeChange[];
  currency: SupportedCurrency;
}

/** Wpis w postaci do przesłania. Konto i własna kategoria mają id, bo ich nazwę można na komputerze zmienić. */
export interface ExchangeEntry {
  tx: Transaction;
  accountId?: string;
  toAccountId?: string;
  categoryId?: string;
}

export interface ExchangeChange {
  no: number;
  /** Dzień zmiany, „RRRR-MM-DD”. */
  isoDate: string;
  entryId: string;
  /** Odcisk wpisu sprzed zmiany; null = wpis dodany. Komputer poznaje po nim, czy sam nie zmienił wpisu. */
  base: string | null;
  /** null = wpis usunięty. */
  entry: ExchangeEntry | null;
}

/**
 * Stan wymiany telefonu z komputerem. Nie zawiera kwot ani klucza pary, więc może leżeć poza zaszyfrowanym profilem.
 * `line` rośnie przy każdym przywróceniu danych komputera, a `version` przy każdym wysłanym stanie.
 */
export type ExchangeState =
  | {
      role: "computer"; phoneId: string; lastAccepted: number; line: number; version: number;
      /** Plan w tych danych pochodzi z telefonu, który wybrano przy łączeniu. */
      hasPhonePlan?: boolean;
    }
  | {
      role: "phone"; phoneId: string; lastNo: number; lastAccepted: number; line: number; version: number;
      /** Zmiany do tego numeru włącznie usunięto już z dziennika. */
      prunedTo: number;
      /** Kiedy komputer zapisał ostatnio wczytany stan. */
      stateCreatedAt: string;
      /** Przy łączeniu wybrano plan z telefonu: „waiting” = komputer go jeszcze nie ma, „taken” = już przyjął. */
      ownPlan?: "waiting" | "taken";
    };

export interface AppState {
  profiles: Profile[];
  activeProfileId: string | null;
  schemaVersion?: number;
  updatedAt?: string;
  lastModifiedBy?: string;
  driveFileId?: string | null;
  /** @deprecated Starszy format (przed przeniesieniem do Profile) — czytane tylko przez stateMigration. */
  recurringRules?: RecurringRule[];
  /** @deprecated jw. */
  transactionRules?: TransactionRule[];
  /** @deprecated jw. */
  smartRules?: SmartRule[];
  /** @deprecated jw. */
  debts?: DebtItem[];
  /** @deprecated jw. */
  debtPayoffScenarios?: DebtPayoffScenario[];
  aiMode?: "none" | "local" | "cloud";
  localAiEndpoint?: string;
  localAiModel?: string;
  autoLockMinutes?: number; // 1 | 5 | 15 | 30 | 0 (nigdy); domyślnie undefined → 5
  /** Android: blokada po zminimalizowaniu, 0 = od razu | 1 | 5; domyślnie undefined → 1. */
  lockAfterLeaveMinutes?: number;
  /** Para telefon i komputer; brak = urządzenie działa samodzielnie. */
  exchange?: ExchangeState;
}

export type AppLanguage = "pl" | "en";
export type SupportedCurrency = "PLN" | "EUR" | "USD" | "GBP" | "CHF";

/**
 * Severity of a CalculationReason — drives the icon/color of ReasonCard.
 * "blocker": the tool cannot produce a result at all.
 * "warning": a result exists but is degenerate/unreliable.
 * "info": purely informational context (e.g. AI-only feature is off).
 */
export type ReasonSeverity = "info" | "warning" | "blocker";

/**
 * Structured explanation for why a calculator/tool produced no (or a
 * misleading) result, and what the user can do about it. Rendered by
 * <ReasonCard> (src/components/shared/ReasonCard.tsx). `code` is a stable
 * identifier usable as a cache key / AI-explain-endpoint input.
 */
export interface CalculationReason {
  code: string;
  severity: ReasonSeverity;
  title: string;
  message: string;
  missingFields?: string[];
  actionLabel?: string;
  onAction?: () => void;
}
