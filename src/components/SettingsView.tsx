import React, { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Profile, RecurringRule, TransactionRule, AppState, BankAccount, CustomCategory, SupportedCurrency } from "../types";
import {
  SettingsProfileSection,
  SettingsAppearanceSection,
  SettingsAccountsSection,
  BankAccountsManager,
  SettingsAutomationSection,
  SettingsCategoriesSection,
  TransactionRulesManager,
  SettingsBackupSection,
  SettingsSecuritySection
} from "./settings";
import { exchangeDevice } from "../services/exchange/restore";
import { ComputerExchange } from "./exchange/ComputerExchange";
import { PhoneExchange } from "./exchange/PhoneExchange";
import { getSettingsTabs, type SettingsTab } from "./settings/settingsTabs";

export { BankAccountsManager, TransactionRulesManager };

export interface SettingsViewProps {
  /** Na telefonie `null` oznacza spis ustawień; na komputerze spis jest zawsze widoczny. */
  tab: SettingsTab | null;
  onTabChange: (tab: SettingsTab | null) => void;
  showToast: (msg: string, type?: "success" | "error" | "info") => void;
  state: AppState;
  saveState: (s: AppState) => Promise<void>;
  profiles: Profile[];
  activeProfileId: string | null;
  onSelectProfile: (profileId: string) => void;
  onUpdateProfile: (
    profileId: string,
    data: {
      name: string;
      kind: "personal" | "shared";
      partnerName: string;
      avatar: string;
      currency: SupportedCurrency;
    }
  ) => void;
  onDeleteProfile: (profileId: string) => void;
  onOpenProfileModal: () => void;
  onOpenPinModal: () => void;
  onExportData: () => void;
  onResetData: () => void;

  onImportLocalData: (state: AppState) => void;
  /** Jest tylko wtedy, gdy wczytanie kopii da się jeszcze cofnąć. */
  onUndoRestore?: () => void;
  /** W trybie demonstracyjnym znikają działy, które zmieniają prawdziwe dane, kopie albo blokady. */
  isDemoMode?: boolean;

  // Theme settings
  theme: "light" | "dark" | "auto";
  onThemeChange: (newTheme: "light" | "dark" | "auto") => void;

  unlockedProfileId?: string | null;

  // Rules and Automation
  recurringRules: RecurringRule[];
  onSaveRecurringRules: (rules: RecurringRule[]) => void;
  transactionRules: TransactionRule[];
  onSaveTransactionRules: (rules: TransactionRule[]) => void;
  onSaveAccounts: (accounts: BankAccount[]) => void;
  onSaveCategories?: (categories: CustomCategory[]) => void;
  onOpenExportReports?: (tab?: "pdf" | "csv" | "backup") => void;
  onOpenDataAuditor?: () => void;
}

export function SettingsView({
  tab,
  onTabChange,
  showToast,
  state,
  saveState,
  profiles,
  activeProfileId,
  onSelectProfile,
  onUpdateProfile,
  onDeleteProfile,
  onOpenProfileModal,
  onOpenPinModal,
  onExportData,
  onResetData,
  onImportLocalData,
  onUndoRestore,
  isDemoMode = false,
  theme,
  onThemeChange,
  recurringRules,
  onSaveRecurringRules,
  transactionRules,
  onSaveTransactionRules,
  onSaveAccounts,
  onSaveCategories,
  unlockedProfileId,
  onOpenExportReports,
  onOpenDataAuditor
}: SettingsViewProps) {
  const activeProfile = profiles.find((p) => p.id === activeProfileId);
  const activeTab = tab ?? "profiles";
  const isRealDataTab = ["backup", "security", "automation", "exchange"].includes(activeTab);
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLElement>(null);

  const openTab = (next: SettingsTab) => {
    onTabChange(next);
    // Na telefonie spis znika, więc fokus i widok przechodzą na początek wybranego działu.
    requestAnimationFrame(() => {
      if (!backButtonRef.current?.offsetParent) return;
      document.getElementById("main-content")?.scrollTo?.(0, 0);
      backButtonRef.current.focus();
    });
  };

  const backToList = () => {
    onTabChange(null);
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`#btn-settings-tab-${activeTab}`)?.focus());
  };

  return (
    <div className="flex w-full flex-col gap-6 pb-8 lg:flex-row lg:items-start" id="settings-view-container">
      <nav ref={listRef} aria-label="Ustawienia" className={`${tab ? "hidden lg:block" : ""} w-full shrink-0 lg:sticky lg:top-0 lg:w-72`}>
        <ul className="divide-y divide-border/60 rounded-2xl border border-border/70 bg-surface shadow-xs lg:divide-y-0 lg:p-2">
          {getSettingsTabs().map(({ id, label, hint, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <li key={id}>
                <button
                  type="button"
                  id={`btn-settings-tab-${id}`}
                  aria-current={isActive ? "true" : undefined}
                  onClick={() => openTab(id)}
                  className={`flex min-h-16 w-full cursor-pointer items-center gap-3 px-4 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring lg:rounded-xl lg:px-3 ${
                    isActive ? "lg:bg-brand-subtle" : "hover:bg-surface-2"
                  }`}
                >
                  <Icon className={`h-5 w-5 shrink-0 text-text-muted ${isActive ? "lg:text-brand" : ""}`} strokeWidth={1.9} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-base font-medium text-text-main ${isActive ? "lg:text-brand" : ""}`}>{label}</span>
                    <span className="block text-sm text-text-muted">{hint}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-text-faint lg:hidden" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className={`${tab ? "" : "hidden lg:block"} w-full min-w-0 max-w-3xl flex-1`} id="settings-panel">
        <button
          ref={backButtonRef}
          type="button"
          id="btn-settings-back"
          onClick={backToList}
          className="mb-3 -ml-2 inline-flex min-h-12 cursor-pointer items-center gap-1 rounded-xl px-2 text-base font-medium text-brand hover:bg-brand-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring lg:hidden"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          Ustawienia
        </button>

        <div key={activeTab} className="animate-fade-in">
          {activeTab === "profiles" && (
            <SettingsProfileSection
              profiles={profiles}
              activeProfileId={activeProfileId}
              onSelectProfile={onSelectProfile}
              onUpdateProfile={onUpdateProfile}
              onDeleteProfile={onDeleteProfile}
              onOpenProfileModal={onOpenProfileModal}
              showToast={showToast}
            />
          )}
          {activeTab === "accounts" &&
            (activeProfile ? (
              <SettingsAccountsSection accounts={activeProfile.accounts || []} onSaveAccounts={onSaveAccounts} profile={activeProfile} />
            ) : (
              <p className="text-base text-text-muted">Najpierw otwórz profil. Konta należą do profilu.</p>
            ))}
          {activeTab === "categories" &&
            (activeProfile && onSaveCategories ? (
              <SettingsCategoriesSection profile={activeProfile} onSaveCategories={onSaveCategories} />
            ) : (
              <p className="text-base text-text-muted">Najpierw otwórz profil. Własne kategorie należą do profilu.</p>
            ))}
          {activeTab === "automation" && !isDemoMode && (
            <SettingsAutomationSection
              transactionRules={transactionRules}
              onSaveTransactionRules={onSaveTransactionRules}
              recurringRules={recurringRules}
              onSaveRecurringRules={onSaveRecurringRules}
              accounts={activeProfile?.accounts || []}
              currency={activeProfile?.currency || "PLN"}
              showToast={showToast}
            />
          )}
          {activeTab === "exchange" && !isDemoMode && (exchangeDevice() === "phone" ? <PhoneExchange /> : <ComputerExchange />)}
          {isRealDataTab && isDemoMode && (
            <p className="text-base text-text-muted" id="settings-demo-notice">Ten dział dotyczy prawdziwych danych, więc nie działa w trybie demonstracyjnym.</p>
          )}
          {activeTab === "backup" && !isDemoMode && (
            <SettingsBackupSection
              state={state}
              activeProfile={activeProfile}
              activeProfileId={activeProfileId}
              unlockedProfileId={unlockedProfileId}
              onImportLocalData={onImportLocalData}
              onUndoRestore={onUndoRestore}
              onExportData={onExportData}
              onOpenPinModal={onOpenPinModal}
              onOpenExportReports={onOpenExportReports}
              onOpenDataAuditor={onOpenDataAuditor}
              showToast={showToast}
            />
          )}
          {activeTab === "security" && !isDemoMode && (
            <SettingsSecuritySection
              state={state}
              saveState={saveState}
              activeProfile={activeProfile}
              unlockedProfileId={unlockedProfileId}
              onOpenPinModal={onOpenPinModal}
              onResetData={onResetData}
              showToast={showToast}
            />
          )}
          {activeTab === "appearance" && <SettingsAppearanceSection theme={theme} onThemeChange={onThemeChange} />}
        </div>
      </div>
    </div>
  );
}
