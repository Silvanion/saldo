/**
 * Klucz danych (DEK) bieżącej sesji — wyłącznie w pamięci procesu (SEC-02 faza 2b).
 * Odpowiednik `activeKeys` z formatu v1, ale jeden na całe konto (hasło główne), nieeksportowalny.
 */
let masterKey: CryptoKey | null = null;

export const getMasterKey = (): CryptoKey | null => masterKey;
export const setMasterKey = (key: CryptoKey): void => { masterKey = key; };
export const clearMasterKey = (): void => { masterKey = null; };
export const hasMasterKey = (): boolean => masterKey !== null;

/**
 * Tryb skarbca urządzenia (SEC-02): ustawiany przez bramkę po odblokowaniu. W tym trybie każdy profil
 * bez PIN-u trafia na dysk zaszyfrowany DEK-iem (v2), a synchronizacja z chmurą jest wyłączona.
 */
let vaultMode = false;
export const isVaultMode = (): boolean => vaultMode;
export const setVaultMode = (on: boolean): void => { vaultMode = on; };
