import { Payment } from "../types";

export const PAYMENT_REPEAT_OPTIONS: { value: NonNullable<Payment["repeat"]>; label: string }[] = [
  { value: "none", label: "Nie powtarza się" },
  { value: "weekly", label: "Co tydzień" },
  { value: "biweekly", label: "Co 2 tygodnie" },
  { value: "monthly", label: "Co miesiąc" },
  { value: "quarterly", label: "Co kwartał" },
  { value: "yearly", label: "Co rok" }
];
