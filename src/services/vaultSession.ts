import { clearActiveKeys } from "./crypto";
import { drainPendingSaves } from "./pendingSaves";
import { lockVault } from "./vaultV2";

/** Zamyka otwarty skarbiec: kończy trwające zapisy (potrzebują klucza), potem usuwa klucze z pamięci. */
export async function closeVaultSession(): Promise<void> {
  try {
    await drainPendingSaves();
  } finally {
    lockVault();
    clearActiveKeys();
  }
}
