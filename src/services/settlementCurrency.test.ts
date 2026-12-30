import { describe, expect, it } from "vitest";
import type { Profile, Transaction } from "../types";
import { convertAmountToCurrency } from "./currencyService";
import { changeProfileCurrency } from "./profileCurrency";
import { calculatePartnerSettlement } from "./settlementEngine";

const tx = (amount: number, currency: Transaction["currency"], patch: Partial<Transaction> = {}): Transaction => ({
  id: `${amount}${currency}`, name: "Obiad", category: "Inne", account: "Konto", amount, type: "expense", isoDate: "2026-12-10",
  currency, paidBy: "me", splitMode: "equal", ...patch
});
const shared = (patch: Partial<Profile>): Profile => ({
  id: "p", name: "Wspólny", kind: "shared", currency: "PLN", transactions: [], payments: [], goals: [], investments: [], budgets: {}, ...patch
});

describe("rozliczenie z partnerem w kilku walutach", () => {
  it("przelicza wydatki i rachunki na walutę profilu", () => {
    const half = convertAmountToCurrency(50, "EUR", "PLN");
    expect(half).toBeGreaterThan(50);
    const result = calculatePartnerSettlement(shared({
      transactions: [tx(100, "EUR"), tx(20, "PLN")],
      payments: [{ id: "r", name: "Hotel", amount: 100, dueDate: "2027-01-10", status: "Do opłacenia", paidBy: "partner", splitMode: "equal", currency: "EUR" }]
    }));
    expect(result.historyNet).toBe(half + 10);
    expect(result.upcomingNet).toBe(-half);
    expect(result.myPaidHistoryExpenses).toBe(2 * half + 20);
  });

  it("rozliczone saldo zostaje zerem po zmianie waluty profilu", () => {
    const settled = shared({
      transactions: [tx(33.32, "PLN"), tx(97.18, "PLN")],
      settlements: [{ id: "s", amount: 65.25, isoDate: "2026-12-11", createdAt: "" }]
    });
    expect(calculatePartnerSettlement(settled).historyNet).toBe(0);
    const inEuro = changeProfileCurrency(settled, "EUR");
    expect(calculatePartnerSettlement(inEuro).historyNet).toBe(0);
    // Rozliczenie dodane już po zmianie jest w nowej walucie.
    const later = { ...inEuro, settlements: [...inEuro.settlements!, { id: "s2", amount: 10, isoDate: "2026-12-12", createdAt: "" }] };
    expect(calculatePartnerSettlement(later).historyNet).toBe(-10);
  });
});
