import { useCallback, useRef, useState } from "react";
import { createDemoState } from "../content/demoData";
import type { AppState } from "../types";
import type { useBudgetState } from "./useBudgetState";

type BudgetState = ReturnType<typeof useBudgetState>;

/** Stan trybu demonstracyjnego: ten sam kształt co `useBudgetState`, ale tylko w pamięci. null = tryb wyłączony. */
export function useDemoState() {
  const [state, setState] = useState<AppState | null>(null);
  const [undoState, setUndoState] = useState<AppState | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const latestRef = useRef<AppState | null>(null);

  const replaceState = useCallback((next: AppState | null) => {
    latestRef.current = next;
    setState(next);
  }, []);

  const saveState = useCallback(async (next: AppState) => {
    // Zapis, który skończył się już po wyjściu z trybu, nie może go włączyć z powrotem.
    if (latestRef.current) replaceState({ ...next, updatedAt: new Date().toISOString() });
  }, [replaceState]);

  const startDemo = useCallback(() => replaceState(createDemoState()), [replaceState]);
  const endDemo = useCallback(() => {
    replaceState(null);
    setUndoState(null);
    setApiError(null);
  }, [replaceState]);

  const demoBudget: BudgetState | null = state && {
    state,
    saveState,
    getLatestState: () => latestRef.current ?? state,
    isSyncing: false,
    apiError,
    setApiError,
    refreshState: async () => undefined,
    undo: async () => {
      if (!undoState) return false;
      setUndoState(null);
      replaceState(undoState);
      return true;
    },
    canUndo: undoState !== null,
    clearUndo: () => setUndoState(null),
    makeUndoBackup: (custom?: AppState) => setUndoState(custom ?? state)
  };

  return { demoBudget, startDemo, endDemo };
}
