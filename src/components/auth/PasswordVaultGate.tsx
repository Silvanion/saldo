/**
 * Bramka skarbca z hasłem (SEC-02): przeglądarka i Linux bez systemowego magazynu haseł. Nie ma tam sejfu,
 * w którym mógłby leżeć klucz danych, więc opakowuje go hasło wpisywane przy każdym otwarciu.
 *
 * Android ma własny skarbiec, a strona otwarta po HTTP spoza localhost nie ma Web Crypto: w obu przypadkach
 * bramka przepuszcza aplikację bez zmian (tryb PIN v1).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { MIN_PASSWORD_LENGTH, validateMasterPassword } from "../../services/cryptoV2";
import { migrateLocalStateToVault } from "../../services/deviceVaultMigration";
import * as localDb from "../../services/localDb";
import { requestPersistentStorage } from "../../services/browserStorage";
import { setVaultMode } from "../../services/masterKey";
import { scrubOldStorage } from "../../services/storageScrub";
import { closeVaultSession } from "../../services/vaultSession";
import { changeVaultPassword, preparePasswordVault, unlockVault, unlockVaultWithRecovery, vaultExists } from "../../services/vaultV2";
import { VaultLockContext } from "./VaultLockContext";
import { SCRUB_LABEL, VaultScreen, input, primary, secondary } from "./vaultScreen";

type Phase =
  | { kind: "checking" }
  | { kind: "pass" }
  | { kind: "setup" }
  | { kind: "showKey"; recoveryKey: string; commit: () => Promise<void> }
  | { kind: "working"; label: string }
  | { kind: "unlock" }
  | { kind: "recover" }
  | { kind: "open" }
  | { kind: "error"; message: string };

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Szyfruje dane zapisane przed założeniem skarbca. Na komputerze kopia sprzed szyfrowania trafia do pliku.
 * Przeglądarka nie zapisze pliku bez pytania, więc kopia zostaje w pamięci i wraca na dysk, gdy szyfrowanie się nie uda.
 */
async function encryptExistingData(): Promise<void> {
  let original: string | null = null;
  try {
    const { migrated } = await migrateLocalStateToVault(async (json) => {
      if (window.electronAPI?.writePreMigrationBackup) return window.electronAPI.writePreMigrationBackup(json);
      original = json;
      return { ok: true };
    });
    // Jawne kopie na dysku sprząta dopiero kolejne otwarcie, nie to, które właśnie zaszyfrowało dane.
    if (migrated === 0) void window.electronAPI?.purgePlaintextBackups?.().catch(() => { /* sprzątanie nie może blokować startu */ });
  } catch (err) {
    if (original) await localDb.saveState({ ...JSON.parse(original), updatedAt: new Date().toISOString() });
    throw err;
  }
}

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "new-password" | "current-password";
  autoFocus?: boolean;
}

function PasswordField({ label, value, onChange, autoComplete, autoFocus }: PasswordFieldProps) {
  return (
    <label className="block text-xs font-medium text-text-muted">{label}
      <input className={input} type="password" autoComplete={autoComplete} autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function PasswordVaultGate({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const applies = enabled && !Capacitor.isNativePlatform() && Boolean(globalThis.crypto?.subtle);
  const [phase, setPhase] = useState<Phase>({ kind: applies ? "checking" : "pass" });
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [isKeySaved, setIsKeySaved] = useState(false);
  const [confirmGroup, setConfirmGroup] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (!applies) return;
    let cancelled = false;
    vaultExists()
      .then((exists) => { if (!cancelled) setPhase({ kind: exists ? "unlock" : "setup" }); })
      .catch((err) => { if (!cancelled) setPhase({ kind: "error", message: messageOf(err) }); });
    return () => { cancelled = true; };
  }, [applies]);

  const goTo = (next: Phase) => {
    setPassword("");
    setRepeated("");
    setRecoveryKey("");
    setError(null);
    setPhase(next);
  };

  const openApp = async () => {
    setVaultMode(true);
    try {
      await encryptExistingData();
      if (await scrubOldStorage(() => goTo({ kind: "working", label: SCRUB_LABEL }))) return;
      void requestPersistentStorage();
      goTo({ kind: "open" });
    } catch (err) {
      setVaultMode(false);
      goTo({ kind: "error", message: messageOf(err) });
    }
  };

  const isLockingRef = useRef(false);
  const lock = useCallback(async () => {
    if (isLockingRef.current) return;
    isLockingRef.current = true;
    // Najpierw znika aplikacja z jawnymi danymi. Tryb skarbca zostaje, więc spóźniony zapis nie wyjdzie jawnym tekstem.
    setPhase({ kind: "working", label: "Blokowanie…" });
    try {
      await closeVaultSession();
    } finally {
      isLockingRef.current = false;
    }
    setPhase({ kind: "unlock" });
  }, []);

  const vaultLock = useMemo(() => ({ canLock: true, systemPrompt: false, lock, changePassword: changeVaultPassword }), [lock]);

  if (phase.kind === "pass") return <>{children}</>;
  if (phase.kind === "open") return <VaultLockContext.Provider value={vaultLock}>{children}</VaultLockContext.Provider>;

  /** Wspólna obsługa formularzy: blokada przycisku na czas liczenia klucza (ok. sekundy) i komunikat błędu. */
  const submit = (action: () => Promise<void>) => async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsBusy(true);
    try {
      await action();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setIsBusy(false);
    }
  };

  const assertNewPassword = () => {
    const policy = validateMasterPassword(password);
    if (!policy.ok) throw new Error(policy.reason);
    if (password !== repeated) throw new Error("Hasła się różnią.");
  };

  const errorLine = error && <p role="alert" className="text-sm text-danger">{error}</p>;
  const newPasswordFields = <>
    <PasswordField label={`Nowe hasło (co najmniej ${MIN_PASSWORD_LENGTH} znaków)`} value={password} onChange={setPassword} autoComplete="new-password" />
    <PasswordField label="Powtórz hasło" value={repeated} onChange={setRepeated} autoComplete="new-password" />
  </>;

  switch (phase.kind) {
    case "checking":
    case "working":
      return <VaultScreen><p id="vault-title" className="text-sm text-text-muted">{phase.kind === "working" ? phase.label : "Sprawdzanie zabezpieczeń…"}</p></VaultScreen>;

    case "error":
      return (
        <VaultScreen>
          <h1 id="vault-title" className="text-lg font-bold">Nie udało się otworzyć skarbca</h1>
          <p role="alert" className="text-sm text-danger">{phase.message}</p>
          <p className="text-sm text-text-muted">Uruchom Saldo ponownie. Nie czyść danych przeglądarki ani aplikacji, bo skasujesz też swoje dane.</p>
        </VaultScreen>
      );

    case "setup":
      return (
        <VaultScreen>
          <h1 id="vault-title" className="text-lg font-bold">Ustaw hasło do danych</h1>
          <p className="text-sm text-text-muted">
            Saldo szyfruje wszystkie dane. Tutaj nie ma sejfu systemu, który przechowałby klucz, więc chroni go
            Twoje hasło. Wpiszesz je przy każdym otwarciu. Dostaniesz też klucz odzyskiwania na wypadek, gdybyś go nie pamiętał(a).
          </p>
          <form className="space-y-4" onSubmit={submit(async () => {
            assertNewPassword();
            goTo({ kind: "showKey", ...(await preparePasswordVault(password)) });
          })}>
            {newPasswordFields}
            {errorLine}
            <button className={primary} disabled={isBusy}>Dalej</button>
          </form>
        </VaultScreen>
      );

    case "showKey":
      return (
        <VaultScreen>
          <h1 id="vault-title" className="text-lg font-bold">Zapisz klucz odzyskiwania</h1>
          <p className="text-sm text-text-muted">Zapisz go na papierze albo w menedżerze haseł. Pokazujemy go tylko teraz. Bez hasła i bez tego klucza nikt nie odczyta danych, my też nie.</p>
          <p data-testid="recovery-key" className="font-mono text-lg tracking-wider text-center bg-bg-base border border-border rounded-xl p-3 select-all">{phase.recoveryKey}</p>
          <form className="space-y-4" onSubmit={submit(async () => {
            if (confirmGroup.trim().toUpperCase() !== phase.recoveryKey.split("-")[1]) throw new Error("Wpisany fragment nie zgadza się z kluczem.");
            await phase.commit();
            await openApp();
          })}>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isKeySaved} onChange={(e) => setIsKeySaved(e.target.checked)} /> Zapisałem klucz w bezpiecznym miejscu</label>
            <label className="block text-xs font-medium text-text-muted">Dla pewności wpisz drugą grupę znaków klucza
              <input className={input} value={confirmGroup} onChange={(e) => setConfirmGroup(e.target.value)} maxLength={4} />
            </label>
            {errorLine}
            <button className={primary} disabled={isBusy || !isKeySaved || confirmGroup.length !== 4}>Zaszyfruj dane</button>
          </form>
        </VaultScreen>
      );

    case "unlock":
      return (
        <VaultScreen>
          <h1 id="vault-title" className="text-lg font-bold">Odblokuj Saldo</h1>
          <form className="space-y-4" onSubmit={submit(async () => {
            await unlockVault(password);
            await openApp();
          })}>
            <PasswordField label="Hasło" value={password} onChange={setPassword} autoComplete="current-password" autoFocus />
            {errorLine}
            <button className={primary} disabled={isBusy || !password}>Odblokuj</button>
          </form>
          <button className={secondary} onClick={() => goTo({ kind: "recover" })}>Nie pamiętam hasła, użyj klucza odzyskiwania</button>
        </VaultScreen>
      );

    case "recover":
      return (
        <VaultScreen>
          <h1 id="vault-title" className="text-lg font-bold">Ustaw nowe hasło</h1>
          <p className="text-sm text-text-muted">Klucz odzyskiwania otworzy dane i pozwoli ustawić nowe hasło. Sam klucz zostaje bez zmian.</p>
          <form className="space-y-4" onSubmit={submit(async () => {
            assertNewPassword();
            await unlockVaultWithRecovery(recoveryKey, password);
            await openApp();
          })}>
            <label className="block text-xs font-medium text-text-muted">Klucz odzyskiwania
              <input className={input} value={recoveryKey} onChange={(e) => setRecoveryKey(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XX" />
            </label>
            {newPasswordFields}
            {errorLine}
            <button className={primary} disabled={isBusy}>Ustaw hasło i odblokuj</button>
          </form>
          <button className={secondary} onClick={() => goTo({ kind: "unlock" })}>Wróć do hasła</button>
        </VaultScreen>
      );
  }
}
