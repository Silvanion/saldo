import Papa from "papaparse";
import { SupportedCurrency, Transaction, TransactionRule } from "../types";
import { autoCategorizeTransaction, iconByCategory, TRANSFER_CATEGORY } from "../utils";
import {
  detectDirection,
  looksLikeCreditColumn,
  looksLikeDebitColumn,
  looksLikeDirectionColumn,
  type ImportDirectionInfo
} from "./directionDetector";
import { generateEntityId } from "../utils/id";
import { validateTransactionsBalanceContinuity } from "./balanceValidator";
import { detectAliorLayout, aliorName, aliorImportHint } from "./aliorImport";
import { detectZenLayout, zenOwnerFromPreamble, zenName, zenImportHint } from "./zenImport";
import type { ImportHint } from "./importHints";
import {
  detectMbankLayout,
  detectSantanderLayout,
  findRevolutFeeColumn,
  isUnsettledState,
  mapBankCategory,
  MBANK_GOALS_ACCOUNT,
  mbankDetails,
  pkoDetails
} from "./bankLayouts";
import { parseCsvAmount, parseCsvDate } from "./csvFields";

export { parseCsvAmount, parseCsvDate };

export type BankPresetId =
  | "generic"
  | "revolut"
  | "mbank"
  | "pko"
  | "ing"
  | "santander"
  | "millennium"
  | "pekao"
  | "alior"
  | "bnp";

export interface BankPreset {
  id: BankPresetId;
  name: string;
  description: string;
}

export const BANK_PRESETS: BankPreset[] = [
  {
    id: "generic",
    name: "Generyczny CSV (Auto-detekcja)",
    description: "Automatyczne rozpoznawanie separatora (;, ,) oraz nagłówków"
  },
  {
    id: "revolut",
    name: "Revolut",
    description: "Format wyciągu konta Revolut (obsługa wielu walut)"
  },
  {
    id: "mbank",
    name: "mBank",
    description: "Format wyciągu mBank (separator ;)"
  },
  {
    id: "pko",
    name: "PKO BP (iPKO)",
    description: "Format wyciągu PKO Bank Polski (.csv)"
  },
  {
    id: "ing",
    name: "ING Bank Śląski",
    description: "Format wyciągu Moje ING (separator ;)"
  },
  {
    id: "santander",
    name: "Erste Bank Polska (dawny Santander)",
    description: "Format wyciągu Erste i Santander (separator ,)"
  },
  {
    id: "millennium",
    name: "Bank Millennium",
    description: "Format wyciągu Banku Millennium (separator ,)"
  },
  {
    id: "pekao",
    name: "Bank Pekao (Pekao24 / PeoPay)",
    description: "Format wyciągu Banku Pekao S.A. (separator ;)"
  },
  {
    id: "alior",
    name: "Alior Bank",
    description: "Format wyciągu Alior Bank (separator ;)"
  },
  {
    id: "bnp",
    name: "BNP Paribas (GOonline)",
    description: "Format wyciągu BNP Paribas (separator ;)"
  }
];

export function cleanCsvBomAndEncoding(text: string): string {
  if (!text) return "";
  // Strip UTF-8 BOM if present
  let cleaned = text.startsWith("\uFEFF") ? text.slice(1) : text;
  return cleaned;
}

// Separatory wewnątrz pól w cudzysłowie nie opisują struktury pliku — opis
// "Opłata, prowizja" nie czyni z pliku CSV rozdzielanego przecinkiem. Tabulator
// jest uwzględniony, bo część eksportów bankowych to de facto TSV.
export function detectCsvSeparator(text: string): string {
  const candidates = [";", ",", "\t", "|"];
  // Preambuła banku (np. Zen: 24 linie metadanych przed nagłówkiem) bywa dłuższa niż 15 linii i
  // bez żadnego separatora — wtedy próbka bez tabeli dawała domyślne ";" i cały plik był jedną kolumną.
  const sampleLines = text.split(/\r?\n/).slice(0, 60).filter((l) => l.trim().length > 0);
  const counts = new Map<string, number>(candidates.map((c) => [c, 0]));

  for (const line of sampleLines) {
    const structural = line.replace(/"[^"]*"/g, "");
    for (const candidate of candidates) {
      counts.set(candidate, (counts.get(candidate) || 0) + structural.split(candidate).length - 1);
    }
  }

  let best = ";";
  let bestCount = 0;
  for (const candidate of candidates) {
    const count = counts.get(candidate) || 0;
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }

  return best;
}

export function looksLikeBalanceColumn(header: string): boolean {
  const h = header.toLowerCase().replace(/^#\s*/, "").trim();
  return (
    /^#?(saldo( (po operacji|po transakcji|ko[ńn]cowe|pocz[ąa]tkowe|dost[ęe]pne|ksi[ęe]gowe))?|stan konta|balance( (after|end|start|available))?)$/i.test(h) ||
    /saldo po operacji|saldo końcowe|saldo księgowe|stan konta po transakcji|balance after/i.test(h) ||
    /^saldo$/i.test(h) ||
    /^balance$/i.test(h)
  );
}

const COUNTERPARTY_HEADER = /^(dane kontrahenta|kontrahent|nadawca ?\/ ?odbiorca|odbiorca ?\/ ?(nadawca|zleceniodawca))$/i;
const DESCRIPTION_HEADER = /tytuł|opis|nazwa|odbiorca|nadawca|kontrahent|treść|details|title|description|name|counterparty/i;
const NOT_DESCRIPTION_HEADER = /data|date|czas|saldo|kwota|adres|rachun|numer|konto|bank/i;

export function autoDetectBankColumns(
  headers: string[],
  presetId: BankPresetId = "generic"
) {
  let mapName = "";
  let mapAmount = "";
  let mapDate = "";
  let mapCategory = "";
  let mapCurrency = "";
  let mapDirection = "";
  let mapDebit = "";
  let mapCredit = "";
  let mapBalance = "";

  if (presetId === "revolut") {
    const foundDesc = headers.find((h) => /description|opis/i.test(h.trim()));
    const foundType = headers.find((h) => /^type$|^typ$/i.test(h.trim()));
    mapName = foundDesc || foundType || "";

    const foundAmount = headers.find((h) => /^amount$|^kwota$/i.test(h.trim()));
    mapAmount = foundAmount || "";

    const foundDate = headers.find((h) => /started date|completed date|data rozpoczęcia|data ukończenia|^date$|^data$/i.test(h.trim()));
    mapDate = foundDate || "";

    const foundCurrency = headers.find((h) => /^currency$|^waluta$/i.test(h.trim()));
    mapCurrency = foundCurrency || "";

    const foundBalance = headers.find((h) => /balance|saldo/i.test(h.trim()));
    mapBalance = foundBalance || "";
  } else if (presetId === "mbank") {
    const foundTytul = headers.find((h) => /#?tytuł/i.test(h.trim()));
    const foundNadawca = headers.find((h) => /#?nadawca|#?odbiorca/i.test(h.trim()));
    const foundOpis = headers.find((h) => /#?opis/i.test(h.trim()));
    mapName = foundTytul || foundNadawca || foundOpis || "";

    const foundKwota = headers.find((h) => /#?kwota/i.test(h.trim()));
    mapAmount = foundKwota || "";

    const foundDataOper = headers.find((h) => /#?data operacji/i.test(h.trim()));
    const foundDataKsieg = headers.find((h) => /#?data księgowania/i.test(h.trim()));
    const foundDataAny = headers.find((h) => /#?data/i.test(h.trim()));
    mapDate = foundDataOper || foundDataKsieg || foundDataAny || "";

    const foundWaluta = headers.find((h) => /#?waluta/i.test(h.trim()));
    mapCurrency = foundWaluta || "";

    const foundBalance = headers.find((h) => /#?saldo po operacji|#?saldo/i.test(h.trim()));
    mapBalance = foundBalance || "";
  } else if (presetId === "pko") {
    const foundTytul = headers.find((h) => /nazwa|odbiorca|nadawca|tytuł/i.test(h.trim()));
    mapName = foundTytul || "";

    const foundKwota = headers.find((h) => /kwota/i.test(h.trim()));
    mapAmount = foundKwota || "";

    const foundData = headers.find((h) => /data operacji|data waluty|data/i.test(h.trim()));
    mapDate = foundData || "";

    const foundWaluta = headers.find((h) => /waluta/i.test(h.trim()));
    mapCurrency = foundWaluta || "";

    const foundBalance = headers.find((h) => /saldo po operacji|saldo/i.test(h.trim()));
    mapBalance = foundBalance || "";
  } else if (presetId === "ing") {
    const foundTytul = headers.find((h) => /tytuł|dane kontrahenta/i.test(h.trim()));
    mapName = foundTytul || "";

    const foundKwota = headers.find((h) => /kwota/i.test(h.trim()));
    mapAmount = foundKwota || "";

    const foundData = headers.find((h) => /data transakcji|data rozliczenia|data/i.test(h.trim()));
    mapDate = foundData || "";

    const foundWaluta = headers.find((h) => /waluta/i.test(h.trim()));
    mapCurrency = foundWaluta || "";

    const foundBalance = headers.find((h) => /saldo po transakcji|saldo/i.test(h.trim()));
    mapBalance = foundBalance || "";
  } else if (presetId === "santander") {
    const foundTytul = headers.find((h) => /opis transakcji|opis|tytuł|dane kontrahenta/i.test(h.trim()));
    mapName = foundTytul || "";

    const foundKwota = headers.find((h) => /kwota w walucie rachunku|kwota transakcji|kwota|wartość/i.test(h.trim()));
    mapAmount = foundKwota || "";

    const foundData = headers.find((h) => /data księgowania|data operacji|data waluty|data/i.test(h.trim()));
    mapDate = foundData || "";

    const foundWaluta = headers.find((h) => /waluta/i.test(h.trim()));
    mapCurrency = foundWaluta || "";

    const foundBalance = headers.find((h) => /saldo po operacji|saldo/i.test(h.trim()));
    mapBalance = foundBalance || "";
  } else if (presetId === "millennium") {
    const foundTytul = headers.find((h) => /opis|odbiorca\/nadawca|odbiorca|nadawca|tytuł/i.test(h.trim()));
    mapName = foundTytul || "";

    const foundKwota = headers.find((h) => /kwota w walucie rachunku|kwota transakcji|kwota/i.test(h.trim()));
    mapAmount = foundKwota || "";

    const foundData = headers.find((h) => /data transakcji|data rozliczenia|data/i.test(h.trim()));
    mapDate = foundData || "";

    const foundWaluta = headers.find((h) => /waluta/i.test(h.trim()));
    mapCurrency = foundWaluta || "";

    const foundBalance = headers.find((h) => /saldo po transakcji|saldo/i.test(h.trim()));
    mapBalance = foundBalance || "";
  } else if (presetId === "pekao") {
    const foundTytul = headers.find((h) => /tytułem|odbiorca\/nadawca|dane kontrahenta|opis/i.test(h.trim()));
    mapName = foundTytul || "";

    const foundKwota = headers.find((h) => /kwota operacji|kwota w walucie konta|kwota/i.test(h.trim()));
    mapAmount = foundKwota || "";

    const foundData = headers.find((h) => /data operacji|data księgowania|data/i.test(h.trim()));
    mapDate = foundData || "";

    const foundWaluta = headers.find((h) => /waluta/i.test(h.trim()));
    mapCurrency = foundWaluta || "";

    const foundBalance = headers.find((h) => /saldo po operacji|saldo/i.test(h.trim()));
    mapBalance = foundBalance || "";
  } else if (presetId === "alior") {
    const foundTytul = headers.find((h) => /opis transakcji|tytuł transakcji|nazwa odbiorcy|odbiorca|tytuł/i.test(h.trim()));
    mapName = foundTytul || "";

    const foundKwota = headers.find((h) => /kwota transakcji|kwota w walucie konta|kwota/i.test(h.trim()));
    mapAmount = foundKwota || "";

    const foundData = headers.find((h) => /data transakcji|data księgowania|data/i.test(h.trim()));
    mapDate = foundData || "";

    const foundWaluta = headers.find((h) => /waluta/i.test(h.trim()));
    mapCurrency = foundWaluta || "";

    const foundBalance = headers.find((h) => /saldo po operacji|saldo/i.test(h.trim()));
    mapBalance = foundBalance || "";
  } else if (presetId === "bnp") {
    const foundTytul = headers.find((h) => /opis transakcji|tytuł|nadawca\/odbiorca|opis/i.test(h.trim()));
    mapName = foundTytul || "";

    const foundKwota = headers.find((h) => /kwota transakcji|kwota/i.test(h.trim()));
    mapAmount = foundKwota || "";

    const foundData = headers.find((h) => /data transakcji|data rozliczenia|data/i.test(h.trim()));
    mapDate = foundData || "";

    const foundWaluta = headers.find((h) => /waluta/i.test(h.trim()));
    mapCurrency = foundWaluta || "";

    const foundBalance = headers.find((h) => /saldo po operacji|saldo/i.test(h.trim()));
    mapBalance = foundBalance || "";
  }

  mapName = headers.find((h) => COUNTERPARTY_HEADER.test(h.trim())) || mapName;
  // Data operacji mówi, kiedy wydano pieniądze; data księgowania bywa o kilka dni późniejsza.
  mapDate = headers.find((h) => /^#?data (operacji|transakcji)$/i.test(h.trim())) || mapDate;

  // Przy zakupie w obcej walucie saldo zmienia kwota pobrana z rachunku, a nie kwota w walucie sklepu.
  const accountAmount = headers.find((h) => /^kwota w walucie (rachunku|konta)$/i.test(h.trim()));
  if (accountAmount) {
    mapAmount = accountAmount;
    mapCurrency = headers.find((h) => /^waluta (rachunku|konta)$/i.test(h.trim())) || mapCurrency;
  }

  // Kolumna kierunku oraz kolumny obciążenia/uznania i salda muszą zostać rozpoznane
  // PRZED kolumną "kwota": inaczej "Kwota obciążenia" lub "Kwota salda" zostaje wybrana jako
  // jedyna kolumna kwoty.
  for (const h of headers) {
    if (!mapDirection && looksLikeDirectionColumn(h)) mapDirection = h;
    if (!mapDebit && looksLikeDebitColumn(h)) mapDebit = h;
    if (!mapCredit && looksLikeCreditColumn(h)) mapCredit = h;
    if (!mapBalance && looksLikeBalanceColumn(h)) mapBalance = h;
  }

  for (const h of headers) {
    const lower = h.toLowerCase().trim();

    if (h === mapDebit || h === mapCredit || h === mapBalance) continue;

    // Tytuł / opis nie może być kolumną daty ani salda
    if (!mapName && !looksLikeBalanceColumn(h) && !/#?data|date|czas/.test(lower) && DESCRIPTION_HEADER.test(lower)) {
      mapName = h;
    }

    // Kwota: KRYTYCZNE — nagłówki zawierające datę (np. "Data wartości") ani salda (np. "Kwota salda")
    // NIE MOGĄ zostać zakwalifikowane jako kolumna kwoty!
    if (!mapAmount && !looksLikeBalanceColumn(h) && !/#?data|date|czas/.test(lower) && /#?kwota|wartość|sum|amount|value/.test(lower)) {
      mapAmount = h;
    }

    if (!mapDate && /#?data|date|czas/.test(lower)) {
      mapDate = h;
    }

    if (!mapCategory && /kategoria|category/.test(lower)) {
      mapCategory = h;
    }

    if (!mapCurrency && /waluta|currency|kod waluty/.test(lower)) {
      mapCurrency = h;
    }
  }

  return { mapName, mapAmount, mapDate, mapCategory, mapCurrency, mapDirection, mapDebit, mapCredit, mapBalance };
}

export interface ProcessCsvParams {
  rawCsvText: string;
  presetId?: BankPresetId;
  mapName?: string;
  mapAmount?: string;
  mapDate?: string;
  mapCategory?: string;
  mapCurrency?: string;
  mapDirection?: string;
  mapDebit?: string;
  mapCredit?: string;
  mapBalance?: string;
  sourceFileName?: string;
  defaultCategory?: string;
  defaultAccount?: string;
  typeStrategy?: "auto" | "expense" | "income";
  rules?: TransactionRule[];
  currency?: SupportedCurrency;
}

export interface RejectedCsvRow {
  rowIndex: number;
  rawText: string;
  reason: string;
}

export interface ProcessCsvResult {
  headers: string[];
  parsedRows: string[][];
  detectedSeparator: string;
  transactions: Transaction[];
  detectedCurrencies: Record<SupportedCurrency, number>;
  rejectedRows: RejectedCsvRow[];
  /** Skąd wzięła się decyzja o kierunku dla każdej zaimportowanej transakcji. */
  directions: ImportDirectionInfo[];
  /** Ostrzeżenia dla wierszy, które wyglądają na operacje pomocnicze lub przelewy własne (klucz: id transakcji). */
  importHints: Record<string, ImportHint>;
  /** Rachunki, z których pochodzą operacje, gdy plik je podaje. Więcej niż jeden zepsułby salda. */
  sourceAccounts?: string[];
  /** Ustawione, gdy struktury pliku nie da się rozpoznać — zamiast lawiny odrzuceń. */
  structureError?: string;
  stats: {
    totalRows: number;
    validCount: number;
    invalidAmountCount: number;
    invalidDateCount: number;
    skippedEmptyCount: number;
    truncatedCount: number;
  };
}

// Powyżej tego progu przetwarzanie w jednym renderze (podgląd + wykrywanie duplikatów
// O(n*m) względem istniejących transakcji) zaczyna zauważalnie dławić UI. Zamiast ciszej
// przycinać dane bez śladu, liczba odrzuconych wierszy trafia do stats.truncatedCount,
// żeby UI mógł to pokazać użytkownikowi.
export const MAX_IMPORT_ROWS = 2000;

const createEmptyDetectedCurrencies = (): Record<SupportedCurrency, number> => ({
  PLN: 0,
  EUR: 0,
  USD: 0,
  GBP: 0,
  CHF: 0
});

export function parseAndMapCsv(params: ProcessCsvParams): ProcessCsvResult {
  const cleanedText = cleanCsvBomAndEncoding(params.rawCsvText);
  const detectedSeparator = detectCsvSeparator(cleanedText);

  const parseRes = Papa.parse(cleanedText, {
    delimiter: detectedSeparator,
    header: false,
    skipEmptyLines: true
  });

  const rawData = (parseRes.data as string[][]).map((row) => row.map((cell) => cell?.trim() || ""));

  if (rawData.length === 0) {
    return {
      headers: [],
      parsedRows: [],
      detectedSeparator,
      transactions: [],
      detectedCurrencies: createEmptyDetectedCurrencies(),
      rejectedRows: [],
      directions: [],
      importHints: {},
      stats: { totalRows: 0, validCount: 0, invalidAmountCount: 0, invalidDateCount: 0, skippedEmptyCount: 0, truncatedCount: 0 }
    };
  }

  // Smart detect header row index (obsługuje preambuły bankowe mBank/PKO do 50 wierszy)
  let headerIndex = -1;
  for (let i = 0; i < Math.min(50, rawData.length); i++) {
    const rowStr = rawData[i].join(" ").toLowerCase();
    const hasDate = /#?data|date|czas/i.test(rowStr);
    const hasAmount = /#?kwota|amount|wartość|obciążen|uznan|saldo/i.test(rowStr);
    const hasDesc = /#?opis|tytuł|nazwa|odbiorca|nadawca|details|title/i.test(rowStr);
    if ((hasDate && (hasAmount || hasDesc)) || (hasAmount && hasDesc)) {
      headerIndex = i;
      break;
    }
  }

  const santander = detectSantanderLayout(rawData);
  if (santander) headerIndex = 0;

  // Fallback do pojedynczego dopasowania jeśli nie znaleziono złożonego nagłówka
  if (headerIndex === -1) {
    headerIndex = 0;
    for (let i = 0; i < Math.min(15, rawData.length); i++) {
      const rowStr = rawData[i].join(" ").toLowerCase();
      if (/#?data|#?kwota|#?tytuł|opis|odbiorca|nazwa|amount|date|started date|completed date/.test(rowStr)) {
        headerIndex = i;
        break;
      }
    }
  }

  const headers = santander?.headers || rawData[headerIndex] || [];
  const allDataRows = rawData.slice(headerIndex + 1).filter((r) => r.length >= 2);
  const rows = allDataRows.slice(0, MAX_IMPORT_ROWS);
  const truncatedCount = allDataRows.length - rows.length;

  const autoCols = autoDetectBankColumns(headers, params.presetId);
  const nameCol = params.mapName || autoCols.mapName;
  const amountCol = params.mapAmount || autoCols.mapAmount;
  const dateCol = params.mapDate || autoCols.mapDate;
  const catCol = params.mapCategory || autoCols.mapCategory;
  const currCol = params.mapCurrency || autoCols.mapCurrency;
  const balanceCol = params.mapBalance || autoCols.mapBalance;

  const nameIdx = headers.indexOf(nameCol);
  const amountIdx = headers.indexOf(amountCol);
  const dateIdx = headers.indexOf(dateCol);
  const catIdx = catCol ? headers.indexOf(catCol) : -1;
  const currIdx = currCol ? headers.indexOf(currCol) : -1;
  const balanceIdx = balanceCol ? headers.indexOf(balanceCol) : -1;

  const dirCol = params.mapDirection || autoCols.mapDirection;
  const debitCol = params.mapDebit || autoCols.mapDebit;
  const creditCol = params.mapCredit || autoCols.mapCredit;
  const dirIdx = dirCol ? headers.indexOf(dirCol) : -1;
  const toAccountIdx = headers.indexOf("Konto docelowe");
  const accountIdx = headers.indexOf("Konto");
  const debitIdx = debitCol ? headers.indexOf(debitCol) : -1;
  const creditIdx = creditCol ? headers.indexOf(creditCol) : -1;

  const defaultCat = params.defaultCategory || "Inne";
  const defaultAcc = params.defaultAccount || "Konto główne";
  const typeStrat = params.typeStrategy || "auto";
  const rules = params.rules || [];

  // Walidacja kolizji kolumn — nie wolno mapować kwoty i daty lub kwoty i salda do tej samej kolumny
  if (amountIdx !== -1 && dateIdx !== -1 && amountIdx === dateIdx) {
    return {
      headers,
      parsedRows: rows,
      detectedSeparator,
      transactions: [],
      detectedCurrencies: createEmptyDetectedCurrencies(),
      rejectedRows: [],
      directions: [],
      importHints: {},
      structureError: `Kolumna kwoty i kolumna daty wskazują na tę samą kolumnę ("${headers[amountIdx]}"). Wskaż właściwe kolumny w mapowaniu.`,
      stats: { totalRows: rows.length, validCount: 0, invalidAmountCount: 0, invalidDateCount: 0, skippedEmptyCount: 0, truncatedCount }
    };
  }

  if (amountIdx !== -1 && nameIdx !== -1 && amountIdx === nameIdx) {
    return {
      headers,
      parsedRows: rows,
      detectedSeparator,
      transactions: [],
      detectedCurrencies: createEmptyDetectedCurrencies(),
      rejectedRows: [],
      directions: [],
      importHints: {},
      structureError: `Kolumna kwoty i kolumna opisu/nazwy wskazują na tę samą kolumnę ("${headers[amountIdx]}"). Wskaż właściwe kolumny w mapowaniu.`,
      stats: { totalRows: rows.length, validCount: 0, invalidAmountCount: 0, invalidDateCount: 0, skippedEmptyCount: 0, truncatedCount }
    };
  }

  if (amountIdx !== -1 && balanceIdx !== -1 && amountIdx === balanceIdx) {
    return {
      headers,
      parsedRows: rows,
      detectedSeparator,
      transactions: [],
      detectedCurrencies: createEmptyDetectedCurrencies(),
      rejectedRows: [],
      directions: [],
      importHints: {},
      structureError: `Kolumna kwoty i kolumna salda wskazują na tę samą kolumnę ("${headers[amountIdx]}"). Saldo po operacji nie może być kwotą transakcji.`,
      stats: { totalRows: rows.length, validCount: 0, invalidAmountCount: 0, invalidDateCount: 0, skippedEmptyCount: 0, truncatedCount }
    };
  }

  // Bez rozpoznanej kolumny kwoty lub daty nie ma czego importować.
  const missingColumns: string[] = [];
  if (amountIdx === -1 && debitIdx === -1 && creditIdx === -1) missingColumns.push("kwoty");
  if (dateIdx === -1) missingColumns.push("daty");

  if (missingColumns.length > 0) {
    return {
      headers,
      parsedRows: rows,
      detectedSeparator,
      transactions: [],
      detectedCurrencies: createEmptyDetectedCurrencies(),
      rejectedRows: [],
      directions: [],
      importHints: {},
      structureError: `Nie rozpoznaliśmy kolumny: ${missingColumns.join(" i ")}. Wskaż ją ręcznie w mapowaniu kolumn.`,
      stats: {
        totalRows: rows.length,
        validCount: 0,
        invalidAmountCount: 0,
        invalidDateCount: 0,
        skippedEmptyCount: 0,
        truncatedCount
      }
    };
  }

  const transactions: Transaction[] = [];
  const rejectedRows: RejectedCsvRow[] = [];
  const directions: ImportDirectionInfo[] = [];
  const importHints: Record<string, ImportHint> = {};
  const aliorLayout = detectAliorLayout(headers);
  const zenLayout = detectZenLayout(headers);
  const mbankLayout = detectMbankLayout(headers);
  const goalTransfers: Transaction[] = [];
  const stateIdx = headers.findIndex((h) => /^(state|status|stan)$/i.test(h));
  const feeIdx = findRevolutFeeColumn(headers);
  const blockedIdx = headers.findIndex((h) => /^kwota blokady/i.test(h));
  const sourceAccountIdx = headers.findIndex((h) => /^(konto|#rachunek|numer rachunku\/karty)$/i.test(h));
  const sourceAccounts = new Set<string>();
  const isPkoDescription = nameIdx !== -1 && headers[nameIdx] === "Opis transakcji" && headers[nameIdx + 1] === "";
  const descriptionIdxs = headers.flatMap((h, i) => (DESCRIPTION_HEADER.test(h) && !NOT_DESCRIPTION_HEADER.test(h) ? [i] : []));
  const zenOwner = zenLayout ? zenOwnerFromPreamble(rawData.slice(0, headerIndex)) : "";
  const detectedCurrencies: Record<SupportedCurrency, number> = createEmptyDetectedCurrencies();

  let invalidAmountCount = 0;
  let invalidDateCount = 0;
  let skippedEmptyCount = 0;

  // Kolumna kwoty bywa pusta, gdy bank rozdziela obciążenia i uznania na dwie
  // osobne kolumny — wtedy kwota wiersza siedzi w tej, która jest wypełniona.
  const parseRowAmount = (row: string[], raw: string) => {
    const parsed = parseCsvAmount(raw);
    const fee = feeIdx !== -1 ? parseCsvAmount(row[feeIdx])?.amount || 0 : 0;
    if (!parsed || fee === 0) return parsed;
    const net = Math.round(((parsed.isNegative ? -parsed.amount : parsed.amount) - fee) * 100) / 100;
    return { amount: Math.abs(net), isNegative: net < 0 };
  };

  const extractRowAmount = (row: string[]) => {
    const debitParsed = debitIdx !== -1 ? parseCsvAmount(row[debitIdx]) : null;
    const creditParsed = creditIdx !== -1 ? parseCsvAmount(row[creditIdx]) : null;
    const hasDebit = debitParsed !== null && debitParsed.amount !== 0;
    const hasCredit = creditParsed !== null && creditParsed.amount !== 0;

    if (hasDebit || hasCredit) {
      return {
        raw: hasDebit ? row[debitIdx] : row[creditIdx],
        fromDebitColumn: hasDebit,
        fromCreditColumn: hasCredit
      };
    }

    return {
      raw: amountIdx !== -1 ? row[amountIdx] : "",
      fromDebitColumn: false,
      fromCreditColumn: false
    };
  };

  // Czy w pliku w ogóle występują minusy. Bez tego znak kwoty nie niesie
  // informacji o kierunku i nie wolno na jego podstawie cicho zakładać przychodu.
  const hasNegativeAmounts = rows.some((row) => {
    const parsed = parseRowAmount(row, extractRowAmount(row).raw);
    return parsed !== null && parsed.isNegative;
  });

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowLineNum = headerIndex + 2 + i;
    const rawLineSnippet = row.join(" | ");

    // Ignore comment or footer lines (e.g. mBank summary lines)
    if (row.length < 2 || row[0]?.startsWith("# ") || row[0]?.startsWith("Podsumowanie")) {
      skippedEmptyCount++;
      continue;
    }

    const amountCell = extractRowAmount(row);
    const rawAmountStr = amountCell.raw;
    const parsedAmount = parseRowAmount(row, rawAmountStr);
    // Stopka pod tabelą (np. „Dokument ma charakter informacyjny” w ING) to jedna wypełniona komórka.
    if (!parsedAmount && row.filter(Boolean).length <= 1) {
      skippedEmptyCount++;
      continue;
    }
    const isBlocked = !rawAmountStr && blockedIdx !== -1 && Boolean(row[blockedIdx]);
    if (isBlocked || (stateIdx !== -1 && isUnsettledState(row[stateIdx] || ""))) {
      rejectedRows.push({
        rowIndex: rowLineNum,
        rawText: rawLineSnippet,
        reason: isBlocked
          ? "Blokada na karcie, jeszcze niezaksięgowana. Pojawi się w wyciągu po zaksięgowaniu."
          : `Operacja nie zmieniła salda (stan: ${row[stateIdx]}).`
      });
      continue;
    }
    if (!parsedAmount) {
      invalidAmountCount++;
      rejectedRows.push({
        rowIndex: rowLineNum,
        rawText: rawLineSnippet,
        reason: `Nieprawidłowy format kwoty: "${rawAmountStr || "puste"}"`
      });
      continue;
    }

    const rawDateStr = dateIdx !== -1 ? row[dateIdx] : "";
    const isoDateStr = parseCsvDate(rawDateStr);
    if (!isoDateStr) {
      invalidDateCount++;
      rejectedRows.push({
        rowIndex: rowLineNum,
        rawText: rawLineSnippet,
        reason: `Nieprawidłowy format daty: "${rawDateStr || "puste"}"`
      });
      continue;
    }

    if (sourceAccountIdx !== -1 && toAccountIdx === -1 && row[sourceAccountIdx]) sourceAccounts.add(row[sourceAccountIdx]);

    // Przy płatności kartą kolumna kontrahenta bywa pusta, a sklep jest tylko w opisie.
    const descriptions = descriptionIdxs.map((idx) => row[idx]).filter(Boolean);
    const pko = isPkoDescription ? pkoDetails(row.slice(nameIdx)) : null;
    let rawName = (pko?.name || (nameIdx !== -1 && row[nameIdx]) || descriptions[0] || "Transakcja bankowa").replace(/\s+/g, " ");
    // Eksport Aliora ma osobno nadawcę, odbiorcę i szczegóły — nazwą jest druga strona operacji.
    // Modal zawsze przekazuje wybraną kolumnę nazwy (domyślnie jedną z tych trzech), więc pierwszeństwo
    // ma dopiero wskazanie kolumny spoza nich.
    const nameIsAliorField =
      nameIdx === -1 ||
      (aliorLayout !== null && [aliorLayout.sender, aliorLayout.recipient, aliorLayout.details].includes(nameIdx));
    if (aliorLayout && nameIsAliorField) {
      rawName = aliorName(row, aliorLayout, parsedAmount.isNegative) || rawName;
    }
    if (zenLayout && (nameIdx === -1 || nameIdx === zenLayout.description)) {
      rawName = zenName(row[zenLayout.description] || "", row[zenLayout.type] || "") || rawName;
    }

    const mbank = mbankLayout ? mbankDetails(row, mbankLayout) : null;
    // Wybrana kolumna tytułu zostaje bez zmian; opis, nadawca i odbiorca mają w sobie adres i rodzaj operacji.
    const isMbankTitle = mbankLayout !== null && nameIdx !== -1 && nameIdx === mbankLayout.title && Boolean(row[nameIdx]);
    if (mbank && mbankLayout && !isMbankTitle && (nameIdx === -1 || Object.values(mbankLayout).includes(nameIdx))) {
      rawName = mbank.name.replace(/\s+/g, " ");
    }

    let type: Transaction["type"];
    let directionSource: ImportDirectionInfo["source"];
    let directionConfident: boolean;

    if (typeStrat === "auto") {
      const direction = detectDirection(
        {
          explicitDirection: dirIdx !== -1 ? row[dirIdx] : "",
          amountNegative: parsedAmount.isNegative,
          fromDebitColumn: amountCell.fromDebitColumn,
          fromCreditColumn: amountCell.fromCreditColumn,
          description: rawName
        },
        { hasNegativeAmounts }
      );
      type = direction.type;
      directionSource = direction.source;
      directionConfident = direction.confident;
    } else {
      type = typeStrat;
      directionSource = "manual";
      directionConfident = true;
    }

    // Rule-based categorization using activeProfile.transactionRules
    let category = defaultCat;
    let categoryIcon = "✨";

    // Reguły użytkownika i nazwa sklepu mają pierwszeństwo; kategoria banku rozstrzyga dopiero, gdy nic nie pasuje.
    if (catIdx !== -1 && row[catIdx] && (row[catIdx] in iconByCategory || toAccountIdx !== -1)) {
      category = row[catIdx];
      categoryIcon = iconByCategory[category] || "✨";
    } else {
      const byName = autoCategorizeTransaction(rawName, rules, defaultCat, type);
      const autoCat =
        byName.category === defaultCat
          ? autoCategorizeTransaction(pko ? pko.title : descriptions.join(" "), rules, defaultCat, type)
          : byName;
      const bankCategory = autoCat.category === defaultCat && catIdx !== -1 ? mapBankCategory(row[catIdx] || "", type) : undefined;
      category = bankCategory || autoCat.category;
      categoryIcon = bankCategory ? iconByCategory[bankCategory] : autoCat.categoryIcon;
    }

    // Row-level currency detection with fallback
    // Bez kolumny waluty bywa ona przy kwocie („-65,99 EUR” w mBanku) albo w danych rachunku (Santander).
    let rowCurrency: SupportedCurrency = params.currency || "PLN";
    const candidateCurr = (
      (currIdx !== -1 && row[currIdx]) || rawAmountStr.match(/[A-Z]{3}$/)?.[0] || santander?.currency || ""
    ).trim().toUpperCase();
    if (candidateCurr in detectedCurrencies) rowCurrency = candidateCurr as SupportedCurrency;

    detectedCurrencies[rowCurrency] = (detectedCurrencies[rowCurrency] || 0) + 1;

    // Wyodrębnienie salda po operacji (jeśli kolumna salda jest dostępna)
    let balanceAfter: number | undefined = undefined;
    if (balanceIdx !== -1 && row[balanceIdx]) {
      const parsedBalance = parseCsvAmount(row[balanceIdx]);
      if (parsedBalance) {
        balanceAfter = parsedBalance.isNegative ? -parsedBalance.amount : parsedBalance.amount;
      }
    }

    // Przelew własny z eksportu Saldo: oba konta są w pliku.
    const toAccount = toAccountIdx !== -1 && row[toAccountIdx] ? row[toAccountIdx].trim() : "";
    const isOwnTransfer = Boolean(toAccount) && dirIdx !== -1 && row[dirIdx] === "transfer";
    if (isOwnTransfer) type = "transfer";

    const transactionId = generateEntityId('csv');
    const hint = aliorLayout
      ? aliorImportHint(row, aliorLayout)
      : zenLayout
        ? zenImportHint(row[zenLayout.type] || "", row[zenLayout.description] || "", zenOwner)
        : mbank?.isOwnTransfer
          ? {
              kind: "own-transfer" as const,
              reason: "Bank oznaczył tę operację jako przelew własny, czyli między Twoimi rachunkami, a nie prawdziwy przychód lub wydatek."
            }
          : null;
    if (hint) importHints[transactionId] = hint;
    transactions.push({
      id: transactionId,
      name: rawName,
      amount: parsedAmount.amount,
      type,
      isoDate: isoDateStr,
      category,
      categoryIcon,
      account: isOwnTransfer && accountIdx !== -1 && row[accountIdx] ? row[accountIdx].trim() : defaultAcc,
      ...(isOwnTransfer ? { toAccount } : {}),
      tags: [],
      currency: rowCurrency,
      balanceAfter,
      rawSource: rawLineSnippet,
      sourceFile: params.sourceFileName || "import.csv",
      sourceRow: rowLineNum,
      validationStatus: "VALID"
    });
    directions.push({ transactionId, source: directionSource, confident: directionConfident });
    if (mbank?.isGoalTransfer) goalTransfers.push(transactions[transactions.length - 1]);
  }

  // Walidacja ciągłości salda (Balance Continuity)
  // WAŻNE: Nie modyfikuje validationStatus (kwota, data i typ pozostają VALID).
  // Status ciągłości salda zapisywany jest w odrębnym polu balanceContinuity.
  validateTransactionsBalanceContinuity(transactions);

  // Pieniądze odłożone na cel nadal należą do użytkownika. Zamieniamy dopiero tutaj, bo saldo sprawdza się po znaku kwoty.
  for (const tx of goalTransfers) {
    const isWithdrawal = tx.type === "income";
    Object.assign(tx, {
      name: isWithdrawal ? "Wypłata z celów mBank" : tx.name,
      type: "transfer",
      category: TRANSFER_CATEGORY,
      categoryIcon: iconByCategory[TRANSFER_CATEGORY],
      account: isWithdrawal ? MBANK_GOALS_ACCOUNT : tx.account,
      toAccount: isWithdrawal ? tx.account : MBANK_GOALS_ACCOUNT
    } satisfies Partial<Transaction>);
  }

  return {
    headers,
    parsedRows: rows,
    detectedSeparator,
    transactions,
    detectedCurrencies,
    rejectedRows,
    directions,
    importHints,
    sourceAccounts: [...sourceAccounts],
    stats: {
      totalRows: rows.length,
      validCount: transactions.length,
      invalidAmountCount,
      invalidDateCount,
      skippedEmptyCount,
      truncatedCount
    }
  };
}
