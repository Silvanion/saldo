/**
 * @vitest-environment jsdom
 */
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TransactionModal } from "./TransactionModal";
import { PayPaymentModal } from "./PayPaymentModal";
import { OUTSIDE_ACCOUNT } from "../services/accountBalances";
import type { Payment, Profile } from "../types";

vi.mock("../app/providers/AppContext", () => ({ useApp: () => ({ state: { profiles: [] } }) }));

const account = { bankName: "", hasCreditLimit: false, creditLimit: 0 };
const profile: Profile = {
  id: "p", name: "Ja", kind: "shared", partnerName: "Ala", currency: "PLN", payments: [], goals: [], investments: [], budgets: {}, transactions: [],
  accounts: [{ ...account, id: "a", name: "Osobiste" }, { ...account, id: "b", name: "Walutowe", currency: "EUR" }]
};
const setup = (initialData?: unknown) => {
  const onSave = vi.fn();
  render(<TransactionModal isOpen onClose={vi.fn()} activeProfile={profile} initialData={initialData} onSave={onSave} />);
  return onSave;
};
const field = (id: string) => document.getElementById(id) as HTMLSelectElement;
const set = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });
const save = () => fireEvent.submit(field("input-tx-amount").closest("form")!);

describe("konto w formularzu wpisu", () => {
  afterEach(cleanup);

  it("podpowiada walutę wybranego konta", () => {
    const onSave = setup();
    expect(field("select-tx-currency").value).toBe("PLN");
    set("select-tx-account", "Walutowe");
    set("input-tx-amount", "20");
    set("input-tx-name", "Hotel");
    save();
    expect(onSave.mock.calls[0][0]).toMatchObject({ account: "Walutowe", currency: "EUR", amount: 20 });
  });

  it("nie zmienia waluty wybranej ręcznie ani zapisanej we wpisie", () => {
    setup();
    set("select-tx-currency", "USD");
    set("select-tx-account", "Walutowe");
    expect(field("select-tx-currency").value).toBe("USD");
    cleanup();
    setup({ id: "t", name: "Kawa", amount: 5, type: "expense", category: "Żywność", account: "Osobiste", isoDate: "2026-12-10", currency: "PLN" });
    set("select-tx-account", "Walutowe");
    expect(field("select-tx-currency").value).toBe("PLN");
  });

  it("wydatek partnera domyślnie nie obciąża mojego konta, ale konto da się wskazać", () => {
    const onSave = setup();
    set("select-transaction-paidby", "partner");
    expect(field("select-tx-account").value).toBe(OUTSIDE_ACCOUNT);
    expect(screen.getByText(/nie zmieni stanu żadnego konta/)).toBeTruthy();
    set("input-tx-amount", "50");
    set("input-tx-name", "Zakupy");
    save();
    expect(onSave.mock.calls[0][0]).toMatchObject({ account: OUTSIDE_ACCOUNT, paidBy: "partner", currency: "PLN" });
    cleanup();

    setup();
    set("select-transaction-paidby", "partner");
    set("select-tx-account", "Walutowe");
    expect(field("select-tx-account").value).toBe("Walutowe");
    set("select-tx-account", OUTSIDE_ACCOUNT);
    set("select-transaction-paidby", "me");
    expect(field("select-tx-account").value).toBe("Osobiste");
  });

  it("przelew własny nie wychodzi spoza kont", () => {
    setup();
    set("select-transaction-paidby", "partner");
    fireEvent.click(document.getElementById("btn-type-transfer")!);
    expect(field("select-tx-account").value).toBe("Osobiste");
  });

  it("rachunek partnera też nie obciąża mojego konta", () => {
    const payment: Payment = { id: "r", name: "Prąd", amount: 120, dueDate: "2026-12-30", status: "Do opłacenia", currency: "PLN", paidBy: "partner" };
    const onConfirm = vi.fn();
    render(<PayPaymentModal payment={payment} profile={profile} onClose={vi.fn()} onConfirm={onConfirm} />);
    expect(field("select-pay-account").value).toBe(OUTSIDE_ACCOUNT);
    expect(document.getElementById("select-pay-target")).toBeNull();
    fireEvent.submit(field("select-pay-account").closest("form")!);
    expect(onConfirm.mock.calls[0][0]).toMatchObject({ account: OUTSIDE_ACCOUNT, toAccount: undefined });
  });
});
