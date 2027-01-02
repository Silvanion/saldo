import React, { useState, useEffect } from "react";
import { AppState, Profile } from "../../types";
import { hashPin } from "../../utils";
import { clearState } from "../../services/localDb";
import { activeKeys } from "../../services/crypto";
import { isVaultMode } from "../../services/masterKey";
import { ConfirmModal } from "../ConfirmModal";
import { BiometricService, BiometricHardwareStatus } from "../../services/BiometricService";
import { getDeviceKeyStore } from "../../services/deviceKey";
import { forgetBrowserBackup } from "../../services/browserStorage";
import { forgetPhoneBackups } from "../../services/phoneBackup";
import { disablePaymentReminders } from "../../services/paymentReminders";
import { deletePreVaultBackups } from "../../services/preVaultBackup";
import { DEFAULT_LOCK_AFTER_LEAVE_MINUTES } from "../../services/appPresence";
import { useVaultLock } from "../auth/VaultLockContext";
import { VaultPinForm } from "./VaultPinForm";
import { VaultPasswordForm } from "./VaultPasswordForm";
import { SettingRow, SettingsCard, dangerButtonClass, fieldClass, labelClass, primaryButtonClass, secondaryButtonClass } from "./settingsUi";

interface SettingsSecuritySectionProps {
  state: AppState;
  saveState: (s: AppState) => Promise<void>;
  activeProfile?: Profile;
  unlockedProfileId?: string | null;
  onOpenPinModal: () => void;
  showToast: (msg: string, type?: "success" | "error" | "info") => void;
  onResetData: () => void;
}

export function SettingsSecuritySection({
  state,
  saveState,
  activeProfile,
  unlockedProfileId,
  onOpenPinModal,
  showToast,
  onResetData
}: SettingsSecuritySectionProps) {
  const vaultLock = useVaultLock();

  // Biometrics state (macOS Touch ID / Windows Hello / WebAuthn)
  const [biometricsStatus, setBiometricsStatus] = useState<BiometricHardwareStatus>({
    available: false,
    isEnrolledForProfile: false,
    platform: "web",
    label: "Biometria",
    hardwareDescription: "",
    storageBackend: ""
  });
  const [isEnrollingBiometrics, setIsEnrollingBiometrics] = useState(false);
  const [enrollPinInput, setEnrollPinInput] = useState("");
  const [enrollPinError, setEnrollPinError] = useState("");
  const [isEnrollingLoading, setIsEnrollingLoading] = useState(false);

  useEffect(() => {
    if (activeProfile?.id) {
      BiometricService.checkHardwareStatus(activeProfile.id).then((status) => {
        setBiometricsStatus(status);
      }).catch(() => {});
    }
  }, [activeProfile?.id]);

  const handleEnrollBiometrics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile) return;
    setEnrollPinError("");
    setIsEnrollingLoading(true);

    try {
      const salt = activeProfile.salt || activeProfile.id;
      const hashed = await hashPin(enrollPinInput, salt);
      if (hashed !== activeProfile.pinHash) {
        setEnrollPinError("Nieprawidłowy kod PIN. Podaj aktualny kod tego profilu.");
        setIsEnrollingLoading(false);
        return;
      }

      const res = await BiometricService.enrollBiometrics(activeProfile.id, enrollPinInput);
      if (res.success) {
        setBiometricsStatus(prev => ({ ...prev, isEnrolledForProfile: true }));
        setIsEnrollingBiometrics(false);
        setEnrollPinInput("");
        showToast(`Włączono ${biometricsStatus.label} dla profilu!`, "success");
      } else {
        setEnrollPinError(res.error || "Błąd zapisu danych biometrycznych.");
      }
    } catch (err: any) {
      setEnrollPinError(err?.message || "Błąd weryfikacji PIN.");
    } finally {
      setIsEnrollingLoading(false);
    }
  };

  const handleDisableBiometrics = async () => {
    if (!activeProfile) return;
    try {
      const res = await BiometricService.removeBiometrics(activeProfile.id);
      if (res.success) {
        setBiometricsStatus(prev => ({ ...prev, isEnrolledForProfile: false }));
        showToast(`Wyłączono logowanie ${biometricsStatus.label}.`, "info");
      } else {
        showToast("Nie udało się wyłączyć biometrii.", "error");
      }
    } catch {
      showToast("Nie udało się wyłączyć biometrii.", "error");
    }
  };

  // Device reset state
  const [showDeviceResetConfirm, setShowDeviceResetConfirm] = useState(false);

  const [deleteBackupsOnReset, setDeleteBackupsOnReset] = useState(false);
  const hasAutoBackups = Boolean(window.electronAPI?.deleteAllBackups);

  const handleLocalDeviceReset = async () => {
    try {
      // Najpierw to, co może się nie udać i ma zatrzymać reset; klucz na końcu, gdy nie ma już czego nim otwierać.
      if (deleteBackupsOnReset) {
        const res = await window.electronAPI!.deleteAllBackups!();
        if (!res.ok) throw new Error("Nie udało się usunąć automatycznych kopii. Dane nie zostały wyczyszczone.");
      }
      await clearState();
      forgetBrowserBackup();
      await Promise.all(state.profiles.map((p) => BiometricService.removeBiometrics(p.id)));
      if (vaultLock.systemPrompt) {
        await deletePreVaultBackups();
        await forgetPhoneBackups();
        await disablePaymentReminders();
      }
      await getDeviceKeyStore()?.remove();
      Object.keys(activeKeys).forEach((k) => delete activeKeys[k]);
      window.location.reload();
    } catch (e: any) {
      showToast(e.message || "Błąd podczas czyszczenia danych urządzenia", "error");
    }
  };

  const isVault = isVaultMode();
  const isProfileLocked = Boolean(activeProfile?.pinHash) && unlockedProfileId !== activeProfile?.id;

  return (
    <div className="space-y-5">
      {isVault && (
        <SettingsCard
          id="settings-device-vault-card"
          title="Dane zaszyfrowane na tym urządzeniu"
          description={
            vaultLock.changePassword
              ? "Wszystkie profile chroni Twoje hasło. Gdy je zapomnisz, dane otworzy klucz odzyskiwania."
              : vaultLock.systemPrompt
                ? "Klucz do wszystkich profili leży w sejfie telefonu. Saldo odblokowuje odcisk palca albo blokada ekranu, a gdy sejf straci klucz (np. po wyłączeniu blokady ekranu), klucz odzyskiwania. Na nowy telefon dane przeniesiesz eksportem kopii."
                : "Klucz do wszystkich profili leży w sejfie systemu. Jeden PIN do Saldo, jeśli go ustawisz, otwiera wszystkie. Gdy go zapomnisz albo zmienisz komputer, dane otworzy klucz odzyskiwania."
          }
          action={
            vaultLock.canLock && (
              <button type="button" id="btn-lock-vault" onClick={() => void vaultLock.lock()} className={secondaryButtonClass}>
                Zablokuj teraz
              </button>
            )
          }
        >
          {!vaultLock.canLock && !vaultLock.systemPrompt && (
            <p className="text-sm text-text-muted" id="vault-no-pin-note">
              Nie masz PIN-u do Saldo, więc aplikacja nie blokuje się po bezczynności ani po zablokowaniu ekranu.
              Danych na dysku chroni szyfrowanie, a otwartej aplikacji tylko blokada systemu.
            </p>
          )}
          <VaultPinForm showToast={showToast} />
          <VaultPasswordForm showToast={showToast} />
        </SettingsCard>
      )}

      {activeProfile && !isVault && (
        <SettingsCard
          id="settings-pin-card"
          title="Kod PIN profilu"
          description={
            activeProfile.pinHash
              ? "Profil jest zaszyfrowany. Każde otwarcie wymaga kodu."
              : "Bez PIN-u profil otworzy każdy, kto ma dostęp do tego urządzenia."
          }
          action={
            <button type="button" onClick={onOpenPinModal} className={activeProfile.pinHash ? secondaryButtonClass : primaryButtonClass} id="btn-set-profile-pin">
              {isProfileLocked ? "Odblokuj profil" : activeProfile.pinHash ? "Zmień kod PIN" : "Ustaw kod PIN"}
            </button>
          }
        >
          {activeProfile.pinHash &&
            (biometricsStatus.available ? (
              <>
                <SettingRow
                  title={`Odblokowanie przez ${biometricsStatus.label}`}
                  description={biometricsStatus.isEnrolledForProfile ? "Włączone dla tego profilu." : `Zamiast wpisywania PIN-u (${biometricsStatus.storageBackend}).`}
                >
                  {biometricsStatus.isEnrolledForProfile ? (
                    <button type="button" onClick={handleDisableBiometrics} className={dangerButtonClass} id="btn-disable-biometrics">
                      Wyłącz {biometricsStatus.label}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIsEnrollingBiometrics((prev) => !prev);
                        setEnrollPinError("");
                      }}
                      className={secondaryButtonClass}
                      id="btn-enable-biometrics"
                    >
                      {isEnrollingBiometrics ? "Anuluj" : `Włącz ${biometricsStatus.label}`}
                    </button>
                  )}
                </SettingRow>
                {isEnrollingBiometrics && !biometricsStatus.isEnrolledForProfile && (
                  <form onSubmit={handleEnrollBiometrics} className="max-w-md space-y-3">
                    <label className="block">
                      <span className={labelClass}>Obecny PIN profilu</span>
                      <input
                        type="password"
                        inputMode="numeric"
                        pattern="[0-9]{4,8}"
                        value={enrollPinInput}
                        onChange={(e) => setEnrollPinInput(e.target.value)}
                        required
                        className={fieldClass}
                        id="input-enroll-pin"
                      />
                    </label>
                    {enrollPinError && <p role="alert" className="text-sm font-medium text-danger">{enrollPinError}</p>}
                    <button type="submit" disabled={isEnrollingLoading || !enrollPinInput} className={primaryButtonClass} id="btn-submit-enroll-pin">
                      {isEnrollingLoading ? "Zapisywanie…" : "Potwierdź i włącz"}
                    </button>
                  </form>
                )}
              </>
            ) : (
              <p className="text-sm text-text-muted">
                {biometricsStatus.label}: {biometricsStatus.unsupportedReason || "niedostępna na tym urządzeniu."}
              </p>
            ))}
        </SettingsCard>
      )}

      <SettingsCard
        id="settings-sync-security-card"
        title="Automatyczna blokada"
        description={
          vaultLock.systemPrompt
            ? "Po tym czasie bez dotykania ekranu Saldo zasłoni dane i poprosi o odcisk palca albo blokadę ekranu."
            : "Po tym czasie bez ruchu Saldo zasłoni dane i poprosi o PIN lub hasło, jeśli są ustawione."
        }
        action={
          <select
            value={state.autoLockMinutes !== undefined ? state.autoLockMinutes : 5}
            onChange={(e) => void saveState({ ...state, autoLockMinutes: Number(e.target.value) })}
            className={`${fieldClass} sm:w-44`}
            aria-label="Automatyczna blokada po bezczynności"
            id="select-auto-lock-timeout"
          >
            <option value={1}>1 minuta</option>
            <option value={5}>5 minut</option>
            <option value={15}>15 minut</option>
            <option value={30}>30 minut</option>
            <option value={0}>Nigdy</option>
          </select>
        }
      >
        {vaultLock.systemPrompt && (
          <SettingRow
            title="Po zminimalizowaniu"
            description="Gdy przejdziesz do innej aplikacji albo zgasisz ekran. Blokada zamyka niedokończone wpisy. Wybór pliku i wysyłanie kopii jej nie wywołują, chyba że trwają ponad 5 minut."
          >
            <select
              value={state.lockAfterLeaveMinutes ?? DEFAULT_LOCK_AFTER_LEAVE_MINUTES}
              onChange={(e) => void saveState({ ...state, lockAfterLeaveMinutes: Number(e.target.value) })}
              className={`${fieldClass} sm:w-44`}
              aria-label="Blokada po zminimalizowaniu"
              id="select-lock-after-leave"
            >
              <option value={0}>Od razu</option>
              <option value={1}>Po 1 minucie</option>
              <option value={5}>Po 5 minutach</option>
            </select>
          </SettingRow>
        )}
      </SettingsCard>

      <SettingsCard
        id="settings-privacy-card"
        title="Usuwanie danych"
        description="Saldo nie ma kopii w chmurze. Bez zapisanej kopii usuniętych danych nie da się odzyskać."
      >
        <div className="divide-y divide-border/60">
          <SettingRow title="Usuń profile i wpisy" description="Saldo zaczyna od nowa. Szyfrowanie i hasło zostają.">
            <button type="button" onClick={onResetData} className={dangerButtonClass} id="btn-reset-db-data">
              Usuń profile i wpisy
            </button>
          </SettingRow>
          <div className="py-3">
            <SettingRow title="Wyczyść Saldo z tego urządzenia" description="Usuwa całą bazę i klucze, także z sejfu systemu. Na przykład przed oddaniem komputera albo telefonu.">
              <button type="button" onClick={() => setShowDeviceResetConfirm(true)} className={dangerButtonClass} id="btn-device-reset">
                Wyczyść urządzenie
              </button>
            </SettingRow>
            {hasAutoBackups && (
              <label className="flex cursor-pointer items-start gap-3 text-sm text-text-muted">
                <input
                  type="checkbox"
                  id="toggle-reset-delete-backups"
                  checked={deleteBackupsOnReset}
                  onChange={(e) => setDeleteBackupsOnReset(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-brand"
                />
                <span>
                  Przy czyszczeniu urządzenia usuń też automatyczne kopie. Bez zaznaczenia zostaną w folderze kopii;
                  zaszyfrowane otworzy tylko klucz odzyskiwania. Kopii w folderze wybranym na drugą kopię, Saldo nie usuwa.
                </span>
              </label>
            )}
          </div>
        </div>
      </SettingsCard>

      <ConfirmModal
        isOpen={showDeviceResetConfirm}
        onClose={() => setShowDeviceResetConfirm(false)}
        payload={
          showDeviceResetConfirm
            ? {
                title: "Wyczyścić Saldo z tego urządzenia?",
                message: `Znikną wszystkie dane Saldo z tego urządzenia i klucze${deleteBackupsOnReset ? ", razem z automatycznymi kopiami" : ""}. Bez wcześniej zapisanej kopii nie da się ich odzyskać.`,
                confirmLabel: "Wyczyść urządzenie",
                cancelLabel: "Anuluj",
                tone: "danger",
                onConfirm: () => {
                  setShowDeviceResetConfirm(false);
                  void handleLocalDeviceReset();
                }
              }
            : null
        }
      />

    </div>
  );
}
