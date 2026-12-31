/**
 * Bramka skarbca urządzenia (SEC-02, komputer i Android; domyślnie włączona od 13.12.2026).
 *
 * Renderuje aplikację dopiero, gdy klucz danych (DEK) jest w pamięci, więc useBudgetState startuje już
 * w trybie skarbca. Szyfrowania nie da się pominąć. Bez sejfu systemu (przeglądarka, Linux bez keyringa)
 * oddaje sterowanie PasswordVaultGate, a z VITE_DEVICE_VAULT=false przepuszcza aplikację bez zmian (tryb PIN v1).
 *
 * Na Androidzie zamiast PIN-u skarbca jest okno systemu (odcisk palca albo blokada ekranu). Telefon bez
 * blokady ekranu nie ma czym chronić klucza, więc aplikacja prosi o jej włączenie.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEVICE_VAULT_ENABLED, getDeviceKeyStore, type DeviceKeyStore } from "../../services/deviceKey";
import {
  vaultExists, isPasswordVault, prepareDeviceVault, unlockVaultWithDevice, recoverVaultOnThisDevice, unlockVaultWithRecoveryOnly,
  DeviceVaultError
} from "../../services/vaultV2";
import { setVaultMode } from "../../services/masterKey";
import { migrateLocalStateToVault, profilesWithOldPin, removeOldProfilePin, type WriteBackup } from "../../services/deviceVaultMigration";
import {
  exportPreVaultBackup, hasPreVaultBackup, keepPreVaultBackup, purgePreVaultBackups, writePreVaultBackup
} from "../../services/preVaultBackup";
import { loadState } from "../../services/localDb";
import { closeVaultSession } from "../../services/vaultSession";
import { VaultLockContext } from "./VaultLockContext";
import { PasswordVaultGate } from "./PasswordVaultGate";
import { SCRUB_LABEL, VaultScreen, input, primary, secondary } from "./vaultScreen";
import { restoreScrubbedStorage, scrubOldStorage } from "../../services/storageScrub";
import { watchPresence } from "../../services/appPresence";
import { isValidNewVaultPin, isValidUnlockProfilePin, profilePinLockoutMs, VAULT_PIN_HINT } from "../../services/pinPolicy";
import { BiometricService } from "../../services/BiometricService";
import type { Profile } from "../../types";

type Phase =
  | { kind: "checking" }
  | { kind: "pass" }
  | { kind: "screenLock" }
  | { kind: "setup" }
  | { kind: "showKey"; recoveryKey: string; pin?: string; commit: () => Promise<void> }
  | { kind: "working"; label: string }
  | { kind: "unlock"; lockoutUntil: number | null }
  | { kind: "recover"; deviceAvailable: boolean }
  | { kind: "oldPin"; profiles: Profile[]; canLock: boolean }
  | { kind: "newPin" }
  | { kind: "open"; canLock: boolean }
  | { kind: "error"; message: string };

/** Profile, przy których wybrano „Nie pamiętam”: start już o nie nie pyta, zostaje pytanie przy otwieraniu profilu. */
const SKIPPED_OLD_PINS_KEY = "saldo-old-pin-skipped";
function skippedOldPins(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(SKIPPED_OLD_PINS_KEY) ?? "[]");
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

export interface DeviceVaultGateProps {
  children: React.ReactNode;
  /** Testy: atrapa sejfu i zapisu kopii. */
  storeOverride?: DeviceKeyStore | null;
  writeBackupOverride?: WriteBackup;
  enabledOverride?: boolean;
  /** Testy: atrapa sprzątania jawnych kopii. */
  purgePlaintextBackupsOverride?: () => Promise<unknown>;
}

export function DeviceVaultGate({ children, storeOverride, writeBackupOverride, enabledOverride, purgePlaintextBackupsOverride }: DeviceVaultGateProps) {
  const enabled = enabledOverride ?? DEVICE_VAULT_ENABLED;
  // Sejf wybieramy synchronicznie: przeglądarka od razu dostaje PasswordVaultGate,
  // bez mignięcia ekranu „Sprawdzanie zabezpieczeń…”.
  const [initialStore] = useState<DeviceKeyStore | null>(() => (enabled ? (storeOverride !== undefined ? storeOverride : getDeviceKeyStore()) : null));
  const storeRef = useRef<DeviceKeyStore | null>(initialStore);
  const vaultApplies = enabled && initialStore !== null;
  const isPhone = initialStore?.kind === "android";
  const [phase, setPhase] = useState<Phase>({ kind: vaultApplies ? "checking" : "pass" });
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [confirmGroup, setConfirmGroup] = useState("");
  const [savedAck, setSavedAck] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [oldPinFailures, setOldPinFailures] = useState(0);
  const [oldPinLockedUntil, setOldPinLockedUntil] = useState(0);

  const writeBackup: WriteBackup = useCallback(async (json) => {
    if (writeBackupOverride) return writeBackupOverride(json);
    if (isPhone) return writePreVaultBackup(json);
    const api = window.electronAPI;
    if (!api?.writePreMigrationBackup) return { ok: false, error: "Brak obsługi kopii w tej wersji aplikacji." };
    return api.writePreMigrationBackup(json);
  }, [writeBackupOverride, isPhone]);

  /**
   * Po odblokowaniu: tryb skarbca i dokończenie migracji (idempotentne — po przerwanej migracji
   * albo po zdjęciu PIN-u zostają profile do zaszyfrowania; bez nich nic się nie zapisuje).
   */
  const finishOpening = useCallback(async (canLock: boolean) => {
    if (await scrubOldStorage(() => setPhase({ kind: "working", label: SCRUB_LABEL }))) return;
    setPhase({ kind: "open", canLock });
  }, []);

  const openApp = useCallback(async (opts: { existingVault: boolean; canLock: boolean; pin?: string }) => {
    setVaultMode(true);
    let result: Awaited<ReturnType<typeof migrateLocalStateToVault>>;
    try {
      result = await migrateLocalStateToVault(writeBackup);
    } catch (err: any) {
      setVaultMode(false);
      if (isPhone) keepPreVaultBackup(true);
      setPhase({ kind: "error", message: String(err?.message || err) });
      return;
    }
    if (isPhone && result.migrated > 0) keepPreVaultBackup(false);
    // Jawne kopie (sprzed szyfrowania i dawne kopie dzienne) sprzątamy dopiero przy KOLEJNYM otwarciu
    // skarbca, gdy w tej sesji nic nie trzeba było migrować. Proces główny usuwa tylko pliki z jawnymi
    // profilami, starsze niż okres ochronny, i tylko jeśli istnieje już zaszyfrowana kopia dzienna.
    if (opts.existingVault && result.migrated === 0) {
      const purge = purgePlaintextBackupsOverride ?? (isPhone ? purgePreVaultBackups : window.electronAPI?.purgePlaintextBackups);
      if (purge) void purge().catch(() => { /* sprzątanie nie może blokować startu */ });
    }
    // Jeden PIN do całego Saldo: stare PIN-y profili zdejmujemy tutaj, zanim otworzy się aplikacja.
    if (!isPhone) {
      const skipped = skippedOldPins();
      const waiting: Profile[] = [];
      for (const profile of await profilesWithOldPin()) {
        const samePin = Boolean(opts.pin) && await removeOldProfilePin(profile.id, opts.pin!).catch(() => false);
        if (samePin) void BiometricService.removeBiometrics(profile.id).catch(() => {});
        else if (!skipped.includes(profile.id)) waiting.push(profile);
      }
      if (waiting.length > 0) { setPhase({ kind: "oldPin", profiles: waiting, canLock: opts.canLock }); return; }
    }
    await finishOpening(opts.canLock);
  }, [writeBackup, purgePlaintextBackupsOverride, isPhone, finishOpening]);

  /**
   * Blokada otwartego skarbca (bezczynność, blokada ekranu, przycisk). Kolejność ma znaczenie: najpierw znika
   * aplikacja z jawnymi danymi, potem kończą się trwające zapisy (potrzebują klucza), na końcu znika klucz.
   * Tryb skarbca zostaje włączony, więc spóźniony zapis zakończy się błędem, a nie jawnym tekstem na dysku.
   */
  const lockingRef = useRef(false);
  const lock = useCallback(async () => {
    if (lockingRef.current) return;
    lockingRef.current = true;
    setPin("");
    setError(null);
    setPhase({ kind: "working", label: "Blokowanie…" });
    try {
      await closeVaultSession();
    } catch (err) {
      lockingRef.current = false;
      throw err;
    }
    const status = await storeRef.current?.status().catch(() => null);
    setPhase({ kind: "unlock", lockoutUntil: status?.lockoutUntil ?? null });
  }, []);

  const changePin = useCallback(async (currentPin: string | undefined, newPin: string | null) => {
    const res = await storeRef.current?.setPin?.({ pin: currentPin, newPin });
    if (!res?.ok) throw new DeviceVaultError(res?.error ?? "FAILED", res?.lockoutUntil ?? null);
    setPhase((current) => (current.kind === "open" ? { kind: "open", canLock: newPin !== null } : current));
  }, []);

  const vaultLock = useMemo(() => ({
    canLock: phase.kind === "open" && phase.canLock,
    systemPrompt: isPhone,
    lock,
    changePin: phase.kind === "open" && storeRef.current?.setPin ? changePin : undefined
  }), [phase, lock, changePin, isPhone]);

  /** Błąd odblokowania: utracony klucz prowadzi do klucza odzyskiwania, reszta zostawia ekran z komunikatem. */
  const showUnlockError = useCallback((err: unknown) => {
    if (!(err instanceof DeviceVaultError) || err.code === "NOT_ENROLLED" || err.code === "UNREADABLE") {
      setPhase({ kind: "recover", deviceAvailable: true });
      return;
    }
    if (err.code === "NO_SCREEN_LOCK") { setPhase({ kind: "recover", deviceAvailable: false }); return; }
    setError(err.message);
    if (err.lockoutUntil) setPhase({ kind: "unlock", lockoutUntil: err.lockoutUntil });
  }, []);

  const unlockingRef = useRef(false);
  const unlock = useCallback(async (opts: { pin?: string }) => {
    if (unlockingRef.current) return;
    unlockingRef.current = true;
    setError(null);
    try {
      await unlockVaultWithDevice(storeRef.current!, opts);
      setPin("");
      await openApp({ existingVault: true, canLock: true, pin: opts.pin });
    } catch (err) {
      setPin("");
      showUnlockError(err);
    } finally {
      unlockingRef.current = false;
    }
  }, [openApp, showUnlockError]);

  // Telefon: po powrocie do zablokowanego Saldo okno systemu otwiera się samo. Blokada z chwili powrotu kończy się
  // dopiero po zdarzeniu, dlatego prośba czeka na ekran odblokowania. Przycisk „Zablokuj teraz” okna nie otwiera.
  const promptOnUnlockScreenRef = useRef(false);
  const promptIfAsked = useCallback(() => {
    if (!promptOnUnlockScreenRef.current) return;
    promptOnUnlockScreenRef.current = false;
    void unlock({});
  }, [unlock]);
  const phaseKindRef = useRef(phase.kind);
  useEffect(() => {
    phaseKindRef.current = phase.kind;
    if (phase.kind !== "unlock") return;
    // Blokowanie trwa aż do ekranu odblokowania. Powrót do Saldo w tej chwili też musi otworzyć okno systemu.
    lockingRef.current = false;
    promptIfAsked();
  }, [phase.kind, promptIfAsked]);
  // Po pierwszym otwarciu nasłuch zakładamy od nowa: ten ze startu strony mógł przepaść (patrz appPresence.ts).
  const [hasOpened, setHasOpened] = useState(false);
  if (phase.kind === "open" && !hasOpened) setHasOpened(true);
  useEffect(() => {
    if (!isPhone) return;
    return watchPresence({
      left: () => { promptOnUnlockScreenRef.current = false; },
      resumed: ({ ownScreen }) => {
        if (ownScreen) return;
        promptOnUnlockScreenRef.current = lockingRef.current || phaseKindRef.current === "unlock";
        if (phaseKindRef.current === "unlock") promptIfAsked();
      }
    });
  }, [isPhone, promptIfAsked, hasOpened]);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!vaultApplies) return;
    let cancelled = false;
    (async () => {
      await restoreScrubbedStorage();
      const store = storeRef.current!;
      // Skarbiec z hasłem założony, gdy system nie miał sejfu: otwiera go PasswordVaultGate.
      if (!isPhone && await isPasswordVault()) { if (!cancelled) setPhase({ kind: "pass" }); return; }
      const [exists, status] = await Promise.all([vaultExists(), store.status()]);
      if (cancelled) return;
      if (!exists) {
        if (status.available) setPhase({ kind: "setup" });
        // Bez sejfu systemu (np. Linux bez keyringa) dane chroni hasło: PasswordVaultGate. Telefon ma włączyć blokadę ekranu.
        else setPhase({ kind: isPhone ? "screenLock" : "pass" });
        return;
      }
      if (!status.available || !status.enrolled) { setPhase({ kind: "recover", deviceAvailable: status.available }); return; }
      // Na telefonie pod oknem systemu widać już ekran odblokowania, więc anulowanie ma dokąd wrócić.
      if (status.pinSet || isPhone) setPhase({ kind: "unlock", lockoutUntil: status.lockoutUntil });
      if (status.pinSet) return;
      unlockingRef.current = true;
      try {
        await unlockVaultWithDevice(store);
        if (!cancelled) await openApp({ existingVault: true, canLock: isPhone });
      } catch (err) {
        if (cancelled) return;
        if (isPhone) showUnlockError(err);
        else setPhase({ kind: "recover", deviceAvailable: true });
      } finally {
        unlockingRef.current = false;
      }
    })().catch((err) => { if (!cancelled) setPhase({ kind: "error", message: String(err?.message || err) }); });
    return () => { cancelled = true; };
  }, [vaultApplies, isPhone, openApp, showUnlockError, attempt]);

  const [backupNote, setBackupNote] = useState<string | null>(null);
  const [canSaveBackup, setCanSaveBackup] = useState(false);
  useEffect(() => {
    if (phase.kind !== "error" || !isPhone) return;
    hasPreVaultBackup().then(setCanSaveBackup).catch(() => setCanSaveBackup(false));
  }, [phase.kind, isPhone]);

  if (phase.kind === "pass") return <PasswordVaultGate enabled={enabled}>{children}</PasswordVaultGate>;
  if (phase.kind === "open") {
    return <VaultLockContext.Provider value={vaultLock}>{children}</VaultLockContext.Provider>;
  }

  const wrap = (body: React.ReactNode) => <VaultScreen>{body}</VaultScreen>;
  const errorLine = error ? <p role="alert" className="text-sm text-danger">{error}</p> : null;

  if (phase.kind === "checking" || phase.kind === "working") {
    return wrap(<p id="vault-title" className="text-sm text-text-muted">{phase.kind === "working" ? phase.label : "Sprawdzanie zabezpieczeń…"}</p>);
  }

  if (phase.kind === "error") {
    const saveBackup = async () => {
      try {
        const saved = await exportPreVaultBackup();
        if (saved.savedTo) setBackupNote(`Zapisano: ${saved.savedTo}`);
      } catch (err: any) {
        setBackupNote(`Nie udało się zapisać kopii: ${err?.message || err}`);
      }
    };
    return wrap(<>
      <h1 id="vault-title" className="text-lg font-bold">Nie udało się otworzyć skarbca</h1>
      <p role="alert" className="text-sm text-danger">{phase.message}</p>
      {!isPhone && <p className="text-sm text-text-muted">Twoje dane nie zostały zmienione. Kopia sprzed szyfrowania (jeśli powstała) jest w folderze kopii zapasowych aplikacji.</p>}
      {canSaveBackup && <>
        <p className="text-sm text-text-muted">Nie odinstalowuj aplikacji. Kopia danych sprzed szyfrowania jest w jej pamięci i możesz ją zapisać do pliku. Plik nie jest zaszyfrowany.</p>
        <button className={primary} onClick={saveBackup}>Zapisz kopię do pliku</button>
      </>}
      {backupNote && <p role="status" className="text-sm text-text-muted">{backupNote}</p>}
    </>);
  }

  if (phase.kind === "screenLock") {
    return wrap(<>
      <h1 id="vault-title" className="text-lg font-bold">Włącz blokadę ekranu</h1>
      <p className="text-sm text-text-muted">
        Saldo szyfruje dane kluczem, który chroni blokada ekranu telefonu. Ten telefon jej nie ma. Ustaw PIN, wzór
        albo hasło w ustawieniach telefonu, a potem wróć tutaj.
      </p>
      <button className={primary} onClick={() => setAttempt((n) => n + 1)}>Sprawdź ponownie</button>
    </>);
  }

  if (phase.kind === "setup") {
    const start = async () => {
      setError(null);
      if (pin && !isValidNewVaultPin(pin)) { setError(`PIN to ${VAULT_PIN_HINT}.`); return; }
      if (pin && pin !== pin2) { setError("PIN-y się różnią."); return; }
      try {
        const prepared = await prepareDeviceVault(storeRef.current!, pin ? { pin } : {});
        setPin(""); setPin2("");
        setPhase({ kind: "showKey", recoveryKey: prepared.recoveryKey, pin: pin || undefined, commit: prepared.commit });
      } catch (err: any) {
        setError(err instanceof DeviceVaultError ? err.message : String(err?.message || err));
      }
    };
    return wrap(<>
      <h1 id="vault-title" className="text-lg font-bold">{isPhone ? "Zaszyfruj dane na tym telefonie" : "Zaszyfruj dane na tym komputerze"}</h1>
      <p className="text-sm text-text-muted">
        {isPhone
          ? "Saldo szyfruje wszystkie dane kluczem z sejfu telefonu. Otworzysz je odciskiem palca albo blokadą ekranu. Dostaniesz też klucz odzyskiwania na wypadek, gdyby sejf stracił swój klucz, na przykład po wyłączeniu blokady ekranu."
          : "Saldo szyfruje wszystkie dane kluczem trzymanym w sejfie systemu. Skopiowanie samych plików aplikacji na inny komputer nic nie da. Dostaniesz też klucz odzyskiwania: bez niego po reinstalacji systemu lub zmianie komputera danych nie da się odczytać."}
      </p>
      {!isPhone && <label className="block text-xs font-medium text-text-muted">PIN do Saldo (opcjonalny, {VAULT_PIN_HINT})
        <input className={input} type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
      </label>}
      {pin && <label className="block text-xs font-medium text-text-muted">Powtórz PIN
        <input className={input} type="password" inputMode="numeric" autoComplete="new-password" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))} />
      </label>}
      {errorLine}
      <button className={primary} onClick={start}>Dalej</button>
    </>);
  }

  if (phase.kind === "showKey") {
    const groups = phase.recoveryKey.split("-");
    const confirm = async () => {
      setError(null);
      if (confirmGroup.trim().toUpperCase() !== groups[1]) { setError("Wpisany fragment nie zgadza się z kluczem."); return; }
      const { commit, pin: chosenPin } = phase;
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
      await openApp({ existingVault: false, canLock: Boolean(chosenPin) || isPhone, pin: chosenPin });
    };
    return wrap(<>
      <h1 id="vault-title" className="text-lg font-bold">Zapisz klucz odzyskiwania</h1>
      <p className="text-sm text-text-muted">Zapisz go na papierze albo w menedżerze haseł. Pokazujemy go tylko teraz. {isPhone
        ? "Bez niego wyłączenie blokady ekranu oznacza utratę dostępu do danych. Odinstalowanie aplikacji albo utrata telefonu kasuje same dane: przed tym chroni tylko kopia wyeksportowana w Ustawieniach."
        : "Bez niego nowy komputer lub reinstalacja systemu oznacza utratę dostępu do danych."}</p>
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
    const submit = () => unlock(isPhone ? {} : { pin });
    return wrap(<>
      <h1 id="vault-title" className="text-lg font-bold">Odblokuj Saldo</h1>
      {isPhone ? <p className="text-sm text-text-muted">Potwierdź odciskiem palca albo blokadą ekranu.</p> : <label className="block text-xs font-medium text-text-muted">PIN
        <input className={input} type="password" inputMode="numeric" autoFocus value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => { if (e.key === "Enter") void submit(); }} />
      </label>}
      {locked && <p className="text-sm text-warning">Za dużo błędnych prób. Spróbuj po {new Date(phase.lockoutUntil!).toLocaleTimeString("pl-PL")}.</p>}
      {errorLine}
      <button className={primary} disabled={(!isPhone && !pin) || locked} onClick={submit}>Odblokuj</button>
      <button className={secondary} onClick={() => { setError(null); setPhase({ kind: "recover", deviceAvailable: true }); }}>{isPhone ? "Użyj klucza odzyskiwania" : "Nie pamiętam PIN-u, użyj klucza odzyskiwania"}</button>
    </>);
  }

  if (phase.kind === "oldPin") {
    const [profile, ...rest] = phase.profiles;
    const isPaused = oldPinLockedUntil > Date.now();
    const next = async (canLock: boolean) => {
      setPin("");
      setOldPinFailures(0);
      if (rest.length > 0) setPhase({ kind: "oldPin", profiles: rest, canLock });
      else await finishOpening(canLock);
    };
    const submit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (unlockingRef.current || isPaused) return;
      unlockingRef.current = true;
      setError(null);
      try {
        if (!isValidUnlockProfilePin(pin) || !(await removeOldProfilePin(profile.id, pin))) {
          const failures = oldPinFailures + 1;
          setOldPinFailures(failures);
          setOldPinLockedUntil(Date.now() + profilePinLockoutMs(failures));
          setPin("");
          setError("Nieprawidłowy PIN.");
          return;
        }
        void BiometricService.removeBiometrics(profile.id).catch(() => {});
        // Profil był za PIN-em, a Saldo go nie ma: bez tego kroku zdjęcie PIN-u odsłoniłoby dane.
        if (phase.canLock) await next(true);
        else if (isValidNewVaultPin(pin)) {
          const saved = await storeRef.current?.setPin?.({ newPin: pin });
          if (!saved?.ok) throw new DeviceVaultError(saved?.error ?? "FAILED");
          await next(true);
        } else if (rest.length > 0) await next(false);
        else { setPin(""); setPhase({ kind: "newPin" }); }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        unlockingRef.current = false;
      }
    };
    const skip = () => {
      localStorage.setItem(SKIPPED_OLD_PINS_KEY, JSON.stringify([...skippedOldPins(), profile.id]));
      setError(null);
      void next(phase.canLock);
    };
    return wrap(<form onSubmit={submit} className="space-y-4">
      <h1 id="vault-title" className="text-lg font-bold">Podaj stary PIN profilu „{profile.name}”</h1>
      <p className="text-sm text-text-muted">
        Ostatni raz. {phase.canLock
          ? "Potem wszystkie profile otworzy PIN do Saldo, który już masz."
          : "Profile nie mają już osobnych PIN-ów. Jeden PIN otwiera całe Saldo: będzie nim ten, jeśli ma co najmniej 6 cyfr, a jeśli jest krótszy, ustawisz nowy."}
      </p>
      <label className="block text-xs font-medium text-text-muted">Stary PIN profilu
        <input key={profile.id} className={input} type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
      </label>
      {isPaused && <p className="text-sm text-warning">Za dużo błędnych prób. Spróbuj po {new Date(oldPinLockedUntil).toLocaleTimeString("pl-PL")}.</p>}
      {errorLine}
      <button type="submit" className={primary} disabled={!pin}>Dalej</button>
      <button type="button" className={secondary} onClick={skip}>Nie pamiętam, zostaw ten profil zablokowany</button>
    </form>);
  }

  if (phase.kind === "newPin") {
    const save = async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      if (!isValidNewVaultPin(pin)) { setError(`PIN to ${VAULT_PIN_HINT}.`); return; }
      if (pin !== pin2) { setError("PIN-y się różnią."); return; }
      const saved = await storeRef.current?.setPin?.({ newPin: pin });
      if (!saved?.ok) { setError(new DeviceVaultError(saved?.error ?? "FAILED").message); return; }
      setPin(""); setPin2("");
      await finishOpening(true);
    };
    return wrap(<form onSubmit={save} className="space-y-4">
      <h1 id="vault-title" className="text-lg font-bold">Ustaw PIN do Saldo</h1>
      <p className="text-sm text-text-muted">Stary PIN był za krótki. Nowy otworzy całe Saldo, wszystkie profile naraz.</p>
      <label className="block text-xs font-medium text-text-muted">Nowy PIN ({VAULT_PIN_HINT})
        <input className={input} type="password" inputMode="numeric" autoComplete="new-password" autoFocus value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
      </label>
      <label className="block text-xs font-medium text-text-muted">Powtórz PIN
        <input className={input} type="password" inputMode="numeric" autoComplete="new-password" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))} />
      </label>
      {errorLine}
      <button type="submit" className={primary}>Zapisz PIN</button>
      <button type="button" className={secondary} onClick={() => { setPin(""); setPin2(""); void finishOpening(false); }}>Otwieraj bez PIN-u</button>
    </form>);
  }

  // recover
  const recover = async () => {
    setError(null);
    try {
      if (phase.deviceAvailable) await recoverVaultOnThisDevice(storeRef.current!, { recoveryKey: recoveryInput });
      else await unlockVaultWithRecoveryOnly(recoveryInput);
      setRecoveryInput("");
      // Odzyskanie usuwa PIN, więc na komputerze nie ma czym blokować; telefon ma blokadę ekranu.
      await openApp({ existingVault: true, canLock: isPhone && phase.deviceAvailable });
    } catch (err: any) {
      setError(err?.code === "INVALID_RECOVERY_KEY" ? "Nieprawidłowy klucz odzyskiwania." : String(err?.message || err));
    }
  };
  return wrap(<>
    <h1 id="vault-title" className="text-lg font-bold">Odzyskaj dostęp</h1>
    <p className="text-sm text-text-muted">
      {phase.deviceAvailable
        ? isPhone
          ? "Wpisz klucz odzyskiwania. Saldo zapisze nowy klucz w sejfie telefonu i następnym razem wystarczy odcisk palca albo blokada ekranu."
          : "Na tym komputerze nie ma klucza do danych (nowy komputer, reinstalacja albo zapomniany PIN). Wpisz klucz odzyskiwania. Saldo zapisze nowy klucz w sejfie systemu i usunie PIN; nowy ustawisz w Ustawieniach → Bezpieczeństwo."
        : isPhone
          ? "Telefon nie ma blokady ekranu, więc jego sejf nie działa. Klucz odzyskiwania odblokuje dane tylko na tę sesję. Włącz blokadę ekranu w ustawieniach telefonu, żeby znów otwierać Saldo odciskiem palca."
          : "Sejf systemu jest niedostępny. Klucz odzyskiwania odblokuje dane tylko na tę sesję."}
    </p>
    <label className="block text-xs font-medium text-text-muted">Klucz odzyskiwania
      <input className={input} value={recoveryInput} onChange={(e) => setRecoveryInput(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XX" />
    </label>
    {errorLine}
    <button className={primary} disabled={recoveryInput.replace(/[\s-]/g, "").length < 26} onClick={recover}>Odblokuj</button>
  </>);
}
