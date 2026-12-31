/**
 * Polityka kodów PIN (SEC-02, decyzja z 13.12.2026: „PIN min. 6 cyfr jako bramka”).
 *
 * - NOWY PIN profilu: 6–8 cyfr. Krótsze kody (4–5 cyfr) nie dają się już ustawić.
 * - Odblokowanie: nadal przyjmujemy 4–8 cyfr, żeby profile z dawnym 4-cyfrowym PIN-em dało się otworzyć.
 * - PIN skarbca urządzenia (desktop): 6–12 cyfr; weryfikacja i limit prób są w procesie głównym.
 */
export const PROFILE_PIN_MIN = 6;
export const PROFILE_PIN_MAX = 8;
export const LEGACY_PIN_MIN = 4;
export const VAULT_PIN_MIN = 6;
export const VAULT_PIN_MAX = 12;

export const NEW_PROFILE_PIN_RE = new RegExp(`^\\d{${PROFILE_PIN_MIN},${PROFILE_PIN_MAX}}$`);
export const UNLOCK_PROFILE_PIN_RE = new RegExp(`^\\d{${LEGACY_PIN_MIN},${PROFILE_PIN_MAX}}$`);
export const NEW_VAULT_PIN_RE = new RegExp(`^\\d{${VAULT_PIN_MIN},${VAULT_PIN_MAX}}$`);

const MAX_ATTEMPTS_BEFORE_LOCKOUT = 5;
const BASE_LOCKOUT_MS = 30_000;

/** Przerwa po błędnych PIN-ach profilu: od piątej próby 30 s, potem dwa razy dłużej, najwyżej ok. 32 min. */
export const profilePinLockoutMs = (failedAttempts: number): number =>
  failedAttempts < MAX_ATTEMPTS_BEFORE_LOCKOUT ? 0 : BASE_LOCKOUT_MS * 2 ** Math.min(failedAttempts - MAX_ATTEMPTS_BEFORE_LOCKOUT, 6);

export const PROFILE_PIN_HINT = `${PROFILE_PIN_MIN}–${PROFILE_PIN_MAX} cyfr`;
export const VAULT_PIN_HINT = `${VAULT_PIN_MIN}–${VAULT_PIN_MAX} cyfr`;

export const isValidNewProfilePin = (pin: string): boolean => NEW_PROFILE_PIN_RE.test(pin);
export const isValidUnlockProfilePin = (pin: string): boolean => UNLOCK_PROFILE_PIN_RE.test(pin);
export const isValidNewVaultPin = (pin: string): boolean => NEW_VAULT_PIN_RE.test(pin);
