import { describe, expect, it } from "vitest";
import type { BankAccount, Profile, SmartRule, Transaction } from "../types";
import { generateBudgetCsvContent } from "../utils/csv";
import { validateAndMigrateState } from "../utils/stateMigration";
import { calculateTotalBalance, updateRemovedAccounts } from "./accountBalances";
import { autoCategorizeDetailed } from "./autoCategorizer";
import { FALLBACK_RATES, profileNeedsExchangeRates } from "./currencyService";
import { runDataAudit } from "./dataAuditor";
import { getActiveWordRules, getCategoryRules, listWordRules, saveListedRules } from "./smartRules";
import { findAutoRecorded } from "./transactionReview";

const acc = (name: string, openingBalance = 0): BankAccount => ({ id: name, name, bankName: "", hasCreditLimit: false, creditLimit: 0, openingBalance });
const tx = (id: string, extra: Partial<Transaction>): Transaction => ({
  id, name: id, category: "Inne", account: "A", amount: 100, type: "expense", isoDate: "2026-12-10", currency: "PLN", ...extra
});
const profile = (extra: Partial<Profile>): Profile => ({
  id: "p", name: "Test", kind: "personal", transactions: [], payments: [], goals: [], investments: [], budgets: {}, currency: "PLN", ...extra
});
const smart = (id: string, value: string, category: string, extra: Partial<SmartRule> = {}): SmartRule => ({
  id, name: id, enabled: true, priority: 1, createdAt: "2026-01-01",
  condition: { field: "name", operator: "contains", value }, action: { type: "setCategory", categoryId: category }, ...extra
});

describe("usunięte konto", () => {
  const before = profile({
    accounts: [acc("A", 1000), acc("B", 5000)],
    transactions: [tx("czynsz", { account: "B", amount: 3000 }), tx("pensja", { type: "income", amount: 500 }), tx("przelew", { type: "transfer", amount: 200, toAccount: "B" })]
  });
  const remove = (p: Profile, accounts: BankAccount[]) => ({ ...p, accounts, removedAccounts: updateRemovedAccounts(p, accounts) });

  it("zabiera z sumy całe swoje saldo, a przelew na nie dalej zmniejsza drugie konto", () => {
    expect(calculateTotalBalance(before)).toBe(3500);
    const after = remove(before, [before.accounts![0]]);
    expect(after.removedAccounts).toEqual(["B"]);
    expect(calculateTotalBalance(after)).toBe(1300);
  });

  it("dodane ponownie pod tą samą nazwą wraca do sumy", () => {
    const after = remove(remove(before, [before.accounts![0]]), before.accounts!);
    expect(after.removedAccounts).toEqual([]);
    expect(calculateTotalBalance(after)).toBe(3500);
  });

  it("wpisy bez konta na liście, które nigdy nie było usunięte, liczą się jak dotąd", () => {
    expect(calculateTotalBalance(profile({ accounts: [acc("A", 1000)], transactions: [tx("x", { account: "Konto główne" })] }))).toBe(900);
  });

  it("lista przetrwa wczytanie danych, a Doktor Saldo nie proponuje przepisania wpisów", () => {
    const after = remove(before, [before.accounts![0]]);
    const loaded = validateAndMigrateState({ profiles: [after], activeProfileId: "p" }).profiles[0];
    expect(loaded.removedAccounts).toEqual(["B"]);
    expect(runDataAudit(after).issues.filter((issue) => issue.type === "orphaned_account")).toEqual([]);
  });
});

describe("jedna lista reguł kategorii", () => {
  const p = profile({ smartRules: [smart("s1", "zoolandia", "Zdrowie"), smart("s2", "kino", "Rozrywka", { enabled: false })], transactionRules: [{ id: "t1", pattern: "Orlen", category: "Transport" }] });

  it("łączy reguły z obu dawnych miejsc", () => {
    expect(getCategoryRules(p).map((r) => r.id)).toEqual(["s1", "s2", "t1"]);
    expect(listWordRules(p).map((r) => [r.pattern, r.enabled])).toEqual(expect.arrayContaining([["zoolandia", undefined], ["kino", false], ["Orlen", undefined]]));
  });

  it("import używa zapamiętanej reguły, a pomija wyłączoną", () => {
    const rules = getActiveWordRules(p);
    expect(autoCategorizeDetailed("ZOOLANDIA KRAKÓW 12", { rules }).category).toBe("Zdrowie");
    expect(rules.map((r) => r.pattern)).not.toContain("kino");
  });

  it("zapis listy z Ustawień usuwa, dodaje i zachowuje reguły spoza listy", () => {
    const withAmount = { ...p, smartRules: [...p.smartRules!, smart("kwota", "100", "Inne", { condition: { field: "amount", operator: "greaterThan", value: "100" } })] };
    const listed = listWordRules(withAmount).filter((r) => r.id !== "s1");
    const saved = saveListedRules(withAmount, [...listed, { id: "n1", pattern: "ikea", category: "Dom i rachunki" }]);
    expect(saved.map((r) => r.id).sort()).toEqual(["kwota", "n1", "s2", "t1"]);
    expect(saved.find((r) => r.id === "s2")?.enabled).toBe(false);
  });
});

describe("słownik kategorii", () => {
  it.each([
    ["Wypłata z bankomatu", "Inne"], ["PLAYSTATION NETWORK", "Rozrywka"], ["PLAY S.A.", "Dom i rachunki"], ["ROBI Sp. z o.o.", "Inne"],
    ["OBI Gdańsk", "Dom i rachunki"], ["SPARKASSE", "Inne"], ["Lekier Jan", "Inne"], ["ŻABKA Z1234", "Żywność"], ["zabka", "Żywność"],
    ["McDonalds 12", "Rozrywka"], ["Restauracja Pod Lipą", "Rozrywka"], ["UBER *EATS", "Rozrywka"], ["UBER *TRIP", "Transport"], ["Paliwo", "Transport"], ["BP Kraków", "Transport"]
  ])("%s → %s", (name, category) => {
    expect(autoCategorizeDetailed(name, { type: "expense" }).category).toBe(category);
  });

  it("wpływ nadal dostaje kategorię wynagrodzenia", () => {
    expect(autoCategorizeDetailed("Wypłata grudzień", { type: "income" }).category).toBe("Wynagrodzenie");
  });
});

describe("waluty", () => {
  it("konto, rzecz i reguła w obcej walucie wymagają kursów", () => {
    expect(profileNeedsExchangeRates(profile({ accounts: [{ ...acc("E"), currency: "EUR" }] }))).toBe(true);
    expect(profileNeedsExchangeRates({ currency: "PLN", ownedAssets: [{ currency: "EUR" }] })).toBe(true);
    expect(profileNeedsExchangeRates({ currency: "PLN", recurringRules: [{ currency: "EUR" }] })).toBe(true);
    expect(profileNeedsExchangeRates(profile({ accounts: [acc("A")] }))).toBe(false);
  });

  it("eksport budżetu przelicza wydatek na walutę profilu", () => {
    localStorage.clear();
    const csv = generateBudgetCsvContent(profile({ transactions: [tx("e", { category: "Żywność", currency: "EUR" })] }), 2026, 11);
    expect(csv).toContain(`Żywność,0.00,${(100 * FALLBACK_RATES.EUR).toFixed(2)}`);
  });
});

describe("wpis zapisany wcześniej przez Saldo", () => {
  const recorded = tx("abonament", { name: "Streaming wideo", amount: 49, recurringRuleId: "r" });
  const row = (id: string, extra: Partial<Transaction> = {}) => tx(id, { name: "NETFLIX.COM", amount: 49, isoDate: "2026-12-12", ...extra });
  it("jest rozpoznany mimo innej nazwy z banku", () => {
    expect(findAutoRecorded(row("a"), "A", [recorded], new Set())?.id).toBe("abonament");
    expect(findAutoRecorded(row("a"), "A", [{ ...recorded, recurringRuleId: undefined, sourcePaymentId: "p" }], new Set())?.id).toBe("abonament");
  });
  it("nie pasuje do innego konta, kwoty, odległej daty, zwykłego wpisu ani drugi raz", () => {
    expect(findAutoRecorded(row("a"), "B", [recorded], new Set())).toBeUndefined();
    expect(findAutoRecorded(row("a", { amount: 50 }), "A", [recorded], new Set())).toBeUndefined();
    expect(findAutoRecorded(row("a", { isoDate: "2026-12-20" }), "A", [recorded], new Set())).toBeUndefined();
    expect(findAutoRecorded(row("a"), "A", [{ ...recorded, recurringRuleId: undefined }], new Set())).toBeUndefined();
    expect(findAutoRecorded(row("a"), "A", [recorded], new Set(["abonament"]))).toBeUndefined();
  });
});
