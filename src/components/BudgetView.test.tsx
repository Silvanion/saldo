/**
 * @vitest-environment jsdom
 */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { BudgetView } from "./BudgetView";
import { BudgetModal } from "./Modals";
import { Profile, Transaction } from "../types";

describe("BudgetView (Header metrics, CTA, Alert banners & Category cards)", () => {
  afterEach(() => {
    cleanup();
  });

  const selectedDate = new Date("2026-08-15T12:00:00.000Z");

  const mockProfile: Profile = {
    id: "prof-1",
    name: "Osobisty",
    currency: "PLN",
    kind: "personal",
    budgets: {
      "Żywność": 1000,
      "Dom i rachunki": 500,
      "Transport": 200,
    },
    accounts: [{ id: "acc-1", name: "Konto Główne", bankName: "mBank", hasCreditLimit: false, creditLimit: 0 }],
    transactions: [],
    payments: [],
    goals: [],
    investments: [],
    recurringRules: [],
  };

  it("renders header metrics and CTA button", () => {
    const onOpenBudgetModal = vi.fn();
    render(
      <BudgetView
        profile={mockProfile}
        selectedDate={selectedDate}
        onPrevMonth={vi.fn()}
        onNextMonth={vi.fn()}
        onOpenBudgetModal={onOpenBudgetModal}
      />
    );

    expect(screen.getByText("Zostało w limitach")).toBeTruthy();
    expect(document.getElementById("budget-total")!.textContent).toMatch(/1\s?700,00/);

    const cta = screen.getByRole("button", { name: /Zmień limity/i });
    expect(cta).toBeTruthy();
    fireEvent.click(cta);
    expect(onOpenBudgetModal).toHaveBeenCalled();
  });

  it("renders alert banner when budget is exceeded or close to limit", () => {
    const txOver: Transaction = {
      id: "tx-over",
      name: "Supermarket Zakupy",
      amount: 1100, // Limit is 1000 for Żywność -> Exceeded!
      type: "expense",
      category: "Żywność",
      account: "Konto Główne",
      isoDate: "2026-08-10",
      currency: "PLN",
    };
    const txClose: Transaction = {
      id: "tx-close",
      name: "Paliwo",
      amount: 180, // Limit is 200 for Transport -> 90% Close to limit!
      type: "expense",
      category: "Transport",
      account: "Konto Główne",
      isoDate: "2026-08-11",
      currency: "PLN",
    };

    const profileWithExpenses: Profile = {
      ...mockProfile,
      transactions: [txOver, txClose],
    };

    render(
      <BudgetView
        profile={profileWithExpenses}
        selectedDate={selectedDate}
        onPrevMonth={vi.fn()}
        onNextMonth={vi.fn()}
        onOpenBudgetModal={vi.fn()}
      />
    );

    const over = screen.getByText(/ponad limit$/);
    expect(over.textContent).toMatch(/^100,00/);
    expect(over.className).toContain("text-danger");
    const close = screen.getByText(/^Zostało 20,00/);
    expect(close.className).toContain("text-warning");
  });

  it("renders recent expenses inside category cards and empty state for unused categories", () => {
    const tx: Transaction = {
      id: "tx-rach",
      name: "Prąd Enea",
      amount: 250,
      type: "expense",
      category: "Dom i rachunki",
      account: "Konto Główne",
      isoDate: "2026-08-05",
      currency: "PLN",
    };

    const profileWithExpense: Profile = {
      ...mockProfile,
      transactions: [tx],
    };

    render(
      <BudgetView
        profile={profileWithExpense}
        selectedDate={selectedDate}
        onPrevMonth={vi.fn()}
        onNextMonth={vi.fn()}
        onOpenBudgetModal={vi.fn()}
      />
    );

    // Recent expense item and count
    expect(screen.getByText("Prąd Enea")).toBeTruthy();

    // Empty state for categories with no expenses
    expect(screen.getAllByText("Brak wydatków w tym miesiącu").length).toBeGreaterThan(0);
    expect(document.getElementById("budget-unused")!.textContent).toContain("Zdrowie");
  });

  it("shows the month and lets the user change it", () => {
    const onPrevMonth = vi.fn();
    render(<BudgetView profile={mockProfile} selectedDate={selectedDate} onPrevMonth={onPrevMonth} onNextMonth={vi.fn()} onOpenBudgetModal={vi.fn()} />);
    expect(screen.getByRole("heading", { name: /^sierpień 2026$/i })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Poprzedni miesiąc" }));
    expect(onPrevMonth).toHaveBeenCalled();
  });

  it("does not warn about a limit filled by a planned instalment", () => {
    const instalment: Transaction = {
      id: "rata", name: "Rata", amount: 490, type: "expense", category: "Dom i rachunki",
      account: "Konto Główne", isoDate: "2026-08-05", currency: "PLN", debtId: "d1"
    };
    render(<BudgetView profile={{ ...mockProfile, transactions: [instalment] }} selectedDate={selectedDate} onPrevMonth={vi.fn()} onNextMonth={vi.fn()} onOpenBudgetModal={vi.fn()} />);
    expect(screen.getByText(/^Zostało 10,00/).className).not.toContain("text-warning");
    expect(screen.getByText(/W tym zaplanowane raty/)).toBeTruthy();
  });
});

describe("BudgetModal (UI unification, inputs, close & submission)", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders when open and handles form changes and submission", () => {
    const onClose = vi.fn();
    const onSave = vi.fn();
    const currentBudgets = { "Żywność": 1000 };

    render(
      <BudgetModal
        isOpen={true}
        onClose={onClose}
        currentBudgets={currentBudgets}
        onSave={onSave}
      />
    );

    expect(screen.getByText("Limity miesięczne")).toBeTruthy();

    // Check close button has min 44px touch target
    const closeBtn = screen.getByLabelText("Zamknij");
    expect(closeBtn.className).toContain("min-h-[44px]");
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Check submit button has min 44px touch target
    const submitBtn = screen.getByRole("button", { name: /Zapisz limity/i });
    expect(submitBtn.className).toContain("min-h-[44px]");
    fireEvent.click(submitBtn);
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ "Żywność": 1000 }));
  });

  it("fills only empty limits with rounded averages", () => {
    const onSave = vi.fn();
    render(
      <BudgetModal
        isOpen
        onClose={vi.fn()}
        currentBudgets={{ "Żywność": 1000 }}
        averages={{ months: 3, byCategory: { "Żywność": 1234, Transport: 203.2 } }}
        onSave={onSave}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Wypełnij puste średnimi" }));
    fireEvent.click(screen.getByRole("button", { name: /Zapisz limity/i }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ "Żywność": 1000, Transport: 210, Zdrowie: 0 }));
  });
});
