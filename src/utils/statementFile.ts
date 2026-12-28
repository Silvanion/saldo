const STATEMENT_EXTENSION = /\.(csv|txt|pdf|sta|mt940|940|xml|ofx|qfx)$/i;

const EXTENSION_BY_TYPE: Record<string, string> = {
  "application/pdf": ".pdf",
  "text/csv": ".csv",
  "text/comma-separated-values": ".csv",
  "application/csv": ".csv",
  "application/vnd.ms-excel": ".csv",
  "text/xml": ".xml",
  "application/xml": ".xml",
  "application/x-ofx": ".ofx",
  "text/plain": ".txt"
};

export const isStatementFileName = (name: string): boolean => STATEMENT_EXTENSION.test(name);

/** Nazwa, po której import rozpozna format. Aplikacje często udostępniają plik bez rozszerzenia; `null` = to nie wyciąg. */
export function statementFileName(name: string | null | undefined, mimeType: string | null | undefined): string | null {
  if (name && isStatementFileName(name)) return name;
  // Inne rozszerzenie mówi o pliku więcej niż typ: .xls bywa podpisany tak samo jak CSV.
  if (name && /\.[a-z0-9]{2,5}$/i.test(name)) return null;
  const extension = EXTENSION_BY_TYPE[mimeType?.split(";")[0].trim().toLowerCase() ?? ""];
  return extension ? `${name || "wyciag"}${extension}` : null;
}
