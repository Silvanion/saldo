import { Transaction } from "../types";
import { getLocalDateIso } from "../utils";
import { convertAmountToCurrency } from "./currencyService";

export type ZusTier = "full" | "preferential" | "relief_start";
export type RyczaltRate = 3 | 5.5 | 8.5 | 12 | 14 | 15 | 17;
export type TaxForm = "ryczalt" | "linear" | "scale";

export interface TaxCalculationInput {
  monthlyRevenue: number;
  monthlyCosts: number;
  zusTier: ZusTier;
  includeSickPay?: boolean;
  ryczaltRate?: RyczaltRate;
  vatRate?: number; // np. 23, 8 lub 0 (zwolniony)
  isVatPayer?: boolean;
  /** Dzień (YYYY-MM-DD), z którego brać stawki. Brak = dziś. */
  asOfDate?: string;
}

export interface TaxCalculationResult {
  form: TaxForm;
  formLabel: string;
  monthlyRevenue: number;
  monthlyCosts: number;
  zusSocial: number;
  healthInsurance: number;
  taxBase: number;
  incomeTax: number;
  netIncome: number;
  effectiveTaxRatePercent: number;
  vatDue: number;
  taxBufferToSetAside: number; // ZUS + Zdrowotna + PIT (+ VAT jeśli dotyczy)
  annualNetIncome: number;
  annualTotalTaxes: number;
}

export interface TaxComparisonSummary {
  input: TaxCalculationInput;
  ryczalt: TaxCalculationResult;
  linear: TaxCalculationResult;
  scale: TaxCalculationResult;
  bestForm: TaxForm;
  bestFormLabel: string;
  annualDifferenceBestVsWorst: number;
  annualDifferenceBestVsLinear: number;
  recommendationReason: string;
}

// Stałe wskaźniki podatkowe Polska 2026
// Zaktualizowane na podstawie oficjalnych stawek ZUS/GUS na 2026 r. (płaca
// minimalna 4806 zł, przeciętne wynagrodzenie w sektorze przedsiębiorstw za
// IV kw. 2025 ogłoszone przez GUS 22.01.2026 = 9228,64 zł) — poprzednie
// wartości pochodziły z 2025 r. i zaniżały wyliczaną rezerwę podatkową o
// ok. 100-200 zł miesięcznie.
export const TAX_CONSTANTS_PL = {
  MIN_WAGE: 4806,
  AVG_ENTERPRISE_WAGE: 9228.64,
  // ZUS Pełny (podstawa 60% prognozowanego przeciętnego wynagrodzenia)
  FULL_ZUS_WITH_SICK: 1926.76,
  FULL_ZUS_WITHOUT_SICK: 1788.29,
  // ZUS Preferencyjny (podstawa 30% minimalnego wynagrodzenia = 1441,80 zł)
  PREF_ZUS_WITH_SICK: 456.18,
  PREF_ZUS_WITHOUT_SICK: 420.87,
  // Zdrowotna Ryczałt 2026 (60%, 100%, 180% przeciętnego wynagrodzenia * 9%)
  RYCZALT_HEALTH_TIER_1: 498.35, // do 60k rocznie
  RYCZALT_HEALTH_TIER_2: 830.58, // 60k - 300k rocznie
  RYCZALT_HEALTH_TIER_3: 1495.04, // pow. 300k rocznie
  // Minimalna zdrowotna (9% z pełnego minimalnego wynagrodzenia od 2026 r.)
  MIN_HEALTH_INSURANCE: 432.54,
  // Limit odliczenia zdrowotnej na podatku liniowym (roczny)
  LINEAR_HEALTH_DEDUCTION_ANNUAL_LIMIT: 14100,
  // Skala podatkowa
  SCALE_TAX_FREE_ALLOWANCE: 30000,
  SCALE_TAX_REDUCING_ANNUAL: 3600,
  SCALE_FIRST_THRESHOLD: 120000,
  SCALE_LOWER_RATE: 0.12,
  SCALE_HIGHER_RATE: 0.32,
  LINEAR_RATE: 0.19,
};

export type TaxConstants = typeof TAX_CONSTANTS_PL;

/**
 * Stawki 2027: ZUS wg obwieszczenia M.P. 2026 poz. 1098 (prognozowane przeciętne wynagrodzenie 10 033 zł),
 * płaca minimalna 4950 zł wg Dz.U. 2026 poz. 1213, limit odliczenia zdrowotnej wg obwieszczenia MF z XI 2026.
 * Progi zdrowotnej na ryczałcie GUS poda dopiero w styczniu 2027, więc zostają kwoty z 2026 r.
 */
export const TAX_CONSTANTS_PL_2027: TaxConstants = {
  ...TAX_CONSTANTS_PL,
  MIN_WAGE: 4950,
  FULL_ZUS_WITH_SICK: 2052.15,
  FULL_ZUS_WITHOUT_SICK: 1904.66,
  PREF_ZUS_WITH_SICK: 469.85,
  PREF_ZUS_WITHOUT_SICK: 433.47,
  MIN_HEALTH_INSURANCE: 445.5,
  LINEAR_HEALTH_DEDUCTION_ANNUAL_LIMIT: 15100,
};

export interface TaxRates {
  constants: TaxConstants;
  year: number;
  /** Czego jeszcze nie ogłoszono; pokazujemy to przy wyniku. */
  notice?: string;
}

export function getTaxRates(isoDate: string = getLocalDateIso()): TaxRates {
  if (isoDate < "2027-01-01") return { constants: TAX_CONSTANTS_PL, year: 2026 };
  // Rok składkowy zdrowotnej trwa od lutego do stycznia, więc w styczniu obowiązuje jeszcze minimum z 2026 r.
  const constants =
    isoDate < "2027-02-01"
      ? { ...TAX_CONSTANTS_PL_2027, MIN_HEALTH_INSURANCE: TAX_CONSTANTS_PL.MIN_HEALTH_INSURANCE }
      : TAX_CONSTANTS_PL_2027;
  const notice =
    isoDate >= "2028-01-01"
      ? "Aplikacja nie ma jeszcze stawek na ten rok. Wynik liczony jest stawkami z 2027 r."
      : "Składka zdrowotna na ryczałcie liczona jest kwotami z 2026 r., bo nowych kwot nie ma jeszcze w aplikacji.";
  return { constants, year: 2027, notice };
}

/**
 * Wylicza składki ZUS społeczne (bez składki zdrowotnej)
 */
export function calculateSocialZus(
  tier: ZusTier,
  includeSickPay = true,
  constants: TaxConstants = getTaxRates().constants
): number {
  if (tier === "relief_start") {
    return 0;
  }
  if (tier === "preferential") {
    return includeSickPay
      ? constants.PREF_ZUS_WITH_SICK
      : constants.PREF_ZUS_WITHOUT_SICK;
  }
  return includeSickPay
    ? constants.FULL_ZUS_WITH_SICK
    : constants.FULL_ZUS_WITHOUT_SICK;
}

/**
 * Wyznacza miesięczną składkę zdrowotną w zależności od formy i poziomu przychodu/dochodu
 */
export function calculateHealthInsurance(
  form: TaxForm,
  monthlyRevenue: number,
  monthlyIncome: number,
  constants: TaxConstants = getTaxRates().constants
): number {
  if (form === "ryczalt") {
    const annualProjectedRevenue = monthlyRevenue * 12;
    if (annualProjectedRevenue <= 60000) {
      return constants.RYCZALT_HEALTH_TIER_1;
    } else if (annualProjectedRevenue <= 300000) {
      return constants.RYCZALT_HEALTH_TIER_2;
    } else {
      return constants.RYCZALT_HEALTH_TIER_3;
    }
  }

  if (form === "linear") {
    // 4.9% dochodu, nie mniej niż 9% minimalnego wynagrodzenia
    const calculated = Math.max(0, monthlyIncome) * 0.049;
    return Math.max(constants.MIN_HEALTH_INSURANCE, Math.round(calculated));
  }

  // Skala podatkowa: 9% dochodu, nie mniej niż 9% minimalnego wynagrodzenia
  const calculated = Math.max(0, monthlyIncome) * 0.09;
  return Math.max(constants.MIN_HEALTH_INSURANCE, Math.round(calculated));
}

/**
 * Oblicza podatek i wynik dla pojedynczej formy opodatkowania
 */
export function calculateSingleTaxForm(
  form: TaxForm,
  input: TaxCalculationInput
): TaxCalculationResult {
  const {
    monthlyRevenue,
    monthlyCosts,
    zusTier,
    includeSickPay = true,
    ryczaltRate = 12,
    vatRate = 23,
    isVatPayer = true,
  } = input;

  const { constants } = getTaxRates(input.asOfDate);
  const zusSocial = calculateSocialZus(zusTier, includeSickPay, constants);
  const vatDue = isVatPayer
    ? Math.max(0, Math.round((monthlyRevenue * (vatRate / 100)) - (monthlyCosts * (vatRate / 100))))
    : 0;

  let formLabel = "";
  let healthInsurance = 0;
  let taxBase = 0;
  let incomeTax = 0;
  let netIncome = 0;

  if (form === "ryczalt") {
    formLabel = `Ryczałt (${ryczaltRate}%)`;
    // Próg składki zdrowotnej zależy od przychodu pomniejszonego o składki społeczne.
    healthInsurance = calculateHealthInsurance("ryczalt", monthlyRevenue - zusSocial, 0, constants);

    // Ryczałt: odliczenie ZUS społecznego oraz 50% zapłaconej składki zdrowotnej
    const healthDeduction = healthInsurance * 0.5;
    taxBase = Math.max(0, Math.round(monthlyRevenue - zusSocial - healthDeduction));
    incomeTax = Math.round(taxBase * (ryczaltRate / 100));

    // Na rękę: Przychód - Koszty - ZUS - Zdrowotna - PIT
    netIncome = Math.round(monthlyRevenue - monthlyCosts - zusSocial - healthInsurance - incomeTax);
  } else if (form === "linear") {
    formLabel = "Podatek Liniowy (19%)";
    const grossIncomeBeforeZus = Math.max(0, monthlyRevenue - monthlyCosts);
    const incomeAfterZus = Math.max(0, grossIncomeBeforeZus - zusSocial);

    healthInsurance = calculateHealthInsurance("linear", monthlyRevenue, incomeAfterZus, constants);

    // Liniowy: odliczenie zdrowotnej od dochodu do limitu miesięcznego (~966 zł)
    const monthlyHealthDeductionLimit = Math.round(
      constants.LINEAR_HEALTH_DEDUCTION_ANNUAL_LIMIT / 12
    );
    const healthDeduction = Math.min(healthInsurance, monthlyHealthDeductionLimit);

    taxBase = Math.max(0, Math.round(incomeAfterZus - healthDeduction));
    incomeTax = Math.round(taxBase * constants.LINEAR_RATE);

    netIncome = Math.round(monthlyRevenue - monthlyCosts - zusSocial - healthInsurance - incomeTax);
  } else {
    // Skala podatkowa (12% / 32%)
    formLabel = "Skala Podatkowa (12% / 32%)";
    const grossIncomeBeforeZus = Math.max(0, monthlyRevenue - monthlyCosts);
    const monthlyTaxableIncome = Math.max(0, grossIncomeBeforeZus - zusSocial);

    healthInsurance = calculateHealthInsurance("scale", monthlyRevenue, monthlyTaxableIncome, constants);
    taxBase = Math.round(monthlyTaxableIncome);

    // Roczna projekcja dla progów 120 000 zł i kwoty zmniejszającej
    const annualIncome = monthlyTaxableIncome * 12;
    let annualPit = 0;
    if (annualIncome <= constants.SCALE_TAX_FREE_ALLOWANCE) {
      annualPit = 0;
    } else if (annualIncome <= constants.SCALE_FIRST_THRESHOLD) {
      annualPit = Math.max(
        0,
        annualIncome * constants.SCALE_LOWER_RATE - constants.SCALE_TAX_REDUCING_ANNUAL
      );
    } else {
      const basePart =
        constants.SCALE_FIRST_THRESHOLD * constants.SCALE_LOWER_RATE -
        constants.SCALE_TAX_REDUCING_ANNUAL;
      const overPart =
        (annualIncome - constants.SCALE_FIRST_THRESHOLD) * constants.SCALE_HIGHER_RATE;
      annualPit = basePart + overPart;
    }

    incomeTax = Math.round(annualPit / 12);
    netIncome = Math.round(monthlyRevenue - monthlyCosts - zusSocial - healthInsurance - incomeTax);
  }

  const totalDeductions = zusSocial + healthInsurance + incomeTax;
  const effectiveTaxRatePercent =
    monthlyRevenue > 0 ? Number(((totalDeductions / monthlyRevenue) * 100).toFixed(1)) : 0;

  const taxBufferToSetAside = Math.round(totalDeductions + vatDue);
  const annualNetIncome = netIncome * 12;
  const annualTotalTaxes = totalDeductions * 12;

  return {
    form,
    formLabel,
    monthlyRevenue,
    monthlyCosts,
    zusSocial,
    healthInsurance,
    taxBase,
    incomeTax,
    netIncome,
    effectiveTaxRatePercent,
    vatDue,
    taxBufferToSetAside,
    annualNetIncome,
    annualTotalTaxes,
  };
}

/**
 * Porównuje wszystkie trzy formy opodatkowania i wyznacza optymalną rekomendację
 */
export function compareAllTaxForms(input: TaxCalculationInput): TaxComparisonSummary {
  const ryczalt = calculateSingleTaxForm("ryczalt", input);
  const linear = calculateSingleTaxForm("linear", input);
  const scale = calculateSingleTaxForm("scale", input);

  const results = [ryczalt, linear, scale];
  results.sort((a, b) => b.netIncome - a.netIncome);

  const best = results[0];
  const worst = results[results.length - 1];

  const annualDifferenceBestVsWorst = Math.max(0, best.annualNetIncome - worst.annualNetIncome);
  const annualDifferenceBestVsLinear =
    best.form === "linear" ? 0 : Math.max(0, best.annualNetIncome - linear.annualNetIncome);

  let recommendationReason = "";
  if (best.form === "ryczalt") {
    recommendationReason = `Ryczałt (${input.ryczaltRate || 12}%) daje najwyższy zysk netto (${best.netIncome} zł/mc) z uwagi na niskie koszty działalności i zryczałtowaną stawkę podatku.`;
  } else if (best.form === "linear") {
    recommendationReason = `Podatek liniowy (19%) jest najbardziej opłacalny (${best.netIncome} zł/mc) dzięki wysokim kosztom uzyskania przychodu i stabilnej stawce bez wpadania w II próg podatkowy 32%.`;
  } else {
    recommendationReason = `Skala podatkowa (12%) jest bezkonkurencyjna (${best.netIncome} zł/mc) dzięki kwocie wolnej od podatku 30 000 zł i niskiej stawce 12% w I progu.`;
  }

  return {
    input,
    ryczalt,
    linear,
    scale,
    bestForm: best.form,
    bestFormLabel: best.formLabel,
    annualDifferenceBestVsWorst,
    annualDifferenceBestVsLinear,
    recommendationReason,
  };
}

/**
 * Pobiera przychody i koszty z bieżącego miesiąca z transakcji Saldo i wylicza bufor podatkowy
 */
export function calculateCurrentMonthTaxBuffer(
  transactions: Transaction[],
  year: number,
  monthIdx: number,
  config: Omit<TaxCalculationInput, "monthlyRevenue" | "monthlyCosts"> & {
    selectedForm?: TaxForm;
    accountId?: string; // Opcjonalny filtr konta firmowego
  }
) {
  const targetYearMonth = `${year}-${String(monthIdx + 1).padStart(2, "0")}`;

  let revenue = 0;
  let costs = 0;

  for (const t of transactions) {
    if (!t.isoDate || !t.isoDate.startsWith(targetYearMonth)) continue;
    if (config.accountId && t.account !== config.accountId) continue;
    const amount = convertAmountToCurrency(Number(t.amount) || 0, t.currency, "PLN");

    if (t.type === "income") {
      revenue += amount;
    } else if (t.type === "expense") {
      // Wykluczamy podatki/ZUS, aby nie dublować kosztów
      const catLower = (t.category || "").toLowerCase();
      const nameLower = (t.name || "").toLowerCase();
      const isTaxPayment =
        catLower.includes("podatek") ||
        catLower.includes("zus") ||
        catLower.includes("urząd skarbowy") ||
        // Całe słowa: „pit” jest też w „szpital”, a „vat” w „private”.
        /(?<!\p{L})(pit|vat|zus)(?!\p{L})/u.test(nameLower);

      if (!isTaxPayment) {
        costs += amount;
      }
    }
  }

  const selectedForm = config.selectedForm || "ryczalt";
  const calculationInput: TaxCalculationInput = {
    monthlyRevenue: Math.round(revenue),
    monthlyCosts: Math.round(costs),
    zusTier: config.zusTier,
    includeSickPay: config.includeSickPay,
    ryczaltRate: config.ryczaltRate,
    vatRate: config.vatRate,
    isVatPayer: config.isVatPayer,
    asOfDate: `${targetYearMonth}-01`,
  };

  const comparison = compareAllTaxForms(calculationInput);
  const activeResult =
    selectedForm === "ryczalt"
      ? comparison.ryczalt
      : selectedForm === "linear"
      ? comparison.linear
      : comparison.scale;

  // Obliczenie dni do najbliższych terminów (20. - ZUS/PIT, 25. - VAT)
  const now = new Date();
  const daysUntilDeadline = (day: number) => {
    const currentDate = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const nextDueMonth = now.getMonth() + (now.getDate() > day ? 1 : 0);
    const dueDate = Date.UTC(now.getFullYear(), nextDueMonth, day);
    return Math.round((dueDate - currentDate) / (24 * 60 * 60 * 1000));
  };
  const daysTo20th = daysUntilDeadline(20);
  const daysTo25th = daysUntilDeadline(25);

  return {
    revenue: Math.round(revenue),
    costs: Math.round(costs),
    calculationInput,
    comparison,
    activeResult,
    daysTo20th,
    daysTo25th,
  };
}
