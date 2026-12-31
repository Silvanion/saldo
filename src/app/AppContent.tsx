import React, { useEffect, useState } from "react";
import { useApp } from "./providers/AppContext";
import { AppShell } from "./AppShell";
import { AppViewRouter } from "./AppViewRouter";
import { ModalManager } from "./ModalManager";
import { UnlockModal } from "../components/Modals";
import { checkAndNotifyPayments, getLocalDateIso } from "../utils";
import { OnboardingWizard } from "./OnboardingWizard";
import { ProfileSelectionScreen } from "../components/auth/ProfileSelectionScreen";
import { SecurityInfoModal } from "../components/SecurityInfoModal";
import { NewerVersionNotice } from "../components/NewerVersionNotice";
import { PWABadge } from "../components/PWABadge";
import { ToastContainer } from "../components/ToastContainer";
import { useIdleLock } from "../hooks/useIdleLock";
import { useLockOnLeave } from "../hooks/useLockOnLeave";
import { DEFAULT_LOCK_AFTER_LEAVE_MINUTES } from "../services/appPresence";
import { useAutoBackup } from "../hooks/useAutoBackup";
import { usePaymentReminders } from "../hooks/usePaymentReminders";
import { useVaultLock } from "../components/auth/VaultLockContext";
import { openBackupWithRecoveryKey, prepareBackupRestore, UNRECOVERABLE_BACKUP_MESSAGE, type BackupState } from "../services/vaultBackup";
import { validateAndMigrateState } from "../utils/stateMigration";
import { exchangeDevice, restoreBackup } from "../services/exchange/restore";
import { PhonePairing } from "../components/exchange/PhonePairing";
import { clearPair } from "../services/exchange/storage";
import { decryptExport, isEncryptedExport, type EncryptedExport } from "../services/exportCrypto";
import { ExportPasswordModal } from "../components/settings/ExportPasswordModal";
import { useExchangeRates, useRatesKey } from "../hooks/useExchangeRates";
import { profileNeedsExchangeRates } from "../services/currencyService";

export function AppContent() {
  // Zaszyfrowana kopia (SEC-02 etap C) wybrana na ekranie powitalnym: czeka na hasło.
  const [pendingEncryptedImport, setPendingEncryptedImport] = useState<EncryptedExport | null>(null);
  // Kopia automatyczna ze skarbca innego komputera: czeka na klucz odzyskiwania.
  const [pendingVaultImport, setPendingVaultImport] = useState<BackupState | null>(null);
  const { canLock } = useVaultLock();
  const {
    state, isDemoMode, setIsDemoMode,
    activeProfile,
    isProfileLocked,
    isNewerFormatProfile,
    modalState,
    handleUnlockProfile,
    handleAddProfile,
    handleSelectAndUnlockProfile,
    openModal,
    saveState,
    failedAttempts,
    lockoutUntil,
    lockSession,
    isSecurityInfoOpen,
    showToast,
    handleApplyDueRecurringRules,
    handleRecordNetWorth,
  } = useApp();

  // Transakcje cykliczne: przy wejściu do profilu, po zmianie reguł i po powrocie do aplikacji
  // (np. następnego dnia przy oknie otwartym przez noc).
  const [recurringCheckDay, setRecurringCheckDay] = useState(() => getLocalDateIso());
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") setRecurringCheckDay(getLocalDateIso());
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  useEffect(() => {
    if (isDemoMode || !activeProfile || isProfileLocked) return;
    handleApplyDueRecurringRules(recurringCheckDay);
  }, [isDemoMode, activeProfile?.id, activeProfile?.recurringRules, isProfileLocked, recurringCheckDay]);

  // Historia majątku: jeden zapis na miesiąc, zakładany przy pierwszym wejściu w danym miesiącu.
  useEffect(() => {
    if (isDemoMode || !activeProfile || isProfileLocked) return;
    handleRecordNetWorth(recurringCheckDay);
  }, [isDemoMode, activeProfile?.id, isProfileLocked, recurringCheckDay]);

  // Check and display browser notifications for upcoming payments
  useEffect(() => {
    if (!isDemoMode && activeProfile?.payments) {
      checkAndNotifyPayments(activeProfile);
    }
  }, [isDemoMode, activeProfile?.payments]);

  usePaymentReminders(state.profiles, !isDemoMode);

  // Blokada po bezczynności: skarbiec z PIN-em albo profil z PIN-em (v1)
  const autoLockMs = state.autoLockMinutes !== undefined
    ? state.autoLockMinutes * 60_000
    : 5 * 60_000; // default 5 min

  useIdleLock({
    isEnabled: (canLock || (Boolean(activeProfile?.pinHash) && !isProfileLocked)) && autoLockMs > 0,
    timeoutMs: autoLockMs,
    onLock: () => {
      void lockSession();
    },
  });

  // Telefon: osobny, krótszy limit po zejściu z ekranu; działa także przy „Nigdy” dla bezczynności.
  useLockOnLeave({
    isEnabled: canLock,
    limitMs: (state.lockAfterLeaveMinutes ?? DEFAULT_LOCK_AFTER_LEAVE_MINUTES) * 60_000,
    onLock: () => {
      void lockSession();
    },
  });

  // Automatyczna kopia lokalna — hook musi być przed wczesnymi return poniżej.
  useAutoBackup(isDemoMode ? undefined : state.updatedAt, state.profiles.length);

  // Kursy NBP tylko dla profili z walutami obcymi. Przeliczenia są memoizowane w widokach, więc po
  // nadejściu nowej tabeli widoki montują się od nowa (klucz), żeby nie pokazywać starych kwot.
  const ratesKey = useRatesKey(useExchangeRates(profileNeedsExchangeRates(activeProfile)));

  if (!isDemoMode && state.profiles.length === 0) {
    const restoreState = async (parsed: unknown) => {
      const device = exchangeDevice();
      if (device === "phone") await clearPair();
      await saveState(restoreBackup(validateAndMigrateState(parsed), state, device, Date.now()));
      showToast("Baza danych została pomyślnie wczytana!", "success");
    };
    return (
      <>
      {pendingEncryptedImport && (
        <ExportPasswordModal
          mode="import"
          onClose={() => setPendingEncryptedImport(null)}
          onSubmit={async (password) => { await restoreState(await decryptExport(pendingEncryptedImport, password)); }}
        />
      )}
      {pendingVaultImport && (
        <ExportPasswordModal
          mode="recovery"
          onClose={() => setPendingVaultImport(null)}
          onSubmit={async (key) => { await restoreState(await openBackupWithRecoveryKey(pendingVaultImport, key)); }}
        />
      )}
      <OnboardingWizard
        onEnterDemo={() => setIsDemoMode(true)}
        pairing={exchangeDevice() === "phone" ? <PhonePairing /> : undefined}
        onComplete={async (data) => {
          await handleAddProfile(data);
          openModal("tour");
        }}
        onImportBackup={async (file: File) => {
          try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            if (isEncryptedExport(parsed)) {
              setPendingEncryptedImport(parsed); // hasło w oknie, odszyfrowanie i zapis w onSubmit
            } else if (parsed && Array.isArray(parsed.profiles)) {
              const prepared = await prepareBackupRestore(parsed);
              if (prepared.kind === "ready") await restoreState(prepared.state);
              else if (prepared.kind === "needsRecoveryKey") setPendingVaultImport(parsed);
              else showToast(UNRECOVERABLE_BACKUP_MESSAGE, "error");
            } else {
              showToast("Plik JSON nie zawiera prawidłowej bazy danych Saldo.", "error");
            }
          } catch {
            showToast("Błąd podczas odczytu pliku kopii zapasowej.", "error");
          }
        }}
      />
      </>
    );
  }

  if (!isDemoMode && !activeProfile) {
    return (
      <>
        <ProfileSelectionScreen
          profiles={state.profiles}
          onUnlockSuccess={(profile, pin) => { handleSelectAndUnlockProfile(profile, pin); }}
          onStartOnboarding={() => openModal("profile")}
          onEnterDemo={() => setIsDemoMode(true)}
        />
        <ModalManager />
        <ToastContainer />
      </>
    );
  }

  return (
    <>

      <AppShell
        onQuickAdd={() => openModal("transaction")}
      >
        {!isProfileLocked ? (
          <React.Fragment key={ratesKey}>
            <AppViewRouter
              onOpenTxModal={(tx: any) => openModal("transaction", tx?.nativeEvent ? undefined : tx)}
              onOpenBudgetModal={() => openModal("budget")}
              onOpenPaymentModal={(p: any) => openModal("payment", p?.nativeEvent ? undefined : p)}
              onTriggerCalendarReminder={(p: any) => openModal("calendarReminder", p?.nativeEvent ? undefined : p)}
              onOpenGoalModal={() => openModal("goal")}
              onOpenGoalDepositModal={(goal, direction) => openModal("goalDeposit", { goal, direction })}
              onOpenProfileModal={() => openModal("profile")}
              onOpenPinModal={() => openModal("pin")}
              openModal={openModal}
            />
          </React.Fragment>
        ) : isNewerFormatProfile && activeProfile ? (
          <NewerVersionNotice profileName={activeProfile.name} onSelectOtherProfile={() => openModal("profile")} />
        ) : (
          <div className="flex items-center justify-center h-full">
            <p className="text-sm font-bold text-text-muted">Profil jest zablokowany kodem PIN...</p>
          </div>
        )}

        <ModalManager />

        {isProfileLocked && !isNewerFormatProfile && activeProfile && modalState.type !== "pin" && (
          <UnlockModal
            isOpen={true}
            profileName={activeProfile.name}
            profileId={activeProfile.id}
            onUnlock={async (pin) => {
              return await handleUnlockProfile(pin);
            }}
            onSelectOtherProfile={() => {
              openModal("profile");
            }}
            failedAttempts={failedAttempts}
            lockoutUntil={lockoutUntil}
          />
        )}
        {isSecurityInfoOpen && <SecurityInfoModal />}
        <ToastContainer />
      </AppShell>
    </>
  );
}

