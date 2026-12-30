import React, { useState } from "react";
import { useApp } from "../../app/providers/AppContext";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { readPairingFile, type PairingContent } from "../../services/exchange/file";
import { countUnconfirmed, isPairedPhone, joinComputer } from "../../services/exchange/phone";
import { clearPair, savePair } from "../../services/exchange/storage";
import { getLocalDateIso } from "../../utils";
import { countEntries } from "../../utils/format";
import { fieldClass, labelClass, primaryButtonClass, secondaryButtonClass } from "../settings/settingsUi";
import { ExchangeFileButton } from "./ExchangeFileButton";

interface PhonePairingProps {
  /** Plik, z którym otwarto Saldo przez „Udostępnij”. */
  sharedFile?: string | null;
  onConnected?: () => void;
}

/** Połączenie telefonu z komputerem: plik, kod i wybór, dokąd trafią wpisy z telefonu. */
export function PhonePairing({ sharedFile = null, onConnected }: PhonePairingProps) {
  const { state, saveState, getLatestState, clearUndo, showToast } = useApp();
  const { busy, error, run } = useAsyncAction();
  const [pickedFile, setFile] = useState<string | null>(null);
  const file = pickedFile ?? sharedFile;
  const [code, setCode] = useState("");
  const [content, setContent] = useState<PairingContent | null>(null);
  const [targets, setTargets] = useState<Record<string, string>>({});

  const wasPaired = isPairedPhone(state);
  const sources = wasPaired
    ? countUnconfirmed(state) > 0 ? state.profiles.filter((profile) => profile.exchangeJournal?.length) : []
    : state.profiles.filter((profile) => profile.transactions.length > 0);

  const connect = async (pairing: PairingContent, chosen: Record<string, string>) => {
    const joined = joinComputer(getLatestState(), pairing.state, chosen, getLocalDateIso());
    await clearPair();
    await savePair(pairing.pair);
    await saveState(joined);
    clearUndo();
    showToast("Telefon jest połączony z komputerem.", "success");
    onConnected?.();
  };

  const open = async (event: React.FormEvent) => {
    event.preventDefault();
    await run(async () => {
      const pairing = await readPairingFile(file!, code);
      if (state.profiles.length === 0) return connect(pairing, {});
      const computerProfiles = pairing.state.profiles;
      setTargets(Object.fromEntries(sources.map((profile) => {
        const match = computerProfiles.find((item) => item.id === profile.id)
          ?? computerProfiles.find((item) => item.name.trim().toLowerCase() === profile.name.trim().toLowerCase())
          ?? (computerProfiles.length === 1 ? computerProfiles[0] : undefined);
        return [profile.id, match?.id ?? ""];
      })));
      setContent(pairing);
    });
  };

  if (content) {
    return (
      <div className="space-y-4" id="exchange-join">
        <p className="text-base text-text-main">
          Plan, konta i cele z telefonu zostaną zastąpione danymi z komputera.
          {!wasPaired && " Jeśli chcesz zachować plan z telefonu, przerwij i najpierw przenieś go na komputer kopią zaszyfrowaną."}
        </p>
        {sources.length > 0 && <p className="text-base text-text-main">Wpisy z telefonu trafią na listę do sprawdzenia na komputerze. Wybierz, do którego profilu:</p>}
        {sources.map((profile) => (
          <label key={profile.id} className="block">
            <span className={labelClass}>{profile.name}{!wasPaired && ` (${countEntries(profile.transactions.length)})`}</span>
            <select value={targets[profile.id] ?? ""} onChange={(e) => setTargets((current) => ({ ...current, [profile.id]: e.target.value }))} className={fieldClass}>
              <option value="">Nie przenoś, usuń z telefonu</option>
              {content.state.profiles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" id="btn-exchange-join" disabled={busy} onClick={() => void run(() => connect(content, targets))} className={primaryButtonClass}>Połącz i zastąp plan</button>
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
