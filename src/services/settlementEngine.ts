import { Profile, SupportedCurrency } from "../types";
import { roundCurrency } from "../utils";
import { convertAmountToCurrency } from "./currencyService";

export interface SettlementResult {
  net: number; // total net = historyNet + upcomingNet (retained for backward compatibility)
  historyNet: number; // strictly from realized transactions (transactions) adjusted by settlements
  upcomingNet: number; // strictly from unpaid payments (payments with status !== "Opłacono")
  myPaidSharedExpenses: number; // total paid by me (transactions + unpaid payments)
  partnerPaidSharedExpenses: number; // total paid by partner (transactions + unpaid payments)
  myPaidHistoryExpenses: number;
  partnerPaidHistoryExpenses: number;
  myPaidUpcomingExpenses: number;
  partnerPaidUpcomingExpenses: number;
  settlementsTotal: number;
}

interface SplitResult {
  delta: number;
  myPaid: number;
  partnerPaid: number;
}

function calculateItemSplit(
  amount: number,
  type: "expense" | "income",
  paidBy?: "me" | "partner" | "joint",
  splitMode?: "none" | "equal"
): SplitResult {
  if (splitMode !== "equal") {
    return { delta: 0, myPaid: 0, partnerPaid: 0 };
  }

  const half = amount / 2;

  if (type === "expense") {
    if (paidBy === "me") {
      return { delta: half, myPaid: amount, partnerPaid: 0 };
    } else if (paidBy === "partner") {
      return { delta: -half, myPaid: 0, partnerPaid: amount };
    }
  } else if (type === "income") {
    if (paidBy === "me") {
      return { delta: -half, myPaid: 0, partnerPaid: 0 };
    } else if (paidBy === "partner") {
      return { delta: half, myPaid: 0, partnerPaid: 0 };
    }
  }

  return { delta: 0, myPaid: 0, partnerPaid: 0 };
}

/**
 * Oblicza saldo rozliczeń partnerów dla profilu wspólnego (shared).
 * 
 * Kwoty w obcej walucie są przeliczane na walutę profilu po bieżącym kursie.
 *
 * Zasady rozliczenia (dla pozycji z splitMode === "equal"):
 * 1. Transakcje (zrealizowane wydatek/przychód) -> historyNet:
 *    - Expense paidBy="me": Partner winien połowę (historyNet += amount / 2)
 *    - Expense paidBy="partner": Ja winien połowę (historyNet -= amount / 2)
 *    - Expense paidBy="joint": Saldo netto bez zmian (0)
 *    - Income paidBy="me": Zgarnąłem całość, oddaję 50% partnerowi (historyNet -= amount / 2)
 *    - Income paidBy="partner": Partner zgarnął całość, jest mi winien 50% (historyNet += amount / 2)
 * 
 * 2. Płatności (nadchodzące nieopłacone rachunki) -> upcomingNet:
 *    - Liczone TYLKO wtedy, gdy status !== "Opłacono" ("Do opłacenia").
 *    - PaidBy="me": Partner winien połowę nadchodzącego rachunku (upcomingNet += amount / 2)
 *    - PaidBy="partner": Ja winien połowę nadchodzącego rachunku (upcomingNet -= amount / 2)
 * 
 * 3. Rozliczenia ręczne (SettlementEntry):
 *    - s.amount > 0 ("Partner oddał mi"): redukuje dodatni dług partnera (historyNet -= amount)
 *    - s.amount < 0 ("Ja oddałem partnerowi"): redukuje mój ujemny dług (historyNet -= amount, np. -(-50) = +50)
 */
export function calculatePartnerSettlement(profile: Profile): SettlementResult {
  if (profile.kind !== "shared") {
    return {
      net: 0,
      historyNet: 0,
      upcomingNet: 0,
      myPaidSharedExpenses: 0,
      partnerPaidSharedExpenses: 0,
      myPaidHistoryExpenses: 0,
      partnerPaidHistoryExpenses: 0,
      myPaidUpcomingExpenses: 0,
      partnerPaidUpcomingExpenses: 0,
      settlementsTotal: 0
    };
  }

  // Najpierw suma w każdej walucie, potem przeliczenie: saldo rozliczone co do grosza zostaje zerem przy każdym kursie.
  const newSums = () => ({ historyNet: 0, upcomingNet: 0, myPaidHistory: 0, partnerPaidHistory: 0, myPaidUpcoming: 0, partnerPaidUpcoming: 0, settlements: 0 });
  type Sums = ReturnType<typeof newSums>;
  const sumsByCurrency = new Map<SupportedCurrency, Sums>();
  const sumsFor = (currency: SupportedCurrency = profile.currency) => {
    const sums = sumsByCurrency.get(currency) ?? newSums();
    sumsByCurrency.set(currency, sums);
    return sums;
  };

  // 1. Transakcje (wydatek i przychód) -> historyNet
  for (const tx of profile.transactions || []) {
    if (tx.type === "transfer") continue;
    const split = calculateItemSplit(tx.amount, tx.type, tx.paidBy, tx.splitMode);
    const sums = sumsFor(tx.currency);
    sums.historyNet += split.delta;
    sums.myPaidHistory += split.myPaid;
    sums.partnerPaidHistory += split.partnerPaid;
  }

  // 2. Płatności (nadchodzące nieopłacone rachunki) -> upcomingNet
  for (const p of profile.payments || []) {
    if (p.status !== "Opłacono") {
      const split = calculateItemSplit(p.amount, "expense", p.paidBy, p.splitMode);
      const sums = sumsFor(p.currency);
      sums.upcomingNet += split.delta;
      sums.myPaidUpcoming += split.myPaid;
      sums.partnerPaidUpcoming += split.partnerPaid;
    }
  }

  // 3. Rozliczenia ręczne (SettlementEntry) -> modyfikują historyNet
  for (const s of profile.settlements || []) {
    const sums = sumsFor(s.currency);
    sums.settlements += s.amount;
    sums.historyNet -= s.amount;
  }

  const total = (key: keyof Sums) =>
    [...sumsByCurrency].reduce((sum, [currency, sums]) => sum + convertAmountToCurrency(roundCurrency(sums[key]), currency, profile.currency), 0);

  const historyNet = total("historyNet");
  const upcomingNet = total("upcomingNet");
  const myPaidHistoryExpenses = total("myPaidHistory");
  const partnerPaidHistoryExpenses = total("partnerPaidHistory");
  const myPaidUpcomingExpenses = total("myPaidUpcoming");
  const partnerPaidUpcomingExpenses = total("partnerPaidUpcoming");
  const settlementsTotal = total("settlements");

  const net = historyNet + upcomingNet;
  const myPaidSharedExpenses = myPaidHistoryExpenses + myPaidUpcomingExpenses;
  const partnerPaidSharedExpenses = partnerPaidHistoryExpenses + partnerPaidUpcomingExpenses;

  return {
    net: roundCurrency(net),
    historyNet: roundCurrency(historyNet),
    upcomingNet: roundCurrency(upcomingNet),
    myPaidSharedExpenses: roundCurrency(myPaidSharedExpenses),
    partnerPaidSharedExpenses: roundCurrency(partnerPaidSharedExpenses),
    myPaidHistoryExpenses: roundCurrency(myPaidHistoryExpenses),
    partnerPaidHistoryExpenses: roundCurrency(partnerPaidHistoryExpenses),
    myPaidUpcomingExpenses: roundCurrency(myPaidUpcomingExpenses),
    partnerPaidUpcomingExpenses: roundCurrency(partnerPaidUpcomingExpenses),
    settlementsTotal: roundCurrency(settlementsTotal)
  };
}
