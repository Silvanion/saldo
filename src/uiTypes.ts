import { Transaction, Payment, Goal } from "./types";

export type AppView =
  | "dashboard"
  | "transactions"
  | "payments"
  | "budget"
  | "goals"
  | "debts"
  | "netWorth"
  | "analysis"
  | "settings"
  | "help";

export interface ConfirmPayload {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "warning" | "default";
  onConfirm: () => void | Promise<void>;
}

export type ModalType =
  | "transaction"
  | "payment"
  | "payPayment"
  | "goal"
  | "goalDeposit"
  | "profile"
  | "pin"
  | "budget"
  | "calendarReminder"
  | "changelog"
  | "confirm"
  | "smartRulesManager"
  | "exportReports"
  | "financialSkills"
  | "financialStory"
  | "dataAuditor"
  | "b2bTax"
  | "bugReport"
  | "tour"
  | null;

export type ModalState =
  // payload z "id" oznacza edycję; payload bez "id" to wypełnienie wstępne nowego wpisu.
  | { type: "transaction"; payload?: Transaction | Partial<Transaction> }
  | { type: "payment"; payload?: Payment | Partial<Payment> }
  | { type: "payPayment"; payload: Payment }
  | { type: "goal"; payload?: Partial<Goal> }
  | { type: "goalDeposit"; payload: { goal: Goal; direction: "deposit" | "withdraw" } }
  | { type: "profile" }
  | { type: "pin" }
  | { type: "budget" }
  | { type: "calendarReminder"; payload?: Payment | Partial<Payment> }
  | { type: "changelog" }
  | { type: "confirm"; payload: ConfirmPayload }
  | { type: "smartRulesManager" }
  | { type: "exportReports"; payload?: { initialTab?: "pdf" | "csv" | "backup" } }
  | { type: "financialSkills" }
  | { type: "financialStory"; payload?: { year?: number; monthIdx?: number } }
  | { type: "dataAuditor" }
  | { type: "b2bTax"; payload?: { initialRevenue?: number; initialCosts?: number } }
  | { type: "bugReport" }
  | { type: "tour" }
  | { type: null };

type PayloadArgs<S> = S extends { payload: infer P } ? [payload: P] : S extends { payload?: infer P } ? [payload?: P] : [];

/** Otwiera okno; typ danych wynika z `ModalState`, więc nowe okno dopisuje się tylko tam. */
export type OpenModal = <T extends NonNullable<ModalType>>(type: T, ...args: PayloadArgs<Extract<ModalState, { type: T }>>) => void;
