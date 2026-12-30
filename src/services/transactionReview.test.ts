import { describe, expect, it } from "vitest";
import type { Transaction } from "../types";
import { TRANSFER_CATEGORY } from "../utils/categories";
import { findManualMatches, findOwnTransferPairs, findRecordedTransfer, groupUncategorized, mergeManualEntry, mergeOwnTransfer } from "./transactionReview";

const accounts = [{ id: "a", name: "Osobiste" }, { id: "b", name: "Oszczędności" }] as any;

const tx = (id: string, patch: Partial<Transaction>): Transaction => ({
  id,
  name: "Przelew",
  amount: 300,
  type: "expense",
  category: "Inne",
  account: "Osobiste",
  isoDate: "2026-12-10",
  currency: "PLN",
  ...patch
});
const outgoing = tx("out", {});
const incoming = tx("in", { type: "income", account: "Oszczędności", isoDate: "2026-12-11" });
const pairIds = (transactions: Transaction[], ownAccounts = accounts) =>
  findOwnTransferPairs({ accounts: ownAccounts, transactions }).map(({ expense, income }) => [expense.id, income.id]);

describe("findOwnTransferPairs", () => {
  it("paruje wydatek z wpływem tej samej kwoty na drugim własnym koncie", () => {
    expect(pairIds([incoming, outgoing])).toEqual([["out", "in"]]);
  });

  it.each([
    ["inna kwota", { amount: 300.01 }],
    ["inna waluta", { currency: "EUR" as const }],
    ["to samo konto", { account: "Osobiste" }],
    ["konto spoza profilu", { account: "Konto sąsiada" }],
    ["wpływ 5 dni później", { isoDate: "2026-12-15" }],
    ["wpływ 2 dni wcześniej", { isoDate: "2026-12-08" }]
  ])("nie paruje: %s", (_reason, patch) => {
    expect(pairIds([outgoing, { ...incoming, ...patch }])).toEqual([]);
  });

  it("pomija spłaty długów, opłacone rachunki i odrzucone pary", () => {
    expect(pairIds([{ ...outgoing, debtId: "d" }, incoming])).toEqual([]);
    expect(pairIds([{ ...outgoing, sourcePaymentId: "p" }, incoming])).toEqual([]);
    expect(pairIds([{ ...outgoing, notTransferWith: ["in"] }, incoming])).toEqual([]);
  });

  it("każdy wpis trafia do jednej pary, a wygrywa najbliższa data", () => {
    const later = { ...outgoing, id: "out-2", isoDate: "2026-12-11" };
    expect(pairIds([outgoing, later, incoming])).toEqual([["out-2", "in"]]);
  });
});

describe("mergeOwnTransfer", () => {
  it("robi jeden przelew bez pól wydatku i z tagami obu stron", () => {
    const merged = mergeOwnTransfer({
      expense: { ...outgoing, needsReview: true, paidBy: "me", splitMode: "equal", tags: ["a"] },
      income: { ...incoming, tags: ["a", "b"] }
    });
    expect(merged).toMatchObject({
      id: "out",
      type: "transfer",
      category: TRANSFER_CATEGORY,
      account: "Osobiste",
      toAccount: "Oszczędności",
      isoDate: "2026-12-10",
      incomeSideDate: "2026-12-11",
      tags: ["a", "b"]
    });
    expect(merged).not.toHaveProperty("needsReview");
    expect(merged).not.toHaveProperty("paidBy");
    expect(merged).not.toHaveProperty("splitMode");
  });
});

describe("findRecordedTransfer", () => {
  const merged = mergeOwnTransfer({ expense: outgoing, income: incoming });

  it("rozpoznaje obie strony połączonego przelewu przy ponownym imporcie", () => {
    expect(findRecordedTransfer(outgoing, "Osobiste", [merged])?.id).toBe("out");
    expect(findRecordedTransfer(incoming, "Oszczędności", [merged])?.id).toBe("out");
  });

  it("zakup za tę samą kwotę co przelew na cele mBanku nie jest jego powtórzeniem", () => {
    expect(findRecordedTransfer(outgoing, "Osobiste", [{ ...merged, toAccount: "Cele mBank" }])).toBeUndefined();
  });

  it("nie myli strony, konta ani odległej daty", () => {
    expect(findRecordedTransfer(incoming, "Osobiste", [merged])).toBeUndefined();
    expect(findRecordedTransfer(outgoing, "Oszczędności", [merged])).toBeUndefined();
    expect(findRecordedTransfer({ ...incoming, isoDate: "2026-12-14" }, "Oszczędności", [merged])).toBeUndefined();
  });

  it("rozpoznaje wpływ z przelewu wpisanego ręcznie, zaksięgowany kilka dni później", () => {
    const { incomeSideDate: _date, ...manual } = merged;
    expect(findRecordedTransfer({ ...incoming, isoDate: "2026-12-14" }, "Oszczędności", [manual])?.id).toBe("out");
  });
});

describe("groupUncategorized", () => {
  it("grupuje po nazwie i rodzaju tylko niesprawdzone wpisy w kategorii Inne", () => {
    const groups = groupUncategorized([
      tx("1", { name: "Sklep Żabka", needsReview: true }),
      tx("2", { name: "SKLEP ŻABKA", needsReview: true }),
      tx("3", { name: "Sklep Żabka", needsReview: true, type: "income" }),
      tx("4", { name: "Sklep Żabka", needsReview: true, category: "Żywność" }),
      tx("5", { name: "Sklep Żabka" })
    ]);
    expect(groups.map((group) => group.transactions.map((t) => t.id))).toEqual([["1", "2"], ["3"]]);
  });
});

describe("findManualMatches", () => {
  const row = (id: string, patch: Partial<Transaction> = {}) => tx(id, { name: "BIEDRONKA 1234", amount: 54.2, rawSource: "a | b", ...patch });
  const entry = (id: string, patch: Partial<Transaction> = {}) => tx(id, { name: "Zakupy", amount: 54.2, category: "Żywność", ...patch });
  const ids = (rows: Transaction[], existing: Transaction[], taken: string[] = []) =>
    findManualMatches(rows, "Osobiste", existing, new Set(taken)).map((match) => [match.row.id, match.entry.id]);

  it("pyta o ręczny wpis z tą samą kwotą i inną nazwą, także zaksięgowany po weekendzie", () => {
    expect(ids([row("r")], [entry("m")])).toEqual([["r", "m"]]);
    expect(ids([row("r", { isoDate: "2026-12-14" })], [entry("m")])).toEqual([["r", "m"]]);
  });

  it.each([
    ["za późno zaksięgowany", { isoDate: "2026-12-05" }],
    ["inna kwota", { amount: 54.21 }],
    ["inne konto", { account: "Oszczędności" }],
    ["inna waluta", { currency: "EUR" as const }],
    ["przychód", { type: "income" as const }],
    ["wpis z wyciągu", { sourceFile: "wyciag.csv" }],
    ["wpis cykliczny", { recurringRuleId: "r1" }],
    ["opłacony rachunek", { sourcePaymentId: "p1" }],
    ["część podzielonego wpisu", { splitFrom: { id: "x", amount: 100 } }]
  ])("nie pyta: %s", (_name, patch) => {
    expect(ids([row("r")], [entry("m", patch)])).toEqual([]);
  });

  it("nie pyta o wpis z PDF bez opisu źródła ani o wpis rozpoznany wcześniej", () => {
    expect(ids([row("r")], [entry("tx-pdf-1-a")])).toEqual([]);
    expect(ids([row("r")], [entry("m")], ["m"])).toEqual([]);
  });

  it("jeden wpis odpowiada jednej operacji, a wygrywa najbliższa data", () => {
    const rows = [row("later", { isoDate: "2026-12-12" }), row("sameDay")];
    expect(ids(rows, [entry("m")])).toEqual([["sameDay", "m"]]);
    expect(ids(rows, [entry("m"), entry("m2", { isoDate: "2026-12-11" })])).toEqual([["sameDay", "m"], ["later", "m2"]]);
  });

  it("połączony wpis ma dane banku, a zachowuje id, kategorię, tagi i kredyt", () => {
    const merged = mergeManualEntry({
      row: row("r", { isoDate: "2026-12-12", sourceFile: "wyciag.csv", category: "Transport" }),
      entry: entry("m", { tags: ["dom"], debtId: "d1", paidBy: "partner" })
    });
    expect(merged).toMatchObject({
      id: "m", name: "BIEDRONKA 1234", isoDate: "2026-12-12", rawSource: "a | b", sourceFile: "wyciag.csv",
      category: "Żywność", tags: ["dom"], debtId: "d1", paidBy: "partner"
    });
  });

  it("gdy wpis nie miał kategorii, bierze ją z wyciągu", () => {
    const uncategorized = entry("m", { category: "Inne", needsReview: true });
    expect(mergeManualEntry({ row: row("r", { category: "Transport" }), entry: uncategorized })).not.toHaveProperty("needsReview");
    expect(mergeManualEntry({ row: row("r"), entry: uncategorized })).toMatchObject({ category: "Inne", needsReview: true });
  });
});
