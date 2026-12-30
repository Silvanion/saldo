/**
 * @vitest-environment jsdom
 */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { SettingsAccountsSection } from "./SettingsAccountsSection";
import type { Profile } from "../../types";

const profile: Profile = {
  id: "p", name: "Test", kind: "personal", currency: "PLN", payments: [], goals: [], investments: [], budgets: {},
  accounts: [{ id: "a1", name: "Osobiste", bankName: "", hasCreditLimit: false, creditLimit: 0 }],
  transactions: [
    { id: "t1", name: "Zakupy", amount: 200, type: "expense", category: "Żywność", account: "Osobiste", isoDate: "2026-12-10", currency: "PLN" }
  ]
};
const setup = () => {
  const onSave = vi.fn();
  render(<SettingsAccountsSection accounts={profile.accounts!} onSaveAccounts={onSave} profile={profile} />);
  return onSave;
};

describe("SettingsAccountsSection: saldo konta", () => {
  afterEach(cleanup);

  it("przelicza podany stan konta na saldo początkowe", () => {
    const onSave = setup();
    fireEvent.click(screen.getByLabelText("Edytuj konto Osobiste"));
    fireEvent.change(document.getElementById("edit-account-balance")!, { target: { value: "1 000,50" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(onSave.mock.calls[0][0][0]).toMatchObject({ id: "a1", openingBalance: 1200.5, currency: "PLN" });
  });

  it("dodaje konto oszczędnościowe poza kwotą do wydania", () => {
    const onSave = setup();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj konto" }));
    fireEvent.change(screen.getByLabelText("Nazwa konta"), { target: { value: "Oszczędności" } });
    fireEvent.change(screen.getByLabelText("Stan konta dziś (opcjonalnie)"), { target: { value: "3000" } });
    fireEvent.click(screen.getByLabelText(/Nie licz tego konta/));
    fireEvent.click(screen.getByRole("button", { name: "Zapisz konto" }));
    expect(onSave.mock.calls[0][0][1]).toMatchObject({ name: "Oszczędności", openingBalance: 3000, excludeFromSpending: true });
  });

  it("nie pozwala na drugie konto o tej samej nazwie", () => {
    const onSave = setup();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj konto" }));
    fireEvent.change(screen.getByLabelText("Nazwa konta"), { target: { value: "osobiste" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz konto" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("już istnieje");
  });

  it("nie zapisuje stanu konta, który nie jest liczbą", () => {
    const onSave = setup();
    fireEvent.click(screen.getByLabelText("Edytuj konto Osobiste"));
    fireEvent.change(document.getElementById("edit-account-balance")!, { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(screen.getByRole("alert").textContent).toContain("musi być liczbą");
    fireEvent.click(screen.getByRole("button", { name: "Dodaj konto" }));
    fireEvent.change(screen.getAllByLabelText("Nazwa konta")[0], { target: { value: "Nowe" } });
    fireEvent.change(document.getElementById("input-account-balance")!, { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz konto" }));
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("usuwa konto dopiero po potwierdzeniu", async () => {
    const onSave = setup();
    fireEvent.click(screen.getByLabelText("Usuń konto bankowe Osobiste"));
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Usuń konto" }));
    expect(onSave).toHaveBeenCalledWith([]);
  });
});
