/**
 * @vitest-environment jsdom
 */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { TransactionModal } from "./TransactionModal";

vi.mock("../app/providers/AppContext", () => ({ useApp: () => ({ state: {} }) }));

const account = (name: string) => ({ id: name, name, bankName: "", hasCreditLimit: false, creditLimit: 0 });
const tx = {
  id: "tx-1", name: "Na lokatę", amount: 500, type: "expense" as const, category: "Inne",
  account: "Osobiste", isoDate: "2026-12-10", currency: "PLN" as const, debtId: "d1"
};
const profile = {
  id: "p", name: "Test", kind: "personal", currency: "PLN", payments: [], goals: [], investments: [], budgets: {},
  accounts: [account("Osobiste"), account("Oszczędności")], transactions: [tx]
};

function open(initialData?: unknown, activeProfile: unknown = profile) {
  const onSave = vi.fn();
  render(<TransactionModal isOpen onClose={vi.fn()} activeProfile={activeProfile} initialData={initialData} onSave={onSave} />);
  return onSave;
}
const submit = () => document.getElementById("btn-tx-submit") as HTMLButtonElement;

describe("TransactionModal: przelew własny", () => {
  afterEach(cleanup);

  it("wymaga konta docelowego i zapisuje oba konta", () => {
    const onSave = open();
    fireEvent.click(screen.getByRole("button", { name: "Przelew własny" }));
    fireEvent.change(screen.getByLabelText("Kwota"), { target: { value: "300" } });
    expect(submit().disabled).toBe(true);
    expect(screen.queryByLabelText("Kategoria")).toBeNull();

    fireEvent.change(screen.getByLabelText("Na konto"), { target: { value: "Oszczędności" } });
    fireEvent.click(submit());
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "transfer", name: "Przelew własny", category: "Przelew własny", amount: 300,
        account: "Osobiste", toAccount: "Oszczędności"
      })
    );
  });

  it("zamiana wydatku na przelew zdejmuje powiązanie z długiem", () => {
    const onSave = open(tx);
    fireEvent.click(screen.getByRole("button", { name: "Przelew własny" }));
    fireEvent.change(screen.getByLabelText("Na konto"), { target: { value: "Oszczędności" } });
    fireEvent.click(submit());
    const saved = onSave.mock.calls[0][0];
    expect(saved).toMatchObject({ type: "transfer", name: "Na lokatę" });
    expect("debtId" in saved && saved.debtId === undefined).toBe(true);
  });

  it("przy jednym koncie tłumaczy, czego brakuje", () => {
    open(undefined, { ...profile, accounts: [account("Osobiste")] });
    fireEvent.click(screen.getByRole("button", { name: "Przelew własny" }));
    expect(screen.getByText(/wymaga dwóch kont/)).toBeTruthy();
  });

  it("edytowany wpis nie jest duplikatem samego siebie", () => {
    open(tx);
    expect(screen.queryByText("Prawdopodobny duplikat")).toBeNull();
    expect(submit().disabled).toBe(false);
  });
});
