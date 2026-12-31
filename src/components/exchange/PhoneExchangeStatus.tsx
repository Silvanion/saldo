import { useApp } from "../../app/providers/AppContext";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { countUnconfirmed, isPlanWaiting, oldestUnconfirmedDay } from "../../services/exchange/phone";
import { formatExchangeTime } from "../../services/exchange/transfer";
import { getLocalDateIso } from "../../utils";
import { countEntries } from "../../utils/format";
import { primaryButtonClass, secondaryButtonClass } from "../settings/settingsUi";
import { usePair } from "./usePair";
import { usePhoneExchange } from "./usePhoneExchange";

const REMIND_AFTER_DAYS = 7;

/** Start telefonu w parze: z kiedy są dane i co czeka na komputer. */
export function PhoneExchangeStatus() {
  const { state } = useApp();
  const exchange = state.exchange?.role === "phone" ? state.exchange : null;
  const { pair } = usePair(exchange?.phoneId);
  const { sendChanges } = usePhoneExchange(pair);
  const { busy, error, run } = useAsyncAction();
  if (!exchange) return null;

  const isPlan = isPlanWaiting(state);
  const waiting = countUnconfirmed(state);
  const oldest = oldestUnconfirmedDay(state);
  const isLate = oldest !== null && Date.parse(getLocalDateIso()) - Date.parse(oldest) >= REMIND_AFTER_DAYS * 86_400_000;

  return (
    <section id="phone-exchange-status" aria-label="Wymiana z komputerem" className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${isLate ? "border-warning/30 bg-warning-subtle" : "border-border/70 bg-surface"}`}>
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-base font-medium text-text-main">{isPlan ? "Komputer nie ma jeszcze planu z telefonu" : `Stan z komputera z ${formatExchangeTime(exchange.stateCreatedAt)}`}</p>
        {isPlan && <p className="text-sm text-text-muted">Wyślij go, przyjmij na komputerze i wczytaj tu stan z komputera.</p>}
        {!isPlan && waiting > 0 && (
          <p className="text-sm text-text-muted">
            {isLate ? `Od ponad tygodnia czeka na komputer: ${countEntries(waiting)}.` : `Czeka na komputer: ${countEntries(waiting)}.`}
          </p>
        )}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
      {(isPlan || waiting > 0) && pair && (
        <button type="button" disabled={busy} onClick={() => void run(sendChanges)} className={isPlan || isLate ? primaryButtonClass : secondaryButtonClass}>{isPlan ? "Wyślij plan" : "Wyślij zmiany"}</button>
      )}
    </section>
  );
}
