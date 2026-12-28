import React, { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeft, ArrowRight, ChevronRight, FileUp, Landmark, Repeat2, type LucideIcon } from "lucide-react";
import { NAV_SECTIONS, type NavSection } from "../../app/navigation";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import { useScrollLock } from "../../hooks/useScrollLock";
import type { AppView } from "../../uiTypes";
import type { SettingsTab } from "../settings/settingsTabs";
import { backdropMotion, dialogMotion } from "../ui/dialogMotion";
import { AnalysisScene, PlanScene, StartScene, TransactionsScene, WealthScene } from "./TourScenes";

interface TourModalProps {
  currency: string;
  onClose: () => void;
  onNavigate: (view: AppView, settingsTab?: SettingsTab) => void;
}

const STEPS: { section: NavSection["id"]; title: string; text: string; Scene: React.ComponentType<{ currency: string }> }[] = [
  {
    section: "start",
    title: "Ile możesz wydać do wypłaty",
    text: "Start odejmuje od stanu kont znane rachunki, raty i cele. Zostaje kwota, którą możesz wydać.",
    Scene: StartScene
  },
  {
    section: "transactions",
    title: "Wyciąg zamiast przepisywania",
    text: "Wczytaj plik z banku, a Saldo podpowie kategorie i oznaczy duplikaty. Pojedyncze wpisy dodasz też ręcznie.",
    Scene: TransactionsScene
  },
  {
    section: "plan",
    title: "Budżet, rachunki i cele",
    text: "W Planie ustawisz limity kategorii, dopilnujesz terminów płatności i zobaczysz, ile brakuje do celu.",
    Scene: PlanScene
  },
  {
    section: "wealth",
    title: "Co masz, a co spłacasz",
    text: "Majątek zestawia konta, inwestycje i rzeczy z długami. Przy kredycie sprawdzisz plan spłaty i nadpłaty.",
    Scene: WealthScene
  },
  {
    section: "analysis",
    title: "Skąd te wydatki i co dalej",
    text: "Analizy pokazują bieżący miesiąc, trendy z roku oraz prognozę salda na 30, 60 i 90 dni.",
    Scene: AnalysisScene
  }
];

const FIRST_STEPS: { icon: LucideIcon; label: string; hint: string; view: AppView; settingsTab?: SettingsTab }[] = [
  { icon: Landmark, label: "Wpisz stan kont", hint: "Od niego liczy się kwota do wydania", view: "settings", settingsTab: "accounts" },
  { icon: Repeat2, label: "Dodaj wypłatę", hint: "Jako wpis cykliczny, wtedy Saldo zna jej dzień", view: "settings", settingsTab: "automation" },
  { icon: FileUp, label: "Zaimportuj wyciąg", hint: "MT940, CAMT.053, OFX, CSV lub PDF", view: "transactions" }
];

/** Samouczek po utworzeniu pierwszego profilu. Można go otworzyć ponownie z Pomocy. */
export function TourModal({ currency, onClose, onNavigate }: TourModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const [index, setIndex] = useState(0);
  useScrollLock(true);
  useFocusTrap(panelRef, true, onClose);

  // Po useFocusTrap, żeby zapamiętał element, do którego fokus ma wrócić po zamknięciu.
  useEffect(() => {
    nextRef.current?.focus();
    const handleArrows = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setIndex((i) => Math.min(STEPS.length, i + 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
    };
    document.addEventListener("keydown", handleArrows);
    return () => document.removeEventListener("keydown", handleArrows);
  }, []);

  const step = STEPS[index];
  const isLast = index === STEPS.length;

  return (
    <motion.div {...backdropMotion} className="dialog-backdrop z-[100]">
      <motion.div
        {...dialogMotion}
        ref={panelRef}
        id="tour-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        className="dialog-panel flex max-w-xl flex-col border border-border/70 bg-bg-base text-text-main"
      >
        <div className="flex min-h-14 items-center justify-between gap-3 px-5 pt-2">
          <p className="text-sm text-text-muted">Krok {index + 1} z {STEPS.length + 1}</p>
          {!isLast && (
            <button type="button" onClick={onClose} id="btn-tour-skip" className="min-h-11 cursor-pointer rounded-lg px-3 text-sm font-semibold text-brand hover:bg-brand-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
              Pomiń
            </button>
          )}
        </div>

        <div className="px-5">
          {step ? (
            <div aria-hidden="true" className="flex h-[21rem] flex-col-reverse overflow-hidden rounded-2xl border border-border/70 bg-surface-2 sm:h-80 sm:flex-row">
              <div className="shrink-0 bg-sidebar p-2 text-sidebar-text sm:w-36">
                <div className="relative grid grid-cols-5 sm:grid-cols-1" style={{ "--step": index } as React.CSSProperties}>
                  <span className="absolute h-10 w-1/5 translate-x-[calc(var(--step)*100%)] rounded-lg bg-white/15 transition-transform duration-300 ease-out sm:w-full sm:translate-x-0 sm:translate-y-[calc(var(--step)*100%)]" />
                  {NAV_SECTIONS.map(({ id, label, icon: Icon }) => (
                    <span key={id} className={`relative flex h-10 items-center justify-center gap-2.5 px-2 text-sm sm:justify-start ${id === step.section ? "font-semibold text-white" : ""}`}>
                      <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
                      <span className="hidden sm:inline">{label}</span>
                    </span>
                  ))}
                </div>
              </div>
              <div className="min-h-0 flex-1 px-4 py-3">
                <step.Scene key={step.section} currency={currency} />
              </div>
            </div>
          ) : (
            <ul className="flex h-[21rem] flex-col justify-center gap-3 sm:h-80">
              {FIRST_STEPS.map(({ icon: Icon, label, hint, view, settingsTab }, i) => (
                <li key={label} className="tour-rise" style={{ animationDelay: `${i * 0.1}s` }}>
                  <button
                    type="button"
                    onClick={() => { onClose(); onNavigate(view, settingsTab); }}
                    className="flex min-h-16 w-full cursor-pointer items-center gap-3.5 rounded-xl border border-border/70 bg-surface px-4 py-3 text-left hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                  >
                    <Icon className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
                    <span className="flex-1">
                      <span className="block text-base font-medium">{label}</span>
                      <span className="block text-sm text-text-muted">{hint}</span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-text-muted" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1.5 min-h-4 text-right text-xs text-text-muted">{step && "Przykładowe kwoty"}</p>
        </div>

        <div aria-live="polite" className="min-h-32 px-5 pt-1 sm:min-h-24">
          <h2 id="tour-title" className="text-xl font-semibold">{step ? step.title : "Od czego zacząć"}</h2>
          <p className="mt-1 text-base leading-relaxed text-text-muted">
            {step ? step.text : "Wybierz pierwszy krok albo wróć do tego później. Samouczek otworzysz ponownie z Pomocy."}
          </p>
        </div>

        <div className="flex items-center justify-between gap-3 px-5 pb-5 pt-3">
          <button
            type="button"
            onClick={() => setIndex(index - 1)}
            disabled={index === 0}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring disabled:invisible"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Wstecz
          </button>
          <button
            type="button"
            ref={nextRef}
            onClick={() => (isLast ? onClose() : setIndex(index + 1))}
            id="btn-tour-next"
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-text-inverse hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2"
          >
            {isLast ? "Gotowe" : "Dalej"} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
