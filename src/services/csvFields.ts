const ENGLISH_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function parseCsvDate(rawDate: string): string | null {
  if (!rawDate) return null;
  const trimmed = rawDate.trim().replace(/^['"]|['"]$/g, "");

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}T00:00:00Z`);
    return !isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === trimmed ? trimmed : null;
  }

  // DD.MM.YYYY or DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[\.\-\/](\d{1,2})[\.\-\/](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, "0");
    const month = dmyMatch[2].padStart(2, "0");
    const year = dmyMatch[3];
    const normalized = `${year}-${month}-${day}`;
    const parsed = new Date(`${normalized}T00:00:00Z`);
    return !isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === normalized ? normalized : null;
  }

  // DD.MM.YY lub DD/MM/YY — dwucyfrowy rok, częsty w eksportach bankowych
  const dmyShortMatch = trimmed.match(/^(\d{1,2})[\.\-\/](\d{1,2})[\.\-\/](\d{2})$/);
  if (dmyShortMatch) {
    const day = dmyShortMatch[1].padStart(2, "0");
    const month = dmyShortMatch[2].padStart(2, "0");
    // Próg 70: "26" → 2026, "99" → 1999. Wyciągi bankowe nie sięgają roku 2070.
    const shortYear = parseInt(dmyShortMatch[3], 10);
    const year = String(shortYear >= 70 ? 1900 + shortYear : 2000 + shortYear);
    const normalized = `${year}-${month}-${day}`;
    const parsed = new Date(`${normalized}T00:00:00Z`);
    return !isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === normalized ? normalized : null;
  }

  // YYYY.MM.DD or YYYY/MM/DD
  const ymdMatch = trimmed.match(/^(\d{4})[\.\-\/](\d{1,2})[\.\-\/](\d{1,2})$/);
  if (ymdMatch) {
    const year = ymdMatch[1];
    const month = ymdMatch[2].padStart(2, "0");
    const day = ymdMatch[3].padStart(2, "0");
    const normalized = `${year}-${month}-${day}`;
    const parsed = new Date(`${normalized}T00:00:00Z`);
    return !isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === normalized ? normalized : null;
  }

  // ISO string with time: YYYY-MM-DD HH:MM:SS or YYYY-MM-DDTHH:MM:SS
  const isoTimeMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})[ T]/);
  if (isoTimeMatch) {
    return isoTimeMatch[1];
  }

  // "1 Sep 2026" / "1 September 2026" (angielskie eksporty, np. Zen). Nie przechodzimy przez
  // new Date(): parsuje lokalnie, a toISOString() konwertuje do UTC, co w strefie +01/+02
  // cofa datę o dzień.
  const dMonYMatch = trimmed.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/);
  if (dMonYMatch) {
    const monthIndex = ENGLISH_MONTHS.indexOf(dMonYMatch[2].slice(0, 3).toLowerCase());
    if (monthIndex !== -1) {
      const normalized = `${dMonYMatch[3]}-${String(monthIndex + 1).padStart(2, "0")}-${dMonYMatch[1].padStart(2, "0")}`;
      const check = new Date(`${normalized}T00:00:00Z`);
      return !isNaN(check.getTime()) && check.toISOString().slice(0, 10) === normalized ? normalized : null;
    }
  }

  // JS Date parse fallback — składniki lokalne, żeby uniknąć przesunięcia o dzień przez UTC.
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
  }

  return null;
}

export function parseCsvAmount(rawAmount: string): { amount: number; isNegative: boolean } | null {
  if (!rawAmount || typeof rawAmount !== "string") return null;
  let str = rawAmount.trim();
  if (!str) return null;

  // Unifikacja wariantów minusa/pauzy oraz zdjęcie cudzysłowów
  str = str
    .replace(/[−–—]/g, "-")
    .replace(/^["']|["']$/g, "")
    .trim();

  if (!str) return null;

  // Notacja wykładnicza (np. "1E+300")
  if (/\d[eE][-+]?\d/.test(str)) return null;

  // 1. Odrzucenie jawnych wzorców dat przed jakąkolwiek modyfikacją tekstu
  // np. YYYY-MM-DD, YYYY/MM/DD, DD.MM.YYYY, DD-MM-YYYY, DD/MM/YYYY
  if (/^\s*\d{1,4}[.\-/]\d{1,2}[.\-/]\d{1,4}(\s+[0-9:]+)?\s*$/.test(str)) {
    return null;
  }

  // 1b. Odrzucenie zakresów dat (np. "01.10-02.12.2025", "01.10–02.12", "01.10 - 02.12")
  if (/\b\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?\s*[-–—]\s*\d{1,2}[./-]\d{1,2}/.test(str)) {
    return null;
  }

  // 1c. Odrzucenie wzorców miesiąc-rok (np. "08.2025", "10.2025", "za 08.2025")
  if (/^\s*(?:za\s+)?(?:0?[1-9]|1[0-2])[./]\d{4}\s*$/i.test(str)) {
    return null;
  }

  // 1d. Odrzucenie fragmentów dat dzień.miesiąc z kropką i wiodącym zerem (np. "01.10", "04.11", "01.10-")
  // bez jawnej waluty (PLN, EUR, etc.)
  const hasExplicitCurrency = /(?:\b(?:PLN|EUR|USD|GBP|CHF|zł|zl|€|\$|£)\b|[zł|zl|€|\$|£])/i.test(str);
  if (!hasExplicitCurrency && /^\s*[-+]?0[1-9]\.(?:0[1-9]|[12]\d|3[01])[-+]?\s*$/.test(str)) {
    return null;
  }

  // 2. Odrzucenie wewnętrznych myślników lub ukośników między cyframi (np. "2026-09-19", "12/34", "FV/2026/123")
  // Znak minus jest dozwolony WYŁĄCZNIE na samym początku ("-100") lub końcu ("100-")
  if (/\d\s*-\s*\d/.test(str) || /\//.test(str)) {
    return null;
  }

  // 3. Odrzucenie struktur numerów kont bankowych (NRB/IBAN: 26 cyfr) i kart płatniczych (16 cyfr)
  // E.g. "61 1090 1014 0000 0712 1981 2874", "4111 2222 3333 4444"
  // W kwotach finansowych grupowanie spacji to 3 cyfry (tysiące), nigdy 4 cyfry w blokach!
  if (/\b\d{4}\s+\d{4}\s+\d{4}\b/.test(str) || /^\s*\d{2}(\s+\d{4}){6}\s*$/.test(str)) {
    return null;
  }

  // 4. Usunięcie poprawnych kodów/symboli walut
  const withoutCurrency = str
    .replace(/(?:\b(?:PLN|EUR|USD|GBP|CHF|SEK|NOK|CZK|CAD|AUD|PLZ|złotych|euro)\b|[zł|zl|€|\$|£])/gi, "")
    .trim();

  if (!withoutCurrency) return null;

  // 5. KRYTYCZNE: Odrzucenie jakiegokolwiek ciągu, który nadal zawiera litery (Unicode \p{L})
  // np. "Skrytka Pocztowa 2108", "Przelew 100", "Faktura 123", "Konto 1020", "PL611090..."
  if (/\p{L}/u.test(withoutCurrency)) {
    return null;
  }

  // 6. Rozpoznanie znaku kwoty
  let isNegative = false;
  let work = withoutCurrency;
  if (
    work.startsWith("-") ||
    work.endsWith("-") ||
    (work.startsWith("(") && work.endsWith(")"))
  ) {
    isNegative = true;
  }

  // Usunięcie nawiasów oraz wiodącego/końcowego znaku plus/minus
  work = work
    .replace(/[()]/g, "")
    .replace(/^[-+]|[-+]$/g, "")
    .trim();

  // Usunięcie spacji (separatory tysięcy np. "1 234,56", "20 260 919,00")
  work = work.replace(/\s+/g, "");

  // 7. Dozwolone są teraz WYŁĄCZNIE cyfry, kropki i przecinki
  if (!work || !/^[\d.,]+$/.test(work)) {
    return null;
  }

  // 8. Sprawdzenie, czy kropki nie tworzą daty (np. "19.09.2026")
  if (/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(work)) {
    return null;
  }

  // 9. Odrzucenie 8-cyfrowego ciągu bez separatorów pasującego do daty YYYYMMDD (np. "20260919")
  if (/^(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/.test(work)) {
    if (!work.includes(",") && !work.includes(".")) {
      return null;
    }
  }

  const hasComma = work.includes(",");
  const hasDot = work.includes(".");

  // 10. Odrzucenie numerów kont (26 cyfr), kart (16 cyfr) i identyfikatorów bez części ułamkowej
  // Kwoty bez groszy powyżej 10 cyfr (od miliarda w górę bez separatora dziesiętnego) nie są transakcjami
  if (!hasComma && !hasDot) {
    if (work.length >= 10) {
      return null;
    }
  }

  // 11. Odrzucenie ciągów z wieloma kropkami/przecinkami, które nie są poprawnymi separatorami tysięcy
  // np. "12.34.56" (czas/IP) lub "1.2.3"
  if ((work.match(/\./g) || []).length >= 2) {
    const parts = work.split(".");
    // Wszystkie grupy wewnętrzne w zapisie tysięcznym muszą mieć dokładnie 3 cyfry (np. 1.000.000)
    for (let i = 1; i < parts.length - (hasComma ? 0 : 1); i++) {
      if (parts[i].length !== 3) return null;
    }
  }
  if ((work.match(/,/g) || []).length >= 2) {
    const parts = work.split(",");
    for (let i = 1; i < parts.length - (hasDot ? 0 : 1); i++) {
      if (parts[i].length !== 3) return null;
    }
  }

  // 12. Rozstrzygnięcie separatora dziesiętnego i tysięcy
  // Jeden separator i dokładnie trzy cyfry po nim („1.500”) to tysiące: kwoty nie mają trzech miejsc po przecinku.
  if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(work)) work = work.replace(/[.,]/, "");

  const lastComma = work.lastIndexOf(",");
  const lastDot = work.lastIndexOf(".");

  if (lastComma >= 0 && lastDot >= 0) {
    const decimalSeparator = lastComma > lastDot ? "," : ".";
    const thousandsSeparator = decimalSeparator === "," ? "." : ",";
    work = work.replaceAll(thousandsSeparator, "").replace(decimalSeparator, ".");
  } else if (lastComma >= 0) {
    const commaCount = (work.match(/,/g) || []).length;
    if (commaCount === 1) {
      work = work.replace(",", ".");
    } else {
      const afterLast = work.slice(lastComma + 1);
      if (afterLast.length === 2) {
        work = work.slice(0, lastComma).replaceAll(",", "") + "." + afterLast;
      } else {
        work = work.replaceAll(",", "");
      }
    }
  } else if (lastDot >= 0) {
    const dotCount = (work.match(/\./g) || []).length;
    if (dotCount > 1) {
      const afterLast = work.slice(lastDot + 1);
      if (afterLast.length === 2) {
        work = work.slice(0, lastDot).replaceAll(".", "") + "." + afterLast;
      } else {
        work = work.replaceAll(".", "");
      }
    }
  }

  const val = parseFloat(work);
  if (!Number.isFinite(val) || Number.isNaN(val)) {
    return null;
  }

  return {
    amount: Math.abs(val),
    isNegative: val < 0 || isNegative
  };
}
