import { Profile } from "../types";
import { generateRandomSalt } from "./crypto";
import { hashPin as realHashPin } from "../utils/security";

export interface PinValidationResult {
  isValid: boolean;
  failedAttempts: number;
  lockedUntil: string | null;
  errorMessage?: string;
}

/**
 * Serwis weryfikacji kodu PIN i polityki czasowej blokady profilu (anti-bruteforce)
 */
export class AuthService {
  /**
   * Sprawdza czy profil jest aktywnie zablokowany przez politykę lockout
   */
  static isProfileLocked(profile: Profile): boolean {
    if (!profile.lockedUntil) return false;
    return new Date(profile.lockedUntil).getTime() > Date.now();
  }

  /**
   * Wylicza pozostały czas blokady profilu w sekundach
   */
  static calculateLockoutRemaining(lockedUntil?: string | null): number {
    if (!lockedUntil) return 0;
    const diffMs = new Date(lockedUntil).getTime() - Date.now();
    return diffMs > 0 ? Math.ceil(diffMs / 1000) : 0;
  }

  /**
   * Haszowanie kodu PIN przy użyciu PBKDF2 z SHA-256 i unikalnym per-profil saltem (100k iteracji)
   */
  static async hashPin(pin: string, providedSalt?: string): Promise<{ pinHash: string; salt: string }> {
    // Musi delegować do tej samej implementacji co reszta apki (src/utils/security.ts,
    // 310000 iteracji PBKDF2) — osobna, niezgodna implementacja tutaj (wcześniej: 100000
    // iteracji) sprawiała, że żaden realny PIN ustawiony przez handleAddProfile/
    // handleSetProfilePin nigdy nie przechodził weryfikacji w tym miejscu.
    const salt = providedSalt || generateRandomSalt();
    const pinHash = await realHashPin(pin, salt);
    return { pinHash, salt };
  }

  /**
   * Weryfikacja kodu PIN z wbudowaną polityką anti-bruteforce (blokady czasowe)
   */
  static async verifyPin(
    param1: string | Profile,
    param2: Profile | string
  ): Promise<PinValidationResult> {
    const pin = typeof param1 === "string" ? param1 : (param2 as string);
    const profile = typeof param1 === "object" ? (param1 as Profile) : (param2 as Profile);
    const now = Date.now();

    // Sprawdzenie czy profil jest zablokowany
    if (this.isProfileLocked(profile)) {
      const remainingSeconds = this.calculateLockoutRemaining(profile.lockedUntil);
      return {
        isValid: false,
        failedAttempts: profile.failedAttempts || 0,
        lockedUntil: profile.lockedUntil || null,
        errorMessage: `Profil jest tymczasowo zablokowany. Spróbuj ponownie za ${remainingSeconds}s.`
      };
    }

    if (!profile.pinHash || !profile.salt) {
      return { isValid: true, failedAttempts: 0, lockedUntil: null };
    }

    const { pinHash: calculatedHash } = await this.hashPin(pin, profile.salt);
    if (calculatedHash === profile.pinHash) {
      return {
        isValid: true,
        failedAttempts: 0,
        lockedUntil: null
      };
    }

    // Błędny PIN: wyliczenie nowej liczby prób i ewentualnej kary czasowej
    const nextFailedAttempts = (profile.failedAttempts || 0) + 1;
    let lockedUntil: string | null = null;

    if (nextFailedAttempts >= 6) {
      // 6 i więcej prób: blokada 15 minut
      lockedUntil = new Date(now + 15 * 60 * 1000).toISOString();
    } else if (nextFailedAttempts === 5) {
      // 5 prób: blokada 2 minuty
      lockedUntil = new Date(now + 2 * 60 * 1000).toISOString();
    } else if (nextFailedAttempts === 4) {
      // 4 próby: blokada 30 sekund
      lockedUntil = new Date(now + 30 * 1000).toISOString();
    }

    return {
      isValid: false,
      failedAttempts: nextFailedAttempts,
      lockedUntil,
      errorMessage: lockedUntil
        ? "Zbyt wiele prób. Profil został tymczasowo zablokowany ze względów bezpieczeństwa."
        : `Niepoprawny kod PIN (pozostało prób: ${Math.max(0, 4 - nextFailedAttempts)}).`
    };
  }
}
