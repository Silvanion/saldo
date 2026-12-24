import { describe, expect, it } from "vitest";
import { Profile } from "../types";
import { convertAmountToCurrency } from "./currencyService";
import { changeProfileCurrency } from "./profileCurrency";

describe("changeProfileCurrency", () => {
  const profile = {
    id: "p",
    name: "Test",
    kind: "personal",
    currency: "PLN",
    budgets: { "Żywność": 850 },
    transactions: [{ id: "t", name: "Zakupy", amount: 100, type: "expense", category: "Żywność", account: "Konto", isoDate: "2026-12-01", currency: "PLN" }],
    payments: [],
    goals: [
      { id: "g1", name: "Bez waluty", target: 1000, saved: 0 },
      { id: "g2", name: "W dolarach", target: 1000, saved: 0, currency: "USD" }
    ],
    investments: [],
    accounts: [{ id: "a", name: "Konto", bankName: "Bank", hasCreditLimit: false, creditLimit: 0, openingBalance: 500 }],
    settlements: [{ id: "s", amount: -425, isoDate: "2026-12-01" }]
  } as unknown as Profile;

  it("przelicza kwoty bez własnej waluty i nie zmienia wartości pozostałych", () => {
    const result = changeProfileCurrency(profile, "EUR");
    expect(result.currency).toBe("EUR");
    expect(result.budgets["Żywność"]).toBe(convertAmountToCurrency(850, "PLN", "EUR"));
    expect(result.settlements?.[0].amount).toBe(convertAmountToCurrency(-425, "PLN", "EUR"));
    expect(result.goals.map((g) => [g.target, g.currency])).toEqual([[1000, "PLN"], [1000, "USD"]]);
    expect(result.accounts?.[0]).toMatchObject({ openingBalance: 500, currency: "PLN" });
    expect(result.transactions[0]).toBe(profile.transactions[0]);
  });

  it("bez zmiany waluty zwraca ten sam profil", () => {
    expect(changeProfileCurrency(profile, "PLN")).toBe(profile);
  });
});
