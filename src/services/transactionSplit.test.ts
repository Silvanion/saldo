import { describe, expect, it } from "vitest";
import type { Transaction } from "../types";
import { checkDuplicate } from "./duplicateDetector";
import { findRecordedSplit } from "./transactionReview";
import { splitRemainder, splitTransaction } from "./transactionSplit";

const receipt: Transaction = {
  id: "paragon",
  name: "Market",
  amount: 100.1,
  type: "expense",
  category: "Żywność",
  account: "Osobiste",
  isoDate: "2026-12-10",
  currency: "PLN",
  tags: ["dom"],
  balanceAfter: 500
};

describe("splitTransaction", () => {
  const parts = splitTransaction(receipt, [{ category: "Zdrowie", amount: 33.3 }, { category: "Inne", amount: 33.4 }]);

  it("rozdziela całą kwotę co do grosza i zachowuje wspólne dane", () => {
    expect(parts.map(({ category, amount }) => [category, amount])).toEqual([["Żywność", 33.4], ["Zdrowie", 33.3], ["Inne", 33.4]]);
    expect(parts[0].id).toBe("paragon");
    expect(new Set(parts.map((part) => part.id)).size).toBe(3);
    for (const part of parts) {
      expect(part).toMatchObject({ name: "Market", isoDate: "2026-12-10", tags: ["dom"], splitFrom: { id: "paragon", amount: 100.1 } });
      expect(part).not.toHaveProperty("balanceAfter");
    }
  });

  it("ponowny podział części pamięta pierwotną całość", () => {
    const [again] = splitTransaction(parts[1], [{ category: "Inne", amount: 1 }]);
    expect(again.splitFrom).toEqual({ id: "paragon", amount: 100.1 });
  });

  it("równe części nie są duplikatami, a ponowny import całości jest rozpoznany", () => {
    expect(checkDuplicate(parts[2], [parts[0]]).isLikelyDuplicate).toBe(false);
    const row = { ...receipt, id: "import" };
    expect(findRecordedSplit(row, "Osobiste", parts)?.id).toBe("paragon");
    expect(findRecordedSplit(row, "Inne konto", parts)).toBeUndefined();
    expect(findRecordedSplit({ ...row, amount: 33.4 }, "Osobiste", parts)).toBeUndefined();
  });
});

it("splitRemainder liczy w groszach", () => {
  expect(splitRemainder(0.3, [{ category: "Inne", amount: 0.1 }, { category: "Inne", amount: 0.2 }])).toBe(0);
});
