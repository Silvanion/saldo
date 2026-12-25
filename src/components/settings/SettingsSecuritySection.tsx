import React, { useState, useEffect } from "react";
import {
  ShieldCheck,
  Shield,
  Lock,
  UserX,
  Trash2,
  Fingerprint
} from "lucide-react";
import { AppState, Profile } from "../../types";
import { hashPin } from "../../utils";
import { clearState } from "../../services/localDb";
import { activeKeys } from "../../services/crypto";
import { isVaultMode } from "../../services/masterKey";
import { ConfirmModal } from "../ConfirmModal";
import { BiometricService, BiometricHardwareStatus } from "../../services/BiometricService";
import { getDeviceKeyStore } from "../../services/deviceKey";
import { deletePreVaultBackups } from "../../services/preVaultBackup";
import { useVaultLock } from "../auth/VaultLockContext";
import { VaultPinForm } from "./VaultPinForm";
import { VaultPasswordForm } from "./VaultPasswordForm";

interface SettingsSecuritySectionProps {
  state: AppState;
  saveState: (s: AppState) => Promise<void>;
  activeProfile?: Profile;
  unlockedProfileId?: string | null;
  onOpenPinModal: () => void;
  showToast: (msg: string, type?: "success" | "error" | "info") => void;
  showPinCard?: boolean;
  showAccountSecurity?: boolean;
}

export function SettingsSecuritySection({
  state,
  saveState,
  activeProfile,
  unlockedProfileId,
  onOpenPinModal,
  showToast,
  showPinCard = true,
  showAccountSecurity = true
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
      await Promise.all(state.profiles.map((p) => BiometricService.removeBiometrics(p.id)));
      if (vaultLock.systemPrompt) await deletePreVaultBackups();
      await getDeviceKeyStore()?.remove();
      Object.keys(activeKeys).forEach((k) => delete activeKeys[k]);
      window.location.reload();
    } catch (e: any) {
      showToast(e.message || "Błąd podczas czyszczenia danych urządzenia", "error");
    }
  };

  return (
    <div className="space-y-6">
      {/* SECTION: PIN SECURITY */}
      {showPinCard && activeProfile && isVaultMode() && (
        <div className="bg-surface rounded-xl border border-border/70 shadow-xs p-5 sm:p-6" id="settings-device-vault-card">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-subtle text-brand border border-brand/20 flex items-center justify-center shrink-0 shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-text-main">{vaultLock.systemPrompt ? "Dane zaszyfrowane na tym telefonie" : "Dane zaszyfrowane na tym komputerze"}</h3>
              <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                {vaultLock.changePassword
                  ? "Wszystkie profile są zaszyfrowane kluczem, który chroni Twoje hasło. Gdy je zapomnisz, dane otworzy klucz odzyskiwania."
                  : vaultLock.systemPrompt
                    ? "Wszystkie profile są zaszyfrowane kluczem trzymanym w sejfie telefonu. Aplikację odblokowuje odcisk palca albo blokada ekranu, a gdy sejf straci klucz (np. po wyłączeniu blokady ekranu), klucz odzyskiwania. Na nowy telefon dane przeniesiesz eksportem kopii."
                    : "Wszystkie profile są zaszyfrowane kluczem trzymanym w sejfie systemu. Aplikację odblokowuje PIN skarbca (jeśli go ustawiłeś), a na nowym komputerze klucz odzyskiwania."}{" "}
                Osobny PIN profilu nie jest tu potrzebny.
              </p>
            </div>
          </div>
        </div>
      )}

      {showPinCard && activeProfile && !isVaultMode() && (
        <div className="bg-surface rounded-xl border border-border/70 shadow-xs p-5 sm:p-6" id="settings-pin-card">
          <div className="flex items-center gap-3 mb-4 pb-4 border-b border-border/40">
            <div className="w-10 h-10 rounded-xl bg-brand-subtle text-brand border border-brand/20 flex items-center justify-center shrink-0 shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-text-main">Zabezpieczenie aktywnego profilu (PIN)</h3>
              <p className="text-xs text-text-muted mt-0.5 leading-relaxed">
                Dodaj kod PIN, aby zabezpieczyć swoje transakcje i budżet przed nieautoryzowanym wglądem.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-surface-2/60 border border-border/70">
            <div>
              <span className="text-xs font-bold text-text-main flex items-center gap-1.5">
                {activeProfile.pinHash ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-brand" />
                    <span>Twój profil jest obecnie chroniony kodem PIN</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4 text-text-muted" />
                    <span>Profil nie posiada zabezpieczenia PIN</span>
                  </>
                )}
              </span>
              <p className="text-xs text-text-muted mt-0.5">
                Każdorazowe otwarcie profilu będzie wymagać wpisania poprawnego kodu.
              </p>
            </div>
            <button
              onClick={onOpenPinModal}
              className="bg-surface border border-border/70 text-brand hover:bg-brand-subtle hover:border-brand/20 font-bold py-2 px-4 rounded-xl text-xs active:scale-[0.98] transition-all shadow-xs shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
              id="btn-set-profile-pin"
            >
              {activeProfile.pinHash ? "Zmień kod PIN" : "Ustaw kod PIN"}
            </button>
          </div>

          {/* Biometrics (macOS Touch ID / Windows Hello) Card */}
          {activeProfile.pinHash && (
            <div className="mt-4 pt-4 border-t border-border/60">
              {biometricsStatus.available ? (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <span className="text-xs font-bold text-text-main flex items-center gap-1.5">
                        <Fingerprint className="w-4 h-4 text-brand" />
                        <span>Logowanie biometryczne ({biometricsStatus.label})</span>
                      </span>
                      <p className="text-xs text-text-muted mt-0.5">
                        {biometricsStatus.isEnrolledForProfile
                          ? `${biometricsStatus.label} jest aktywne. Możesz odblokowywać ten profil biometrią.`
                          : `Możesz odblokowywać ten profil za pomocą ${biometricsStatus.label} (${biometricsStatus.storageBackend}).`}
                      </p>
                    </div>
                    <div>
                      {biometricsStatus.isEnrolledForProfile ? (
                        <button
                          type="button"
                          onClick={handleDisableBiometrics}
                          className="bg-surface border border-danger/30 text-danger hover:bg-danger-subtle font-bold py-2 px-3.5 rounded-xl text-xs active:scale-[0.98] transition-all shadow-xs shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
                          id="btn-disable-biometrics"
                        >
                          Wyłącz {biometricsStatus.label}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setIsEnrollingBiometrics((prev) => !prev);
                            setEnrollPinError("");
                          }}
                          className="bg-surface border border-border/70 text-brand hover:bg-brand-subtle font-bold py-2 px-3.5 rounded-xl text-xs active:scale-[0.98] transition-all shadow-xs shrink-0 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
                          id="btn-enable-biometrics"
                        >
                          {isEnrollingBiometrics ? "Anuluj" : `Włącz ${biometricsStatus.label}`}
                        </button>
                      )}
                    </div>
                  </div>

                  {isEnrollingBiometrics && !biometricsStatus.isEnrolledForProfile && (
                    <form onSubmit={handleEnrollBiometrics} className="mt-4 p-4 rounded-xl bg-surface-2 border border-border/70 space-y-3">
                      <p className="text-xs text-text-muted">
                        Wpisz swój obecny kod PIN, aby bezpiecznie powiązać profil z {biometricsStatus.label} ({biometricsStatus.storageBackend}):
                      </p>
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <input
                          type="password"
                          inputMode="numeric"
                          pattern="[0-9]{4,8}"
                          placeholder="Aktualny PIN"
                          value={enrollPinInput}
                          onChange={(e) => setEnrollPinInput(e.target.value)}
                          required
                          className="w-full sm:w-48 px-3 py-2 text-sm rounded-xl border border-border bg-surface text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring"
                          id="input-enroll-pin"
                        />
                        <button
                          type="submit"
                          disabled={isEnrollingLoading || !enrollPinInput}
                          className="px-4 py-2 bg-brand text-text-inverse font-bold text-xs rounded-xl hover:bg-brand-hover active:scale-[0.98] transition-all shadow-xs cursor-pointer disabled:opacity-50"
                          id="btn-submit-enroll-pin"
                        >
                          {isEnrollingLoading ? "Zapisywanie..." : "Potwierdź i włącz"}
                        </button>
                      </div>
                      {enrollPinError && (
                        <p className="text-xs text-danger font-semibold">{enrollPinError}</p>
                      )}
                    </form>
                  )}
                </>
              ) : (
                <div className="flex items-center gap-2 text-xs text-text-muted">
                  <Fingerprint className="w-4 h-4 text-text-faint shrink-0" />
                  <span>
                    Biometria sprzętowa ({biometricsStatus.label}):{" "}
                    <span className="font-medium text-text-faint">
                      {biometricsStatus.unsupportedReason || "Niedostępna na tym urządzeniu."}
                    </span>
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SECTION: SESSION LOCK */}
      {showAccountSecurity && (
        <>
          <div className="bg-surface rounded-2xl border border-border/70 shadow-xs p-5 sm:p-6" id="settings-sync-security-card">
        <div className="flex items-start sm:items-center justify-between gap-4 pb-4 mb-5 border-b border-border/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-brand-subtle text-brand border border-brand/20 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-text-main tracking-tight truncate">
                Blokada sesji
              </h3>
              <p className="text-xs text-text-muted mt-0.5">
                Stan kodu PIN i automatyczna blokada po bezczynności
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {/* Security & PIN */}
          <div className="space-y-4">

            <div className="bg-surface rounded-xl p-4 border border-border/30">
              <div className="flex items-start gap-3">
                <Lock className="w-5 h-5 text-text-muted shrink-0" />
                <div className="w-full">
                  <h4 className="text-sm font-bold text-text-main">{vaultLock.changePassword ? "Hasło do danych" : vaultLock.systemPrompt ? "Odcisk palca lub blokada ekranu" : isVaultMode() ? "PIN skarbca" : "Zabezpieczenie profilu (PIN)"}</h4>
                  <div className="mt-1 flex justify-between items-center">
                    {vaultLock.canLock ? (
                      <>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-brand-subtle text-brand">
                          Aktywny
                        </span>
                        <button
                          type="button"
                          id="btn-lock-vault"
                          onClick={() => void vaultLock.lock()}
                          className="text-xs font-bold text-brand hover:underline active:scale-95 transition-transform rounded cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
                        >
                          Zablokuj teraz
                        </button>
                      </>
                    ) : activeProfile?.pinHash ? (
                      <>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-brand-subtle text-brand">
                          Aktywne
                        </span>
                        {unlockedProfileId !== activeProfile.id ? (
                          <span className="text-xs font-bold text-warning flex items-center gap-1">
                            <Lock className="w-3 h-3" /> Zablokowany
                          </span>
                        ) : (
                          <span className="text-xs font-bold text-brand flex items-center gap-1">
                            Odblokowany
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-surface-2 text-text-muted">
                        Nieaktywne
                      </span>
                    )}

                    {activeProfile?.pinHash && unlockedProfileId !== activeProfile.id && (
                      <button
                        onClick={onOpenPinModal}
                        className="text-xs font-bold text-brand hover:underline active:scale-95 transition-transform rounded focus-visible:ring-2 focus-visible:ring-focus-ring"
                      >
                        Odblokuj profil
                      </button>
                    )}
                  </div>

                  {isVaultMode() && !vaultLock.canLock && !vaultLock.systemPrompt && (
                    <p className="mt-2 text-xs text-text-muted" id="vault-no-pin-note">
                      Skarbiec nie ma PIN-u, więc Saldo nie blokuje się po bezczynności ani po zablokowaniu ekranu.
                      Danych na dysku chroni szyfrowanie, a otwartej aplikacji tylko blokada systemu.
                      PIN możesz ustawić poniżej.
                    </p>
                  )}

                  <VaultPinForm showToast={showToast} />
                  <VaultPasswordForm showToast={showToast} />

                  <div className="mt-3 pt-3 border-t border-border/30">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-medium text-text-muted block">Auto-lock po bezczynności</span>
                        <span className="text-[10px] text-text-faint">Automatyczna blokada sesji</span>
                      </div>
                      <select
                        value={state.autoLockMinutes !== undefined ? state.autoLockMinutes : 5}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          void saveState({ ...state, autoLockMinutes: val });
                        }}
                        className="text-xs font-bold bg-surface border border-border rounded-lg px-2 py-1.5 text-text-main cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring"
                        id="select-auto-lock-timeout"
                      >
                        <option value={1}>1 min</option>
                        <option value={5}>5 min (Domyślnie)</option>
                        <option value={15}>15 min</option>
                        <option value={30}>30 min</option>
                        <option value={0}>Nigdy</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>

      {/* SECTION: PRIVACY & DEVICE MANAGEMENT */}
      <div className="bg-surface rounded-2xl border border-border/70 shadow-xs p-5 sm:p-6" id="settings-privacy-card">
        <div className="flex items-start sm:items-center justify-between gap-4 pb-4 mb-5 border-b border-border/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-danger-subtle text-danger border border-danger/20 flex items-center justify-center shrink-0">
              <UserX className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-text-main tracking-tight truncate">
                Prywatność i zarządzanie urządzeniem
              </h3>
              <p className="text-xs text-text-muted mt-0.5">
                Czyszczenie danych zapisanych na tym urządzeniu
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-danger-subtle/50 border border-danger/20 rounded-xl p-4 shadow-xs">
            <h4 className="text-sm font-bold text-danger mb-1">Zresetuj Saldo na tym urządzeniu</h4>
            <p className="text-xs text-danger/80 mb-3">
              Ta akcja wyczyści całą lokalną bazę danych na tym urządzeniu i usunie klucze, także z sejfu systemu.
              Saldo nie ma kopii w chmurze: bez wcześniejszego eksportu dane przepadną bezpowrotnie.
            </p>
            {hasAutoBackups && (
              <label className="flex items-start gap-2 text-xs text-danger/80 mb-3 cursor-pointer">
                <input
                  type="checkbox"
                  id="toggle-reset-delete-backups"
                  checked={deleteBackupsOnReset}
                  onChange={(e) => setDeleteBackupsOnReset(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Usuń też automatyczne kopie z tego komputera. Bez zaznaczenia zostaną w folderze kopii;
                  zaszyfrowane otworzy tylko klucz odzyskiwania.
                </span>
              </label>
            )}
            <button
              onClick={() => setShowDeviceResetConfirm(true)}
              className="bg-danger-subtle text-danger border border-danger/30 hover:bg-danger/10 active:scale-[0.98] transition-all py-2.5 px-4 rounded-xl text-xs font-bold shadow-xs cursor-pointer flex items-center gap-2 focus-visible:ring-2 focus-visible:ring-focus-ring w-full sm:w-auto justify-center"
            >
              <Trash2 className="w-4 h-4" />
              <span>Zresetuj urządzenie / Wyczyść dane lokalne</span>
            </button>
          </div>

        </div>
      </div>
      </>
      )}

      <ConfirmModal
        isOpen={showDeviceResetConfirm}
        onClose={() => setShowDeviceResetConfirm(false)}
        payload={
          showDeviceResetConfirm
            ? {
                title: "Zresetować Saldo na tym urządzeniu?",
                message: `UWAGA: Ta akcja usunie CAŁĄ lokalną bazę danych z tego urządzenia i klucze${deleteBackupsOnReset ? ", razem z automatycznymi kopiami" : ""}. Dane, których nie wyeksportowałeś, zostaną bezpowrotnie utracone.`,
                confirmLabel: "Zresetuj to urządzenie",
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
