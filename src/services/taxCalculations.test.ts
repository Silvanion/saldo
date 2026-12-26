import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  calculateSocialZus,
  calculateHealthInsurance,
  calculateSingleTaxForm,
  compareAllTaxForms,
  calculateCurrentMonthTaxBuffer,
  getTaxRates,
  TAX_CONSTANTS_PL,
} from "./taxCalculations";
import { Transaction } from "../types";

describe("taxCalculations - Polski Silnik Podatkowy B2B / JDG", () => {
  // Stawki zależą od dnia, więc bez stałej daty testy zmieniłyby wynik 1 stycznia.
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-15T12:00:00"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("getTaxRates", () => {
    it("przechodzi na stawki 2027, a minimalną zdrowotną zmienia dopiero od lutego", () => {
      expect(getTaxRates("2026-12-31").constants.FULL_ZUS_WITH_SICK).toBe(1926.76);
      const january = getTaxRates("2027-01-01");
      expect(january.year).toBe(2027);
      expect(january.constants.FULL_ZUS_WITH_SICK).toBe(2052.15);
      expect(january.constants.MIN_HEALTH_INSURANCE).toBe(432.54);
      expect(january.notice).toContain("ryczałcie");
      expect(getTaxRates("2027-02-01").constants.MIN_HEALTH_INSURANCE).toBe(445.5);
      expect(getTaxRates("2028-01-01").notice).toContain("nie ma jeszcze stawek");
    });

    it("bufor podatkowy bierze stawki z liczonego miesiąca, a nie z dzisiejszego dnia", () => {
      const buffer = (year: number, month: number) =>
        calculateCurrentMonthTaxBuffer([], year, month, { zusTier: "full", selectedForm: "ryczalt" }).activeResult.zusSocial;
      expect(buffer(2026, 11)).toBe(1926.76);
      expect(buffer(2027, 0)).toBe(2052.15);
    });
  });

  describe("calculateSocialZus", () => {
    it("zwraca 0 zł dla Ulgi na start", () => {
      expect(calculateSocialZus("relief_start", true)).toBe(0);
      expect(calculateSocialZus("relief_start", false)).toBe(0);
    });

    it("zwraca poprawne składki dla preferencyjnego ZUS (Mały ZUS)", () => {
      expect(calculateSocialZus("preferential", true)).toBe(TAX_CONSTANTS_PL.PREF_ZUS_WITH_SICK);
      expect(calculateSocialZus("preferential", false)).toBe(TAX_CONSTANTS_PL.PREF_ZUS_WITHOUT_SICK);
    });

    it("zwraca pełny ZUS (Duży ZUS) z i bez chorobowego", () => {
      expect(calculateSocialZus("full", true)).toBe(TAX_CONSTANTS_PL.FULL_ZUS_WITH_SICK);
      expect(calculateSocialZus("full", false)).toBe(TAX_CONSTANTS_PL.FULL_ZUS_WITHOUT_SICK);
    });
  });

  describe("calculateHealthInsurance", () => {
    it("dla ryczałtu zwraca 3 progi w zależności od przychodu rocznego", () => {
      // Przychód 4000 zł/mc * 12 = 48 000 zł (próg 1 <= 60k)
      expect(calculateHealthInsurance("ryczalt", 4000, 0)).toBe(TAX_CONSTANTS_PL.RYCZALT_HEALTH_TIER_1);

      // Przychód 15 000 zł/mc * 12 = 180 000 zł (próg 2 <= 300k)
      expect(calculateHealthInsurance("ryczalt", 15000, 0)).toBe(TAX_CONSTANTS_PL.RYCZALT_HEALTH_TIER_2);

      // Przychód 35 000 zł/mc * 12 = 420 000 zł (próg 3 > 300k)
      expect(calculateHealthInsurance("ryczalt", 35000, 0)).toBe(TAX_CONSTANTS_PL.RYCZALT_HEALTH_TIER_3);
    });

    it("dla podatku liniowego wylicza 4.9% dochodu z uwzględnieniem minimalnej składki", () => {
      // Niski dochód 2000 zł -> 4.9% to 98 zł < minimalna 420 zł
      expect(calculateHealthInsurance("linear", 10000, 2000)).toBe(TAX_CONSTANTS_PL.MIN_HEALTH_INSURANCE);

      // Wyższy dochód 20 000 zł -> 4.9% z 20 000 = 980 zł
      expect(calculateHealthInsurance("linear", 25000, 20000)).toBe(980);
    });

    it("dla skali podatkowej wylicza 9% dochodu z minimalną składką", () => {
      // Dochód 3000 zł -> 9% to 270 zł < minimalna 420 zł
      expect(calculateHealthInsurance("scale", 5000, 3000)).toBe(TAX_CONSTANTS_PL.MIN_HEALTH_INSURANCE);

      // Dochód 10 000 zł -> 9% z 10 000 = 900 zł
      expect(calculateHealthInsurance("scale", 15000, 10000)).toBe(900);
    });
  });

  describe("calculateSingleTaxForm", () => {
    it("poprawnie wylicza Ryczałt 12% z odliczeniem 50% zdrowotnej i ZUS", () => {
      const result = calculateSingleTaxForm("ryczalt", {
        monthlyRevenue: 20000,
        monthlyCosts: 1000,
        zusTier: "full",
        includeSickPay: true,
        ryczaltRate: 12,
        isVatPayer: false,
      });

      expect(result.form).toBe("ryczalt");
      expect(result.monthlyRevenue).toBe(20000);
      expect(result.zusSocial).toBe(TAX_CONSTANTS_PL.FULL_ZUS_WITH_SICK);
      expect(result.healthInsurance).toBe(TAX_CONSTANTS_PL.RYCZALT_HEALTH_TIER_2); // 20k * 12 = 240k (próg 2)

      // Podstawa = Przychód - ZUS pełny - 50% zdrowotnej (odliczalne w ryczałcie), zaokrąglona na końcu
      expect(result.taxBase).toBe(Math.round(20000 - TAX_CONSTANTS_PL.FULL_ZUS_WITH_SICK - TAX_CONSTANTS_PL.RYCZALT_HEALTH_TIER_2 * 0.5));
      expect(result.incomeTax).toBe(Math.round(result.taxBase * 0.12));
      expect(result.netIncome).toBeGreaterThan(14000);
      expect(result.taxBufferToSetAside).toBe(Math.round(result.zusSocial + result.healthInsurance + result.incomeTax));
    });

    it("poprawnie wylicza Podatek Liniowy 19% z limitem odliczenia zdrowotnej", () => {
      const result = calculateSingleTaxForm("linear", {
        monthlyRevenue: 25000,
        monthlyCosts: 5000,
        zusTier: "full",
        includeSickPay: true,
        isVatPayer: true,
        vatRate: 23,
      });

      expect(result.form).toBe("linear");
      expect(result.incomeTax).toBeGreaterThan(0);
      expect(result.vatDue).toBe(Math.round((25000 * 0.23) - (5000 * 0.23)));
      // taxBufferToSetAside jest zaokrąglane do pełnych złotych (kwota "do odłożenia"),
      // podczas gdy poszczególne składowe (np. ZUS) mogą mieć grosze — porównanie musi
      // więc zaokrąglić sumę składowych tak samo, zamiast oczekiwać równości co do grosza.
      expect(result.taxBufferToSetAside).toBe(Math.round(result.zusSocial + result.healthInsurance + result.incomeTax + result.vatDue));
    });

    it("poprawnie wylicza Skalę Podatkową z kwotą wolną i progami", () => {
      // Niski dochód roczny <= 30k (np. 2000 zł/mc)
      const lowResult = calculateSingleTaxForm("scale", {
        monthlyRevenue: 3000,
        monthlyCosts: 1000,
        zusTier: "relief_start",
        includeSickPay: false,
        isVatPayer: false,
      });
      expect(lowResult.incomeTax).toBe(0); // w kwocie wolnej

      // Wysoki dochód roczny wpadający w próg 32% (np. 18 000 zł/mc)
      const highResult = calculateSingleTaxForm("scale", {
        monthlyRevenue: 20000,
        monthlyCosts: 2000,
        zusTier: "full",
        includeSickPay: true,
        isVatPayer: false,
      });
      expect(highResult.incomeTax).toBeGreaterThan(1500);
    });
  });

  it("próg zdrowotnej na ryczałcie liczy się od przychodu po odjęciu składek społecznych", () => {
    // 25 500 zł × 12 = 306 000 zł, a po składkach 282 879 zł, czyli poniżej 300 000 zł.
    const result = calculateSingleTaxForm("ryczalt", {
      monthlyRevenue: 25500, monthlyCosts: 0, zusTier: "full", asOfDate: "2026-12-01"
    });
    expect(result.healthInsurance).toBe(830.58);
  });

  it("„szpital” i „private” to koszty, a „ZUS” i „PIT-28” to daniny", () => {
    const tx = (name: string): Transaction => ({
      id: name, name, amount: 100, type: "expense", category: "Inne", account: "Konto", isoDate: "2026-12-01", currency: "PLN"
    });
    const names = ["Szpital", "Private Clinic", "ZUS", "PIT-28"];
    expect(calculateCurrentMonthTaxBuffer(names.map(tx), 2026, 11, { zusTier: "full" }).costs).toBe(200);
  });

  describe("compareAllTaxForms", () => {
    it("rekomenduje Ryczałt dla typowego programisty B2B o wysokim przychodzie i niskich kosztach", () => {
      const comparison = compareAllTaxForms({
        monthlyRevenue: 22000,
        monthlyCosts: 800,
        zusTier: "full",
        includeSickPay: true,
        ryczaltRate: 12,
        isVatPayer: true,
      });

      expect(comparison.bestForm).toBe("ryczalt");
      expect(comparison.annualDifferenceBestVsWorst).toBeGreaterThan(0);
      expect(comparison.recommendationReason).toContain("Ryczałt (12%)");
    });

    it("rekomenduje Podatek Liniowy dla firmy z wysokimi kosztami operacyjnymi", () => {
      const comparison = compareAllTaxForms({
        monthlyRevenue: 40000,
        monthlyCosts: 25000, // wysokie koszty 62.5%
        zusTier: "full",
        includeSickPay: true,
        ryczaltRate: 15,
        isVatPayer: true,
      });

      expect(comparison.bestForm).toBe("linear");
      expect(comparison.recommendationReason).toContain("Podatek liniowy (19%)");
    });
  });

  describe("calculateCurrentMonthTaxBuffer", () => {
    it("converts foreign-currency tax transactions to PLN", () => {
      const result = calculateCurrentMonthTaxBuffer([
        { id: "income", name: "Przychód EUR", amount: 100, type: "income", category: "Usługi", account: "Firmowe", isoDate: "2026-08-10", currency: "EUR" },
        { id: "cost", name: "Koszt EUR", amount: 20, type: "expense", category: "Usługi", account: "Firmowe", isoDate: "2026-08-12", currency: "EUR" },
      ], 2026, 7, {
        zusTier: "full",
        selectedForm: "ryczalt",
      });

      expect(result.revenue).toBe(425);
      expect(result.costs).toBe(85);
    });

    it("calculates days to tax deadlines using actual month lengths", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-02-28T12:00:00"));

      try {
        const result = calculateCurrentMonthTaxBuffer([], 2026, 1, {
          zusTier: "full",
          selectedForm: "ryczalt",
        });

        expect(result.daysTo20th).toBe(20);
        expect(result.daysTo25th).toBe(25);
      } finally {
        vi.useRealTimers();
      }
    });

    it("analizuje transakcje w danym miesiącu i wylicza rezerwę podatkową bez dublowania wpłat ZUS/US", () => {
      const mockTransactions: Transaction[] = [
        {
          id: "tx1",
          name: "Faktura za usługi programistyczne",
          amount: 18000,
          type: "income",
          isoDate: "2026-09-05",
          currency: "PLN",
          category: "Przychody B2B",
          account: "Firmowe",
        },
        {
          id: "tx2",
          name: "Licencja JetBrains",
          amount: 750,
          type: "expense",
          isoDate: "2026-09-10",
          currency: "PLN",
          category: "Koszty IT",
          account: "Firmowe",
        },
        {
          id: "tx3",
          name: "ZUS Składka ZUS DRA", // powinno być wykluczone z kosztów
          amount: 1774,
          type: "expense",
          isoDate: "2026-09-15",
          currency: "PLN",
          category: "ZUS i podatki",
          account: "Firmowe",
        },
        {
          id: "tx4",
          name: "Stara transakcja z sierpnia",
          amount: 5000,
          type: "income",
          isoDate: "2026-08-20",
          currency: "PLN",
          category: "Przychody B2B",
          account: "Firmowe",
        },
      ];

      const result = calculateCurrentMonthTaxBuffer(mockTransactions, 2026, 8, {
        zusTier: "full",
        includeSickPay: true,
        ryczaltRate: 12,
        selectedForm: "ryczalt",
      });

      expect(result.revenue).toBe(18000);
      expect(result.costs).toBe(750);
      expect(result.activeResult.taxBufferToSetAside).toBeGreaterThan(3000);
      expect(result.daysTo20th).toBeGreaterThanOrEqual(0);
      expect(result.daysTo25th).toBeGreaterThanOrEqual(0);
    });
  });
});
