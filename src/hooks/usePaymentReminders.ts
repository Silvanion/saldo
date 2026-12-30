import { useEffect } from "react";
import { canRemindInBackground, syncPaymentReminders } from "../services/paymentReminders";
import type { Profile } from "../types";

/** Planuje przypomnienia od nowa na starcie i po każdej zmianie terminów albo opłaceniu rachunku. */
export function usePaymentReminders(profiles: Profile[], isEnabled = true) {
  const dueDates = isEnabled && canRemindInBackground()
    ? profiles.flatMap((p) => p.payments ?? []).filter((p) => p.status !== "Opłacono").map((p) => p.dueDate).sort().join()
    : "";

  useEffect(() => {
    if (!isEnabled) return;
    syncPaymentReminders(profiles).catch((err) => console.warn("Nie udało się ustawić przypomnień:", err));
    // Lista profili zmienia się przy każdej edycji, a tu liczą się tylko terminy.
  }, [dueDates, isEnabled]);
}
