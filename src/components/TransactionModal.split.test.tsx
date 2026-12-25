/**
 * @vitest-environment jsdom
 */
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TransactionModal } from "./TransactionModal";

vi.mock("../app/providers/AppContext", () => ({ useApp: () => ({ state: {} }) }));

const tx = {
  id: "tx-1", name: "Rata", amount: 500, type: "expense" as const, category: "Inne",
  account: "Osobiste", isoDate: "2026-12-10", currency: "PLN" as const, debtId: "d1"
};
const profile = {
  id: "p", name: "Test", kind: "personal", currency: "PLN", payments: [], goals: [], investments: [], budgets: {},
  accounts: [{ id: "a", name: "Osobiste", bankName: "", hasCreditLimit: false, creditLimit: 0 }],
  debts: [{ id: "d1", name: "Kredyt", type: "mortgage", currency: "PLN", balance: 1000, monthlyPayment: 500, interestRate: 5, status: "active", createdAt: "2026-01-01" }],
  transactions: [tx],
  transactionRules: []
};

function open(initialData?: unknown) {
  const onSave = vi.fn();
  render(<TransactionModal isOpen onClose={vi.fn()} activeProfile={profile} initialData={initialData} onSave={onSave} />);
  return onSave;
}
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const type = (id: string, value: string) => fireEvent.change(byId(id), { target: { value } });

describe("TransactionModal: podpowiedź i podział", () => {
  afterEach(cleanup);

  it("podpowiada kategorię z opisu, ale nie zmienia wybranej ręcznie", () => {
    open();
    type("input-tx-name", "Apteka");
    expect(byId<HTMLSelectElement>("select-tx-category").value).toBe("Zdrowie");
    expect(byId("tx-category-suggested")).toBeTruthy();

    type("select-tx-category", "Inne");
    type("input-tx-name", "Apteka centralna");
    expect(byId<HTMLSelectElement>("select-tx-category").value).toBe("Inne");
    expect(byId("tx-category-suggested")).toBeNull();
  });

  it("przekazuje części dopiero, gdy coś zostaje dla głównej kategorii", () => {
    const onSave = open();
    type("input-tx-amount", "100");
    type("input-tx-name", "Zakupy");
    type("select-tx-category", "Żywność");
    fireEvent.click(byId("btn-tx-split"));
    fireEvent.change(screen.getByLabelText("Kategoria części 1"), { target: { value: "Zdrowie" } });
    const amount = screen.getByLabelText("Kwota części 1");
    fireEvent.change(amount, { target: { value: "100" } });
    expect(byId<HTMLButtonElement>("btn-tx-submit").disabled).toBe(true);

    fireEvent.change(amount, { target: { value: "30,50" } });
    fireEvent.click(byId("btn-tx-submit"));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 100, category: "Żywność" }),
      [{ category: "Zdrowie", amount: 30.5 }]
    );
  });

  it("wpisu z długiem nie dzieli, a powiązanie pozwala zdjąć", () => {
    const onSave = open(tx);
    expect(byId("btn-tx-split")).toBeNull();
    type("select-transaction-debt", "");
    expect(byId("btn-tx-split")).toBeTruthy();
    fireEvent.click(byId("btn-tx-submit"));
    const saved = onSave.mock.calls[0][0];
    expect("debtId" in saved && saved.debtId === undefined).toBe(true);
  });
});
