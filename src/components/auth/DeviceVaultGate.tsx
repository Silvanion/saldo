/**
 * Bramka skarbca urządzenia (SEC-02, etap B, tylko aplikacja desktopowa, za flagą VITE_DEVICE_VAULT).
 *
 * Renderuje aplikację dopiero, gdy klucz danych (DEK) jest w pamięci, więc useBudgetState startuje już
 * w trybie skarbca. Bez flagi, bez sejfu systemu albo przy aktywnej synchronizacji z chmurą przepuszcza
 * aplikację bez zmian (dotychczasowy tryb PIN v1).
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { DEVICE_VAULT_ENABLED, getDeviceKeyStore, type DeviceKeyStore } from "../../services/deviceKey";
import {
  vaultExists, prepareDeviceVault, unlockVaultWithDevice, recoverVaultOnThisDevice, unlockVaultWithRecoveryOnly,
  DeviceVaultError
} from "../../services/vaultV2";
import { setVaultMode } from "../../services/masterKey";
import { migrateLocalStateToVault, type WriteBackup } from "../../services/deviceVaultMigration";
import { loadState } from "../../services/localDb";

const SKIP_KEY = "saldo-device-vault-skip-session";

type Phase =
  | { kind: "checking" }
  | { kind: "pass" }
  | { kind: "setup" }
  | { kind: "showKey"; recoveryKey: string; commit: () => Promise<void> }
  | { kind: "working"; label: string }
  | { kind: "unlock"; lockoutUntil: number | null }
  | { kind: "recover"; deviceAvailable: boolean }
  | { kind: "open" }
  | { kind: "error"; message: string };

/** Konto z synchronizacją (Firebase lub Dysk Google) — ten etap jej nie obsługuje. */
function cloudSyncConfigured(): boolean {
  try {
    return localStorage.getItem("saldo.googleConnected") === "true" || localStorage.getItem("saldo-drive-autosync-enabled") === "true";
  } catch {
    return false;
  }
}

export interface DeviceVaultGateProps {
  children: React.ReactNode;
  /** Testy: atrapa sejfu i zapisu kopii. */
  storeOverride?: DeviceKeyStore | null;
  writeBackupOverride?: WriteBackup;
  enabledOverride?: boolean;
}

const card = "w-full max-w-md bg-surface border border-border rounded-2xl p-6 shadow-sm space-y-4";
const primary = "w-full px-4 py-2.5 rounded-xl bg-brand text-text-inverse font-bold text-sm hover:bg-brand-hover active:scale-[0.98] transition-all disabled:opacity-50 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring";
const secondary = "w-full px-4 py-2.5 rounded-xl border border-border text-text-muted text-sm hover:text-text-main cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring";
const input = "w-full px-3 py-2 rounded-xl border border-border bg-bg-base text-text-main font-mono focus-visible:ring-2 focus-visible:ring-focus-ring";

export function DeviceVaultGate({ children, storeOverride, writeBackupOverride, enabledOverride }: DeviceVaultGateProps) {
  const enabled = enabledOverride ?? DEVICE_VAULT_ENABLED;
  const storeRef = useRef<DeviceKeyStore | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: enabled ? "checking" : "pass" });
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [confirmGroup, setConfirmGroup] = useState("");
  const [savedAck, setSavedAck] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  const writeBackup: WriteBackup = useCallback(async (json) => {
    if (writeBackupOverride) return writeBackupOverride(json);
    const api = window.electronAPI;
    if (!api?.writePreMigrationBackup) return { ok: false, error: "Brak obsługi kopii w tej wersji aplikacji." };
    return api.writePreMigrationBackup(json);
  }, [writeBackupOverride]);

  /**
   * Po odblokowaniu: tryb skarbca i dokończenie migracji (idempotentne — po przerwanej migracji
   * albo po zdjęciu PIN-u zostają profile do zaszyfrowania; bez nich nic się nie zapisuje).
   */
  const openApp = useCallback(async () => {
    setVaultMode(true);
    try {
      await migrateLocalStateToVault(writeBackup);
    } catch (err: any) {
      setVaultMode(false);
      setPhase({ kind: "error", message: String(err?.message || err) });
      return;
    }
    setPhase({ kind: "open" });
  }, [writeBackup]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    (async () => {
      const store = storeOverride !== undefined ? storeOverride : getDeviceKeyStore();
      storeRef.current = store;
      // Etap B: tylko desktop. Android dołączy po sprawdzeniu wtyczki na urządzeniu.
      if (!store || store.kind !== "electron") { if (!cancelled) setPhase({ kind: "pass" }); return; }
      const [exists, status] = await Promise.all([vaultExists(), store.status()]);
      if (cancelled) return;
      if (!exists) {
        const skipped = (() => { try { return sessionStorage.getItem(SKIP_KEY) === "1"; } catch { return false; } })();
        setPhase({ kind: status.available && !cloudSyncConfigured() && !skipped ? "setup" : "pass" });
        return;
      }
      if (!status.available || !status.enrolled) { setPhase({ kind: "recover", deviceAvailable: status.available }); return; }
      if (status.pinSet) { setPhase({ kind: "unlock", lockoutUntil: status.lockoutUntil }); return; }
      try {
        await unlockVaultWithDevice(store);
        if (!cancelled) await openApp();
      } catch {
        if (!cancelled) setPhase({ kind: "recover", deviceAvailable: true });
      }
    })().catch((err) => { if (!cancelled) setPhase({ kind: "error", message: String(err?.message || err) }); });
    return () => { cancelled = true; };
  }, [enabled, storeOverride, openApp]);

  if (phase.kind === "pass" || phase.kind === "open") return <>{children}</>;

  const wrap = (body: React.ReactNode) => (
    <div className="min-h-screen bg-bg-base text-text-main flex items-center justify-center p-4">
      <div className={card} role="dialog" aria-labelledby="vault-title">{body}</div>
    </div>
  );
  const errorLine = error ? <p role="alert" className="text-sm text-danger">{error}</p> : null;

  if (phase.kind === "checking" || phase.kind === "working") {
    return wrap(<p id="vault-title" className="text-sm text-text-muted">{phase.kind === "working" ? phase.label : "Sprawdzanie zabezpieczeń…"}</p>);
  }

  if (phase.kind === "error") {
    return wrap(<>
      <h1 id="vault-title" className="text-lg font-bold">Nie udało się otworzyć skarbca</h1>
      <p role="alert" className="text-sm text-danger">{phase.message}</p>
      <p className="text-sm text-text-muted">Twoje dane nie zostały zmienione. Kopia sprzed szyfrowania (jeśli powstała) jest w folderze kopii zapasowych aplikacji.</p>
    </>);
  }

  if (phase.kind === "setup") {
    const start = async () => {
      setError(null);
      if (pin && (!/^[0-9]{4,12}$/.test(pin) || pin !== pin2)) { setError(pin !== pin2 ? "PIN-y się różnią." : "PIN to 4–12 cyfr."); return; }
      try {
        const prepared = await prepareDeviceVault(storeRef.current!, pin ? { pin } : {});
        setPin(""); setPin2("");
        setPhase({ kind: "showKey", recoveryKey: prepared.recoveryKey, commit: prepared.commit });
      } catch (err: any) {
        setError(err instanceof DeviceVaultError ? err.message : String(err?.message || err));
      }
    };
    return wrap(<>
      <h1 id="vault-title" className="text-lg font-bold">Zaszyfruj dane na tym komputerze</h1>
      <p className="text-sm text-text-muted">
        Dane zostaną zaszyfrowane kluczem trzymanym w sejfie systemu. Skopiowanie samych plików aplikacji
        na inny komputer nic nie da. Dostaniesz też klucz odzyskiwania: bez niego po reinstalacji systemu lub
        zmianie komputera danych nie da się odczytać.
      </p>
      <p className="text-sm text-text-muted">Synchronizacja z chmurą będzie na razie wyłączona.</p>
      <label className="block text-xs font-medium text-text-muted">PIN do odblokowania (opcjonalny, 4–12 cyfr)
        <input className={input} type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
      </label>
      {pin && <label className="block text-xs font-medium text-text-muted">Powtórz PIN
        <input className={input} type="password" inputMode="numeric" autoComplete="new-password" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))} />
      </label>}
      {errorLine}
      <button className={primary} onClick={start}>Dalej</button>
      <button className={secondary} onClick={() => { try { sessionStorage.setItem(SKIP_KEY, "1"); } catch { /* */ } setPhase({ kind: "pass" }); }}>Nie teraz</button>
    </>);
  }

  if (phase.kind === "showKey") {
    const groups = phase.recoveryKey.split("-");
    const confirm = async () => {
      setError(null);
      if (confirmGroup.trim().toUpperCase() !== groups[1]) { setError("Wpisany fragment nie zgadza się z kluczem."); return; }
      const { commit } = phase;
      setPhase({ kind: "working", label: "Tworzenie kopii i szyfrowanie danych…" });
      try {
        // Kopia PRZED zapisaniem skarbca: jeśli się nie uda, nie powstaje nic, co by zmieniało dane.
        const current = await loadState();
        if (current && current.profiles.length > 0) {
          const backup = await writeBackup(JSON.stringify(current));
          if (!backup.ok) throw new Error(`Nie udało się zapisać kopii przed szyfrowaniem: ${backup.error ?? "nieznany błąd"}. Dane nie zostały zmienione.`);
        }
        await commit();
      } catch (err: any) {
        setPhase({ kind: "error", message: String(err?.message || err) });
        return;
      }
      await openApp();
    };
    return wrap(<>
      <h1 id="vault-title" className="text-lg font-bold">Zapisz klucz odzyskiwania</h1>
      <p className="text-sm text-text-muted">Zapisz go na papierze albo w menedżerze haseł. Pokazujemy go tylko teraz. Bez niego nowy komputer lub reinstalacja systemu oznacza utratę dostępu do danych.</p>
      <p data-testid="recovery-key" className="font-mono text-lg tracking-wider text-center bg-bg-base border border-border rounded-xl p-3 select-all">{phase.recoveryKey}</p>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={savedAck} onChange={(e) => setSavedAck(e.target.checked)} /> Zapisałem klucz w bezpiecznym miejscu</label>
      <label className="block text-xs font-medium text-text-muted">Dla pewności wpisz drugą grupę znaków klucza
        <input className={input} value={confirmGroup} onChange={(e) => setConfirmGroup(e.target.value)} maxLength={4} />
      </label>
      {errorLine}
      <button className={primary} disabled={!savedAck || confirmGroup.length !== 4} onClick={confirm}>Zaszyfruj dane</button>
    </>);
  }

  if (phase.kind === "unlock") {
    const locked = phase.lockoutUntil !== null && phase.lockoutUntil > Date.now();
    const submit = async () => {
      setError(null);
      try {
        await unlockVaultWithDevice(storeRef.current!, { pin });
        setPin("");
        await openApp();
      } catch (err: any) {
        setPin("");
        if (err instanceof DeviceVaultError) {
          setError(err.message);
          if (err.lockoutUntil) setPhase({ kind: "unlock", lockoutUntil: err.lockoutUntil });
          if (err.code === "NOT_ENROLLED" || err.code === "UNREADABLE") setPhase({ kind: "recover", deviceAvailable: true });
        } else {
          setPhase({ kind: "recover", deviceAvailable: true });
        }
      }
    };
    return wrap(<>
      <h1 id="vault-title" className="text-lg font-bold">Odblokuj Saldo</h1>
      <label className="block text-xs font-medium text-text-muted">PIN
        <input className={input} type="password" inputMode="numeric" autoFocus value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => { if (e.key === "Enter") void submit(); }} />
      </label>
      {locked && <p className="text-sm text-warning">Za dużo błędnych prób. Spróbuj po {new Date(phase.lockoutUntil!).toLocaleTimeString("pl-PL")}.</p>}
      {errorLine}
      <button className={primary} disabled={!pin || locked} onClick={submit}>Odblokuj</button>
      <button className={secondary} onClick={() => setPhase({ kind: "recover", deviceAvailable: true })}>Nie pamiętam PIN-u — użyj klucza odzyskiwania</button>
    </>);
  }

  // recover
  const recover = async () => {
    setError(null);
    try {
      if (phase.deviceAvailable) await recoverVaultOnThisDevice(storeRef.current!, { recoveryKey: recoveryInput });
      else await unlockVaultWithRecoveryOnly(recoveryInput);
      setRecoveryInput("");
      await openApp();
    } catch (err: any) {
      setError(err?.code === "INVALID_RECOVERY_KEY" ? "Nieprawidłowy klucz odzyskiwania." : String(err?.message || err));
    }
  };
  return wrap(<>
    <h1 id="vault-title" className="text-lg font-bold">Odzyskaj dostęp</h1>
    <p className="text-sm text-text-muted">
      {phase.deviceAvailable
        ? "Na tym komputerze nie ma klucza skarbca (nowy komputer, reinstalacja albo zapomniany PIN). Wpisz klucz odzyskiwania — skarbiec zostanie powiązany z tym komputerem, a PIN usunięty."
        : "Sejf systemu jest niedostępny. Klucz odzyskiwania odblokuje dane tylko na tę sesję."}
    </p>
    <label className="block text-xs font-medium text-text-muted">Klucz odzyskiwania
      <input className={input} value={recoveryInput} onChange={(e) => setRecoveryInput(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XX" />
    </label>
    {errorLine}
    <button className={primary} disabled={recoveryInput.replace(/[\s-]/g, "").length < 26} onClick={recover}>Odblokuj</button>
  </>);
}
