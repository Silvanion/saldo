import { useCallback, useEffect, useState } from "react";
import type { PairKey } from "../../services/exchange/file";
import { loadPair } from "../../services/exchange/storage";

/** Klucz pary tego urządzenia; undefined = jeszcze się wczytuje, null = brak, trzeba połączyć urządzenia. */
export function usePair(pairId: string | undefined) {
  const [pair, setPair] = useState<PairKey | null | undefined>(undefined);
  const reload = useCallback(async () => setPair(pairId ? await loadPair(pairId).catch(() => null) : null), [pairId]);
  useEffect(() => { void reload(); }, [reload]);
  return { pair, reload };
}
