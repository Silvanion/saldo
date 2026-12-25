import { createContext, useContext } from "react";

/**
 * Blokada skarbca urządzenia widziana przez aplikację. Samą blokadę wykonuje DeviceVaultGate, bo tylko
 * bramka może odmontować aplikację (razem z odszyfrowanym stanem) i wrócić do ekranu PIN-u.
 */
export interface VaultLock {
  /** Skarbiec jest otwarty i ma bramkę: PIN na komputerze, blokadę ekranu na telefonie. Bez niej nie ma czego sprawdzić przy odblokowaniu. */
  canLock: boolean;
  /** Skarbiec otwiera okno systemu (odcisk palca albo blokada ekranu), a nie PIN Saldo. */
  systemPrompt: boolean;
  lock: () => Promise<void>;
  /** Ustawia, zmienia lub (newPin = null) zdejmuje PIN skarbca. Brak = skarbiec niedostępny. Rzuca DeviceVaultError. */
  changePin?: (currentPin: string | undefined, newPin: string | null) => Promise<void>;
  /** Zmiana hasła skarbca. Jest tylko w skarbcu otwieranym hasłem (przeglądarka, Linux bez magazynu haseł). */
  changePassword?: (currentPassword: string, newPassword: string) => Promise<void>;
}

const NO_VAULT: VaultLock = { canLock: false, systemPrompt: false, lock: async () => undefined };

export const VaultLockContext = createContext<VaultLock>(NO_VAULT);

export const useVaultLock = (): VaultLock => useContext(VaultLockContext);
