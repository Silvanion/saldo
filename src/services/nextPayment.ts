import type { Payment } from "../types";
import { advanceDueDate } from "./debtInstallments";

const samePaymentName = (a: Payment, b: Payment) => a.name.trim().toLowerCase() === b.name.trim().toLowerCase();

/** Kolejny rachunek po opłaceniu powtarzalnego albo null, gdy się nie powtarza lub następny już jest na liście. */
export function buildNextPayment(payment: Payment, payments: Payment[]): Payment | null {
  if (!payment.repeat || payment.repeat === "none" || !payment.dueDate) return null;
  if (payments.some((other) => samePaymentName(other, payment) && other.dueDate > payment.dueDate)) return null;
  const dueDate = advanceDueDate(payment.dueDate, payment.repeat);
  // Telefon i komputer mogą opłacić ten sam rachunek osobno, więc następny musi dostać u obu to samo id.
  const id = `${payment.id.split("@")[0]}@${dueDate}`;
  if (payments.some((other) => other.id === id)) return null;
  return {
    ...payment,
    id,
    dueDate,
    status: "Do opłacenia",
    previousPaymentId: payment.id
  };
}
