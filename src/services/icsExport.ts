/**
 * Przypomnienie o płatności jako plik iCalendar (.ics, RFC 5545).
 *
 * Plik otwiera każdy kalendarz (Apple, Outlook, Google, Thunderbird, kalendarz Androida) i powstaje
 * lokalnie: Saldo nie potrzebuje do tego konta ani połączenia z internetem.
 */

export interface IcsEventInput {
  summary: string;
  description: string;
  /** Data wydarzenia, YYYY-MM-DD. */
  date: string;
  /** Godzina rozpoczęcia, HH:MM (pomijana dla wydarzenia całodniowego). */
  time: string;
  isAllDay: boolean;
  recurrence: "none" | "monthly" | "yearly";
  /** Przypomnienia w minutach przed wydarzeniem. */
  reminders: number[];
  /** Stały identyfikator (np. id płatności), żeby ponowny import aktualizował wydarzenie zamiast je dublować. */
  uid?: string;
  /** Moment utworzenia (do testów); domyślnie teraz. */
  now?: Date;
}

/** Ucieczka tekstu w polach TEXT (RFC 5545, 3.3.11). */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** Zawijanie linii do 75 oktetów UTF-8 (RFC 5545, 3.1), bez rozcinania znaków wielobajtowych. */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    const limit = parts.length === 0 ? 75 : 74; // linie kontynuacji zaczynają się od spacji
    if (currentBytes + bytes > limit) {
      parts.push(current);
      current = "";
      currentBytes = 0;
    }
    current += char;
    currentBytes += bytes;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

const pad = (n: number) => String(n).padStart(2, "0");

function compactDate(isoDate: string): string {
  return isoDate.replace(/-/g, "");
}

function nextDay(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + 1));
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`;
}

function utcStamp(date: Date): string {
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

function localDateTime(isoDate: string, time: string, addHours = 0): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  // Obliczenia w UTC tylko po to, żeby przenieść przekroczenie północy; wynik to czas „pływający”
  // (bez strefy), który kalendarz pokaże w strefie użytkownika — tak jak godzina wpisana w formularzu.
  const date = new Date(Date.UTC(y, m - 1, d, hh + addHours, mm));
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}00`;
}

function randomUid(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function buildIcsEvent(input: IcsEventInput): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Saldo//Przypomnienie o platnosci//PL",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${input.uid ? escapeIcsText(input.uid) : randomUid()}@saldo.local`,
    `DTSTAMP:${utcStamp(input.now ?? new Date())}`,
  ];

  if (input.isAllDay) {
    lines.push(`DTSTART;VALUE=DATE:${compactDate(input.date)}`);
    lines.push(`DTEND;VALUE=DATE:${nextDay(input.date)}`);
  } else {
    lines.push(`DTSTART:${localDateTime(input.date, input.time)}`);
    lines.push(`DTEND:${localDateTime(input.date, input.time, 1)}`);
  }

  if (input.recurrence === "monthly") lines.push("RRULE:FREQ=MONTHLY");
  if (input.recurrence === "yearly") lines.push("RRULE:FREQ=YEARLY");

  lines.push(`SUMMARY:${escapeIcsText(input.summary.trim())}`);
  if (input.description.trim()) lines.push(`DESCRIPTION:${escapeIcsText(input.description.trim())}`);

  for (const minutes of input.reminders) {
    lines.push(
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcsText(input.summary.trim())}`,
      minutes > 0 ? `TRIGGER:-PT${Math.round(minutes)}M` : "TRIGGER:PT0M",
      "END:VALARM"
    );
  }

  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

/** Bezpieczna nazwa pliku z tytułu wydarzenia. */
export function icsFileName(summary: string, date: string): string {
  const slug = summary
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l").replace(/Ł/g, "L")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 40);
  return `saldo-przypomnienie-${slug || "platnosc"}-${date}.ics`;
}
