import { describe, expect, it } from "vitest";
import type { DebtItem, Profile } from "../types";
import { getNetWorthHistory, recordNetWorth } from "./netWorthHistory";
import { calculateNetWorthSummary } from "./netWorthCalculations";
import { listOwnedAssets } from "./ownedAssets";
import { changeProfileCurrency } from "./profileCurrency";
import { validateAndMigrateState } from "../utils/stateMigration";
import { decryptProfile, deriveKeyFromPin, encryptProfile, generateRandomSalt } from "./crypto";

const mortgage: DebtItem = {
  id: "d1", name: "Hipoteka", institution: "Bank", type: "mortgage", currency: "PLN", balance: 200000,
  monthlyPayment: 2000, interestRate: 6, propertyValue: 500000, status: "active", createdAt: "2024-01-01"
};
const makeProfile = (over: Partial<Profile> = {}): Profile => ({
  id: "p", name: "Test", kind: "personal", currency: "PLN", transactions: [], payments: [], goals: [], investments: [],
  budgets: {}, debts: [mortgage], ...over
});
const flat = { id: "a1", name: "Mieszkanie", type: "property" as const, value: 550000, currency: "PLN" as const, valueDate: "2026-12-01", debtId: "d1" };

describe("rzeczy liczone do majątku", () => {
  it("wpis powiązany z kredytem zastępuje wartość nieruchomości z kredytu", () => {
    expect(calculateNetWorthSummary(makeProfile()).assets.property).toBe(500000);
    expect(calculateNetWorthSummary(makeProfile({ ownedAssets: [flat] })).assets.property).toBe(550000);
  });

  it("wpis zostaje w majątku po zamknięciu kredytu, a wartość z samego kredytu znika", () => {
    const debts = [{ ...mortgage, status: "closed" as const }];
    expect(listOwnedAssets(makeProfile({ debts }))).toHaveLength(0);
    expect(calculateNetWorthSummary(makeProfile({ debts, ownedAssets: [flat] })).netWorth).toBe(550000);
  });
});

describe("historia majątku", () => {
  it("trzyma jeden wpis na miesiąc i nie tworzy nowej tablicy bez zmian", () => {
    const profile = makeProfile();
    const first = recordNetWorth(profile, "2026-11-03")!;
    expect(first).toEqual([{ month: "2026-11", isoDate: "2026-11-03", assets: 500000, liabilities: 200000, currency: "PLN" }]);
    const saved = { ...profile, netWorthHistory: first };
    expect(recordNetWorth(saved, "2026-11-20")).toBe(first);

    const later = { ...saved, debts: [{ ...mortgage, balance: 198000 }] };
    expect(recordNetWorth(later, "2026-11-20")).toEqual([{ ...first[0], isoDate: "2026-11-20", liabilities: 198000 }]);
    expect(recordNetWorth(later, "2026-12-01")!.map((s) => s.month)).toEqual(["2026-11", "2026-12"]);
  });

  it("nie zapisuje pustego profilu", () => {
    expect(recordNetWorth(makeProfile({ debts: [] }), "2026-12-01")).toBeUndefined();
  });

  it("liczy zmianę względem poprzedniego miesiąca, a nie starszego zapisu", () => {
    const snapshot = (month: string) => ({ month, isoDate: `${month}-28`, assets: 500000, liabilities: 210000, currency: "PLN" as const });
    const december = new Date(2026, 11, 10);
    expect(calculateNetWorthSummary(makeProfile({ netWorthHistory: [snapshot("2026-11")] }), december).momChange.absolute).toBe(10000);
    expect(calculateNetWorthSummary(makeProfile({ netWorthHistory: [snapshot("2026-10")] }), december).momChange.absolute).toBe(0);
  });

  it("bieżący miesiąc liczy na żywo", () => {
    const netWorthHistory = [
      { month: "2026-11", isoDate: "2026-11-30", assets: 10, liabilities: 0, currency: "PLN" as const },
      { month: "2026-12", isoDate: "2026-12-01", assets: 20, liabilities: 0, currency: "PLN" as const }
    ];
    expect(getNetWorthHistory(makeProfile({ netWorthHistory }), "2026-12-25").map((p) => p.netWorth)).toEqual([10, 300000]);
  });
});

describe("przechowywanie", () => {
  const profile = makeProfile({ ownedAssets: [flat], netWorthHistory: recordNetWorth(makeProfile(), "2026-12-01") });

  it("migracja i zmiana waluty zachowują listę i historię", () => {
    const [migrated] = validateAndMigrateState({ profiles: [profile], activeProfileId: "p" }).profiles;
    expect(migrated.ownedAssets).toEqual(profile.ownedAssets);
    expect(migrated.netWorthHistory).toEqual(profile.netWorthHistory);
    const { currency: _currency, ...withoutCurrency } = flat;
    expect(changeProfileCurrency({ ...profile, ownedAssets: [withoutCurrency] }, "EUR").ownedAssets![0].currency).toBe("PLN");
  });

  it("szyfrowanie PIN-em nie zostawia ich jawnie", async () => {
    const key = await deriveKeyFromPin("123456", generateRandomSalt());
    const encrypted = await encryptProfile(profile, key);
    expect(JSON.stringify(encrypted)).not.toContain("Mieszkanie");
    expect(encrypted.netWorthHistory).toEqual([]);
    expect((await decryptProfile(encrypted, key)).ownedAssets).toEqual([flat]);
  });
});
