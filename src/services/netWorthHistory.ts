import type { NetWorthSnapshot, Profile } from "../types";
import { roundCurrency } from "../utils";
import { convertAmountToCurrency } from "./currencyService";
import { calculateAssetBreakdown, calculateLiabilityBreakdown } from "./netWorthCalculations";

export interface NetWorthPoint {
  /** Miesiąc „RRRR-MM”. */
  month: string;
  /** Dzień, z którego pochodzi stan. */
  isoDate: string;
  assets: number;
  liabilities: number;
  netWorth: number;
}

/**
 * Historia z zapisanym stanem bieżącego miesiąca. Miesiąc ma jeden wpis: ostatni znany stan.
 * Zwraca tę samą tablicę, gdy nic się nie zmieniło, więc nie wywołuje zbędnego zapisu.
 */
export function recordNetWorth(profile: Profile, todayIso: string): NetWorthSnapshot[] | undefined {
  const history = profile.netWorthHistory;
  const month = todayIso.slice(0, 7);
  const assets = calculateAssetBreakdown(profile).totalAssets;
  const liabilities = calculateLiabilityBreakdown(profile).totalLiabilities;
  const current = history?.find((snapshot) => snapshot.month === month);

  if (!history?.length && assets === 0 && liabilities === 0) return history;
  if (current && current.assets === assets && current.liabilities === liabilities && current.currency === profile.currency) {
    return history;
  }
  const snapshot: NetWorthSnapshot = { month, isoDate: todayIso, assets, liabilities, currency: profile.currency };
  return [...(history || []).filter((item) => item.month !== month), snapshot].sort((a, b) => a.month.localeCompare(b.month));
}

/** Zapisane miesiące w walucie profilu; bieżący miesiąc jest liczony na żywo. */
export function getNetWorthHistory(profile: Profile, todayIso: string): NetWorthPoint[] {
  const assets = calculateAssetBreakdown(profile).totalAssets;
  const liabilities = calculateLiabilityBreakdown(profile).totalLiabilities;
  const month = todayIso.slice(0, 7);

  const saved = (profile.netWorthHistory || [])
    .filter((snapshot) => snapshot.month < month)
    .map((snapshot) => {
      const savedAssets = convertAmountToCurrency(snapshot.assets, snapshot.currency, profile.currency);
      const savedLiabilities = convertAmountToCurrency(snapshot.liabilities, snapshot.currency, profile.currency);
      return {
        month: snapshot.month,
        isoDate: snapshot.isoDate,
        assets: savedAssets,
        liabilities: savedLiabilities,
        netWorth: roundCurrency(savedAssets - savedLiabilities)
      };
    });

  return [...saved, { month, isoDate: todayIso, assets, liabilities, netWorth: roundCurrency(assets - liabilities) }];
}
