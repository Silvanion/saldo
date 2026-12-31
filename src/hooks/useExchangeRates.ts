import { useEffect, useState } from "react";
import { getRatesInfo, getRatesWithFallback, RatesInfo } from "../services/currencyService";

// Przeliczenia czytają kursy synchronicznie z cache (convertAmountToCurrency), więc od pierwszego
// renderu działają bez sieci: ostatnia tabela NBP albo kursy awaryjne. Hook dociąga tabelę NBP
// (najwyżej raz na 24 h, getRatesWithFallback) tylko gdy `enabled` — czyli gdy profil ma operacje
// w obcej walucie. Zwraca opis kursów; zmiana tabeli zmienia `effectiveDate`/`tableNo`.
export function useExchangeRates(enabled: boolean): RatesInfo {
  const [info, setInfo] = useState<RatesInfo>(() => getRatesInfo());

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    getRatesWithFallback().then(() => {
      if (!cancelled) setInfo(getRatesInfo());
    });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return info;
}

/** Otwarte okno, formularz albo jednorazowy kod w widoku: ponowne montowanie skasowałoby to, co wpisano lub pokazano. */
const isUserEditing = () => Boolean(document.querySelector('[role="dialog"], #main-content form, #main-content [data-keep-mounted]'));

/**
 * Klucz, od którego widoki montują się od nowa z nowymi kursami. Czeka, aż zamknie się otwarte okno i formularz;
 * do tego czasu widok pokazuje kwoty po poprzednim kursie.
 */
export function useRatesKey(info: RatesInfo): string {
  const latest = info.tableNo ?? "fallback";
  const [applied, setApplied] = useState(latest);

  useEffect(() => {
    if (latest === applied) return;
    const apply = () => {
      if (!isUserEditing()) setApplied(latest);
    };
    apply();
    const timer = setInterval(apply, 500);
    return () => clearInterval(timer);
  }, [latest, applied]);

  return applied;
}
