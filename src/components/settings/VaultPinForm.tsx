import React, { useState } from "react";
import { isValidNewVaultPin, VAULT_PIN_HINT } from "../../services/pinPolicy";
import { useVaultLock } from "../auth/VaultLockContext";
import { fieldClass, labelClass, primaryButtonClass, secondaryButtonClass } from "./settingsUi";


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
      showToast(mode === "remove" ? "PIN do Saldo został zdjęty." : "PIN do Saldo został zapisany.", "success");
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
      <div className="flex flex-wrap gap-2 py-3">
        <button type="button" id="btn-set-vault-pin" className={secondaryButtonClass} onClick={() => setMode("set")}>
          {hasPin ? "Zmień PIN do Saldo" : "Ustaw PIN do Saldo"}
        </button>
        {hasPin && (
          <button type="button" id="btn-remove-vault-pin" className={secondaryButtonClass} onClick={() => setMode("remove")}>
            Zdejmij PIN
          </button>
        )}
      </div>
    );
  }

  const field = (label: string, value: string, onChange: (pin: string) => void, autoComplete: string) => (
    <label className="block">
      <span className={labelClass}>{label}</span>
      <input
        className={fieldClass}
        type="password"
        inputMode="numeric"
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      />
    </label>
  );

  return (
    <form onSubmit={submit} className="max-w-md space-y-4 py-3" id="vault-pin-form">
      {hasPin && field("Obecny PIN", currentPin, setCurrentPin, "current-password")}
      {mode === "set" && field(`Nowy PIN (${VAULT_PIN_HINT})`, newPin, setNewPin, "new-password")}
      {mode === "set" && field("Powtórz nowy PIN", repeatedPin, setRepeatedPin, "new-password")}
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={isSaving} className={primaryButtonClass}>
          {mode === "remove" ? "Zdejmij PIN" : "Zapisz PIN"}
        </button>
        <button type="button" className={secondaryButtonClass} onClick={close}>Anuluj</button>
      </div>
    </form>
  );
}
