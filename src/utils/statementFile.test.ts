import { describe, expect, it } from "vitest";
import { statementFileName } from "./statementFile";

describe("nazwa udostępnionego wyciągu", () => {
  it("zostawia nazwę z rozszerzeniem, które czyta import", () => {
    expect(statementFileName("Wyciag.PDF", "application/octet-stream")).toBe("Wyciag.PDF");
  });

  it("dopisuje rozszerzenie z typu, gdy aplikacja go nie podała", () => {
    expect(statementFileName("historia", "text/csv; charset=utf-8")).toBe("historia.csv");
    expect(statementFileName(null, "application/pdf")).toBe("wyciag.pdf");
  });

  it("odrzuca pliki, które nie są wyciągiem", () => {
    expect(statementFileName("arkusz.xls", "application/vnd.ms-excel")).toBeNull();
    expect(statementFileName("kopia.json", "application/octet-stream")).toBeNull();
    expect(statementFileName("plik", "application/octet-stream")).toBeNull();
    expect(statementFileName(null, null)).toBeNull();
  });
});
