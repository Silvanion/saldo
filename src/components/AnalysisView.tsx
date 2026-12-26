import { TabMarker } from "./ui/TabMarker";
import React, { useState } from "react";
import { Briefcase, Compass, FileText, Images, type LucideIcon } from "lucide-react";
import type { Profile, RecurringRule } from "../types";
import type { AppView } from "../uiTypes";
import type { MonthNavigation } from "./ui/MonthNav";
import { CashflowForecastSection } from "./analysis/CashflowForecastSection";
import { CushionSection } from "./analysis/CushionSection";
import { FinancialHealthSection } from "./analysis/FinancialHealthSection";
import { MonthSection } from "./analysis/MonthSection";
import { TrendsSection } from "./analysis/TrendsSection";

interface AnalysisViewProps extends MonthNavigation {
  profile: Profile;
  selectedDate: Date;
  recurringRules?: RecurringRule[];
  onChangeView: (view: AppView) => void;
  onOpenExportReports: () => void;
  onOpenFinancialSkills: () => void;
  onOpenFinancialStory: (year: number, monthIdx: number) => void;
  onOpenB2bTax: () => void;
}

const TABS = [
  { id: "month", label: "Ten miesiąc" },
  { id: "trends", label: "Trendy" },
  { id: "forecast", label: "Prognoza" }
] as const;

export function AnalysisView({
  profile,
  selectedDate,
  recurringRules = [],
  onPrevMonth,
  onNextMonth,
  onChangeView,
  onOpenExportReports,
  onOpenFinancialSkills,
  onOpenFinancialStory,
  onOpenB2bTax
}: AnalysisViewProps) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("month");

  const tools: { id: string; label: string; description: string; icon: LucideIcon; onClick: () => void }[] = [
    { id: "btn-download-pdf-report", label: "Raport PDF", description: "Miesiąc lub rok do wydruku", icon: FileText, onClick: onOpenExportReports },
    {
      id: "btn-open-financial-story",
      label: "Podsumowanie w obrazkach",
      description: "Sześć kart z wybranego miesiąca",
      icon: Images,
      onClick: () => onOpenFinancialStory(selectedDate.getFullYear(), selectedDate.getMonth())
    },
    { id: "btn-open-financial-skills", label: "Plany działania", description: "Poduszka, długi, subskrypcje", icon: Compass, onClick: onOpenFinancialSkills },
    { id: "btn-open-b2b-tax", label: "Podatki B2B", description: "Ryczałt, liniowy, skala i ZUS", icon: Briefcase, onClick: onOpenB2bTax }
  ];

  return (
    <div className="space-y-4" id="analysis-view-container">
      <div className="flex gap-1 overflow-x-auto border-b border-border" role="tablist" aria-label="Analizy">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls="analysis-panel"
            onClick={() => setTab(id)}
            id={`analysis-tab-${id}`}
            className={`relative min-h-12 cursor-pointer whitespace-nowrap px-3 text-base font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring ${
              tab === id ? "text-brand" : "text-text-muted hover:text-text-main"
            }`}
          >
            {label}
            {tab === id && <TabMarker group="analysis" />}
          </button>
        ))}
      </div>

      <div key={tab} className="animate-fade-in space-y-4" role="tabpanel" id="analysis-panel" aria-labelledby={`analysis-tab-${tab}`}>
        {tab === "month" && (
          <MonthSection
            profile={profile}
            selectedDate={selectedDate}
            onPrevMonth={onPrevMonth}
            onNextMonth={onNextMonth}
            onChangeView={onChangeView}
          />
        )}
        {tab === "trends" && <TrendsSection profile={profile} />}
        {tab === "forecast" && (
          <>
            <CashflowForecastSection profile={profile} recurringRules={recurringRules} />
            <CushionSection profile={profile} />
            <FinancialHealthSection profile={profile} recurringRules={recurringRules} />
          </>
        )}
      </div>

      <section aria-labelledby="analysis-tools-title" className="pt-2">
        <h3 id="analysis-tools-title" className="mb-2 text-base font-semibold text-text-main">Raporty i narzędzia</h3>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {tools.map(({ id, label, description, icon: Icon, onClick }) => (
            <button
              key={id}
              id={id}
              type="button"
              onClick={onClick}
              className="flex min-h-[56px] cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-left hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
            >
              <Icon className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-base font-medium text-text-main">{label}</span>
                <span className="block text-sm text-text-muted">{description}</span>
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
