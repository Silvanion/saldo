import { useEffect, useState } from "react";
import { useApp } from "../../app/providers/AppContext";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { diffEntries } from "../../services/exchange/changes";
import { acceptReview, buildComputerState, checkPhonePlan, markRestored, reviewPackage, type ChangesPackage, type PackageReview, type PhonePlan, type ReviewDecisions } from "../../services/exchange/computer";
import { createPairingCode, createPairKey, isPlanFile, readExchangeFile, writeExchangeFile, writePairingFile } from "../../services/exchange/file";
import { leavePair } from "../../services/exchange/phone";
import { clearPair, dropUndoPointsFrom, listUndoPoints, loadUndoPoint, savePair, saveUndoPoint } from "../../services/exchange/storage";
import { exchangeFileName, formatExchangeTime, sendExchangeFile } from "../../services/exchange/transfer";
import type { AppState } from "../../types";
import { countEntries } from "../../utils/format";
import { SettingRow, SettingsCard, dangerButtonClass, primaryButtonClass, secondaryButtonClass, textButtonClass } from "../settings/settingsUi";
import { ExchangeFileButton } from "./ExchangeFileButton";
import { PackageReviewModal } from "./PackageReviewModal";
import { PhonePlanModal } from "./PhonePlanModal";
import { usePair } from "./usePair";

const REFUSALS: Record<Exclude<PackageReview["status"], "ok">, string> = {
  alreadyAccepted: "Te zmiany są już na komputerze. Zapisz stan i wczytaj go w telefonie.",
  gap: "Na komputerze przywrócono starsze dane. Zapisz stan, wczytaj go w telefonie i dopiero wtedy wyślij zmiany ponownie.",
  otherPhone: "Ten plik pochodzi z innego telefonu."
};

/** Ustawienia → Telefon: połączenie, przyjmowanie zmian z telefonu, wysyłanie stanu i cofanie. */
export function ComputerExchange() {
  const { state, saveState, getLatestState, clearUndo, showToast, openModal } = useApp();
  const exchange = state.exchange?.role === "computer" ? state.exchange : null;
  const { pair, reload } = usePair(exchange?.phoneId);
  const { busy, error, run } = useAsyncAction();
  const [code, setCode] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<ChangesPackage | null>(null);
  const [phonePlan, setPhonePlan] = useState<PhonePlan | null>(null);
  const [isStateDue, setIsStateDue] = useState(false);
  const [undoPoints, setUndoPoints] = useState<string[]>([]);
  const refreshUndoPoints = async () => setUndoPoints(await listUndoPoints());
  useEffect(() => { void refreshUndoPoints().catch(() => undefined); }, []);

  const connect = async () => {
    const newPair = createPairKey();
    const newCode = createPairingCode();
    const base = { ...getLatestState(), exchange: { role: "computer" as const, phoneId: newPair.pairId, lastAccepted: 0, line: Date.now(), version: 0 } };
    const built = buildComputerState(base, new Date().toISOString());
    const file = await writePairingFile({ pair: newPair, state: built.content }, newCode);
    if (!(await sendExchangeFile(exchangeFileName("polaczenie", new Date()), file))) return;
    await clearPair();
    await savePair(newPair);
    await saveState(built.state);
    clearUndo();
    setCode(newCode);
    setUndoPoints([]);
    await reload();
  };

  const openPackage = async (text: string) => {
    if (!pair) return;
    if (isPlanFile(text)) {
      const plan = await readExchangeFile("plan", text, pair);
      const check = checkPhonePlan(getLatestState(), plan);
      if (check !== "ok") throw new Error(check === "otherPhone" ? REFUSALS.otherPhone : "Plan z telefonu jest już na komputerze. Zapisz stan i wczytaj go w telefonie.");
      setPhonePlan(plan);
      return;
    }
    const content = await readExchangeFile("changes", text, pair);
    const review = reviewPackage(getLatestState(), content);
    if (review.status !== "ok") throw new Error(REFUSALS[review.status]);
    setIncoming(content);
  };

  const finishAccept = async (before: AppState, after: AppState, touchedIds: string[], message: string) => {
    await saveUndoPoint({ createdAt: new Date().toISOString(), state: before, touchedIds });
    await saveState(after);
    clearUndo();
    setIncoming(null);
    setPhonePlan(null);
    setIsStateDue(true);
    await refreshUndoPoints();
    showToast(message, "success");
  };

  const accept = async (review: Extract<PackageReview, { status: "ok" }>, decisions: ReviewDecisions) => {
    const before = getLatestState();
    const after = acceptReview(before, review, decisions);
    const touchedIds = after.profiles.flatMap((profile) => {
      const previous = before.profiles.find((item) => item.id === profile.id);
      return previous ? diffEntries(previous, profile).map((change) => change.entryId) : [];
    });
    await finishAccept(before, after, touchedIds, touchedIds.length > 0 ? `Przyjęto z telefonu: ${countEntries(touchedIds.length)}.` : "Przyjęto zmiany z telefonu.");
  };

  const acceptPlan = async (after: AppState) => {
    const entryIds = after.profiles.flatMap((profile) => profile.transactions.map((tx) => tx.id));
    await finishAccept(getLatestState(), after, entryIds, "Na komputerze jest teraz plan z telefonu. Zapisz stan dla telefonu.");
  };

  const sendState = async () => {
    if (!pair) return;
    const built = buildComputerState(getLatestState(), new Date().toISOString());
    // Numer wersji zapisuje się przed plikiem: dwa różne stany nigdy nie mogą mieć tego samego.
    await saveState(built.state);
    const isSent = await sendExchangeFile(exchangeFileName("stan", new Date()), await writeExchangeFile("state", built.content, pair));
    if (!isSent) return;
    setIsStateDue(false);
    showToast("Zapisano stan. Prześlij ten plik na telefon i wczytaj go w Saldo.", "success");
  };

  const undoAccept = async (createdAt: string) => {
    const point = await loadUndoPoint(createdAt);
    const current = getLatestState();
    const touched = new Set(point.touchedIds);
    const later = current.profiles.flatMap((profile) => {
      const previous = point.state.profiles.find((item) => item.id === profile.id);
      const names = new Map([...(previous?.transactions || []), ...profile.transactions].map((tx) => [tx.id, tx.name]));
      const changes = previous ? diffEntries(previous, profile).map((change) => change.entryId) : profile.transactions.map((tx) => tx.id);
      return changes.filter((id) => !touched.has(id)).map((id) => names.get(id) ?? "");
    });
    openModal("confirm", {
      title: "Cofnąć przyjęcie zmian z telefonu?",
      message: [
        `Dane wrócą do stanu sprzed ${formatExchangeTime(createdAt)}. Wpisy z telefonu nie przepadną: wrócą w następnej paczce, gdy telefon wczyta cofnięty stan.`,
        later.length > 0
          ? `Znikną też późniejsze zmiany z komputera (${countEntries(later.length)}): ${later.slice(0, 5).join(", ")}${later.length > 5 ? " i inne" : ""}.`
          : "",
        "Cofną się również późniejsze zmiany w planie, kontach i ustawieniach."
      ].filter(Boolean).join(" "),
      confirmLabel: "Cofnij",
      tone: "warning",
      onConfirm: () => run(async () => {
        await saveState(markRestored(point.state, getLatestState(), Date.now()));
        clearUndo();
        await dropUndoPointsFrom(createdAt);
        await refreshUndoPoints();
        setIsStateDue(true);
        showToast("Cofnięto. Zapisz teraz stan dla telefonu.", "success");
      })
    });
  };

  const disconnect = () =>
    openModal("confirm", {
      title: "Rozłączyć telefon?",
      message: "Dane na komputerze zostaną bez zmian. Zmian, których telefon jeszcze nie wysłał, komputer już nie przyjmie, dopóki nie połączysz urządzeń ponownie.",
      confirmLabel: "Rozłącz",
      tone: "danger",
      onConfirm: () => run(async () => {
        await clearPair();
        await saveState(leavePair(getLatestState()));
        clearUndo();
        setCode(null);
        setUndoPoints([]);
      })
    });

  if (pair === undefined) return null;
  const errorLine = error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>;

  if (!exchange || !pair) {
    return (
      <SettingsCard
        id="exchange-connect-card"
        title={exchange ? "Połącz telefon ponownie" : "Połącz telefon"}
        description="Telefon dopisuje wydatki i wyciągi, a plan zostaje na komputerze. Urządzenia wymieniają zaszyfrowane pliki, które przesyłasz sam: kablem, e-mailem albo przez dysk w chmurze. Nic nie dzieje się w tle."
      >
        {exchange && <p className="mb-3 text-sm text-text-main">Na tym komputerze nie ma klucza do wymiany z telefonem. Tak jest po przywróceniu kopii na nowym komputerze.</p>}
        <p className="mb-4 text-sm text-text-muted">
          Saldo zapisze plik ze wszystkimi profilami i pokaże kod. Plik otworzy tylko ten kod. Jeśli na telefonie masz już dane, tam wybierzesz, który plan zostaje. Wpisy z drugiego urządzenia przejdą do sprawdzenia.
        </p>
        <button type="button" id="btn-exchange-connect" disabled={busy || state.profiles.length === 0} onClick={() => void run(connect)} className={primaryButtonClass}>
          Zapisz plik i pokaż kod
        </button>
        {errorLine}
      </SettingsCard>
    );
  }

  return (
    <div className="space-y-5">
      {code && (
        <div data-keep-mounted>
          <SettingsCard id="exchange-code-card" title="Przepisz kod na telefon">
            <ol className="list-decimal space-y-2 pl-5 text-base text-text-main">
              <li>Prześlij zapisany plik na telefon.</li>
              <li>W Saldo na telefonie otwórz Ustawienia → Komputer i wybierz ten plik.</li>
              <li>Wpisz kod. Nie wysyłaj go razem z plikiem: kto ma jedno i drugie, zobaczy wszystkie dane.</li>
            </ol>
            <p data-testid="pairing-code" className="my-4 break-words rounded-xl bg-surface-2 p-4 text-center font-mono text-xl font-semibold tracking-wide text-text-main">{code}</p>
            <button type="button" onClick={() => setCode(null)} className={secondaryButtonClass}>Telefon jest połączony</button>
            <p className="mt-2 text-sm text-text-muted">Po zamknięciu kodu nie da się pokazać drugi raz. W razie potrzeby połącz telefon od nowa.</p>
          </SettingsCard>
        </div>
      )}

      <SettingsCard
        id="exchange-computer-card"
        title="Wymiana z telefonem"
        description="Najpierw wczytaj zmiany z telefonu, potem zapisz stan i wczytaj go w telefonie."
      >
        <div className="divide-y divide-border/60">
          <SettingRow title="Zmiany z telefonu" description="Zmiany albo plan. Zobaczysz listę i zdecydujesz, co przyjąć. Ten sam plik możesz wczytać kilka razy, nic się nie podwoi.">
            <ExchangeFileButton id="btn-exchange-open-changes" disabled={busy} onFile={(text) => void run(() => openPackage(text))} className={isStateDue ? secondaryButtonClass : primaryButtonClass}>
              Wczytaj zmiany
            </ExchangeFileButton>
          </SettingRow>
          <SettingRow
            title="Stan dla telefonu"
            description={isStateDue ? "Dane na komputerze się zmieniły. Bez nowego stanu telefon pokazuje poprzednie." : "Plan, konta i wszystkie wpisy z komputera."}
          >
            <button type="button" id="btn-exchange-send-state" disabled={busy} onClick={() => void run(sendState)} className={isStateDue ? primaryButtonClass : secondaryButtonClass}>
              Zapisz stan
            </button>
          </SettingRow>
        </div>
        {errorLine}
      </SettingsCard>

      {undoPoints.length > 0 && (
        <SettingsCard id="exchange-undo-card" title="Przyjęte zmiany" description="Możesz cofnąć pięć ostatnich przyjęć.">
          <ul className="divide-y divide-border/60">
            {undoPoints.map((createdAt) => (
              <li key={createdAt} className="flex items-center justify-between gap-3 py-1">
                <span className="text-base text-text-main">{formatExchangeTime(createdAt)}</span>
                <button type="button" disabled={busy} onClick={() => void run(() => undoAccept(createdAt))} aria-label={`Cofnij przyjęcie z ${formatExchangeTime(createdAt)}`} className={textButtonClass}>
                  Cofnij
                </button>
              </li>
            ))}
          </ul>
        </SettingsCard>
      )}

      <SettingsCard title="Rozłącz telefon" description="Każde urządzenie zostanie ze swoimi danymi." action={
        <button type="button" id="btn-exchange-disconnect" disabled={busy} onClick={disconnect} className={dangerButtonClass}>Rozłącz</button>
      } />

      {phonePlan && <PhonePlanModal plan={phonePlan} onClose={() => setPhonePlan(null)} onAccept={acceptPlan} />}
      {incoming && <PackageReviewModal incoming={incoming} onClose={() => setIncoming(null)} onAccept={accept} />}
    </div>
  );
}
