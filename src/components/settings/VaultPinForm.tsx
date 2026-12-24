import React, { useState } from "react";
import { isValidNewVaultPin, VAULT_PIN_HINT } from "../../services/pinPolicy";
import { useVaultLock } from "../auth/VaultLockContext";

const inputClass = "w-full px-3 py-2 text-sm rounded-xl border border-border bg-surface text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring";
const linkClass = "text-xs font-bold text-brand hover:underline rounded cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring";

interface VaultPinFormProps {
  showToast: (msg: string, type?: "success" | "error" | "info") => void;
}

/** Ustawienie, zmiana i zdjęcie PIN-u skarbca urządzenia. Obecny PIN sprawdza proces główny, z limitem prób. */
export function VaultPinForm({ showToast }: VaultPinFormProps) {
  const { canLock: hasPin, changePin } = useVaultLock();
  const [mode, setMode] = useState<"set" | "remove" | null>(null);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [repeatedPin, setRepeatedPin] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  if (!changePin) return null;

  const close = () => {
    setMode(null);
    setCurrentPin("");
    setNewPin("");
    setRepeatedPin("");
    setError("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (mode === "set") {
      if (!isValidNewVaultPin(newPin)) { setError(`PIN to ${VAULT_PIN_HINT}.`); return; }
      if (newPin !== repeatedPin) { setError("PIN-y się różnią."); return; }
    }
    setIsSaving(true);
    try {
      await changePin(hasPin ? currentPin : undefined, mode === "remove" ? null : newPin);
      showToast(mode === "remove" ? "PIN skarbca został zdjęty." : "PIN skarbca został zapisany.", "success");
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zmienić PIN-u.");
      setCurrentPin("");
    } finally {
      setIsSaving(false);
    }
  };

  if (!mode) {
    return (
      <div className="mt-2 flex gap-4">
        <button type="button" id="btn-set-vault-pin" className={linkClass} onClick={() => setMode("set")}>
          {hasPin ? "Zmień PIN skarbca" : "Ustaw PIN skarbca"}
        </button>
        {hasPin && (
          <button type="button" id="btn-remove-vault-pin" className={linkClass} onClick={() => setMode("remove")}>
            Zdejmij PIN
          </button>
        )}
      </div>
    );
  }

  const field = (label: string, value: string, onChange: (pin: string) => void, autoComplete: string) => (
    <label className="block text-xs font-medium text-text-muted">
      {label}
      <input
        className={inputClass}
        type="password"
        inputMode="numeric"
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      />
    </label>
  );

  return (
    <form onSubmit={submit} className="mt-3 space-y-3" id="vault-pin-form">
      {hasPin && field("Obecny PIN", currentPin, setCurrentPin, "current-password")}
      {mode === "set" && field(`Nowy PIN (${VAULT_PIN_HINT})`, newPin, setNewPin, "new-password")}
      {mode === "set" && field("Powtórz nowy PIN", repeatedPin, setRepeatedPin, "new-password")}
      {error && <p role="alert" className="text-xs text-danger font-semibold">{error}</p>}
      <div className="flex gap-4">
        <button type="submit" disabled={isSaving} className={`${linkClass} disabled:opacity-50`}>
          {mode === "remove" ? "Zdejmij PIN" : "Zapisz PIN"}
        </button>
        <button type="button" className={linkClass} onClick={close}>Anuluj</button>
      </div>
    </form>
  );
}
