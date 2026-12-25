/**
 * @vitest-environment jsdom
 */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { StatsWidget } from "./StatsWidget";
import { MoMTrend } from "../../services/budgetCalculations";

describe("StatsWidget (KPI cards, typography & actions)", () => {
  afterEach(() => {
    cleanup();
  });

  const mockMomTrends: MoMTrend = {
    currentMonthIncome: 9000,
    previousMonthIncome: 8000,
    incomeDiffAmount: 1000,
    incomeDiffPercent: 12.5,
    currentMonthExpenses: 3300,
    previousMonthExpenses: 3500,
    expensesDiffAmount: -200,
    expensesDiffPercent: -5.7,
  };

  it("renders KPI cards, totals, and MoM trend pills", () => {
    render(
      <StatsWidget
        currency="PLN"
        totalIncome={9000}
        totalExpense={3300}
        balance={5700}
        emergencyLimit={2000}
        investmentCushion={1000}
        momTrends={mockMomTrends}
        onChangeView={vi.fn()}
      />
    );

    expect(screen.getByText("Przychody")).toBeTruthy();
    expect(screen.getByText("Wydatki")).toBeTruthy();
    expect(screen.getByText("Pozostaje (Bilans)")).toBeTruthy();

    expect(screen.getByText("+12.5%")).toBeTruthy();
    expect(screen.getByText("-5.7%")).toBeTruthy();
    expect(screen.getByText(/Limit awaryjny:/)).toBeTruthy();
  });
});
