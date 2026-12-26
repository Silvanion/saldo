import { investmentValue, investmentValueAt } from "./investmentValue";
import { DebtItem, Payment, Profile } from "../types";
import { listOwnedAssets } from "./ownedAssets";
import { calculateRunway } from "./budgetCalculations";
import { convertAmountToCurrency } from "./currencyService";
import { calculateAccountBalance, calculateTotalBalance } from "./accountBalances";
import { AMOUNT_TOLERANCE, LOAN_TEXT } from "./debtInstallments";
import { roundCurrency } from "../utils";

export interface AssetBreakdown {
  liquidCash: number;
  savings: number;
  investments: number;
  property: number;
  totalAssets: number;
}

export interface LiabilityBreakdown {
  debts: number;
  unpaidBills: number;
  totalLiabilities: number;
}

export interface NetWorthTimelinePoint {
  date: string; // "YYYY-MM"
  label: string; // "Sty 2026"
  assets: number;
  liabilities: number | null;
  netWorth: number;
}

export interface NetWorthSummary {
  netWorth: number;
  assets: AssetBreakdown;
  liabilities: LiabilityBreakdown;
  debtToAssetsRatio: number;
  liquidRunwayMonths: number;
  momChange: {
    absolute: number;
    percentage: number;
  };
  timeline: NetWorthTimelinePoint[];
}

const MONTH_NAMES_PL = [
  "Sty", "Lut", "Mar", "Kwi", "Maj", "Cze",
  "Lip", "Sie", "Wrz", "Paź", "Lis", "Gru"
];

/**
 * Oblicza szczegółowe rozbicie aktywów dla danego profilu.
 */
export function calculateAssetBreakdown(profile: Profile | null): AssetBreakdown {
  if (!profile) {
    return {
      liquidCash: 0,
      savings: 0,
      investments: 0,
      property: 0,
      totalAssets: 0,
    };
  }

  const currentBalance = calculateTotalBalance(profile);

  const goals = Array.isArray(profile.goals) ? profile.goals : [];
  const savedGoals = goals.reduce(
    (sum, g) => sum + convertAmountToCurrency(Number(g.saved) || 0, g.currency, profile.currency),
    0
  );
  const savings = roundCurrency(Math.min(Math.max(0, currentBalance), Math.max(0, savedGoals)));
  const liquidCash = roundCurrency(currentBalance - savings);

  const investments = Array.isArray(profile.investments) ? profile.investments : [];
  const investmentsTotal = roundCurrency(
    investments.reduce(
      (sum, i) => sum + convertAmountToCurrency(investmentValue(i), i.currency, profile.currency),
      0
    )
  );

  const property = roundCurrency(
    listOwnedAssets(profile).reduce(
      (sum, item) => sum + convertAmountToCurrency(item.value, item.currency, profile.currency),
      0
    )
  );

  const totalAssets = roundCurrency(liquidCash + savings + investmentsTotal + property);

  return {
    liquidCash,
    savings,
    investments: investmentsTotal,
    property,
    totalAssets,
  };
}

/** Osobne, proste wzorce: jeden z powtórzeniami zwalniałby kwadratowo na długich nazwach. */
const isCardRepaymentText = (text: string) =>
  (/sp[łl]at/i.test(text) && /kart/i.test(text)) || /kart[ayęeą]? kredytow/i.test(text);

const isCardDebt = (debt: DebtItem) => debt.type === "credit_card" || debt.type === "revolving";

/** Konta z limitem, na których jest zadłużenie, z jego kwotą w walucie profilu. */
function listCreditAccountsInDebt(profile: Profile) {
  return (profile.accounts || [])
    .filter((account) => account.hasCreditLimit)
    .map((account) => ({
      name: account.name.trim().toLowerCase(),
      debt: -convertAmountToCurrency(
        calculateAccountBalance(profile, account),
        account.currency || profile.currency,
        profile.currency
      )
    }))
    .filter((account) => account.debt > 0);
}

/**
 * Karta wpisana i jako konto z ujemnym saldem, i jako dług, to jedno zobowiązanie. Zwraca część długu,
 * którą już pokazuje saldo konta. Łączy po nazwie, a gdy karta i konto są po jednym, po zbliżonej kwocie.
 */
function matchDebtsToAccounts(profile: Profile, debts: DebtItem[]): Map<string, number> {
  const covered = new Map<string, number>();
  const cardDebts = debts.filter((d) => isCardDebt(d) && Number(d.balance) > 0);
  let accounts = listCreditAccountsInDebt(profile);

  for (const debt of cardDebts) {
    const name = debt.name.trim().toLowerCase();
    const match = accounts.find((a) => a.name && name && (a.name.includes(name) || name.includes(a.name)));
    if (!match) continue;
    covered.set(debt.id, match.debt);
    accounts = accounts.filter((a) => a !== match);
  }

  const unmatched = cardDebts.filter((d) => !covered.has(d.id));
  if (unmatched.length === 1 && accounts.length === 1) {
    const balance = convertAmountToCurrency(Number(unmatched[0].balance), unmatched[0].currency, profile.currency);
    if (Math.abs(balance - accounts[0].debt) <= balance * AMOUNT_TOLERANCE) covered.set(unmatched[0].id, accounts[0].debt);
  }
  return covered;
}

/** Rachunek na ratę lub spłatę karty, gdy sam dług jest już policzony. */
function isRepaymentOfKnownDebt(profile: Profile, debts: DebtItem[], payment: Payment): boolean {
  const text = `${payment.name || ""} ${payment.category || ""}`;
  if (isCardRepaymentText(text)) {
    return debts.some((d) => isCardDebt(d) && Number(d.balance) > 0) || listCreditAccountsInDebt(profile).length > 0;
  }
  if (!LOAN_TEXT.test(text)) return false;
  const amount = convertAmountToCurrency(Number(payment.amount) || 0, payment.currency, profile.currency);
  return debts.some((d) => {
    if (isCardDebt(d) || !(Number(d.balance) > 0)) return false;
    const installment = convertAmountToCurrency(Number(d.monthlyPayment) || 0, d.currency, profile.currency);
    return installment > 0 && Math.abs(amount - installment) <= installment * AMOUNT_TOLERANCE;
  });
}

/** Czynne długi z kwotą liczoną do zobowiązań w walucie profilu, bez części widocznej już w saldzie konta. */
export function listCountedDebts(profile: Profile): { debt: DebtItem; amount: number }[] {
  const activeDebts = (Array.isArray(profile.debts) ? profile.debts : []).filter((d) => d.status !== "closed");
  const coveredByAccounts = matchDebtsToAccounts(profile, activeDebts);
  return activeDebts.map((debt) => {
    const balance = convertAmountToCurrency(Number(debt.balance) || 0, debt.currency, profile.currency);
    return { debt, amount: Math.max(0, balance - (coveredByAccounts.get(debt.id) || 0)) };
  });
}

/**
 * Oblicza szczegółowe rozbicie zobowiązań dla danego profilu. Każdy dług liczy raz, także gdy jest
 * wpisany równocześnie jako konto, kredyt i rachunek do zapłaty.
 */
export function calculateLiabilityBreakdown(profile: Profile | null): LiabilityBreakdown {
  if (!profile) {
    return {
      debts: 0,
      unpaidBills: 0,
      totalLiabilities: 0,
    };
  }

  const countedDebts = listCountedDebts(profile);
  const activeDebts = countedDebts.map(({ debt }) => debt);
  const debtsTotal = roundCurrency(countedDebts.reduce((sum, { amount }) => sum + amount, 0));

  const payments = Array.isArray(profile.payments) ? profile.payments : [];
  const unpaidBills = roundCurrency(
    payments
      .filter((p) => p.status !== "Opłacono" && !isRepaymentOfKnownDebt(profile, activeDebts, p))
      .reduce((sum, p) => sum + convertAmountToCurrency(Number(p.amount) || 0, p.currency, profile.currency), 0)
  );

  const totalLiabilities = roundCurrency(debtsTotal + unpaidBills);

  return {
    debts: debtsTotal,
    unpaidBills,
    totalLiabilities,
  };
}

/**
 * Generuje punkty osi czasu majątku netto dla ostatnich N miesięcy.
 */
export function generateNetWorthTimeline(
  profile: Profile | null,
  monthsCount: number = 6,
  referenceDate: Date = new Date()
): NetWorthTimelinePoint[] {
  const result: NetWorthTimelinePoint[] = [];
  const count = Math.max(1, monthsCount);

  // Ustalamy listę miesięcy YYYY-MM
  const months: { year: number; month: number; key: string; label: string; endIso: string }[] = [];
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth(); // 0-indexed

  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(refYear, refMonth - i, 1);
    const y = d.getFullYear();
    const m = d.getMonth();
    const mm = String(m + 1).padStart(2, "0");
    const key = `${y}-${mm}`;
    const label = `${MONTH_NAMES_PL[m]} ${y}`;
    // Ostatni dzień danego miesiąca
    const lastDay = new Date(y, m + 1, 0).getDate();
    const endIso = `${y}-${mm}-${String(lastDay).padStart(2, "0")}`;
    months.push({ year: y, month: m, key, label, endIso });
  }

  if (!profile) {
    return months.map((m) => ({
      date: m.key,
      label: m.label,
      assets: 0,
      liabilities: null,
      netWorth: 0,
    }));
  }

  const investments = Array.isArray(profile.investments) ? profile.investments : [];

  // Only dated ledger movements can be reconstructed historically; current debt, bill and property snapshots cannot.
  for (const m of months) {
    // Suma transakcji do końca danego miesiąca
    const liquidAtMonth = roundCurrency(calculateTotalBalance(profile, m.endIso));

    const datedInvestments = investments.reduce((sum, investment) => {
      if (!investment.isoDate || investment.isoDate > m.endIso) return sum;
      return sum + convertAmountToCurrency(investmentValueAt(investment, m.endIso), investment.currency, profile.currency);
    }, 0);
    const monthAssets = roundCurrency(liquidAtMonth + datedInvestments);
    const monthNetWorth = monthAssets;

    result.push({
      date: m.key,
      label: m.label,
      assets: monthAssets,
      liabilities: null,
      netWorth: monthNetWorth,
    });
  }

  return result;
}

/** Zmiana względem stanu zapisanego w poprzednim miesiącu; bez takiego zapisu zero. */
function getMonthlyChange(profile: Profile | null, netWorth: number, referenceDate: Date) {
  const previousDate = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - 1, 1);
  const month = `${previousDate.getFullYear()}-${String(previousDate.getMonth() + 1).padStart(2, "0")}`;
  const snapshot = profile?.netWorthHistory?.find((item) => item.month === month);
  if (!profile || !snapshot) return { absolute: 0, percentage: 0 };

  const previous = convertAmountToCurrency(snapshot.assets - snapshot.liabilities, snapshot.currency, profile.currency);
  const absolute = roundCurrency(netWorth - previous);
  return { absolute, percentage: previous > 0 ? roundCurrency((absolute / previous) * 100) : 0 };
}

/**
 * Główna funkcja wyliczająca pełne podsumowanie majątku netto.
 */
export function calculateNetWorthSummary(
  profile: Profile | null,
  referenceDate: Date = new Date()
): NetWorthSummary {
  const assets = calculateAssetBreakdown(profile);
  const liabilities = calculateLiabilityBreakdown(profile);
  const netWorth = roundCurrency(assets.totalAssets - liabilities.totalLiabilities);

  // Wskaźnik zadłużenia do aktywów (%)
  let debtToAssetsRatio = 0;
  if (assets.totalAssets > 0) {
    debtToAssetsRatio = roundCurrency((liabilities.totalLiabilities / assets.totalAssets) * 100);
  } else if (liabilities.totalLiabilities > 0) {
    debtToAssetsRatio = 100;
  }

  // Runway w miesiącach
  const runway = calculateRunway(profile);
  const liquidRunwayMonths = isFinite(runway.runwayMonths) ? runway.runwayMonths : 99;

  // Oś czasu 6 miesięcy
  const timeline = generateNetWorthTimeline(profile, 6, referenceDate);

  return {
    netWorth,
    assets,
    liabilities,
    debtToAssetsRatio,
    liquidRunwayMonths,
    momChange: getMonthlyChange(profile, netWorth, referenceDate),
    timeline,
  };
}
