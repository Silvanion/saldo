import type { DebtItem, Profile, Transaction } from "../../types";

/** Wspólne dla tabeli na komputerze i listy na telefonie. */
export interface TransactionRowsProps {
  profile: Profile;
  transactions: Transaction[];
  debtsById: Map<string, DebtItem>;
  selectedIds: Set<string>;
  onToggleSelected: (id: string) => void;
  onOpen: (tx: Transaction) => void;
  onNavigateToDebts?: (debtId?: string) => void;
}
