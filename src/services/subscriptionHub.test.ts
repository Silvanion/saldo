import { describe, it, expect } from "vitest";
import {
  classifyFixedCostType,
  detectFixedCostItems,
  summarizeFixedCosts,
  getFixedCostHubData
} from "./subscriptionHub";
import { DebtItem, Payment, Profile, RecurringRule } from "../types";

describe("subscriptionHub Service", () => {
  const createMockProfile = (overrides: Partial<Profile> = {}): Profile => ({
    id: "p1",
    name: "Profil Testowy",
    kind: "personal",
    currency: "PLN",
    budgets: {},
    transactions: [],
    payments: [
      { id: "pay1", name: "Netflix Premium", amount: 60, dueDate: "2026-08-25", status: "Do opłacenia", category: "Rozrywka", currency: "PLN" },
      { id: "pay2", name: "Czynsz za mieszkanie", amount: 2400, dueDate: "2026-09-01", status: "Do opłacenia", category: "Mieszkanie", currency: "PLN" },
      { id: "pay3", name: "Zakup butów na wesele", amount: 450, dueDate: "2026-08-28", status: "Do opłacenia", category: "Odzież", currency: "PLN" }, // non-recurring
      { id: "pay4", name: "Opłata za prąd (PGE)", amount: 180, dueDate: "2026-08-20", status: "Opłacono", category: "Rachunki", currency: "PLN" },
    ],
    goals: [],
    investments: [],
    ...overrides,
  });

  describe("classifyFixedCostType", () => {
    it("correctly identifies subscriptions by keyword", () => {
      expect(classifyFixedCostType("Spotify Family")).toBe("subscription");
      expect(classifyFixedCostType("iCloud 200GB")).toBe("subscription");
      expect(classifyFixedCostType("Abonament siłownia")).toBe("subscription");
      expect(classifyFixedCostType("ChatGPT Plus")).toBe("subscription");
    });

    it("correctly identifies fixed bills by keyword or category", () => {
      expect(classifyFixedCostType("Czynsz")).toBe("fixed_bill");
      expect(classifyFixedCostType("Rachunek za prąd Tauron")).toBe("fixed_bill");
      expect(classifyFixedCostType("Światłowód Orange")).toBe("fixed_bill");
      expect(classifyFixedCostType("Rata kredytu hipotecznego")).toBe("fixed_bill");
    });

    it("falls back to recurring_cost for generic recurring items", () => {
      expect(classifyFixedCostType("Kieszonkowe")).toBe("recurring_cost");
      expect(classifyFixedCostType("Darowizna")).toBe("recurring_cost");
    });
  });

  describe("detectFixedCostItems", () => {
    it("handles null profile safely", () => {
      const items = detectFixedCostItems(null);
      expect(items).toEqual([]);
    });

    it("detects fixed cost candidates while filtering out one-off non-recurring payments", () => {
      const profile = createMockProfile();
      const items = detectFixedCostItems(profile, [], "2026-08-15");

      // Should detect Netflix, Czynsz, and PGE, but ignore "Zakup butów na wesele"
      expect(items).toHaveLength(3);
      const names = items.map(i => i.name);
      expect(names).toContain("Netflix Premium");
      expect(names).toContain("Czynsz za mieszkanie");
      expect(names).toContain("Opłata za prąd (PGE)");
      expect(names).not.toContain("Zakup butów na wesele");
    });

    it("normalizes monthly and yearly amounts for different frequencies", () => {
      const weeklyRule: RecurringRule = {
        id: "r_weekly",
        name: "Trening personalny",
        amount: 100,
        type: "expense",
        category: "Zdrowie",
        account: "Konto",
        frequency: "weekly",
        nextDueDate: "2026-08-20",
        isActive: true,
        currency: "PLN",
      };

      const yearlyRule: RecurringRule = {
        id: "r_yearly",
        name: "Ubezpieczenie OC/AC",
        amount: 1200,
        type: "expense",
        category: "Samochód",
        account: "Konto",
        frequency: "yearly",
        nextDueDate: "2026-11-15",
        isActive: true,
        currency: "PLN",
      };

      const profile = createMockProfile({ payments: [] });
      const items = detectFixedCostItems(profile, [weeklyRule, yearlyRule], "2026-08-15");

      expect(items).toHaveLength(2);

      const weeklyItem = items.find(i => i.id === "rule_r_weekly");
      expect(weeklyItem?.yearlyAmount).toBe(5200);
      expect(weeklyItem?.monthlyAmount).toBe(433.33);

      const yearlyItem = items.find(i => i.id === "rule_r_yearly");
      expect(yearlyItem?.yearlyAmount).toBe(1200);
      expect(yearlyItem?.monthlyAmount).toBe(100);
    });

    it("deduplicates linked payments when corresponding recurring rule is present", () => {
      const recurringRule: RecurringRule = {
        id: "rule_spotify",
        name: "Spotify",
        amount: 30,
        type: "expense",
        category: "Rozrywka",
        account: "Konto",
        frequency: "monthly",
        nextDueDate: "2026-09-01",
        isActive: true,
        currency: "PLN",
      };

      const profile = createMockProfile({
        payments: [
          {
            id: "pay_spotify_aug",
            name: "Spotify",
            amount: 30,
            dueDate: "2026-08-01",
            status: "Opłacono",
            recurringRuleId: "rule_spotify",
            currency: "PLN",
          },
        ],
      });

      const items = detectFixedCostItems(profile, [recurringRule], "2026-08-15");
      // Only 1 item should be present (the rule)
      expect(items).toHaveLength(1);
      expect(items[0].id).toBe("rule_rule_spotify");
    });

    it("deduplicates an unlinked payment with a matching rule name and amount", () => {
      const recurringRule: RecurringRule = {
        id: "rule_internet",
        name: "Internet domowy",
        amount: 100,
        type: "expense",
        category: "Internet",
        account: "Konto",
        frequency: "monthly",
        nextDueDate: "2026-09-01",
        isActive: true,
        currency: "PLN",
      };
      const profile = createMockProfile({
        payments: [{
          id: "internet-current",
          name: "Internet domowy",
          amount: 100,
          dueDate: "2026-08-20",
          status: "Do opłacenia",
          isRecurring: true,
          currency: "PLN",
        }],
      });

      const items = detectFixedCostItems(profile, [recurringRule], "2026-08-15");

      expect(items).toHaveLength(1);
      expect(items[0].id).toBe("rule_rule_internet");
    });

    it("normalizes fixed-cost totals to the profile currency", () => {
      const euroRule: RecurringRule = {
        id: "rule_eur",
        name: "Internet EUR",
        amount: 100,
        type: "expense",
        category: "Internet",
        account: "Konto",
        frequency: "monthly",
        nextDueDate: "2026-09-01",
        isActive: true,
        currency: "EUR",
      };

      const summary = getFixedCostHubData(createMockProfile({ payments: [] }), [euroRule], "2026-08-15");

      expect(summary.monthlyTotal).toBe(425);
      expect(summary.yearlyTotal).toBe(5100);
      expect(summary.items[0].amount).toBe(100);
      expect(summary.items[0].currency).toBe("EUR");
    });
  });

  describe("rachunki jednorazowe, serie i raty", () => {
    const pay = (overrides: Partial<Payment>): Payment => ({
      id: overrides.id || "p",
      name: "Prąd",
      amount: 200,
      dueDate: "2026-08-10",
      status: "Do opłacenia",
      currency: "PLN",
      ...overrides
    });
    const monthlyTotal = (payments: Payment[], overrides: Partial<Profile> = {}) =>
      getFixedCostHubData(createMockProfile({ payments, ...overrides }), [], "2026-08-15").monthlyTotal;

    it("rachunek oznaczony jako jednorazowy nie wchodzi do sumy, choć nazwa pasuje do rachunków", () => {
      expect(monthlyTotal([pay({ repeat: "none" })])).toBe(0);
    });

    it("rachunek roczny liczy się jako 1/12 miesięcznie, a nie ×12 rocznie", () => {
      const summary = getFixedCostHubData(
        createMockProfile({ payments: [pay({ name: "OC/AC", amount: 1240, repeat: "yearly" })] }), [], "2026-08-15"
      );
      expect(summary.yearlyTotal).toBe(1240);
      expect(summary.monthlyTotal).toBe(103.33);
    });

    it("pojedyncze ubezpieczenie bez podanej częstotliwości nie jest liczone jako miesięczne", () => {
      expect(monthlyTotal([pay({ name: "OC/AC", amount: 1240 })])).toBe(0);
    });

    it("seria o tej samej nazwie i różnych kwotach to jeden koszt w najnowszej kwocie", () => {
      expect(monthlyTotal([
        pay({ id: "a", amount: 180, dueDate: "2026-06-10", status: "Opłacono" }),
        pay({ id: "b", amount: 210, dueDate: "2026-07-10", status: "Opłacono" }),
        pay({ id: "c", amount: 195, dueDate: "2026-08-10" })
      ])).toBe(195);
    });

    it("spłata karty kredytowej nie jest kosztem stałym", () => {
      expect(monthlyTotal([pay({ name: "Karta ING", category: "Spłata karty kredytowej", repeat: "monthly" })])).toBe(0);
    });

    it("krótkie słowo kluczowe nie pasuje do środka innego słowa", () => {
      expect(classifyFixedCostType("Praca domowa")).toBe("recurring_cost");
      expect(monthlyTotal([pay({ name: "Owoce na wesele" })])).toBe(0);
    });

    const debt = {
      id: "d1", name: "Hipoteka", institution: "Bank", type: "mortgage", currency: "PLN", balance: 300000,
      monthlyPayment: 2000, interestRate: 7, nextPaymentDate: "2026-07-20", status: "active", createdAt: "2026-01-01"
    } as DebtItem;

    it("dolicza ratę kredytu z najbliższym przyszłym terminem", () => {
      const summary = getFixedCostHubData(createMockProfile({ payments: [], debts: [debt] }), [], "2026-08-15");
      expect(summary.monthlyTotal).toBe(2000);
      expect(summary.items[0]).toMatchObject({ source: "debt", nextDueDate: "2026-08-20", status: "active" });
    });

    it("nie liczy raty drugi raz, gdy jest też rachunkiem, ani raty zamkniętego kredytu", () => {
      expect(monthlyTotal([pay({ name: "Rata hipoteki", amount: 2050, repeat: "monthly" })], { debts: [debt] })).toBe(2050);
      expect(monthlyTotal([], { debts: [{ ...debt, status: "closed" }] })).toBe(0);
    });
  });

  describe("summarizeFixedCosts & getFixedCostHubData", () => {
    it("computes monthly and yearly totals, item breakdown and nearest upcoming payment", () => {
      const profile = createMockProfile();
      const summary = getFixedCostHubData(profile, [], "2026-08-15");

      // Netflix (60/mc) + Czynsz (2400/mc) + PGE (180/mc) = 2640/mc
      expect(summary.monthlyTotal).toBe(2640);
      expect(summary.yearlyTotal).toBe(2640 * 12);
      expect(summary.activeCount).toBe(3);
      expect(summary.subscriptionsCount).toBe(1); // Netflix
      expect(summary.billsCount).toBe(2); // Czynsz, PGE

      // Nearest unpaid item from 2026-08-15 is Netflix on 2026-08-25 (since PGE is already paid)
      expect(summary.nextUpcomingItem?.name).toBe("Netflix Premium");
      expect(summary.nextUpcomingItem?.nextDueDate).toBe("2026-08-25");
    });

    it("handles empty state cleanly", () => {
      const emptySummary = getFixedCostHubData(null);
      expect(emptySummary.monthlyTotal).toBe(0);
      expect(emptySummary.yearlyTotal).toBe(0);
      expect(emptySummary.activeCount).toBe(0);
      expect(emptySummary.nextUpcomingItem).toBeNull();
      expect(emptySummary.items).toEqual([]);
    });
  });
});
