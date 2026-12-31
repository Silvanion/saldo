import { describe, expect, it } from "vitest";
import type { BankAccount, Transaction } from "../types";
import { calculateAccountBalance, calculateTotalBalance, keepStatedBalances, OUTSIDE_ACCOUNT, withBalanceDate } from "./accountBalances";

const account: BankAccount = {
  id: "a", name: "Konto", bankName: "", hasCreditLimit: false, creditLimit: 0, openingBalance: 5000.5, balanceDate: "2026-12-29"
};
const tx = (id: string, amount: number, type: Transaction["type"], isoDate: string, patch: Partial<Transaction> = {}): Transaction => ({
  id, name: id, category: "Inne", account: "Konto", amount, type, isoDate, currency: "PLN", ...patch
});
const profileWith = (transactions: Transaction[], accounts = [account]) => ({ currency: "PLN" as const, accounts, transactions });
type TestProfile = ReturnType<typeof profileWith>;

const change = (before: TestProfile, after: TestProfile): TestProfile => ({ ...after, accounts: keepStatedBalances(before, after)! });
const balance = (profile: TestProfile, id = "a") => calculateAccountBalance(profile, profile.accounts.find((acc) => acc.id === id)!);

describe("stan konta przepisany z banku", () => {
  const empty = profileWith([]);
  const older = [tx("pensja", 9200, "income", "2026-12-10"), tx("zakupy", 3048.14, "expense", "2026-12-29")];

  it("nie zmienia się po imporcie operacji, które już obejmuje", () => {
    const imported = change(empty, profileWith(older));
    expect(balance(imported)).toBe(5000.5);
    expect(calculateTotalBalance(imported)).toBe(5000.5);
    // Historia przed importem jest teraz znana: 5000,50 − 9200 + 3048,14.
    expect(calculateTotalBalance(imported, "2026-12-09")).toBeCloseTo(-1151.36, 2);
  });

  it("zmienia się o operacje późniejsze", () => {
    expect(balance(change(empty, profileWith([...older, tx("kawa", 12, "expense", "2026-12-30")])))).toBe(4988.5);
  });

  it("wraca do tego samego po usunięciu zaimportowanych wpisów i po zmianie kwoty starego wpisu", () => {
    const imported = change(empty, profileWith(older));
    const edited = change(imported, { ...imported, transactions: older.map((t) => ({ ...t, amount: t.amount * 2 })) });
    expect(balance(edited)).toBe(5000.5);
    const removed = change(edited, { ...edited, transactions: [] });
    expect(balance(removed)).toBe(5000.5);
    expect(removed.accounts[0].openingBalance).toBe(5000.5);
  });

  it("chroni oba konta przelewu własnego i liczy w walucie konta", () => {
    const savings: BankAccount = { ...account, id: "b", name: "Oszczędności", openingBalance: 100 };
    const start = profileWith([], [account, savings]);
    const moved = change(start, { ...start, transactions: [tx("p", 700, "transfer", "2026-12-20", { toAccount: "Oszczędności" })] });
    expect([balance(moved), balance(moved, "b")]).toEqual([5000.5, 100]);
  });

  it("nie rusza konta przy zmianie jego nazwy ani konta bez podanego dnia", () => {
    const imported = change(empty, profileWith(older));
    const renamed = { ...imported, accounts: [{ ...imported.accounts[0], name: "Nowe" }], transactions: older.map((t) => ({ ...t, account: "Nowe" })) };
    expect(change(imported, renamed).accounts).toBe(renamed.accounts);

    const legacy = profileWith([], [{ ...account, balanceDate: undefined }]);
    expect(balance(change(legacy, { ...legacy, transactions: older }))).toBeCloseTo(11152.36, 2);
  });

  it("dzień podany przy imporcie dotyczy tylko nowych operacji", () => {
    const legacy = profileWith([tx("stary", 100, "expense", "2026-12-01")], [{ ...account, balanceDate: undefined }]);
    const accounts = withBalanceDate(legacy.accounts, { account: "konto", balanceDate: "2026-12-29" })!;
    const imported = change(legacy, { ...legacy, accounts, transactions: [...older, ...legacy.transactions] });
    expect(balance(imported)).toBe(balance(legacy));
  });
});

describe("wpis opłacony spoza kont w Saldo", () => {
  it("nie zmienia stanu konta ani łącznego salda", () => {
    const profile = profileWith([
      tx("partner", 300, "expense", "2026-12-30", { account: OUTSIDE_ACCOUNT, paidBy: "partner" }),
      tx("ja", 100, "expense", "2026-12-30", { paidBy: "me" })
    ]);
    expect(balance(profile)).toBe(4900.5);
    expect(calculateTotalBalance(profile)).toBe(4900.5);
  });

  it("wydatek partnera z konta prowadzonego w Saldo dalej je zmniejsza", () => {
    expect(balance(profileWith([tx("partner", 300, "expense", "2026-12-30", { paidBy: "partner" })]))).toBe(4700.5);
  });
});
