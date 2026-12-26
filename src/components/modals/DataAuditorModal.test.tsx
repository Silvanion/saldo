/**
 * @vitest-environment jsdom
 */
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { DataAuditorModal } from "./DataAuditorModal";
import { Profile } from "../../types";

describe("DataAuditorModal", () => {
  const cleanProfile: Profile = {
    id: "p1",
    name: "Jan Kowalski",
    currency: "PLN",
    kind: "personal",
    payments: [],
    goals: [],
    investments: [],
    budgets: {},
    accounts: [
      {
        id: "acc1",
        name: "Konto Główne",
        bankName: "mBank",
        hasCreditLimit: false,
        creditLimit: 0
      }
    ],
    transactions: [
      {
        id: "t1",
        name: "Pensja",
        amount: 5000,
        type: "income",
        category: "Wynagrodzenie",
        isoDate: "2026-09-01",
        account: "Konto Główne",
        currency: "PLN"
      }
    ],
    recurringRules: []
  };

  const messyProfile: Profile = {
    ...cleanProfile,
    transactions: [
      ...cleanProfile.transactions,
      {
        id: "t-dup",
        name: "Pensja",
        amount: 5000,
        type: "income",
        category: "Wynagrodzenie",
        isoDate: "2026-09-01",
        account: "Konto Główne",
        currency: "PLN"
      }
    ]
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("does not render when isOpen is false", () => {
    const { container } = render(
      <DataAuditorModal
        isOpen={false}
        onClose={vi.fn()}
        profile={cleanProfile}
        onApplyRepair={vi.fn()}
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it("pokazuje pusty stan, gdy nie ma problemów", () => {
    render(
      <DataAuditorModal
        isOpen={true}
        onClose={vi.fn()}
        profile={cleanProfile}
        onApplyRepair={vi.fn()}
      />
    );

    expect(screen.getByText("Doktor Saldo")).toBeTruthy();
    expect(screen.getByText("Nie ma nic do poprawienia")).toBeTruthy();
  });

  it("poprawia zbiorczo tylko to, co nie wymaga decyzji i nie zostało odrzucone", () => {
    const onApplyRepair = vi.fn();
    const entry = (id: string, name: string, amount: number) => ({ ...cleanProfile.transactions[0], id, name, amount, type: "expense" as const, category: "" });
    const profile = { ...messyProfile, transactions: [...messyProfile.transactions, entry("a", "Lidl", 11), entry("b", "Qwxz", 22)] };
    render(<DataAuditorModal isOpen onClose={vi.fn()} profile={profile} onApplyRepair={onApplyRepair} />);

    fireEvent.click(within(screen.getByText("Wpis bez kategorii: Qwxz").closest("li")!).getByRole("button", { name: "To nie błąd" }));
    fireEvent.click(screen.getByRole("button", { name: "Popraw pozostałe (1)" }));

    const repaired: Profile = onApplyRepair.mock.calls[0][0];
    expect(repaired.transactions.map(({ id, category }) => [id, category])).toEqual([
      ["t1", "Wynagrodzenie"], ["t-dup", "Wynagrodzenie"], ["a", "Żywność"], ["b", ""]
    ]);
  });

  it("nie proponuje naprawy zbiorczej, gdy są same duplikaty", () => {
    render(<DataAuditorModal isOpen onClose={vi.fn()} profile={messyProfile} onApplyRepair={vi.fn()} />);
    expect(screen.getByText(/Możliwy duplikat/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Popraw pozostałe/ })).toBeNull();
  });

  it("allows single issue repair", () => {
    const onApplyRepairMock = vi.fn();
    const showToast = vi.fn();
    render(
      <DataAuditorModal
        isOpen={true}
        onClose={vi.fn()}
        profile={messyProfile}
        onApplyRepair={onApplyRepairMock}
        showToast={showToast}
      />
    );

    const singleRepairBtn = screen.getByRole("button", { name: "Usuń drugi wpis" });
    fireEvent.click(singleRepairBtn);
    expect(onApplyRepairMock).toHaveBeenCalledTimes(1);

    showToast.mock.calls[0][2].onClick();
    expect(onApplyRepairMock).toHaveBeenLastCalledWith(messyProfile);
  });

  it("calls onClose when clicking close button", () => {
    const onCloseMock = vi.fn();
    render(
      <DataAuditorModal
        isOpen={true}
        onClose={onCloseMock}
        profile={cleanProfile}
        onApplyRepair={vi.fn()}
      />
    );

    const closeBtn = screen.getByLabelText("Zamknij Doktora Saldo");
    fireEvent.click(closeBtn);
    expect(onCloseMock).toHaveBeenCalledTimes(1);
  });
});
