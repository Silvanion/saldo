import React, { useState } from "react";
import { PanelLeftClose, PanelLeftOpen, WalletCards } from "lucide-react";
import { TabMarker } from "../components/ui/TabMarker";
import { useApp } from "./providers/AppContext";
import { getUnpaidAndUrgentPayments } from "../services/budgetCalculations";
import { NAV_SECTIONS, SETTINGS_SECTION, getSectionForView, type NavSection } from "./navigation";

const COLLAPSED_STORAGE_KEY = "saldo.sidebarCollapsed";

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

const labelClass = (collapsed: boolean) =>
  `overflow-hidden whitespace-nowrap transition-[opacity,max-width] duration-200 motion-reduce:transition-none ${
    collapsed ? "max-w-0 opacity-0" : "max-w-[200px] opacity-100"
  }`;

/** Wspólny stan obu menu: bieżący dział i liczba rachunków wymagających uwagi. */
function useNavigation() {
  const { activeView, setActiveView, activeProfile } = useApp();
  const urgentCount = activeProfile ? getUnpaidAndUrgentPayments(activeProfile.payments).urgentPaymentsCount : 0;
  return {
    activeSection: getSectionForView(activeView).id,
    openSection: (section: NavSection) => setActiveView(section.views[0].view),
    badgeFor: (section: NavSection) => (section.id === "plan" ? urgentCount : 0)
  };
}

const urgentLabel = (count: number) => `, pilne rachunki: ${count}`;

/** Menu boczne na szerokim ekranie. Na telefonie zastępuje je BottomNav. */
export function Sidebar({ isElectron }: { isElectron: boolean }) {
  const { activeSection, openSection, badgeFor } = useNavigation();
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSED_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // brak localStorage — stan zwinięcia po prostu nie przetrwa restartu
    }
  };

  const renderSection = (section: NavSection) => {
    const Icon = section.icon;
    const isActive = activeSection === section.id;
    const badge = badgeFor(section);
    return (
      <button
        key={section.id}
        id={`nav-${section.id}`}
        title={collapsed ? section.label : undefined}
        aria-label={`${section.label}${badge > 0 ? urgentLabel(badge) : ""}`}
        aria-current={isActive ? "page" : undefined}
        onClick={() => openSection(section)}
        className={`relative flex items-center w-full min-h-[46px] rounded-xl text-base font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hero-accent ${
          collapsed ? "justify-center" : "justify-between px-3.5"
        } ${isActive ? "bg-white/15 text-white" : "text-sidebar-text hover:bg-white/10"}`}
      >
        <span className={`flex items-center ${collapsed ? "" : "gap-3"}`}>
          <Icon className="w-5 h-5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          <span className={labelClass(collapsed)}>{section.label}</span>
        </span>
        {badge > 0 && (
          <span
            className={`bg-[#f0a35e] text-[#2b1500] text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ${
              collapsed ? "absolute top-0.5 right-0.5 px-1.5" : ""
            }`}
          >
            {badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside
      className={`hidden lg:flex flex-col shrink-0 bg-sidebar text-sidebar-text py-6 transition-[width,padding] duration-200 motion-reduce:transition-none ${
        collapsed ? "w-[76px] px-3" : "w-60 px-3.5"
      } ${isElectron ? "pt-12" : ""}`}
      id="sidebar-panel"
      data-collapsed={collapsed}
    >
      <div
        className={`flex items-center mb-6 ${collapsed ? "flex-col gap-3" : "justify-between pl-3.5"} ${
          isElectron ? "[-webkit-app-region:drag]" : ""
        }`}
      >
        <div className={`flex items-center text-2xl font-bold text-white tracking-tight ${collapsed ? "" : "gap-2.5"}`}>
          <span className="flex items-center justify-center bg-hero-accent text-[#113a2f] rounded-lg w-8 h-8 shrink-0">
            <WalletCards className="w-5 h-5" aria-hidden="true" />
          </span>
          <span className={labelClass(collapsed)}>saldo</span>
        </div>
        <button
          className="flex p-2 rounded-lg text-sidebar-text hover:bg-white/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hero-accent [-webkit-app-region:no-drag]"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Rozwiń menu boczne" : "Zwiń menu boczne"}
          aria-expanded={!collapsed}
          id="sidebar-collapse-toggle"
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      <nav className="flex-1 flex flex-col overflow-y-auto overflow-x-hidden p-0.5" aria-label="Główna nawigacja">
        <div className="space-y-1">{NAV_SECTIONS.map(renderSection)}</div>
        <div className="mt-auto pt-4">{renderSection(SETTINGS_SECTION)}</div>
      </nav>
    </aside>
  );
}

/** Dolne menu na telefonie i wąskim oknie. */
export function BottomNav() {
  const { activeSection, openSection, badgeFor } = useNavigation();
  return (
    <nav className="lg:hidden flex shrink-0 bg-surface border-t border-border px-1 z-20" id="bottom-nav" aria-label="Główna nawigacja">
      {NAV_SECTIONS.map((section) => {
        const Icon = section.icon;
        const isActive = activeSection === section.id;
        const badge = badgeFor(section);
        return (
          <button
            key={section.id}
            id={`bottom-nav-${section.id}`}
            aria-label={`${section.label}${badge > 0 ? urgentLabel(badge) : ""}`}
            aria-current={isActive ? "page" : undefined}
            onClick={() => openSection(section)}
            className={`relative flex-1 min-w-0 min-h-[60px] flex flex-col items-center justify-center gap-1 text-xs cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
              isActive ? "text-brand font-bold" : "text-text-muted font-medium"
            }`}
          >
            <span className="relative">
              <Icon className="w-[22px] h-[22px]" strokeWidth={1.9} aria-hidden="true" />
              {badge > 0 && (
                <span className="absolute -top-1.5 -right-3 bg-[#f0a35e] text-[#2b1500] text-[11px] leading-none font-bold px-1.5 py-0.5 rounded-full">
                  {badge}
                </span>
              )}
            </span>
            <span>{section.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** Zakładki działu, który ma więcej niż jeden widok (np. Plan: Budżet, Płatności, Cele). */
export function SectionTabs() {
  const { activeView, setActiveView, openModal } = useApp();
  const section = getSectionForView(activeView);
  if (section.views.length < 2) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
      <nav className="flex max-w-full overflow-x-auto bg-surface-offset/60 rounded-xl p-1 gap-0.5" aria-label={`Widoki działu ${section.label}`}>
        {section.views.map(({ view, label }) => {
          const isActive = activeView === view;
          return (
            <button
              key={view}
              id={`tab-${view}`}
              aria-current={isActive ? "page" : undefined}
              onClick={() => setActiveView(view)}
              className={`relative isolate min-h-[44px] px-4 rounded-lg text-[15px] whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
                isActive ? "text-text-main font-semibold" : "text-text-muted font-medium hover:text-text-main"
              }`}
            >
              {isActive && <TabMarker group={section.id} pill />}
              {label}
            </button>
          );
        })}
      </nav>
      {section.id === "settings" && (
        <div className={`gap-1 ${activeView === "help" ? "flex" : "hidden lg:flex"}`}>
          <button id="btn-changelog" onClick={() => openModal("changelog")} className={textButtonClass}>Co nowego</button>
          <button id="btn-bug-report" onClick={() => openModal("bugReport")} className={textButtonClass}>Zgłoś błąd</button>
        </div>
      )}
    </div>
  );
}

const textButtonClass =
  "min-h-[44px] px-3 rounded-lg text-sm font-semibold text-brand hover:bg-brand-subtle cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";
