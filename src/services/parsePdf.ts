import { SupportedCurrency, Transaction, TransactionRule } from "../types";
import { autoCategorizeTransaction, iconByCategory } from "../utils";
import { parseCsvAmount, parseCsvDate, type RejectedCsvRow } from "./parseCsv";
import { detectDirection, matchDirectionValue, type ImportDirectionInfo } from "./directionDetector";
import { generateEntityId } from "../utils/id";
import { validateTransactionsBalanceContinuity } from "./balanceValidator";
import { parseAliorPdfText } from "./aliorImport";
import { parseZenPdfText, zenName, zenImportHint, zenOwnerFromText } from "./zenImport";
import type { ImportHint } from "./importHints";

// A too-large or too-long PDF (an adversarial file, or a merged multi-year
// statement) could otherwise hang the import UI indefinitely with no
// progress indicator or cancel button.
const MAX_PDF_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50MB
const MAX_TEXT_EXTRACTION_PAGES = 100;

function assertPdfFileSizeOk(file: File): void {
  if (file.size > MAX_PDF_FILE_SIZE_BYTES) {
    throw new Error(`Plik PDF jest za duży (maks. ${MAX_PDF_FILE_SIZE_BYTES / (1024 * 1024)}MB). Podziel wyciąg na mniejsze części.`);
  }
}

const DATE_IN_ROW = /\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b|\b\d{4}[./-]\d{1,2}[./-]\d{1,2}\b/;
const DATE_IN_ROW_GLOBAL = /\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b|\b\d{4}[./-]\d{1,2}[./-]\d{1,2}\b/g;

/** Zakresy dat: np. "01.10-02.12.2025", "01.10–02.12", "01.10 - 02.12.2025", "od 01.10 do 02.12" */
const DATE_RANGE_REGEX = /(?:\bod\s+)?\b\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?\s*(?:[-–—]|(?:\bdo\b))\s*\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?\b/gi;

/** Okresy miesięczne: np. "za 08.2025", "10.2025" */
const MONTH_YEAR_REGEX = /(?:\bza\s+)?\b(?:0?[1-9]|1[0-2])[./]\d{4}\b/gi;

/** Pozostałości po zakresach dat ze znakiem myślnika: np. "01.10-", "-04.11" */
const DANGLING_DATE_HYPHEN_REGEX = /\b\d{1,2}[./]\d{1,2}\s*[-–—]|[-–—]\s*\d{1,2}[./]\d{1,2}\b/g;

/**
 * Regex kwoty transakcji w wierszu wyciągu.
 * Wymaga granicy liczbowej/datowej przed i po kwocie:
 * - Nie dopasowuje fragmentu 4-cyfrowego roku (np. 2025 nie staje się 20,25)
 * - Wymaga (?!\d) po groszach, aby nie dopasować daty jako kwoty z uciętą końcówką
 * - Grupuje tysiące po trzy cyfry, żeby numer przed kwotą („BIEDRONKA 1234 45,00”) nie dał 123445,00
 */
const AMOUNT_IN_ROW = /(?<![\d./-])(?:[-−+]?\(?(?:\d{1,3}(?:[\s.,]\d{3})+|\d+)[.,]\d{2}\)?)(?:\s?(?:PLN|EUR|USD|GBP|CHF|zł))?(?:\s?[-−](?!\d))?(?![./\d])/gi;

/** Wiersze podsumowań i stopki: kończą opis operacji, a ich kwoty nie są operacjami. */
const SUMMARY_LINE = /^(saldo (początkowe|końcowe|poprzednie|otwarcia|zamknięcia|na dzień)|sum[ay] |razem\b|obroty\b|stron[ay] \d|(niniejszy )?dokument (ma |nie |sporządzon|wygenerowan|elektroniczn))/i;
const OPENING_BALANCE_LINE = /^saldo (początkowe|poprzednie|otwarcia)/i;

const PDF_CURRENCIES: SupportedCurrency[] = ["PLN", "EUR", "USD", "GBP", "CHF"];

const signedCents = ({ amount, isNegative }: { amount: number; isNegative: boolean }) =>
  Math.round(amount * 100) * (isNegative ? -1 : 1);

interface PdfCandidate {
  numbers: string[];
  amountText?: string;
  parsedAmount: { amount: number; isNegative: boolean } | null;
  balanceAfter?: number;
  balanceDirection?: "income" | "expense";
}

/** „12 345,00” może być numerem sklepu i kwotą 345,00. */
const amountReadings = (text: string) => {
  const readings = [text];
  for (let rest = text; /^\d{1,3}\s\d{3}/.test(rest); ) {
    rest = rest.replace(/^\d{1,3}\s/, "");
    readings.push(rest);
  }
  return readings;
};

/**
 * Kwota operacji to różnica kolejnych sald, więc saldo rozstrzyga, która liczba w wierszu jest kwotą
 * i w którą stronę poszły pieniądze. Wiersze, które się z saldem nie zgadzają, zostają bez zmian.
 */
function applyBalanceChanges(rows: PdfCandidate[], opening?: number): void {
  const hasMinus = rows.some((row) => row.parsedAmount?.isNegative);

  const solve = (ordered: PdfCandidate[]) => {
    let previous = opening === undefined ? undefined : Math.round(opening * 100);
    return ordered.flatMap((row) => {
      const before = previous;
      const fallback = row.balanceAfter === undefined ? undefined : Math.round(row.balanceAfter * 100);
      previous = fallback;
      if (before === undefined) return [];
      for (let i = 0; i < row.numbers.length - 1; i++) {
        for (const amountText of amountReadings(row.numbers[i])) {
          const amount = parseCsvAmount(amountText);
          if (!amount || amount.amount === 0) continue;
          for (let j = row.numbers.length - 1; j > i; j--) {
            const balance = parseCsvAmount(row.numbers[j]);
            if (!balance) continue;
            const change = signedCents(balance) - before;
            const matches = hasMinus ? change === signedCents(amount) : Math.abs(change) === signedCents(amount);
            if (!matches) continue;
            previous = signedCents(balance);
            return [{ row, amountText, amount, balanceAfter: signedCents(balance) / 100, change }];
          }
        }
      }
      return [];
    });
  };

  // Banki układają operacje od najstarszej albo od najnowszej; właściwa kolejność to ta z większą liczbą zgodnych sald.
  const oldestFirst = solve(rows);
  const newestFirst = solve([...rows].reverse());
  for (const { row, amountText, amount, balanceAfter, change } of newestFirst.length > oldestFirst.length ? newestFirst : oldestFirst) {
    row.amountText = amountText;
    row.parsedAmount = amount;
    row.balanceAfter = balanceAfter;
    row.balanceDirection = change > 0 ? "income" : "expense";
  }
}

export interface PdfImportResult {
  transactions: Transaction[];
  rejectedRows: RejectedCsvRow[];
  extractedText: string;
  /** Ostrzeżenia dla wierszy wyglądających na operacje pomocnicze/przelewy własne (klucz: id transakcji). */
  importHints?: Record<string, ImportHint>;
  /** Skąd wzięła się decyzja o kierunku dla każdej zaimportowanej transakcji. */
  directions: ImportDirectionInfo[];
  balanceStats?: {
    validContinuity: number;
    warningContinuity: number;
    errorContinuity: number;
  };
}

/**
 * Odtwarza wiersze strony z fragmentów tekstu zwracanych przez pdfjs.
 *
 * Wcześniej wszystkie fragmenty strony były sklejane spacją w jeden ciąg, więc
 * podział na wiersze ginął — z całej strony powstawała JEDNA transakcja o nazwie
 * zawierającej resztę wyciągu. Wiersz wyznaczamy po współrzędnej Y fragmentu,
 * a hasEOL domyka go tam, gdzie PDF wprost kończy linię.
 */
function reconstructPageLines(items: unknown[]): string {
  const chunks: Array<{ str: string; x: number; y: number; hasEOL: boolean }> = [];

  for (const item of items) {
    const candidate = item as { str?: unknown; transform?: unknown; hasEOL?: unknown };
    if (typeof candidate.str !== "string") continue;
    const transform = Array.isArray(candidate.transform) ? candidate.transform : [];
    chunks.push({
      str: candidate.str,
      x: typeof transform[4] === "number" ? transform[4] : 0,
      y: typeof transform[5] === "number" ? transform[5] : 0,
      hasEOL: candidate.hasEOL === true
    });
  }

  // Grupujemy wiersze według współrzędnej pionowej Y (tolerancja ~3px)
  const lineGroups: Array<{ y: number; chunks: typeof chunks }> = [];
  for (const chunk of chunks) {
    let group = lineGroups.find((g) => Math.abs(g.y - chunk.y) <= 3);
    if (!group) {
      group = { y: chunk.y, chunks: [] };
      lineGroups.push(group);
    }
    group.chunks.push(chunk);
  }

  // Sortujemy linie z góry na dół (Y malejąco w układzie współrzędnych PDF)
  lineGroups.sort((a, b) => b.y - a.y);

  const lines: string[] = [];
  for (const group of lineGroups) {
    // W ramach jednego wiersza sortujemy kolumny ściśle od lewej do prawej (X rosnąco),
    // co eliminuje przesunięcia kolumn spowodowane kolejnością renderowania w PDF.
    group.chunks.sort((a, b) => a.x - b.x);
    const lineText = group.chunks
      .map((c) => c.str)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (lineText) {
      lines.push(lineText);
    }
  }

  return lines.join("\n");
}

// pdf.js 6 w przeglądarce wymaga jawnego workerSrc — bez niego każdy import PDF kończył się błędem
// 'No "GlobalWorkerOptions.workerSrc" specified'. W Node/jsdom (testy) nie ma Worker i pdf.js
// korzysta z wbudowanego zastępczego workera, więc tam niczego nie ustawiamy.
export async function loadPdfjs() {
  const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (typeof Worker !== "undefined" && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
    const { default: workerSrc } = await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url");
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;
  }
  return pdfjsLib;
}

export async function extractPdfText(file: File): Promise<string> {
  assertPdfFileSizeOk(file);
  const pdfjsLib = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  // Cleanup lives on the loading task (task.destroy()), not on the resolved
  // PDFDocumentProxy — it has no destroy() of its own.
  const loadingTask = pdfjsLib.getDocument({ data, useWorkerFetch: false });
  const pdfDocument = await loadingTask.promise;

  try {
    const pages: string[] = [];
    const pageCount = Math.min(pdfDocument.numPages, MAX_TEXT_EXTRACTION_PAGES);

    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      const page = await pdfDocument.getPage(pageNumber);
      try {
        const content = await page.getTextContent();
        pages.push(reconstructPageLines(content.items));
      } finally {
        page.cleanup();
      }
    }

    return pages.join("\n").trim();
  } finally {
    // pdf.js keeps the document's internal font/image caches and worker-side
    // buffers alive until explicitly destroyed — without this, importing
    // several PDF statements in one session (e.g. splitting a big statement
    // into monthly files) grows memory usage across the session instead of
    // releasing it promptly.
    await loadingTask.destroy();
  }
}

function buildTransaction(
  name: string,
  amount: number,
  type: Transaction["type"],
  date: string,
  currency: SupportedCurrency,
  account: string,
  rules: TransactionRule[],
  balanceAfter?: number,
  rawSource?: string,
  validationStatus: "VALID" | "NEEDS_REVIEW" | "VALIDATION_ERROR" = "VALID"
): Transaction {
  const categorized = autoCategorizeTransaction(name, rules, "Inne", type);
  return {
    id: generateEntityId('pdf'),
    name: name.trim(),
    amount,
    type,
    isoDate: date,
    category: categorized.category,
    categoryIcon: categorized.categoryIcon || iconByCategory[categorized.category] || "✨",
    account,
    currency,
    balanceAfter,
    rawSource,
    validationStatus
  };
}

export type PdfTableLayout =
  | "KWOTA_THEN_SALDO"
  | "SALDO_THEN_KWOTA"
  | "DEBIT_CREDIT_SALDO"
  | "CREDIT_DEBIT_SALDO"
  | "KWOTA_ONLY"
  | "UNKNOWN";

/**
 * Rozpoznaje układ kolumn w tabeli wyciągu PDF na podstawie wiersza nagłówka.
 * Eliminuje zgadywanie kolejności kolumn (Kwota vs Saldo).
 */
export function detectPdfTableLayout(text: string): {
  layout: PdfTableLayout;
  headerLine?: string;
} {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const lower = line.toLowerCase();
    const hasDate = /data|date/i.test(lower);
    const hasKwota = /kwota|wartość|amount/i.test(lower);
    const hasSaldo = /saldo|stan konta|balance/i.test(lower);
    const hasDebit = /obciążen|wydatek|wydatki|debit/i.test(lower);
    const hasCredit = /uznan|wpływ|wpływy|credit/i.test(lower);
    const hasDesc = /opis|tytuł|szczegóły|treść|details|description/i.test(lower);

    if ((hasDate || hasDesc) && (hasKwota || hasSaldo || (hasDebit && hasCredit))) {
      // 1. Osobne kolumny obciążeń i uznań
      if (hasDebit && hasCredit) {
        const debitPos = lower.search(/obciążen|wydatek|wydatki|debit/i);
        const creditPos = lower.search(/uznan|wpływ|wpływy|credit/i);
        if (debitPos !== -1 && creditPos !== -1) {
          return {
            layout: debitPos < creditPos ? "DEBIT_CREDIT_SALDO" : "CREDIT_DEBIT_SALDO",
            headerLine: line
          };
        }
      }

      // 2. Kolumny Kwota oraz Saldo
      if (hasKwota && hasSaldo) {
        const kwotaPos = lower.search(/kwota|wartość|amount/i);
        const saldoPos = lower.search(/saldo|stan konta|balance/i);
        if (kwotaPos !== -1 && saldoPos !== -1) {
          return {
            layout: kwotaPos < saldoPos ? "KWOTA_THEN_SALDO" : "SALDO_THEN_KWOTA",
            headerLine: line
          };
        }
      }

      // 3. Tylko kwota
      if (hasKwota && !hasSaldo) {
        return { layout: "KWOTA_ONLY", headerLine: line };
      }
    }
  }

  return { layout: "UNKNOWN" };
}

export function parsePdfTransactions(
  text: string,
  options: {
    currency: SupportedCurrency;
    account: string;
    rules: TransactionRule[];
  }
): PdfImportResult {
  const transactions: Transaction[] = [];
  const rejectedRows: PdfImportResult["rejectedRows"] = [];
  const directions: ImportDirectionInfo[] = [];
  // Wyciąg Aliora ma układ blokowy (Nadawca/Odbiorca/Opis w osobnych liniach) — ogólny parser
  // wierszowy sklejał go w nazwy typu "Nadawca: … Numer rachunku …", więc ten układ ma własną ścieżkę.
  const aliorRows = parseAliorPdfText(text);
  if (aliorRows) {
    const importHints: Record<string, ImportHint> = {};
    aliorRows.forEach((row, index) => {
      const isoDate = parseCsvDate(row.date);
      if (!isoDate || row.name.length < 2) {
        rejectedRows.push({ rowIndex: index + 1, reason: "Nie udało się jednoznacznie rozpoznać daty, kwoty lub opisu.", rawText: row.raw });
        return;
      }
      const transaction = buildTransaction(
        row.name,
        Math.abs(row.amount),
        row.amount < 0 ? "expense" : "income",
        isoDate,
        PDF_CURRENCIES.find((currency) => currency === row.currency) || options.currency,
        options.account,
        options.rules,
        undefined,
        row.raw,
        "VALID"
      );
      transactions.push(transaction);
      directions.push({ transactionId: transaction.id, source: "amount-sign", confident: true });
      if (row.hint) importHints[transaction.id] = row.hint;
    });
    return { transactions, rejectedRows, extractedText: text, directions, importHints };
  }

  // Zen: dwie linie na transakcję (data księgowania + typ + kwota + saldo, potem data transakcji + opis).
  const zenRows = parseZenPdfText(text);
  if (zenRows) {
    const importHints: Record<string, ImportHint> = {};
    const owner = zenOwnerFromText(text);
    const supported = PDF_CURRENCIES;
    zenRows.forEach((row, index) => {
      const isoDate = parseCsvDate(row.date);
      const name = zenName(row.description, row.type);
      if (!isoDate || name.length < 2) {
        rejectedRows.push({ rowIndex: index + 1, reason: "Nie udało się jednoznacznie rozpoznać daty, kwoty lub opisu.", rawText: row.raw });
        return;
      }
      const currency = supported.includes(row.currency as SupportedCurrency) ? (row.currency as SupportedCurrency) : options.currency;
      const transaction = buildTransaction(
        name,
        Math.abs(row.amount),
        row.amount < 0 ? "expense" : "income",
        isoDate,
        currency,
        options.account,
        options.rules,
        row.balance,
        row.raw,
        "VALID"
      );
      transactions.push(transaction);
      directions.push({ transactionId: transaction.id, source: "amount-sign", confident: true });
      const hint = zenImportHint(row.type, row.description, owner);
      if (hint) importHints[transaction.id] = hint;
    });
    const { stats: balanceStats } = validateTransactionsBalanceContinuity(transactions);
    return { transactions, rejectedRows, extractedText: text, directions, importHints, balanceStats };
  }

  const operationsIndex = text.search(/\bOperacje\b/i);
  const statementText = operationsIndex >= 0 ? text.slice(operationsIndex) : text;
  
  // Rozpoznanie układu tabeli (pozycja kolumn Kwota vs Saldo w nagłówku)
  let detectedLayout = detectPdfTableLayout(statementText);
  if (detectedLayout.layout === "UNKNOWN" && operationsIndex >= 0) {
    detectedLayout = detectPdfTableLayout(text);
  }
  const isLayoutKnown = detectedLayout.layout !== "UNKNOWN";

  const dateAtLineStart = /^\s*(?:\d{1,2}[./-]\d{1,2}[./-]\d{4}\b|\d{4}[./-]\d{1,2}[./-]\d{1,2}\b)/;
  const lines: string[] = [];
  let currentLine = "";
  let isAfterSummary = false;
  let openingBalance: number | undefined;
  statementText.split(/\r?\n/).forEach((rawLine) => {
    const line = rawLine.trim();
    if (SUMMARY_LINE.test(line) || line === detectedLayout.headerLine) {
      const opening = OPENING_BALANCE_LINE.test(line) ? parseCsvAmount(line.match(AMOUNT_IN_ROW)?.at(-1) || "") : null;
      if (opening) openingBalance = signedCents(opening) / 100;
      // Nad tabelą są dane wyciągu (np. „Okres 01.12.2026 - 31.12.2026”), a nie operacja.
      if (line === detectedLayout.headerLine && !dateAtLineStart.test(currentLine)) currentLine = "";
      isAfterSummary = true;
      return;
    }
    if (dateAtLineStart.test(line)) isAfterSummary = false;
    if (isAfterSummary) return;
    if (dateAtLineStart.test(line) && currentLine.trim()) {
      lines.push(currentLine);
      currentLine = "";
    }
    currentLine += `${currentLine ? " " : ""}${line}`;
  });
  if (currentLine.trim()) lines.push(currentLine);

  const candidates = lines
    .map((raw, index) => {
      const row = raw.replace(/\s+/g, " ").trim();
      if (!row) return null;
      const dateMatch = row.match(DATE_IN_ROW);
      if (!dateMatch) return null;

      const date = parseCsvDate(dateMatch[0]);
      const amountSearchRow = row
        .replace(DATE_RANGE_REGEX, " ")
        .replace(MONTH_YEAR_REGEX, " ")
        .replace(DANGLING_DATE_HYPHEN_REGEX, " ")
        .replace(dateMatch[0], " ")
        .replace(DATE_IN_ROW_GLOBAL, " ");
      const amountMatches = [...amountSearchRow.matchAll(AMOUNT_IN_ROW)]
        .map((m) => m[0].trim())
        .filter((m) => parseCsvAmount(m) !== null);

      let amountMatch: string | undefined = undefined;
      let balanceMatch: string | undefined = undefined;
      let rowStatus: "VALID" | "NEEDS_REVIEW" | "VALIDATION_ERROR" = isLayoutKnown ? "VALID" : "NEEDS_REVIEW";

      const currencyMatches = amountMatches.filter((m) => /(?:PLN|EUR|USD|GBP|zł)/i.test(m));

      if (detectedLayout.layout === "KWOTA_ONLY") {
        // Tabela BEZ kolumny saldo: Nigdy nie twórz balanceAfter!
        balanceMatch = undefined;
        if (currencyMatches.length === 1) {
          amountMatch = currencyMatches[0];
          rowStatus = "VALID";
        } else if (amountMatches.length === 1) {
          amountMatch = amountMatches[0];
          rowStatus = "VALID";
        } else if (currencyMatches.length > 1) {
          // Więcej niż jedno dopasowanie z walutą w KWOTA_ONLY: bierzemy pierwsze, ale oznaczamy do weryfikacji
          amountMatch = currencyMatches[0];
          rowStatus = "NEEDS_REVIEW";
        } else if (amountMatches.length > 1) {
          // Brak waluty, wiele liczb: niejednoznaczne
          amountMatch = amountMatches[0];
          rowStatus = "NEEDS_REVIEW";
        }
      } else if (amountMatches.length >= 2) {
        if (detectedLayout.layout === "SALDO_THEN_KWOTA") {
          // Układ: Saldo znajduje się PRZED kwotą transakcji
          balanceMatch = amountMatches[0];
          amountMatch = amountMatches[amountMatches.length - 1];
          rowStatus = "VALID";
        } else if (detectedLayout.layout === "KWOTA_THEN_SALDO") {
          // Układ standardowy: Kwota transakcji znajduje się PRZED saldem
          amountMatch = amountMatches[0];
          balanceMatch = amountMatches[amountMatches.length - 1];
          rowStatus = "VALID";
        } else {
          // Układ nieznany (UNKNOWN):
          // Jeśli dokładnie jedno dopasowanie ma walutę, to jest to kwota
          if (currencyMatches.length === 1) {
            amountMatch = currencyMatches[0];
            const other = amountMatches.find((m) => m !== amountMatch);
            balanceMatch = other;
          } else {
            amountMatch = amountMatches[0];
            balanceMatch = amountMatches[amountMatches.length - 1];
          }
          rowStatus = "NEEDS_REVIEW";
        }
      } else if (amountMatches.length === 1) {
        amountMatch = amountMatches[0];
        rowStatus = isLayoutKnown ? "VALID" : "NEEDS_REVIEW";
      }

      const parsedAmount = amountMatch ? parseCsvAmount(amountMatch) : null;
      const parsedBalance = balanceMatch ? parseCsvAmount(balanceMatch) : null;
      const balanceAfter = parsedBalance ? (parsedBalance.isNegative ? -parsedBalance.amount : parsedBalance.amount) : undefined;

      const candidate: PdfCandidate = { numbers: amountMatches, amountText: amountMatch, parsedAmount, balanceAfter };
      return { ...candidate, index, row, date, dateText: dateMatch[0], rowStatus };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  if (detectedLayout.layout !== "KWOTA_ONLY") applyBalanceChanges(candidates, openingBalance);

  const hasNegativeAmounts = candidates.some(
    (candidate) => candidate.parsedAmount !== null && candidate.parsedAmount.isNegative
  );

  candidates.forEach(({ index, row, date, dateText, numbers, amountText, parsedAmount, balanceAfter, balanceDirection, rowStatus: status }) => {
    const rowStatus = balanceDirection ? "VALID" : status;
    // Usuwamy datę (także drugą, księgowania, tuż obok) oraz WSZYSTKIE dopasowane kwoty/salda z nazwy transakcji
    let name = row.replace(dateText, "").trim().replace(new RegExp(`^(?:${DATE_IN_ROW.source})`), "");
    for (const m of numbers) {
      // Z „12 345,00” kwotą może być samo 345,00; numer należy wtedy do opisu.
      name = name.replace(amountText && m.endsWith(amountText) ? amountText : m, " ");
    }
    name = name.replace(/\s+/g, " ").replace(/^[\s|;:-]+|[\s|;:-]+$/g, "");
    if (SUMMARY_LINE.test(name)) return;

    if (!date || !parsedAmount || name.length < 2) {
      rejectedRows.push({
        rowIndex: index + 1,
        reason: "Nie udało się jednoznacznie rozpoznać daty, kwoty lub opisu.",
        rawText: row
      });
      return;
    }

    const decision = balanceDirection
      ? { type: balanceDirection, source: "balance-change" as const, confident: true }
      : detectDirection({ amountNegative: parsedAmount.isNegative, description: name }, { hasNegativeAmounts });
    const currencyCode = amountText?.match(/(?:PLN|EUR|USD|GBP|CHF)/i)?.[0].toUpperCase();
    const transaction = buildTransaction(
      name,
      parsedAmount.amount,
      decision.type,
      date,
      PDF_CURRENCIES.find((currency) => currency === currencyCode) || options.currency,
      options.account,
      options.rules,
      balanceAfter,
      row,
      rowStatus
    );
    transactions.push(transaction);
    directions.push({
      transactionId: transaction.id,
      source: decision.source,
      confident: decision.confident && rowStatus === "VALID"
    });
  });

  // Walidacja ciągłości salda (Balance Continuity)
  // WAŻNE: Nie modyfikuje validationStatus (kwota, data i typ pozostają VALID).
  // Status ciągłości salda zapisywany jest w odrębnym polu balanceContinuity.
  const { stats: balanceStats } = validateTransactionsBalanceContinuity(transactions);

  return { transactions, rejectedRows, extractedText: text, directions, balanceStats };
}
