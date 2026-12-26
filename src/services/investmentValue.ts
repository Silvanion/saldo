import type { Investment } from "../types";

/** Ostatnia znana wartość inwestycji: wpisana ręcznie, a bez niej wpłacony kapitał. */
export const investmentValue = (investment: Investment) =>
  Number(investment.currentValue ?? investment.amount) || 0;

/** Wartość na koniec wskazanego dnia: przed datą wyceny liczy się wpłacony kapitał. */
export const investmentValueAt = (investment: Investment, isoDate: string) =>
  investment.valueDate && investment.valueDate <= isoDate ? investmentValue(investment) : Number(investment.amount) || 0;
