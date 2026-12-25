import React, { useState } from "react";
import { MIN_PASSWORD_LENGTH, validateMasterPassword } from "../../services/cryptoV2";
import { useVaultLock } from "../auth/VaultLockContext";

const inputClass = "w-full px-3 py-2 text-sm rounded-xl border border-border bg-surface text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring";
const linkClass = "text-xs font-bold text-brand hover:underline rounded cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring";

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
    return <button type="button" id="btn-change-vault-password" className={`mt-2 ${linkClass}`} onClick={() => setIsOpen(true)}>Zmień hasło</button>;
  }

  const field = (label: string, value: string, onChange: (value: string) => void, autoComplete: string) => (
    <label className="block text-xs font-medium text-text-muted">
      {label}
      <input className={inputClass} type="password" autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );

  return (
    <form onSubmit={submit} className="mt-3 space-y-3" id="vault-password-form">
      {field("Obecne hasło", current, setCurrent, "current-password")}
      {field(`Nowe hasło (co najmniej ${MIN_PASSWORD_LENGTH} znaków)`, next, setNext, "new-password")}
      {field("Powtórz nowe hasło", repeated, setRepeated, "new-password")}
      {error && <p role="alert" className="text-xs text-danger font-semibold">{error}</p>}
      <div className="flex gap-4">
        <button type="submit" disabled={isSaving} className={`${linkClass} disabled:opacity-50`}>Zapisz hasło</button>
        <button type="button" className={linkClass} onClick={close}>Anuluj</button>
      </div>
    </form>
  );
}
