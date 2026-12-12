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
