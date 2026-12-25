/**
 * @vitest-environment jsdom
 */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AnalysisView } from "./AnalysisView";
import type { Profile, Transaction } from "../types";

const tx = (id: string, isoDate: string, amount: number, category: string, type: Transaction["type"] = "expense"): Transaction => ({
  id, name: id, amount, type, category, isoDate, currency: "PLN", account: "Konto"
});

const baseProfile: Profile = {
  id: "test-profile",
  name: "Główne",
  currency: "PLN",
  kind: "personal",
  accounts: [],
  transactions: [
    tx("Czynsz lipiec", "2026-07-08", 2400, "Dom i rachunki"),
    tx("Pensja", "2026-08-05", 8000, "Wynagrodzenie", "income"),
    tx("Czynsz", "2026-08-08", 2500, "Dom i rachunki"),
    tx("Restauracja", "2026-08-12", 900, "Rozrywka")
  ],
  payments: [],
  goals: [],
  budgets: { "Dom i rachunki": 3000, Rozrywka: 800 },
  investments: []
};

function renderView(profile: Profile = baseProfile) {
  const handlers = {
    onPrevMonth: vi.fn(),
    onNextMonth: vi.fn(),
    onChangeView: vi.fn(),
    onOpenExportReports: vi.fn(),
    onOpenFinancialSkills: vi.fn(),
    onOpenFinancialStory: vi.fn(),
    onOpenB2bTax: vi.fn()
  };
  render(<AnalysisView profile={profile} selectedDate={new Date("2026-08-19T12:00:00")} {...handlers} />);
  return handlers;
}

const openTab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
const text = (selector: string) => document.querySelector(selector)?.textContent?.replace(/\s/g, " ") || "";

describe("AnalysisView", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-08-19T12:00:00"));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("pokazuje bilans miesiąca, neutralne porównanie i przekroczone limity", () => {
    const { onChangeView, onPrevMonth } = renderView();
    expect(text("#analysis-month-title")).toBe("Sierpień 2026");
    expect(text("#analysis-balance")).toBe("4600,00 zł");
    expect(text("#analysis-comparison")).toContain("Wydatki wzrosły o 1000,00 zł");
    expect(text("#analysis-comparison")).toContain("do 19. dnia miesiąca");
    expect(text("#analysis-over-limit")).toContain("Rozrywka");
    expect(text("#analysis-over-limit")).not.toContain("Dom i rachunki");

    fireEvent.click(screen.getByRole("button", { name: "Zobacz w Budżecie" }));
    expect(onChangeView).toHaveBeenCalledWith("budget");
    fireEvent.click(screen.getByRole("button", { name: "Poprzedni miesiąc" }));
    expect(onPrevMonth).toHaveBeenCalled();
  });

  it("kategoria pokazuje udział, zmianę i swoje wpisy", () => {
    renderView();
    const row = document.querySelector<HTMLElement>('[data-category="Dom i rachunki"]')!;
    expect(row.textContent).toContain("74% wydatków");
    expect(row.textContent).toContain("+100,00");
    expect(within(row).getByText(/^Czynsz/)).toBeTruthy();
    expect(within(row).queryByText(/Czynsz lipiec/)).toBeNull();
  });

  it("dzieli przychody 50/30/20 i mówi wprost, gdy przychodów brak", () => {
    renderView();
    const card = document.querySelector<HTMLElement>("#breakdown-50-30-20-card")!;
    expect(within(card).getAllByRole("progressbar")).toHaveLength(3);
    cleanup();
    renderView({ ...baseProfile, transactions: baseProfile.transactions.filter((t) => t.type !== "income") });
    expect(screen.getByText(/Podział liczy się od przychodów/)).toBeTruthy();
    expect(screen.getByText("brak przychodów")).toBeTruthy();
  });

  it("pusty miesiąc prowadzi do Transakcji", () => {
    const { onChangeView } = renderView({ ...baseProfile, transactions: [] });
    fireEvent.click(screen.getByRole("button", { name: "Przejdź do Transakcji" }));
    expect(onChangeView).toHaveBeenCalledWith("transactions");
    openTab("Trendy");
    expect(screen.getByText(/Trendy pojawią się/)).toBeTruthy();
    openTab("Prognoza");
    expect(screen.getByText(/Ocena pojawi się po dodaniu transakcji/)).toBeTruthy();
    expect(screen.getByText(/Policzymy ją po dodaniu wydatków/)).toBeTruthy();
  });

  it("trendy: wybór kategorii i warunek porównania", () => {
    renderView();
    openTab("Trendy");
    expect(screen.getByText(/Na razie: 1 miesiąc\./)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Kategoria na wykresie"), { target: { value: "Dom i rachunki" } });
    expect(screen.getByRole("heading", { name: "Wydatki: Dom i rachunki" })).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "Przychody" })).toBeNull();
  });

  it("prognoza: okres, źródło codziennych wydatków, poduszka i kondycja", () => {
    renderView();
    openTab("Prognoza");
    expect(text("#forecast-basis")).toContain("około 3800,00 zł miesięcznie, według limitów budżetu");
    const days60 = screen.getByRole("button", { name: "60 dni" });
    fireEvent.click(days60);
    expect(days60.getAttribute("aria-pressed")).toBe("true");
    expect(text("#cushion-card")).toContain("14 400,00 zł");
    fireEvent.click(screen.getByRole("button", { name: "3 mies." }));
    expect(text("#cushion-card")).toContain("7200,00 zł");
    expect(text("#financial-health-score")).toMatch(/^\d+$/);
  });

  it("narzędzia otwierają raport, podsumowanie, plany i podatki", () => {
    const handlers = renderView();
    for (const name of [/Raport PDF/, /Podsumowanie w obrazkach/, /Plany działania/, /Podatki B2B/]) {
      fireEvent.click(screen.getByRole("button", { name }));
    }
    expect(handlers.onOpenExportReports).toHaveBeenCalled();
    expect(handlers.onOpenFinancialStory).toHaveBeenCalledWith(2026, 7);
    expect(handlers.onOpenFinancialSkills).toHaveBeenCalled();
    expect(handlers.onOpenB2bTax).toHaveBeenCalled();
  });
});
