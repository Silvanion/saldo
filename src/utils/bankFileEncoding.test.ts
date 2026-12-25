import { describe, expect, it } from "vitest";
import { decodeBankFile } from "./bankFileEncoding";

const TEXT = "Zażółć gęślą jaźń";
const hex = (bytes: string) => Uint8Array.from(bytes.split(" "), (byte) => parseInt(byte, 16)).buffer;

describe("decodeBankFile", () => {
  it.each([
    ["Windows-1250 (CSV z mBanku)", "5a 61 bf f3 b3 e6 20 67 ea 9c 6c b9 20 6a 61 9f f1"],
    ["ISO 8859-2 (MT940 z mBanku)", "5a 61 bf f3 b3 e6 20 67 ea b6 6c b1 20 6a 61 bc f1"],
    ["CP852 (MT940 z PKO BP, ING, Millennium)", "5a 61 be a2 88 86 20 67 a9 98 6c a5 20 6a 61 ab e4"]
  ])("odczytuje polskie znaki w %s", (_encoding, bytes) => {
    expect(decodeBankFile(hex(bytes))).toBe(TEXT);
  });

  it("odczytuje UTF-8", () => {
    expect(decodeBankFile(new TextEncoder().encode(TEXT).buffer as ArrayBuffer)).toBe(TEXT);
  });
});
