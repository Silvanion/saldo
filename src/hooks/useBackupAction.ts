import { useState } from "react";

/** Uruchamia działanie na kopii i trzyma komunikat błędu do pokazania obok przycisku. */
export function useBackupAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się wykonać tej czynności.");
    } finally {
      setBusy(false);
    }
  };

  return { busy, error, run };
}
