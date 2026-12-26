import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getMonthName } from "../../utils";

export const monthNavButtonClass =
  "w-12 h-12 flex items-center justify-center rounded-xl text-text-muted hover:text-text-main hover:bg-surface-offset/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";

export interface MonthNavigation {
  onPrevMonth: () => void;
  onNextMonth: () => void;
}

interface MonthNavProps extends MonthNavigation {
  selectedDate: Date;
  /** Przedrostek identyfikatorów, np. „dash”. */
  idPrefix: string;
  /** Dodatkowe przyciski po prawej. */
  children?: React.ReactNode;
}

/** Nazwa miesiąca z przełącznikiem, wspólna dla widoków miesięcznych. */
export function MonthNav({ selectedDate, onPrevMonth, onNextMonth, idPrefix, children }: MonthNavProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-xl font-semibold text-text-main" id={`${idPrefix}-month-title`} aria-live="polite">
        {getMonthName(selectedDate.getMonth())} {selectedDate.getFullYear()}
      </h2>
      <div className="flex items-center gap-1">
        <button type="button" onClick={onPrevMonth} className={monthNavButtonClass} id={`${idPrefix}-prev-month`} aria-label="Poprzedni miesiąc">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button type="button" onClick={onNextMonth} className={monthNavButtonClass} id={`${idPrefix}-next-month`} aria-label="Następny miesiąc">
          <ChevronRight className="w-5 h-5" />
        </button>
        {children}
      </div>
    </div>
  );
}
