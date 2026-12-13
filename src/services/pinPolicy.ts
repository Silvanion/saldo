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

export const PROFILE_PIN_HINT = `${PROFILE_PIN_MIN}–${PROFILE_PIN_MAX} cyfr`;
export const VAULT_PIN_HINT = `${VAULT_PIN_MIN}–${VAULT_PIN_MAX} cyfr`;

export const isValidNewProfilePin = (pin: string): boolean => NEW_PROFILE_PIN_RE.test(pin);
export const isValidUnlockProfilePin = (pin: string): boolean => UNLOCK_PROFILE_PIN_RE.test(pin);
export const isValidNewVaultPin = (pin: string): boolean => NEW_VAULT_PIN_RE.test(pin);
