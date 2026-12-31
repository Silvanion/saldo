import { useEffect, useState } from "react";
import { useApp } from "../../app/providers/AppContext";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { countUnconfirmed, isPlanWaiting, leavePair } from "../../services/exchange/phone";
import { clearPair } from "../../services/exchange/storage";
import { formatExchangeTime } from "../../services/exchange/transfer";
import { countEntries } from "../../utils/format";
import { SettingRow, SettingsCard, dangerButtonClass, primaryButtonClass, secondaryButtonClass } from "../settings/settingsUi";
import { ExchangeFileButton } from "./ExchangeFileButton";
import { PhonePairing } from "./PhonePairing";
import { usePair } from "./usePair";
import { usePhoneExchange } from "./usePhoneExchange";

/** Ustawienia → Komputer: połączenie, wysyłanie zmian i wczytywanie stanu. */
export function PhoneExchange() {
  const { state, saveState, getLatestState, clearUndo, openModal, pendingExchangeFile, setPendingExchangeFile } = useApp();
  const exchange = state.exchange?.role === "phone" ? state.exchange : null;
  const { pair, reload } = usePair(exchange?.phoneId);
  const { busy, error, run } = useAsyncAction();
  const { sendChanges, loadState } = usePhoneExchange(pair);
  // Plik z „Udostępnij”: połączony telefon wczytuje go od razu, niepołączony pyta o kod.
  const [pairingFile, setPairingFile] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingExchangeFile || pair === undefined) return;
    setPendingExchangeFile(null);
    if (pair) void run(() => loadState(pendingExchangeFile));
    else setPairingFile(pendingExchangeFile);
  }, [pendingExchangeFile, pair]);

  const disconnect = () => {
    const unsent = countUnconfirmed(getLatestState());
    openModal("confirm", {
      title: "Używać tylko telefonu?",
      message: `Telefon zachowa obecne dane i pozwoli zmieniać plan. Komputer nie dostanie już zmian z telefonu${unsent > 0 ? `, także tych, których jeszcze nie przyjął (${countEntries(unsent)})` : ""}.`,
      confirmLabel: "Rozłącz",
      tone: "danger",
      onConfirm: () => run(async () => {
        await clearPair();
        await saveState(leavePair(getLatestState()));
        clearUndo();
      })
    });
  };

  if (pair === undefined) return null;
  const isPlan = isPlanWaiting(state);
  const waiting = exchange ? countUnconfirmed(state) : 0;

  return (
    <div className="space-y-5">
      {exchange && pair ? (
        <SettingsCard id="exchange-phone-card" title="Wymiana z komputerem" description={isPlan ? "Zostaje plan z telefonu. Zmienisz go na komputerze, gdy komputer go przyjmie." : `Telefon pokazuje stan z komputera z ${formatExchangeTime(exchange.stateCreatedAt)}.`}>
          <div className="divide-y divide-border/60">
            <SettingRow
              title={isPlan ? "Plan z telefonu" : "Zmiany z telefonu"}
              description={isPlan ? "Plik zawiera wszystkie dane z telefonu. Wczytaj go na komputerze w Ustawieniach → Telefon." : waiting > 0 ? `Komputer jeszcze nie potwierdził: ${countEntries(waiting)}. Plik zawiera wszystkie, także wysłane wcześniej.` : "Komputer ma wszystkie zmiany z telefonu."}
            >
              <button type="button" id="btn-exchange-send-changes" disabled={busy || (!isPlan && waiting === 0)} onClick={() => void run(sendChanges)} className={primaryButtonClass}>{isPlan ? "Wyślij plan" : "Wyślij zmiany"}</button>
            </SettingRow>
            <SettingRow title="Stan z komputera" description="Zastąpi dane w telefonie. Niepotwierdzone zmiany zostaną.">
              <ExchangeFileButton id="btn-exchange-load-state" disabled={busy} onFile={(text) => void run(() => loadState(text))} className={secondaryButtonClass}>Wczytaj stan</ExchangeFileButton>
            </SettingRow>
          </div>
          {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
        </SettingsCard>
      ) : (
        <SettingsCard
          id="exchange-connect-card"
          title={exchange ? "Połącz z komputerem ponownie" : "Połącz z komputerem"}
          description="Plan prowadzisz wtedy na komputerze, a w telefonie dopisujesz wydatki i wyciągi. Urządzenia wymieniają zaszyfrowane pliki, które przesyłasz sam."
        >
          <PhonePairing sharedFile={pairingFile} onConnected={() => void reload()} />
        </SettingsCard>
      )}
      {exchange && (
        <SettingsCard title="Używaj tylko telefonu" description="Telefon przestanie wymieniać dane z komputerem." action={
          <button type="button" id="btn-exchange-disconnect" disabled={busy} onClick={disconnect} className={dangerButtonClass}>Rozłącz</button>
        } />
      )}
    </div>
  );
}
