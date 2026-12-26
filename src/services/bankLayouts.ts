// Różnice między eksportami CSV polskich banków, których nie widać w samych nagłówkach kolumn.

import { parseCsvAmount, parseCsvDate } from "./parseCsv";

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
