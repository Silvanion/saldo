
import { lazyView } from "./lazyView";
import { useApp } from "./providers/AppContext";
import React, { useState, useEffect, useRef, Suspense, useSyncExternalStore } from "react";
import { Profile } from "../types";
import { AppView } from "../uiTypes";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { ModalFallback } from "../components/ModalFallback";
import { ProfileDropdown } from "../components/profile/ProfileDropdown";
import { UpdateToast } from "../components/update/UpdateToast";
import { BottomNav, SectionTabs, Sidebar } from "./Sidebar";
import { SETTINGS_SECTION, getSectionForView } from "./navigation";
import { useWindowScale } from "../services/WindowScaleManager";
import { useMobileHardwareBack } from "../hooks/useMobileHardwareBack";
import { useMobileStatusBar } from "../hooks/useMobileStatusBar";
import { watchLaunchRequests, type LaunchRequest } from "../services/launchRequest";
import { onReminderOpened } from "../services/paymentReminders";
import { isStatementFileName } from "../utils/statementFile";
import { hasPendingSaves, subscribePendingSaves } from "../services/pendingSaves";

const CommandPaletteModal = lazyView(() => import("../components/CommandPaletteModal").then(m => m.CommandPaletteModal));
import { AlertTriangle, Compass, Database, Plus, Search, ShieldCheck, SlidersHorizontal, X } from "lucide-react";


const isElectron = typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().includes('electron');

export function AppShell({
  children,
  onQuickAdd
}: {
  children: React.ReactNode;
  onQuickAdd: () => void;
}) {
  const {
    state,
    activeView, setActiveView, setSettingsTab,
    activeProfile,
    handleSwitchProfile,
    handleSelectProfile,
    theme,
    handleThemeChange,
    setPendingImportFile, setPendingExchangeFile,
    refreshState,
    isProfileLocked,
    toggleSecurityInfo,
    apiError,
    setApiError,
    isDemoMode,
    setIsDemoMode,
    openModal,
    modalState,
    closeModal,
    isSecurityInfoOpen,
    showToast
  } = useApp();

  useWindowScale();

  const isSavingLocally = useSyncExternalStore(subscribePendingSaves, hasPendingSaves, () => false);
  const [showDemoBanner, setShowDemoBanner] = useState(true);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isTopUserMenuOpen, setIsTopUserMenuOpen] = useState(false);

  // Android Capacitor hardware back button handling
  useMobileHardwareBack(
    {
      isCommandPaletteOpen,
      isTopUserMenuOpen,
      isSecurityInfoOpen,
      isModalOpen: modalState.type !== null,
      activeView,
    },
    {
      closeCommandPalette: () => setIsCommandPaletteOpen(false),
      closeTopUserMenu: () => setIsTopUserMenuOpen(false),
      closeSecurityInfo: () => toggleSecurityInfo(false),
      closeModal,
      goToDashboard: () => setActiveView("dashboard"),
      showToast,
    }
  );

  // Android Capacitor dynamic status bar style and color synchronization
  useMobileStatusBar(theme === "dark" ? "dark" : "light");

  // Global keyboard shortcut listener for Command Palette (Cmd+K / Ctrl+K / "/")
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
        return;
      }

      if (
        e.key === "/" &&
        !["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName) &&
        !(e.target as HTMLElement)?.isContentEditable
      ) {
        e.preventDefault();
        setIsCommandPaletteOpen(true);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Desktop IPC listeners (global shortcut, system tray, preferences menu)
  useEffect(() => {
    if (!window.electronAPI) return;

    const unsubAddExpense = window.electronAPI.onOpenAddExpense?.(() => {
      openModal("transaction");
    });

    const unsubPreferences = window.electronAPI.onOpenPreferences?.(() => {
      setActiveView("settings");
    });

    // Statement file opened via Finder/Explorer "Open with", a Dock/taskbar
    // drop, or double-click while the app is already running.
    const unsubImportFile = window.electronAPI.onImportFileDropped?.(({ name, bytes }) => {
      const file = new File([new Uint8Array(bytes)], name);
      setActiveView("transactions");
      setPendingImportFile(file);
    });

    return () => {
      unsubAddExpense?.();
      unsubPreferences?.();
      unsubImportFile?.();
    };
  }, [openModal, setActiveView, setPendingImportFile]);

  // Android: „Udostępnij”, skrót, kafelek i dotknięcie przypomnienia. Ref, bo nasłuch zakłada się raz,
  // a funkcje z kontekstu są nowe przy każdym renderowaniu.
  const onLaunchRequest = useRef<(request: LaunchRequest) => void>(() => {});
  onLaunchRequest.current = (request) => {
    if (request.kind === "expense") {
      openModal("transaction");
      return;
    }
    if (request.kind === "exchange") {
      closeModal();
      setPendingExchangeFile(request.content);
      setSettingsTab("exchange");
      setActiveView("settings");
      return;
    }
    // Okno importu otwiera widok transakcji; otwarty wcześniej formularz by je zasłonił.
    closeModal();
    setActiveView("transactions");
    setPendingImportFile(request.file);
  };
  useEffect(() => {
    const stopRequests = watchLaunchRequests((request) => onLaunchRequest.current(request), (message) => showToast(message, "error"));
    const stopReminders = onReminderOpened(() => setActiveView("payments"));
    return () => {
      stopRequests();
      stopReminders();
    };
  }, []);

  // Statement file dragged from the OS straight onto the app
  // window while it's running — distinct from the modal's own dropzone,
  // which only reacts once the import modal is already open.
  useEffect(() => {
    const handleWindowDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) {
        e.preventDefault();
      }
    };

    const handleWindowDrop = (e: DragEvent) => {
      const file = e.dataTransfer?.files?.[0];
      if (file && isStatementFileName(file.name)) {
        e.preventDefault();
        setActiveView("transactions");
        setPendingImportFile(file);
      } else if (e.dataTransfer?.types.includes("Files")) {
        // Prevent Electron/Chromium from navigating the window to the
        // dropped file for unsupported types too.
        e.preventDefault();
      }
    };

    window.addEventListener("dragover", handleWindowDragOver);
    window.addEventListener("drop", handleWindowDrop);
    return () => {
      window.removeEventListener("dragover", handleWindowDragOver);
      window.removeEventListener("drop", handleWindowDrop);
    };
  }, [setActiveView, setPendingImportFile]);

  const weekday = new Intl.DateTimeFormat("pl-PL", { weekday: "long" }).format(new Date());
  const dayAndMonth = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long" }).format(new Date());

  return (
    <div className="flex h-screen bg-bg-base overflow-hidden font-sans" id="app-root-shell">
      {/* Skip to Main Content link for keyboard / screen-reader accessibility */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2.5 focus:bg-brand focus:text-text-inverse focus:font-bold focus:text-sm focus:rounded-xl focus:shadow-xl focus:ring-4 focus:ring-focus-ring"
      >
        Przejdź do głównej treści
      </a>

      <Sidebar isElectron={isElectron} />

      {/* MAIN VIEWPORT PANEL */}
      <main className="flex-1 flex flex-col h-full overflow-hidden min-w-0" id="main-viewport-panel">
        {/* Demo Mode Compact Notice */}
        {isDemoMode && showDemoBanner && (
          <div className="bg-surface-2/90 text-text-main border-b border-border/60 px-4 sm:px-6 py-1.5 flex items-center justify-between gap-3 shrink-0 z-20 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Database className="w-3.5 h-3.5 text-brand shrink-0" strokeWidth={1.75} />
              <span className="truncate text-[11px] sm:text-xs">
                <strong className="font-semibold text-text-main">Tryb Lokalne Saldo</strong> — dane zapisywane prywatnie na tym urządzeniu.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => setIsDemoMode(false)}
                className="text-[11px] font-semibold text-brand hover:underline cursor-pointer"
              >
                Zakończ demo
              </button>
              <button
                onClick={() => setShowDemoBanner(false)}
                className="p-1 text-text-muted hover:text-text-main hover:bg-surface-offset rounded-md cursor-pointer"
                title="Ukryj"
                aria-label="Ukryj demonstracyjne powiadomienie"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        )}

        {/* HIGH-DENSITY CONSOLIDATED TOP BAR HEADER */}
        <header className={`flex items-center justify-between bg-surface border-b border-border/60 px-4 sm:px-6 py-2.5 sm:py-3 shrink-0 shadow-2xs z-20 gap-3 ${isElectron ? "[-webkit-app-region:drag]" : ""}`} id="top-bar-header">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-semibold text-text-main tracking-tight truncate">
                  {activeView === "dashboard" ? (
                    <>
                      {/* Na telefonie pełna data się nie mieści, więc zostaje dzień i miesiąc. */}
                      <span className="hidden sm:inline">{weekday.charAt(0).toUpperCase() + weekday.slice(1)}, </span>
                      {dayAndMonth}
                    </>
                  ) : (
                    getSectionForView(activeView).label
                  )}
                </h1>
                {isDemoMode && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold text-text-muted bg-surface-2 border border-border/70 px-2 py-0.5 rounded-full shrink-0" title="Tryb Lokalne Saldo — dane prywatne na urządzeniu">
                    <Database className="w-3 h-3 text-brand" strokeWidth={1.75} />
                    <span>Lokalnie</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Subtle Sync/Status Indicator Dot with Tooltip */}
            <div
              className="hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-md text-text-muted text-xs cursor-default select-none hover:bg-surface-2 transition-colors"
              id="header-sync-status"
              data-saving={isSavingLocally ? "true" : "false"}
              title={isSavingLocally ? "Zapisywanie zmian na urządzeniu…" : "Dane zapisane tylko na tym urządzeniu"}
            >
              <span className="w-2 h-2 rounded-full shrink-0 bg-emerald-500" />
              <span className="text-[11px] font-medium hidden xl:inline">
                {isSavingLocally ? "Zapisywanie…" : "Zapisano lokalnie"}
              </span>
            </div>

            {/* Primary Action 1: Command Palette Trigger */}
            <button
              onClick={() => setIsCommandPaletteOpen(true)}
              className="flex items-center gap-2 py-1.5 px-2.5 sm:px-3 bg-surface border border-border/70 hover:bg-surface-2 hover:border-brand/30 text-text-muted hover:text-text-main text-xs font-medium rounded-lg active:scale-[0.98] transition-all cursor-pointer shadow-2xs focus-visible:ring-2 focus-visible:ring-focus-ring [-webkit-app-region:no-drag]"
              id="btn-open-command-palette"
              title="Wyszukaj lub uruchom polecenie (⌘K / /)"
              aria-label="Szukaj... ⌘K: wyszukaj lub uruchom polecenie"
            >
              <Search className="w-3.5 h-3.5 text-brand" strokeWidth={1.75} />
              <span className="hidden md:inline">Szukaj...</span>
              <kbd className="hidden sm:inline-flex items-center text-[10px] font-mono font-semibold bg-surface-offset border border-border text-text-muted px-1.5 py-0.5 rounded shadow-2xs">
                ⌘K
              </kbd>
            </button>

            {/* Plany działania */}
            {activeProfile && !isProfileLocked && (
              <button
                onClick={() => openModal("financialSkills")}
                className="hidden sm:inline-flex items-center gap-1.5 py-1.5 px-2.5 sm:px-3 bg-surface border border-border/70 hover:bg-surface-2 hover:border-brand/30 text-text-muted hover:text-text-main text-xs font-semibold rounded-lg active:scale-[0.98] transition-all cursor-pointer shadow-2xs focus-visible:ring-2 focus-visible:ring-focus-ring [-webkit-app-region:no-drag]"
                id="btn-open-financial-advisor"
                title="Plany działania: spłata długów, poduszka, przegląd subskrypcji"
                aria-label="Plany działania"
              >
                <Compass className="w-3.5 h-3.5 text-brand" strokeWidth={1.75} />
                <span className="hidden xl:inline">Plany działania</span>
              </button>
            )}

            {/* Primary Action 2: Quick Add CTA Button */}
            {activeProfile && !isProfileLocked && (
              <button
                onClick={onQuickAdd}
                className="hidden lg:inline-flex items-center gap-1.5 bg-brand text-text-inverse font-semibold min-h-[44px] px-4 rounded-lg hover:bg-brand-hover active:scale-[0.98] transition-all shadow-xs text-sm cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring whitespace-nowrap"
                id="btn-quick-add-tx"
                aria-label="Dodaj wpis: nowa transakcja"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Dodaj wpis</span>
              </button>
            )}

            <button
              onClick={() => setActiveView(SETTINGS_SECTION.views[0].view)}
              className="lg:hidden w-12 h-12 flex items-center justify-center rounded-xl text-text-main hover:bg-surface-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
              id="btn-mobile-settings"
              aria-label={SETTINGS_SECTION.label}
              aria-current={getSectionForView(activeView) === SETTINGS_SECTION ? "page" : undefined}
            >
              <SlidersHorizontal className="w-[22px] h-[22px]" strokeWidth={1.9} />
            </button>

            {/* Consolidated Secondary Actions: User Profile Dropdown Menu */}
            {activeProfile && (
              <ProfileDropdown
                activeProfile={activeProfile}
                isOpen={isTopUserMenuOpen}
                onClose={() => setIsTopUserMenuOpen(false)}
                onToggle={() => setIsTopUserMenuOpen((prev) => !prev)}
                onSwitchProfile={handleSwitchProfile}
                onExportReports={() => openModal("exportReports")}
                onOpenSecurityInfo={() => toggleSecurityInfo(true)}
              />
            )}
          </div>
        </header>

        {apiError && (
          <div
            className="bg-danger-subtle border-b border-danger/20 px-4 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between text-danger text-xs animate-fade-in shrink-0"
            id="api-error-banner"
            role="alert"
            aria-live="assertive"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0 text-danger" strokeWidth={1.75} />
              <span className="font-bold truncate">{apiError}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => {
                  setApiError(null);
                  refreshState?.();
                }}
                className="px-2.5 py-1 bg-danger/10 hover:bg-danger/20 active:scale-[0.98] text-danger rounded-lg font-bold text-xs transition-all cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
                id="btn-retry-api"
              >
                Ponów
              </button>
              <button
                onClick={() => setApiError(null)}
                className="text-danger hover:text-danger/80 active:scale-[0.98] transition-all font-bold text-base shrink-0 leading-none cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring p-1 rounded-md"
                aria-label="Zamknij błąd"
                id="btn-dismiss-api-error"
              >
                &times;
              </button>
            </div>
          </div>
        )}

        {/* ACTIVE MODULE VIEW CANVAS */}
        <div className="relative flex-1 min-h-0">
        <div className="relative h-full overflow-y-auto px-4 pt-4 pb-24 md:px-6 lg:p-6 focus:outline-none" id="main-content" tabIndex={-1}>
          {!isProfileLocked && <SectionTabs />}
          {children}
        </div>

        {/* Tylko tam, gdzie głównym działaniem jest nowy wpis: pozostałe widoki mają własne przyciski. */}
        {activeProfile && !isProfileLocked && modalState.type === null && (activeView === "dashboard" || activeView === "transactions") && (
          <button
            onClick={onQuickAdd}
            className="lg:hidden absolute right-4 bottom-4 z-20 inline-flex items-center gap-2 h-14 pl-4 pr-5 rounded-2xl bg-brand text-text-inverse font-semibold text-base shadow-lg active:scale-[0.98] cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
            id="btn-quick-add-fab"
            aria-label="Dodaj wpis: nowa transakcja"
          >
            <Plus className="w-6 h-6" strokeWidth={2.2} aria-hidden="true" />
            <span>Dodaj</span>
          </button>
        )}
        </div>

        <footer
          className="hidden lg:flex h-8 px-6 border-t border-border items-center justify-between text-xs text-text-muted shrink-0 select-none"
          id="offline-worker-status-banner"
        >
          <span>Dane są tylko na tym urządzeniu</span>
          <button
            onClick={() => toggleSecurityInfo(true)}
            className="inline-flex items-center gap-1.5 hover:text-text-main transition-colors cursor-pointer rounded focus-visible:ring-2 focus-visible:ring-focus-ring"
            id="btn-security-details"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-brand" strokeWidth={1.75} aria-hidden="true" />
            <span>Szczegóły ochrony</span>
          </button>
        </footer>

        <BottomNav />
      </main>

      {/* Command Palette Modal */}
      {isCommandPaletteOpen && (
        <ErrorBoundary onReset={() => setIsCommandPaletteOpen(false)} title="Nie udało się załadować palety poleceń">
          <Suspense fallback={<ModalFallback label="Ładowanie palety poleceń..." />}>
            <CommandPaletteModal
              isOpen={true}
              onClose={() => setIsCommandPaletteOpen(false)}
              activeProfile={activeProfile}
              profiles={state?.profiles || []}
              activeView={activeView}
              setActiveView={setActiveView}
              onSelectProfile={(id) => handleSelectProfile(id)}
              onOpenTransactionModal={(tx) => openModal("transaction", tx)}
              onOpenPaymentModal={(prefill) => openModal("payment", prefill)}
              onOpenCalendarReminder={(prefill) => openModal("calendarReminder", prefill)}
              onOpenGoalModal={() => openModal("goal")}
              onOpenFinancialSkills={() => openModal("financialSkills")}
              onOpenSmartRulesManager={() => openModal("smartRulesManager")}
              onOpenExportReports={(tab) => openModal("exportReports", { initialTab: tab })}
              onOpenSettings={(tab) => {
                setSettingsTab(tab);
                setActiveView("settings");
              }}
              theme={theme === "dark" ? "dark" : "light"}
              onToggleTheme={() => handleThemeChange(theme === "dark" ? "light" : "dark")}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Floating non-blocking update notification widget */}
      <UpdateToast />
    </div>
  );
}
