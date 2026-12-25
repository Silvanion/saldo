import type { LucideIcon } from "lucide-react";
import { ArrowLeftRight, CalendarCheck, ChartPie, House, Landmark, SlidersHorizontal } from "lucide-react";
import type { AppView } from "../uiTypes";

export interface NavSection {
  id: "start" | "transactions" | "plan" | "wealth" | "analysis" | "settings";
  label: string;
  icon: LucideIcon;
  /** Pierwszy widok otwiera się po wybraniu działu; przy kilku nad treścią są zakładki. */
  views: { view: AppView; label: string }[];
}

/** Pięć działów menu, wspólnych dla paska bocznego i dolnego menu telefonu. */
export const NAV_SECTIONS: NavSection[] = [
  { id: "start", label: "Start", icon: House, views: [{ view: "dashboard", label: "Start" }] },
  { id: "transactions", label: "Transakcje", icon: ArrowLeftRight, views: [{ view: "transactions", label: "Transakcje" }] },
  {
    id: "plan",
    label: "Plan",
    icon: CalendarCheck,
    views: [
      { view: "budget", label: "Budżet" },
      { view: "payments", label: "Płatności" },
      { view: "goals", label: "Cele" }
    ]
  },
  {
    id: "wealth",
    label: "Majątek",
    icon: Landmark,
    views: [
      { view: "netWorth", label: "Majątek netto" },
      { view: "debts", label: "Kredyty" }
    ]
  },
  { id: "analysis", label: "Analizy", icon: ChartPie, views: [{ view: "analysis", label: "Analizy" }] }
];

export const SETTINGS_SECTION: NavSection = {
  id: "settings",
  label: "Dane i ustawienia",
  icon: SlidersHorizontal,
  views: [
    { view: "settings", label: "Ustawienia" },
    { view: "help", label: "Pomoc" }
  ]
};

export function getSectionForView(view: AppView): NavSection {
  return [...NAV_SECTIONS, SETTINGS_SECTION].find((s) => s.views.some((v) => v.view === view)) ?? NAV_SECTIONS[0];
}
