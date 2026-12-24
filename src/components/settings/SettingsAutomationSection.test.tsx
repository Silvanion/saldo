/**
 * @vitest-environment jsdom
 */
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { RecurringRule } from "../../types";
import { SettingsAutomationSection } from "./SettingsAutomationSection";

const rule: RecurringRule = {
  id: "r1", name: "Netflix", amount: 43, type: "expense", category: "Rozrywka", account: "Stare konto",
  frequency: "monthly", nextDueDate: "2027-01-05", isActive: true, currency: "EUR", generationStartDate: "2026-12-01",
};

function setup(recurringRules: RecurringRule[] = [rule]) {
  const onSaveRecurringRules = vi.fn();
  const showToast = vi.fn();
  render(
    <SettingsAutomationSection
      state={{} as any}
      saveState={vi.fn()}
      transactionRules={[]}
      onSaveTransactionRules={vi.fn()}
      recurringRules={recurringRules}
      onSaveRecurringRules={onSaveRecurringRules}
      accounts={[{ id: "a", name: "Konto osobiste", bankName: "Bank", hasCreditLimit: false, creditLimit: 0 }]}
      currency="PLN"
      showToast={showToast}
    />
  );
  return { onSaveRecurringRules, showToast };
}

describe("SettingsAutomationSection — transakcje cykliczne", () => {
  afterEach(cleanup);

  it("odrzuca kwotę ujemną i zapisuje regułę na wybrane konto", () => {
    const { onSaveRecurringRules, showToast } = setup([]);
    fireEvent.change(screen.getByLabelText("Nazwa transakcji"), { target: { value: "Pensja" } });
    fireEvent.change(screen.getByLabelText("Typ"), { target: { value: "income" } });
    fireEvent.change(screen.getByLabelText("Pierwszy termin płatności"), { target: { value: "2027-01-10" } });
    const amount = screen.getByLabelText("Kwota (PLN)");
    fireEvent.change(amount, { target: { value: "-100" } });
    fireEvent.submit(amount.closest("form")!);
    expect(onSaveRecurringRules).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining("większa od zera"), "error");

    fireEvent.change(amount, { target: { value: "5000" } });
    fireEvent.submit(amount.closest("form")!);
    expect(onSaveRecurringRules.mock.calls[0][0]).toMatchObject([
      { name: "Pensja", amount: 5000, type: "income", category: "Wynagrodzenie", account: "Konto osobiste" },
    ]);
  });

  it("edycja kwoty zachowuje konto spoza listy, walutę i początek liczenia", () => {
    const { onSaveRecurringRules } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Edytuj regułę cykliczną Netflix" }));
    expect((screen.getByLabelText("Konto") as HTMLSelectElement).value).toBe("Stare konto");
    fireEvent.change(screen.getByLabelText("Kwota (EUR)"), { target: { value: "49.99" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(onSaveRecurringRules).toHaveBeenCalledWith([{ ...rule, amount: 49.99, categoryIcon: "🎬" }]);
  });

  it("usuwa regułę dopiero po potwierdzeniu", () => {
    const { onSaveRecurringRules } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Usuń regułę cykliczną Netflix" }));
    expect(onSaveRecurringRules).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("group", { name: "Usunąć regułę Netflix?" })).getByRole("button", { name: "Usuń" }));
    expect(onSaveRecurringRules).toHaveBeenCalledWith([]);
  });
});
