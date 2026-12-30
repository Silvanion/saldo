import type { SupportedCurrency, Transaction, TransactionRule } from "../types";
import { generateEntityId } from "../utils/id";
import { FALLBACK_CATEGORY } from "../utils/categories";
import { autoCategorizeTransaction } from "./autoCategorizer";
import { MAX_IMPORT_ROWS, type RejectedCsvRow } from "./parseCsv";

// Formaty wyciągów z ustaloną budową: MT940, CAMT.053 i OFX. W odróżnieniu od CSV nie wymagają mapowania kolumn.
// Budowa pól :61: i :86: według opisów mBanku, PKO BP, ING i Banku Millennium.

export type StatementFormat = "MT940" | "CAMT.053" | "OFX";

interface StatementRow {
  isoDate: string;
  /** Ujemna = wypływ z konta. */
  amount: number;
  currency: string;
  counterparty: string;
  title: string;
}

interface ParsedStatement {
  accountNumber: string;
  rows: StatementRow[];
  rejected: { raw: string; reason: string }[];
  /** Brak, gdy plik nie podaje obu sald. */
  openingBalance?: number;
  closingBalance?: number;
}

export interface StatementFileResult {
  format: StatementFormat;
  transactions: Transaction[];
  rejectedRows: RejectedCsvRow[];
  truncatedCount: number;
  /** Ostatnie cyfry numeru konta z pliku, do porównania z wybranym kontem. */
  accountEnding: string;
  /** Saldo początkowe i operacje nie dają salda końcowego podanego przez bank. */
  balanceMismatch: boolean;
}

const CURRENCIES: SupportedCurrency[] = ["PLN", "EUR", "USD", "GBP", "CHF"];
const MAX_NAME_LENGTH = 120;

const cleanText = (text: string) => text.replace(/\s+/g, " ").trim();
const cents = (amount: number) => Math.round(amount * 100);

function toIsoDate(year: string, month: string, day: string): string | null {
  const iso = `${year}-${month}-${day}`;
  const date = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

/** Kwota bez separatora tysięcy, z przecinkiem albo kropką dziesiętną. */
function parseDecimal(text: string): number | null {
  return /^[+-]?\d+(?:[.,]\d*)?$/.test(text.trim()) ? Number(text.trim().replace(",", ".")) : null;
}

export function detectStatementFormat(text: string): StatementFormat | null {
  if (/^:20:/m.test(text) && /^:60[FM]:/m.test(text)) return "MT940";
  if (/<(?:\w+:)?BkToCstmrStmt[\s>]/.test(text)) return "CAMT.053";
  if (/<OFX>/i.test(text) && /<(?:STMTRS|CCSTMTRS)>/i.test(text)) return "OFX";
  return null;
}

// === MT940 ===

/** Skleja wiersze, które bank połamał na stałej szerokości: pełny wiersz mógł zostać przecięty w środku słowa. */
function joinWrapped(lines: string[], width: number): string {
  return cleanText(lines.reduce((text, line, i) => text + (i > 0 && lines[i - 1].length < width ? " " : "") + line, ""));
}

function parseMt940Details(lines: string[]): Pick<StatementRow, "counterparty" | "title"> {
  // Podpola mają postać <separator><2 cyfry>, a separator wybiera bank: „~”, „<”, „?” lub inny.
  const separator = lines[0]?.match(/^\d{3}([^\w\s])(?=00|10|20)/)?.[1];
  if (separator) {
    const fields = new Map<string, string>();
    for (const part of lines.join("").split(separator).slice(1)) fields.set(part.slice(0, 2), part.slice(2));
    const pick = (...codes: string[]) => codes.flatMap((code) => fields.get(code) ?? []);
    // Millennium (separator „<”) trzyma nazwę w 27–29, a w 32–33 dane techniczne. W ING 26–28 to dalszy ciąg tytułu.
    const isMillennium = separator === "<";
    return {
      counterparty: cleanText((isMillennium ? pick("27", "28", "29") : pick("32", "33")).join(" ")),
      title:
        joinWrapped(pick("20", "21", "22", "23", "24", "25", "26", ...(isMillennium ? [] : ["27", "28"])), 27) ||
        cleanText(fields.get("00") || "")
    };
  }

  // mBank: tekst z blokami po średniku, np. „944;PRZELEW;OD: JAN KOWALSKI;TYT.: CZYNSZ”.
  const text = joinWrapped(lines, 65).replace(/^\d{3}\b[\s;]*/, "");
  return {
    counterparty: cleanText(text.match(/(?:^|;)\s*(?:OD|DLA)\s*:\s*([^;]+)/i)?.[1] || ""),
    title: cleanText(text.match(/(?:^|;)\s*TYT\.?\s*:\s*([^;]+)/i)?.[1] || text)
  };
}

function parseMt940Balance(value: string) {
  const match = value.match(/^([CD])\d{6}([A-Z]{3})(\d+,\d*)/);
  if (!match) return null;
  const amount = parseDecimal(match[3]) ?? 0;
  return { amount: match[1] === "D" ? -amount : amount, currency: match[2] };
}

function parseMt940Entry(value: string): Pick<StatementRow, "isoDate" | "amount"> | null {
  const match = value.match(/^(\d{2})(\d{2})(\d{2})(\d{2})?(\d{2})?(R?[CD])[A-Z]?(\d+,\d*)/);
  if (!match) return null;
  const [, yy, valueMonth, valueDay, bookingMonth = valueMonth, bookingDay = valueDay, mark, rawAmount] = match;
  // Data księgowania nie ma roku; na przełomie roku może należeć do sąsiedniego względem daty waluty.
  const monthGap = Number(bookingMonth) - Number(valueMonth);
  const year = 2000 + Number(yy) + (monthGap > 6 ? -1 : monthGap < -6 ? 1 : 0);
  const isoDate = toIsoDate(String(year), bookingMonth, bookingDay);
  const amount = parseDecimal(rawAmount);
  if (!isoDate || amount === null) return null;
  // RC to wycofanie uznania (wypływ), RD wycofanie obciążenia (wpływ).
  return { isoDate, amount: mark === "D" || mark === "RC" ? -amount : amount };
}

function parseMt940(text: string): ParsedStatement[] {
  const tags: { tag: string; lines: string[] }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^:(\d{2}[A-Z]?|NS):(.*)$/);
    if (match) tags.push({ tag: match[1], lines: [match[2]] });
    else if (!/^[-\x01\x03{]/.test(line)) tags.at(-1)?.lines.push(line);
  }

  const statements: ParsedStatement[] = [];
  let currency = "";
  for (let i = 0; i < tags.length; i++) {
    const { tag, lines } = tags[i];
    if (tag === "20") {
      statements.push({ accountNumber: "", rows: [], rejected: [] });
      continue;
    }
    const statement = statements.at(-1);
    if (!statement) continue;

    if (tag === "25") statement.accountNumber = lines[0].replace(/\D/g, "");
    else if (tag === "60F" || tag === "60M") {
      const balance = parseMt940Balance(lines[0]);
      statement.openingBalance = balance?.amount;
      currency = balance?.currency || "";
    } else if (tag === "62F" || tag === "62M") statement.closingBalance = parseMt940Balance(lines[0])?.amount;
    else if (tag === "61") {
      const entry = parseMt940Entry(lines[0]);
      if (!entry) {
        statement.rejected.push({ raw: lines[0], reason: "Nie udało się odczytać daty lub kwoty." });
        continue;
      }
      const next = tags.slice(i + 1, i + 3).find((candidate) => candidate.tag !== "NS");
      statement.rows.push({ ...entry, currency, ...parseMt940Details(next?.tag === "86" ? next.lines : []) });
    }
  }
  return statements;
}

// === CAMT.053 ===

const childrenOf = (parent: Element | undefined, name: string) =>
  Array.from(parent?.children || []).filter((child) => child.localName === name);

/** Pierwszy element pod ścieżką nazw, bez względu na przestrzeń nazw. */
const at = (parent: Element | undefined, ...path: string[]) =>
  path.reduce<Element | undefined>((element, name) => childrenOf(element, name)[0], parent);

const textAt = (parent: Element | undefined, ...path: string[]) => cleanText(at(parent, ...path)?.textContent || "");

/** Kwota ze znakiem według CdtDbtInd. */
function camtAmount(element: Element): number | null {
  const amount = parseDecimal(textAt(element, "Amt"));
  if (amount === null) return null;
  return textAt(element, "CdtDbtInd") === "DBIT" ? -amount : amount;
}

function camtDetails(details: Element | undefined, isOutgoing: boolean): Pick<StatementRow, "counterparty" | "title"> {
  const party = at(details, "RltdPties", isOutgoing ? "Cdtr" : "Dbtr");
  return {
    // Od wersji 08 nazwa leży poziom niżej, w Pty.
    counterparty: textAt(party, "Pty", "Nm") || textAt(party, "Nm"),
    title: cleanText(childrenOf(at(details, "RmtInf"), "Ustrd").map((line) => line.textContent).join(" ")) || textAt(details, "AddtlTxInf")
  };
}

function parseCamt(text: string): ParsedStatement[] {
  if (/<!DOCTYPE/i.test(text)) throw new Error("Ten plik XML zawiera deklarację DOCTYPE, której nie ma w wyciągach bankowych.");
  const xml = new DOMParser().parseFromString(text, "application/xml");
  if (xml.getElementsByTagName("parsererror").length > 0) throw new Error("Plik XML jest uszkodzony lub niepełny. Pobierz wyciąg jeszcze raz.");

  return Array.from(xml.getElementsByTagNameNS("*", "Stmt")).map((stmt) => {
    const balance = (...codes: string[]) => {
      const element = childrenOf(stmt, "Bal").find((bal) => codes.includes(textAt(bal, "Tp", "CdOrPrtry", "Cd")));
      return element ? camtAmount(element) ?? undefined : undefined;
    };
    const statement: ParsedStatement = {
      accountNumber: (textAt(stmt, "Acct", "Id", "IBAN") || textAt(stmt, "Acct", "Id", "Othr", "Id")).replace(/\D/g, ""),
      rows: [],
      rejected: [],
      openingBalance: balance("OPBD", "PRCD"),
      closingBalance: balance("CLBD")
    };

    for (const entry of childrenOf(stmt, "Ntry")) {
      const reject = (reason: string) => statement.rejected.push({ raw: cleanText(entry.textContent || "").slice(0, 200), reason });
      // Do wersji 07 status jest wprost w Sts, później w Sts/Cd.
      const status = textAt(entry, "Sts", "Cd") || textAt(entry, "Sts");
      if (status && status !== "BOOK") {
        reject("Operacja nie jest jeszcze zaksięgowana.");
        continue;
      }
      const [, year, month, day] =
        (textAt(entry, "BookgDt") || textAt(entry, "ValDt")).match(/^(\d{4})-(\d{2})-(\d{2})/) || [];
      const isoDate = year ? toIsoDate(year, month, day) : null;
      const amount = camtAmount(entry);
      if (!isoDate || amount === null) {
        reject("Nie udało się odczytać daty lub kwoty.");
        continue;
      }
      const currency = at(entry, "Amt")?.getAttribute("Ccy") || "";
      const details = childrenOf(entry, "NtryDtls").flatMap((group) => childrenOf(group, "TxDtls"));

      // Jeden zapis może zbierać wiele przelewów. Rozdzielamy go tylko, gdy ich kwoty dają kwotę zapisu.
      const parts = details.map((detail) => ({ detail, amount: parseDecimal(textAt(detail, "Amt")) }));
      const partsSum = parts.reduce((sum, part) => sum + cents(part.amount ?? NaN), 0);
      const isBatch = parts.length > 1 && partsSum === cents(Math.abs(amount));
      const sign = amount < 0 ? -1 : 1;
      for (const part of isBatch ? parts : [{ detail: details[0], amount: Math.abs(amount) }]) {
        const described = camtDetails(part.detail, amount < 0);
        statement.rows.push({
          isoDate,
          amount: sign * (part.amount ?? 0),
          currency,
          counterparty: described.counterparty,
          title: described.title || textAt(entry, "AddtlNtryInf")
        });
      }
    }
    return statement;
  });
}

// === OFX ===

const OFX_ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&nbsp;": " ", "&quot;": '"', "&apos;": "'" };

/** Wartość pola; w OFX 1.x (SGML) pola nie mają znaczników zamykających. */
function ofxValue(block: string, tag: string): string {
  const value = block.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, "i"))?.[1] || "";
  return cleanText(value.replace(/&\w+;/g, (entity) => OFX_ENTITIES[entity.toLowerCase()] ?? entity));
}

function parseOfx(text: string): ParsedStatement[] {
  return text.split(/<(?:STMTRS|CCSTMTRS)>/i).slice(1).map((block) => {
    const currency = ofxValue(block, "CURDEF").toUpperCase();
    const statement: ParsedStatement = { accountNumber: ofxValue(block, "ACCTID").replace(/\D/g, ""), rows: [], rejected: [] };
    for (const entry of block.split(/<STMTTRN>/i).slice(1)) {
      const raw = entry.split(/<\/(?:STMTTRN|BANKTRANLIST)>/i)[0];
      const [, year, month, day] = ofxValue(raw, "DTPOSTED").match(/^(\d{4})(\d{2})(\d{2})/) || [];
      const isoDate = year ? toIsoDate(year, month, day) : null;
      const amount = parseDecimal(ofxValue(raw, "TRNAMT"));
      if (!isoDate || amount === null) {
        statement.rejected.push({ raw: cleanText(raw).slice(0, 200), reason: "Nie udało się odczytać daty lub kwoty." });
        continue;
      }
      statement.rows.push({ isoDate, amount, currency, counterparty: ofxValue(raw, "NAME"), title: ofxValue(raw, "MEMO") });
    }
    return statement;
  });
}

// === Wspólne ===

const PARSERS: Record<StatementFormat, (text: string) => ParsedStatement[]> = {
  MT940: parseMt940,
  "CAMT.053": parseCamt,
  OFX: parseOfx
};

function hasBalanceMismatch({ openingBalance, closingBalance, rows, rejected }: ParsedStatement): boolean {
  if (openingBalance === undefined || closingBalance === undefined || rejected.length > 0) return false;
  return cents(openingBalance) + rows.reduce((sum, row) => sum + cents(row.amount), 0) !== cents(closingBalance);
}

export function parseStatementFile(
  text: string,
  format: StatementFormat,
  options: { currency: SupportedCurrency; account: string; rules: TransactionRule[]; fileName?: string }
): StatementFileResult {
  const statements = PARSERS[format](text);
  const accountNumbers = [...new Set(statements.map((statement) => statement.accountNumber).filter(Boolean))];
  if (accountNumbers.length > 1) {
    throw new Error(`Ten plik zawiera wyciągi z ${accountNumbers.length} kont. Pobierz z banku osobny plik dla każdego konta.`);
  }

  const rejected = statements.flatMap((statement) => statement.rejected);
  const transactions: Transaction[] = [];
  const rows = statements.flatMap((statement) => statement.rows);
  for (const row of rows.slice(0, MAX_IMPORT_ROWS)) {
    const currency = (row.currency || options.currency) as SupportedCurrency;
    const name = (row.counterparty || row.title || "Operacja bez opisu").slice(0, MAX_NAME_LENGTH);
    if (!CURRENCIES.includes(currency)) {
      rejected.push({ raw: `${row.isoDate} ${name} ${row.amount} ${currency}`, reason: `Saldo nie obsługuje waluty ${currency}.` });
      continue;
    }
    if (cents(row.amount) === 0) continue;
    // Nazwa kontrahenta bywa nic niemówiąca, a sklep widać dopiero w tytule płatności kartą.
    const type = row.amount < 0 ? "expense" : "income";
    const byName = autoCategorizeTransaction(name, options.rules, FALLBACK_CATEGORY, type);
    const { category, categoryIcon } =
      byName.category === FALLBACK_CATEGORY ? autoCategorizeTransaction(row.title, options.rules, FALLBACK_CATEGORY, type) : byName;
    transactions.push({
      id: generateEntityId("transaction"),
      name,
      amount: Math.abs(row.amount),
      type,
      isoDate: row.isoDate,
      category,
      categoryIcon,
      account: options.account,
      currency,
      ...(row.title && row.title !== name ? { rawSource: row.title } : {}),
      ...(options.fileName ? { sourceFile: options.fileName } : {})
    });
  }

  return {
    format,
    transactions,
    rejectedRows: rejected.map(({ raw, reason }, index) => ({ rowIndex: index + 1, rawText: raw, reason })),
    truncatedCount: Math.max(0, rows.length - MAX_IMPORT_ROWS),
    accountEnding: accountNumbers[0]?.slice(-4) || "",
    balanceMismatch: statements.some(hasBalanceMismatch)
  };
}
