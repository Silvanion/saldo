import { describe, expect, it } from "vitest";
import { normalizeDecimalText } from "./decimalComma";

describe("normalizeDecimalText", () => {
  it.each([
    [",", "."],
    ["19,99", "19.99"],
    ["1 234,56", "1234.56"],
    ["1\u00a0234,56", "1234.56"],
    ["1.234,56", "1234.56"],
    ["1,234.56", "1234.56"],
    ["-7,5", "-7.5"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeDecimalText(input)).toBe(expected);
  });
});
