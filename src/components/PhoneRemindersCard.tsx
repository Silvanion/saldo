import { useState } from "react";
import { useApp } from "../app/providers/AppContext";
import { useAsyncAction } from "../hooks/useAsyncAction";
import { areRemindersEnabled, disablePaymentReminders, enablePaymentReminders } from "../services/paymentReminders";
import { ToggleRow } from "./settings/settingsUi";

/** Przełącznik przypomnień na Androidzie. Na innych urządzeniach działa karta powiadomień przeglądarki. */
export function PhoneRemindersCard() {
  const { state } = useApp();
  const [enabled, setEnabled] = useState(areRemindersEnabled);
  const { busy, error, run } = useAsyncAction();

  const toggle = (on: boolean) => {
    if (busy) return;
    void run(async () => {
      if (!on) await disablePaymentReminders();
      else if (!(await enablePaymentReminders(state.profiles))) {
        throw new Error("Telefon blokuje powiadomienia Saldo. Zezwól na nie w ustawieniach systemu i włącz jeszcze raz.");
      }
      setEnabled(on);
    });
  };

  return (
    <section id="phone-reminders-card" className="rounded-2xl border border-border/70 bg-surface px-4 py-1 shadow-xs">
      <ToggleRow
        id="toggle-payment-reminders"
        title="Przypomnienia o rachunkach"
        description="Dzień przed terminem około 18:00 i w dniu terminu około 9:00, także przy zamkniętym Saldo. Bez nazw i kwot, bo widać je na zablokowanym ekranie."
        checked={enabled}
        onChange={toggle}
      />
      {enabled && (
        <p className="pb-3 text-sm text-text-muted">
          Jeśli nie przychodzą, zezwól Saldo na autostart i pracę w tle w ustawieniach telefonu. Częściej trzeba to zrobić na Xiaomi, Redmi i POCO.
        </p>
      )}
      {error && <p className="pb-3 text-sm text-danger" role="alert">{error}</p>}
    </section>
  );
}
