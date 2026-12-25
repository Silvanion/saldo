import { describe, expect, it } from "vitest";
import { includesText } from "./text";

describe("includesText", () => {
  it("znajduje polskie słowa wpisane bez znaków i odwrotnie", () => {
    expect(includesText("Żabka Łódź", "zabka")).toBe(true);
    expect(includesText("Żabka Łódź", "lodz")).toBe(true);
    expect(includesText("Zabka Lodz", "żabka łódź")).toBe(true);
    expect(includesText("Biedronka", "żabka")).toBe(false);
    expect(includesText(undefined, "a")).toBe(false);
  });
});
