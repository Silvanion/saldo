/**
 * @vitest-environment jsdom
 */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ForecastWidget } from "./ForecastWidget";
import type { RunwayCalculation, calculateEndOfMonthForecast } from "../../services/budgetCalculations";

const forecast = {
  forecastDate: "31.08.2026",
  forecastedBalance: 4500,
  unpaidPaymentsSum: 500,
  futureRecurringExpensesSum: 1500,
  futureRecurringIncomesSum: 0,
  isNegative: false
} as ReturnType<typeof calculateEndOfMonthForecast>;

const runway: RunwayCalculation = { runwayMonths: 6.5, liquidAssets: 26000, avgMonthlyExpenses: 4000, status: "healthy" };

describe("ForecastWidget", () => {
  afterEach(cleanup);

  it("pokazuje prognozę i poduszkę, a przyciski prowadzą do Analiz", () => {
    const onChangeView = vi.fn();
    render(<ForecastWidget currency="PLN" endOfMonthForecast={forecast} runway={runway} onChangeView={onChangeView} />);
    expect(screen.getByText("6,5 mies.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Szczegóły płynności" }));
    expect(onChangeView).toHaveBeenCalledWith("analysis");
  });

  it("ostrzega o debecie przy ujemnej prognozie", () => {
    render(<ForecastWidget currency="PLN" endOfMonthForecast={{ ...forecast, forecastedBalance: -800, isNegative: true }} onChangeView={vi.fn()} />);
    expect(screen.getByText(/Zbliżasz się do debetu!/)).toBeTruthy();
  });
});
