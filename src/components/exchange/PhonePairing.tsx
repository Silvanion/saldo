import React, { useState } from "react";
import { useApp } from "../../app/providers/AppContext";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { readPairingFile, type PairingContent } from "../../services/exchange/file";
import { countUnconfirmed, isPairedPhone, isPlanWaiting, joinComputer, joinWithOwnPlan } from "../../services/exchange/phone";
import { clearPair, savePair } from "../../services/exchange/storage";
import { getLocalDateIso } from "../../utils";
import { fieldClass, labelClass, primaryButtonClass, secondaryButtonClass } from "../settings/settingsUi";
import { ExchangeFileButton } from "./ExchangeFileButton";
import { matchProfiles, ProfileTargets } from "./ProfileTargets";

interface PhonePairingProps {
  /** Plik, z którym otwarto Saldo przez „Udostępnij”. */
  sharedFile?: string | null;
  onConnected?: () => void;
}

type PlanSource = "computer" | "phone";

/** Połączenie telefonu z komputerem: plik, kod, wybór planu i dokąd trafią wpisy z telefonu. */
export function PhonePairing({ sharedFile = null, onConnected }: PhonePairingProps) {
  const { state, saveState, getLatestState, clearUndo, showToast } = useApp();
  const { busy, error, run } = useAsyncAction();
  const [pickedFile, setFile] = useState<string | null>(null);
  const file = pickedFile ?? sharedFile;
  const [code, setCode] = useState("");
  const [content, setContent] = useState<PairingContent | null>(null);
  const [targets, setTargets] = useState<Record<string, string>>({});

  const [planSource, setPlanSource] = useState<PlanSource | null>(null);

  // Telefon, którego planu komputer jeszcze nie przyjął, nadal ma własny plan i może wybrać od nowa.
  const wasPaired = isPairedPhone(state) && !isPlanWaiting(state);
  const chosen: PlanSource | null = wasPaired ? "computer" : planSource;
  const sources = wasPaired
    ? countUnconfirmed(state) > 0 ? state.profiles.filter((profile) => profile.exchangeJournal?.length) : []
    : state.profiles.filter((profile) => profile.transactions.length > 0);

  const connect = async (pairing: PairingContent, source: PlanSource) => {
    const joined = source === "phone"
      ? joinWithOwnPlan(getLatestState(), pairing.pair.pairId)
      : joinComputer(getLatestState(), pairing.state, targets, getLocalDateIso());
    await clearPair();
    await savePair(pairing.pair);
    await saveState(joined);
    clearUndo();
    showToast(source === "phone" ? "Połączono. Wyślij teraz plan na komputer." : "Telefon jest połączony z komputerem.", "success");
    onConnected?.();
  };

  const open = async (event: React.FormEvent) => {
    event.preventDefault();
    await run(async () => {
      const pairing = await readPairingFile(file!, code);
      if (state.profiles.length === 0) return connect(pairing, "computer");
      setTargets(matchProfiles(sources, pairing.state.profiles));
      setPlanSource(null);
      setContent(pairing);
    });
  };

  if (content) {
    return (
      <div className="space-y-4" id="exchange-join" data-keep-mounted>
        {!wasPaired && (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-base font-medium text-text-main">Który plan ma zostać?</legend>
            {([
              ["computer", "Plan z komputera", "Profile, konta, rachunki i cele z telefonu zostaną zastąpione."],
              ["phone", "Plan z telefonu", "Telefon zapisze plik z planem, a komputer zastąpi nim swój. Wpisy z komputera sprawdzisz przy przyjęciu."]
            ] as const).map(([value, title, hint]) => (
              <label key={value} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-left ${planSource === value ? "border-brand bg-brand-subtle" : "border-border bg-surface"}`}>
                <input type="radio" name="exchange-plan" value={value} checked={planSource === value} onChange={() => setPlanSource(value)} className="mt-1 h-5 w-5 shrink-0 accent-brand" />
                <span className="min-w-0">
                  <span className="block text-base font-medium text-text-main">{title}</span>
                  <span className="block text-sm text-text-muted">{hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {wasPaired && <p className="text-base text-text-main">Dane w telefonie zostaną zastąpione danymi z komputera.</p>}
        {chosen === "computer" && sources.length > 0 && (
          <>
            <p className="text-base text-text-main">Wpisy z telefonu trafią na listę do sprawdzenia na komputerze. Wybierz, do którego profilu:</p>
            <ProfileTargets sources={sources} options={content.state.profiles} targets={targets} onChange={setTargets} skipLabel="Nie przenoś, usuń z telefonu" showCounts={!wasPaired} />
          </>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" id="btn-exchange-join" disabled={busy || !chosen} onClick={() => void run(() => connect(content, chosen!))} className={primaryButtonClass}>{chosen === "phone" ? "Połącz i zostaw plan z telefonu" : "Połącz"}</button>
          <button type="button" disabled={busy} onClick={() => setContent(null)} className={secondaryButtonClass}>Anuluj</button>
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void open(e)} className="space-y-4" id="exchange-pairing">
      <ol className="list-decimal space-y-2 pl-5 text-left text-base text-text-main">
        <li>Na komputerze otwórz Ustawienia → Telefon i zapisz plik.</li>
        <li>Prześlij plik na ten telefon.</li>
        <li>Wybierz go tutaj i przepisz kod z ekranu komputera.</li>
      </ol>
      <ExchangeFileButton id="btn-exchange-pairing-file" onFile={setFile} className={`${file ? secondaryButtonClass : primaryButtonClass} w-full`}>
        {file ? "Plik wybrany. Zmień" : "Wybierz plik z komputera"}
      </ExchangeFileButton>
      {file && (
        <>
          <label className="block text-left">
            <span className={labelClass}>Kod z ekranu komputera</span>
            <input id="input-exchange-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XX" className={`${fieldClass} font-mono`} />
          </label>
          <button type="submit" id="btn-exchange-open-pairing" disabled={busy || !code.trim()} className={`${primaryButtonClass} w-full`}>Dalej</button>
        </>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </form>
  );
}
