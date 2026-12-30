// Różnice między eksportami CSV polskich banków, których nie widać w samych nagłówkach kolumn.

import { parseCsvAmount, parseCsvDate } from "./csvFields";

/** Santander (dziś Erste Bank Polska) nie zapisuje nagłówków: pierwszy wiersz to dane rachunku. */
const SANTANDER_HEADERS = [
  "Data księgowania",
  "Data operacji",
  "Opis transakcji",
  "Nadawca/Odbiorca",
  "Numer rachunku kontrahenta",
  "Kwota",
  "Saldo po operacji",
  "Lp."
];

export function detectSantanderLayout(rows: string[][]): { headers: string[]; currency: string } | null {
  const [account, first] = rows;
  if (!account || !first || first.length < 7) return null;
  const startsWithTwoDates = (row: string[]) => Boolean(parseCsvDate(row[0]) && parseCsvDate(row[1]));
  if (!startsWithTwoDates(account) || !startsWithTwoDates(first)) return null;
  if (!/^[A-Z]{3}$/.test(account[4] || "") || !parseCsvAmount(first[5]) || !parseCsvAmount(first[6])) return null;
  return { headers: SANTANDER_HEADERS, currency: account[4] };
}

/** PKO BP dzieli opis na kolumny bez nazw, a w każdej jest „Etykieta: wartość”. */
export function pkoDetails(cells: string[]): { name: string; title: string } | null {
  const find = (pattern: RegExp) => cells.map((cell) => cell.match(pattern)?.[1]?.trim()).find(Boolean) || "";
  const title = find(/^Tytuł\s*:\s*(.+)$/i);
  const party = find(/^Nazwa (?:odbiorcy|nadawcy)\s*:\s*(.+)$/i);
  // Kolejność pól w lokalizacji zmieniała się między wersjami iPKO.
  const place = find(/^Lokalizacja\s*:.*?Adres\s*:\s*(.+?)(?=\s+(?:Miasto|Kraj)\s*:|$)/i);
  const name = party || place || title;
  return name ? { name, title } : null;
}

/** Operacja, która nie zmieniła salda: cofnięta, odrzucona albo jeszcze oczekująca. */
export const isUnsettledState = (state: string) =>
  /^(reverted|declined|failed|pending|cancell?ed|cofni|odrzuc|oczekuj|anulow|nieudan|w trakcie)/i.test(state.trim());

/** Revolut podaje opłatę osobno: saldo zmienia się o kwotę pomniejszoną o opłatę. */
export function findRevolutFeeColumn(headers: string[]): number {
  const find = (pattern: RegExp) => headers.findIndex((header) => pattern.test(header));
  return find(/^(product|produkt)$/i) !== -1 && find(/^(state|stan|status)$/i) !== -1 ? find(/^(fee|opłata)$/i) : -1;
}

/** Konto, na którym mBank trzyma pieniądze odłożone na cele. Nie ma go w wyciągu, więc nadajemy mu nazwę. */
export { MBANK_GOALS_ACCOUNT } from "./accountBalances";

const MBANK_GOAL_TRANSFER = /przelew (na twoje cele|z twoich celów)/i;
/** Rodzaj operacji stoi w opisie na końcu, za nim bywa jeszcze numer rachunku. */
const MBANK_KIND =
  /\s+(zakup przy użyciu|blik (zakup|p2p|wypłata|zwrot|kor)|przelew (zewn|wewn|własny|mtransfer|express|podatkowy|sepa|walutowy|regularne|na twoje cele|z twoich celów)).*$/i;
const ADDRESS = /\s+(?:(?:ul|al|os|pl)\.\s*\S|\d{2}-\d{3}\s).*$/i;

export interface MbankLayout {
  description: number;
  title: number;
  party: number;
}

export function detectMbankLayout(headers: string[]): MbankLayout | null {
  const find = (name: string) => headers.findIndex((header) => header.trim().toLowerCase() === name);
  const description = find("#opis operacji");
  return description === -1 ? null : { description, title: find("#tytuł"), party: find("#nadawca/odbiorca") };
}

export function mbankDetails(row: string[], layout: MbankLayout): { name: string; isGoalTransfer: boolean; isOwnTransfer: boolean } {
  const description = (row[layout.description] || "").trim();
  if (MBANK_GOAL_TRANSFER.test(description)) return { name: "Przelew na cele mBank", isGoalTransfer: true, isOwnTransfer: false };

  const text = (row[layout.party] || "").trim() || (row[layout.title] || "").trim() || description;
  // Pola w opisie są wyrównane spacjami: nazwa, adres, rodzaj operacji.
  const name = text.replace(MBANK_KIND, "").split(/\s{2,}/)[0].replace(ADDRESS, "").replace(/\s*\d{26}$/, "").trim();
  return {
    name: name.length < 2 ? text : name,
    isGoalTransfer: false,
    isOwnTransfer: /(^|\s)przelew własny(\s|$)/i.test(description)
  };
}

/** Kategorie banków, które mają jednoznaczny odpowiednik w Saldo. Pozostałe („Elektronika”, „Osobiste”) zostają do sprawdzenia. */
const BANK_CATEGORIES: ReadonlyArray<readonly [RegExp, "expense" | "income", string]> = [
  [/^(żywność|artykuły spożywcze|alkohol)/i, "expense", "Żywność"],
  [/^(przejazdy|paliwo|serwis i części|parking|ubezpieczenie auta|auto i transport)/i, "expense", "Transport"],
  [/^(zdrowie|lekarz|leki)/i, "expense", "Zdrowie"],
  [/^(jedzenie poza domem|rozrywka|wyjścia i wydarzenia|podróże|sport i hobby|multimedia, książki)/i, "expense", "Rozrywka"],
  [/^(czynsz|prąd$|gaz$|ogrzewanie|woda|(tv, )?internet|telefon|remont|wyposażenie|usługi domowe|ubezpieczenie domu)/i, "expense", "Dom i rachunki"],
  [/^wynagrodzenie/i, "income", "Wynagrodzenie"]
];

export const mapBankCategory = (bankCategory: string, type: string): string | undefined =>
  BANK_CATEGORIES.find(([pattern, forType]) => forType === type && pattern.test(bankCategory.trim()))?.[2];
