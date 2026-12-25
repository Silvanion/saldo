import React, { useState } from "react";
import { MIN_PASSWORD_LENGTH, validateMasterPassword } from "../../services/cryptoV2";
import { useVaultLock } from "../auth/VaultLockContext";
import { fieldClass, labelClass, primaryButtonClass, secondaryButtonClass } from "./settingsUi";


interface VaultPasswordFormProps {
  showToast: (msg: string, type?: "success" | "error" | "info") => void;
}

/** Zmiana hasła skarbca. Danych nie trzeba szyfrować od nowa: hasło opakowuje tylko klucz danych. */
export function VaultPasswordForm({ showToast }: VaultPasswordFormProps) {
  const { changePassword } = useVaultLock();
  const [isOpen, setIsOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeated, setRepeated] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  if (!changePassword) return null;

  const close = () => {
    setIsOpen(false);
    setCurrent("");
    setNext("");
    setRepeated("");
    setError("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const policy = validateMasterPassword(next);
    if (!policy.ok) { setError(policy.reason!); return; }
    if (next !== repeated) { setError("Hasła się różnią."); return; }
    setError("");
    setIsSaving(true);
    try {
      await changePassword(current, next);
      showToast("Hasło zostało zmienione.", "success");
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zmienić hasła.");
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) {
    return (
      <div className="py-3">
        <button type="button" id="btn-change-vault-password" className={secondaryButtonClass} onClick={() => setIsOpen(true)}>Zmień hasło</button>
      </div>
    );
  }

  const field = (label: string, value: string, onChange: (value: string) => void, autoComplete: string) => (
    <label className="block">
      <span className={labelClass}>{label}</span>
      <input className={fieldClass} type="password" autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );

  return (
    <form onSubmit={submit} className="max-w-md space-y-4 py-3" id="vault-password-form">
      {field("Obecne hasło", current, setCurrent, "current-password")}
      {field(`Nowe hasło (co najmniej ${MIN_PASSWORD_LENGTH} znaków)`, next, setNext, "new-password")}
      {field("Powtórz nowe hasło", repeated, setRepeated, "new-password")}
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={isSaving} className={primaryButtonClass}>Zapisz hasło</button>
        <button type="button" className={secondaryButtonClass} onClick={close}>Anuluj</button>
      </div>
    </form>
  );
}
