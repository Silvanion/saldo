/**
 * @vitest-environment jsdom
 */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { NetWorthView } from "./NetWorthView";
import { Profile } from "../../types";

// Mock Recharts to avoid jsdom SVG sizing issues
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: any) => <div data-testid="responsive-container">{children}</div>,
  AreaChart: ({ children }: any) => <svg data-testid="area-chart">{children}</svg>,
  Area: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  ReferenceLine: () => null,
  Tooltip: () => null,
}));

describe("NetWorthView", () => {
  afterEach(() => cleanup());

  const mockProfile: Profile = {
    id: "p1",
    name: "Jan Kowalski",
    kind: "personal",
    currency: "PLN",
    transactions: [
      {
        id: "t1",
        name: "Pensja",
        category: "Praca",
        account: "Konto",
        amount: 20000,
        type: "income",
        isoDate: "2026-03-01",
        currency: "PLN",
      },
    ],
    payments: [
      {
        id: "pm1",
        name: "Rachunek za prąd",
        amount: 300,
        dueDate: "2026-03-10",
        status: "Do opłacenia",
        currency: "PLN",
      },
    ],
    goals: [{ id: "g1", name: "Poduszka", target: 50000, saved: 40000 }],
    investments: [{ id: "i1", name: "Akcje", amount: 15000, isoDate: "2026-01-01" }],
    budgets: {},
    debts: [
      {
        id: "d1",
        name: "Kredyt hipoteczny",
        institution: "Bank",
        type: "mortgage",
        currency: "PLN",
        balance: 100000,
        monthlyPayment: 1500,
        interestRate: 6,
        propertyValue: 300000,
        status: "active",
        createdAt: "2024-01-01",
      },
    ],
  };

  it("pokazuje, co jest w majątku i co do spłaty", () => {
    render(<NetWorthView profile={mockProfile} onSaveAsset={vi.fn()} />);
    // 20 000 na kontach + 15 000 inwestycji + 300 000 nieruchomości - 100 000 kredytu - 300 rachunku
    expect(screen.getByTestId("net-worth-total").textContent).toMatch(/234\s700,00/);
    expect(screen.getByText("Co masz")).toBeTruthy();
    expect(screen.getByText("Co masz do spłaty")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Konta i inwestycje" })).toBeTruthy();
  });

  it("z zapisanymi miesiącami rysuje historię majątku", () => {
    const netWorthHistory = [{ month: "2026-01", isoDate: "2026-01-31", assets: 1000, liabilities: 0, currency: "PLN" as const }];
    render(<NetWorthView profile={{ ...mockProfile, netWorthHistory }} />);
    expect(screen.getByRole("heading", { name: "Historia majątku" })).toBeTruthy();
  });

  it("nieruchomość z kredytu trafia na listę razem z powiązaniem", () => {
    const onSaveAsset = vi.fn();
    render(<NetWorthView profile={mockProfile} onSaveAsset={onSaveAsset} />);
    fireEvent.click(screen.getByRole("button", { name: "Dodaj do listy: Kredyt hipoteczny" }));
    fireEvent.change(screen.getByLabelText("Nazwa"), { target: { value: "Mieszkanie" } });
    fireEvent.click(screen.getByRole("button", { name: "Dodaj" }));
    expect(onSaveAsset).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Mieszkanie", type: "property", value: 300000, debtId: "d1" }),
      undefined
    );
  });

  it("samochód nie dostaje podpowiedzi kredytu na mieszkanie", () => {
    const onSaveAsset = vi.fn();
    render(<NetWorthView profile={mockProfile} onSaveAsset={onSaveAsset} />);
    fireEvent.click(screen.getByRole("button", { name: /Dodaj mieszkanie, samochód/ }));
    expect((screen.getByLabelText("Kredyt na tę rzecz") as HTMLSelectElement).value).toBe("d1");
    fireEvent.change(screen.getByLabelText("Rodzaj"), { target: { value: "vehicle" } });
    fireEvent.change(screen.getByLabelText("Nazwa"), { target: { value: "Skoda" } });
    fireEvent.change(screen.getByLabelText("Wartość"), { target: { value: "25 000" } });
    fireEvent.click(screen.getByRole("button", { name: "Dodaj" }));
    expect(onSaveAsset.mock.calls[0][0]).toMatchObject({ type: "vehicle", value: 25000 });
    expect(onSaveAsset.mock.calls[0][0]).not.toHaveProperty("debtId");
  });

  it("otwiera wybrany kredyt", () => {
    const onOpenDebt = vi.fn();
    render(<NetWorthView profile={mockProfile} onOpenDebt={onOpenDebt} />);
    fireEvent.click(screen.getByRole("button", { name: /^Kredyt hipoteczny/ }));
    expect(onOpenDebt).toHaveBeenCalledWith("d1");
  });

  it("pusty profil pokazuje stan pusty zamiast wykresu zer i kieruje do celów/kredytów", () => {
    const emptyProfile = {
      id: "p0", name: "Pusty", kind: "personal", currency: "PLN",
      transactions: [], payments: [], goals: [], investments: [], budgets: {}, debts: [],
    } as unknown as Profile;
    const onChangeView = vi.fn();
    render(<NetWorthView profile={emptyProfile} onChangeView={onChangeView} />);

    expect(screen.getByText("Nie ma jeszcze czego wyliczyć")).toBeTruthy();
    expect(screen.queryByTestId("area-chart")).toBeNull();
    fireEvent.click(screen.getByText("Dodaj kredyt"));
    expect(onChangeView).toHaveBeenCalledWith("debts");
  });
});
