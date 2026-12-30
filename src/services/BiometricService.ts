import { Capacitor } from "@capacitor/core";

export type SupportedPlatform = "macos" | "windows" | "linux" | "android" | "web";

export interface BiometricPlatformInfo {
  platform: SupportedPlatform;
  label: string;
  hardwareDescription: string;
  storageBackend: string;
  isSupported: boolean;
  unsupportedReason?: string;
}

export interface BiometricHardwareStatus {
  available: boolean;
  isEnrolledForProfile: boolean;
  platform: SupportedPlatform;
  label: string;
  hardwareDescription: string;
  storageBackend: string;
  unsupportedReason?: string;
}

/**
 * BiometricService - Detekcja i obsługa biometrii dla starszego trybu PIN (bez skarbca).
 * Na desktopie (macOS Touch ID) deleguje do IPC Electrona; na Androidzie biometrię
 * obsługuje własny sejf urządzenia (DeviceVaultPlugin), a na webie nie jest wspierana.
 */
export class BiometricService {
  /**
   * Wykrywa platformę uruchomieniową w runtime
   */
  static getPlatform(): SupportedPlatform {
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
      return "android";
    }

    if (typeof window !== "undefined" && window.electronAPI?.platform) {
      const p = window.electronAPI.platform.toLowerCase();
      if (p === "darwin") return "macos";
      if (p === "win32") return "windows";
      if (p === "linux") return "linux";
    }

    if (typeof navigator !== "undefined") {
      const ua = navigator.userAgent.toLowerCase();
      if (ua.includes("mac")) return "macos";
      if (ua.includes("win")) return "windows";
      if (ua.includes("linux")) return "linux";
    }

    return "web";
  }

  /**
   * Zwraca szczegółowe metadane platformy i modułu kryptograficznego
   */
  static getPlatformInfo(): BiometricPlatformInfo {
    const platform = this.getPlatform();

    switch (platform) {
      case "macos":
        return {
          platform: "macos",
          label: "Touch ID / Apple Biometrics",
          hardwareDescription: "Apple Secure Enclave & Biometrics",
          storageBackend: "macOS Keychain (safeStorage)",
          isSupported: true
        };
      case "android":
        return {
          platform: "android",
          label: "Biometria Android (BiometricPrompt)",
          hardwareDescription: "Czytnik linii papilarnych / Face Unlock",
          storageBackend: "Android Keystore (DeviceVault)",
          isSupported: false,
          unsupportedReason: "Na Androidzie odblokowanie odciskiem palca obsługuje sejf urządzenia (tryb skarbca)."
        };
      case "windows":
        return {
          platform: "windows",
          label: "Windows Hello",
          hardwareDescription: "Windows Hello & TPM Credential Guard",
          storageBackend: "Windows DPAPI (safeStorage)",
          isSupported: false,
          unsupportedReason: "Odblokowanie Windows Hello nie jest jeszcze obsługiwane (Electron nie udostępnia monitu Windows Hello). Używaj PIN-u lub hasła."
        };
      case "linux":
        return {
          platform: "linux",
          label: "Biometria systemowa",
          hardwareDescription: "Brak sprzętowego modułu Secure Enclave/TPM",
          storageBackend: "Niedostępne",
          isSupported: false,
          unsupportedReason: "Platforma Linux nie udostępnia zunifikowanego modułu biometrii sprzętowej. Używaj kodu PIN."
        };
      case "web":
      default:
        return {
          platform: "web",
          label: "Biometria w przeglądarce",
          hardwareDescription: "Brak natywnego mostka biometrii",
          storageBackend: "Niedostępne",
          isSupported: false,
          unsupportedReason: "Przeglądarka nie obsługuje natywnego odblokowania PIN-u biometrią. Używaj hasła głównego lub kodu PIN."
        };
    }
  }

  /**
   * Sprawdza dostępność sprzętową biometrii na danym urządzeniu dla wskazanego profilu
   */
  static async checkHardwareStatus(profileId?: string): Promise<BiometricHardwareStatus> {
    const info = this.getPlatformInfo();

    // 1. Środowisko natywne Electron (macOS / Windows)
    if (typeof window !== "undefined" && window.electronAPI?.checkBiometricsStatus) {
      try {
        const res = await window.electronAPI.checkBiometricsStatus(profileId);
        return {
          available: Boolean(res?.available),
          isEnrolledForProfile: Boolean(res?.isEnrolledForProfile),
          platform: info.platform,
          label: info.label,
          hardwareDescription: info.hardwareDescription,
          storageBackend: info.storageBackend,
          unsupportedReason: res?.available ? undefined : info.unsupportedReason || "Urządzenie nie posiada aktywnego czytnika biometrycznego lub moduł TPM/Touch ID jest wyłączony."
        };
      } catch (err: any) {
        return {
          available: false,
          isEnrolledForProfile: false,
          platform: info.platform,
          label: info.label,
          hardwareDescription: info.hardwareDescription,
          storageBackend: info.storageBackend,
          unsupportedReason: err?.message || "Błąd komunikacji z podsystemem biometrii."
        };
      }
    }

    // 2. Fallback dla środowisk bez mostka Electron (Android w trybie skarbca / web / Linux)
    return {
      available: false,
      isEnrolledForProfile: false,
      platform: info.platform,
      label: info.label,
      hardwareDescription: info.hardwareDescription,
      storageBackend: info.storageBackend,
      unsupportedReason: info.unsupportedReason || "Brak wsparcia dla biometrii na tym urządzeniu."
    };
  }

  /**
   * Rejestruje klucz biometryczny dla danego profilu (zapisuje zaszyfrowany sekret w Keychain/DPAPI)
   */
  static async enrollBiometrics(profileId: string, secretPin: string): Promise<{ success: boolean; error?: string }> {
    if (typeof window !== "undefined" && window.electronAPI?.saveBiometricsPin) {
      return await window.electronAPI.saveBiometricsPin(profileId, secretPin);
    }
    return { success: false, error: "Zapis biometrii nie jest wspierany na tej platformie." };
  }

  /**
   * Wywołuje natywny monit biometryczny celem odblokowania profilu
   */
  static async promptUnlock(profileId: string, promptReason?: string): Promise<{ success: boolean; pin?: string; error?: string }> {
    const info = this.getPlatformInfo();
    const defaultReason = info.platform === "macos"
      ? "Użyj Touch ID, aby odblokować profil Saldo"
      : info.platform === "android"
      ? "Potwierdź tożsamość, aby odblokować profil Saldo"
      : "Zezwól Windows Hello na odblokowanie profilu Saldo";

    if (typeof window !== "undefined" && window.electronAPI?.promptBiometricsUnlock) {
      return await window.electronAPI.promptBiometricsUnlock(profileId, promptReason || defaultReason);
    }
    return { success: false, error: "Monit biometryczny niedostępny w bieżącym środowisku." };
  }

  /**
   * Usuwa powiązanie biometrii z profilem
   */
  static async removeBiometrics(profileId: string): Promise<{ success: boolean; error?: string }> {
    if (typeof window !== "undefined" && window.electronAPI?.removeBiometricsPin) {
      return await window.electronAPI.removeBiometricsPin(profileId);
    }
    return { success: false, error: "Operacja usuwania niedostępna." };
  }
}
