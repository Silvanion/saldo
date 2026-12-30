import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { Goal, Payment, AppState, Profile } from "../../types";
import { AppView } from "../../uiTypes";
import type { SettingsTab } from "../../components/settings/settingsTabs";
import { useBudgetState } from "../../hooks/useBudgetState";
import { useDemoState } from "../../hooks/useDemoState";
import { useProfileSecurity } from "../../hooks/useProfileSecurity";
import { useAppActions } from "../../hooks/useAppActions";
import { useModalManager } from "../../hooks/useModalManager";
import { useTheme } from "../../hooks/useTheme";
import { setCustomCategories } from "../../utils/categories";
import { useToast } from "../../hooks/useToast";

// makeUndoBackup z akcji zastępuje ten ze stanu: pilnuje też przycisku „Cofnij wczytanie kopii”.
type BudgetData = Omit<ReturnType<typeof useBudgetState>, "makeUndoBackup">;
type ProfileSecurityData = ReturnType<typeof useProfileSecurity>;
type AppActionsData = ReturnType<typeof useAppActions>;
type ModalManagerData = ReturnType<typeof useModalManager>;

type ThemeData = ReturnType<typeof useTheme>;
type ToastData = ReturnType<typeof useToast>;
export interface AppContextType extends ThemeData, BudgetData, ProfileSecurityData, AppActionsData, ModalManagerData, ToastData {
  isDemoMode: boolean;
  setIsDemoMode: (val: boolean) => void;
  selectedDate: Date;
  setSelectedDate: (date: Date) => void;
  handlePrevMonth: () => void;
  handleNextMonth: () => void;
  activeView: AppView;
  setActiveView: (view: AppView) => void;
  settingsTab: SettingsTab | null;
  setSettingsTab: (tab: SettingsTab | null) => void;
  pendingImportFile: File | null;
  setPendingImportFile: (file: File | null) => void;
  isOnline: boolean;
  setIsOnline: (val: boolean) => void;
  activeProfile: Profile | null;
}

export const AppContext = createContext<AppContextType | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [activeView, setActiveView] = useState<AppView>("dashboard");
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  const [pendingImportFile, setPendingImportFile] = useState<File | null>(null);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Tryb demonstracyjny podmienia cały stan, więc nie widzi prawdziwych profili i niczego nie zapisuje na dysku.
  const storedBudget = useBudgetState();
  const { demoBudget, startDemo, endDemo } = useDemoState();
  const isDemoMode = demoBudget !== null;
  const budgetData = demoBudget ?? storedBudget;

  const activeProfile = budgetData.state.profiles.find((p) => p.id === budgetData.state.activeProfileId) || null;
  // Przed dziećmi i w trakcie renderu, bo listy kategorii czyta też kod spoza Reacta (import, raporty).
  setCustomCategories(activeProfile?.customCategories);

  const securityData = useProfileSecurity({
    state: budgetData.state,
    saveState: budgetData.saveState,
    activeProfile
  });

  const modalData = useModalManager();
  const themeData = useTheme();
  const toastData = useToast();

  const actionsData = useAppActions({
    state: budgetData.state,
    saveState: budgetData.saveState,
    getLatestState: budgetData.getLatestState,
    activeProfile,
    makeUndoBackup: budgetData.makeUndoBackup,
    undo: budgetData.undo,
    unlockProfile: securityData.unlockProfile,
    lockProfile: securityData.lockProfile,
    setActiveView,
    setApiError: budgetData.setApiError,
    showToast: toastData.showToast,
    openModal: modalData.openModal
  });

  const setIsDemoMode = (isOn: boolean) => {
    if (isOn) startDemo();
    else endDemo();
    modalData.closeModal();
    setActiveView("dashboard");
    setSettingsTab(null);
    setSelectedDate(new Date());
  };

  const handlePrevMonth = () => {
    setSelectedDate(new Date(selectedDate.getFullYear(), selectedDate.getMonth() - 1, 15));
  };

  const handleNextMonth = () => {
    setSelectedDate(new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 15));
  };

  const value = {
    isDemoMode, setIsDemoMode,
    selectedDate, setSelectedDate, handlePrevMonth, handleNextMonth,
    activeView, setActiveView,
    settingsTab, setSettingsTab,
    pendingImportFile, setPendingImportFile,
    isOnline, setIsOnline,
    activeProfile,
    ...budgetData,
    ...securityData,
    ...actionsData,
    ...modalData,
    ...themeData,
    ...toastData,
  };

  return (
    <AppContext.Provider value={value}>
        {children}
    </AppContext.Provider>
  );
}
export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
}
