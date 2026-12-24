import React, { useRef, useState } from "react";
import { useScrollLock } from "../../hooks/useScrollLock";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import { MIN_PASSWORD_LENGTH } from "../../services/cryptoV2";

export interface ExportPasswordModalProps {
  /** `recovery`: kopia automatyczna ze skarbca, otwierana jego kluczem odzyskiwania. */
  mode: "export" | "import" | "recovery";
  onClose: () => void;
  /** Rzuca wyjątek z komunikatem dla użytkownika, gdy się nie uda. */
  onSubmit: (password: string) => Promise<void>;
}

const input = "w-full px-3 py-2 rounded-xl border border-border bg-bg-base text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring";

/** Hasło zaszyfrowanego eksportu (SEC-02, etap C): ustawienie przy eksporcie, podanie przy imporcie. */
export function ExportPasswordModal({ mode, onClose, onSubmit }: ExportPasswordModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  useScrollLock(true);
  useFocusTrap(ref, true, onClose);
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isExport = mode === "export";
  const isRecovery = mode === "recovery";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isExport && password !== repeat) { setError("Hasła się różnią."); return; }
    setBusy(true);
    try {
      await onSubmit(password);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="export-pw-title" className="w-full max-w-md bg-surface border border-border rounded-2xl p-6 shadow-sm">
        <form onSubmit={submit} className="space-y-4">
          <h2 id="export-pw-title" className="text-lg font-bold text-text-main">
            {isExport ? "Hasło do zaszyfrowanej kopii" : "Kopia jest zaszyfrowana"}
          </h2>
          <p className="text-sm text-text-muted">
            {isExport
              ? `Kopia obejmie wszystkie profile i będzie zaszyfrowana tym hasłem (co najmniej ${MIN_PASSWORD_LENGTH} znaków). Bez hasła nikt jej nie odczyta, także Ty. Kodów PIN profili kopia nie zawiera.`
              : isRecovery
                ? "Ta kopia pochodzi z innego skarbca, na przykład ze starego komputera. Podaj klucz odzyskiwania zapisany przy włączaniu szyfrowania w tamtym skarbcu."
                : "Podaj hasło ustawione przy eksporcie tej kopii."}
          </p>
          <label className="block text-xs font-medium text-text-muted">{isRecovery ? "Klucz odzyskiwania" : "Hasło"}
            <input className={input} type={isRecovery ? "text" : "password"} placeholder={isRecovery ? "XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XX" : undefined} autoFocus autoComplete={isRecovery ? "off" : isExport ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {isExport && (
            <label className="block text-xs font-medium text-text-muted">Powtórz hasło
              <input className={input} type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
            </label>
          )}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-border text-text-muted text-sm cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring">Anuluj</button>
            <button type="submit" disabled={busy || !password} className="px-4 py-2 rounded-xl bg-brand text-text-inverse font-bold text-sm hover:bg-brand-hover disabled:opacity-50 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring">
              {busy ? "Proszę czekać…" : isExport ? "Zaszyfruj i zapisz" : "Otwórz kopię"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
