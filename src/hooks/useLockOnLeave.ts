import { useEffect, useRef } from "react";
import { watchPresence } from "../services/appPresence";

/** Wybór pliku albo wysłanie kopii nie może przerwać pracy, ale zostawiony tak telefon też ma się zablokować. */
const OWN_SCREEN_LIMIT_MS = 5 * 60_000;

interface UseLockOnLeaveOptions {
  isEnabled: boolean;
  /** 0 = od razu po zejściu z ekranu. */
  limitMs: number;
  onLock: () => void;
}

/** Android: blokada, gdy Saldo zniknęło z ekranu (inna aplikacja, ekran główny, wygaszenie) na dłużej niż limit. */
export function useLockOnLeave({ isEnabled, limitMs, onLock }: UseLockOnLeaveOptions) {
  const onLockRef = useRef(onLock);
  useEffect(() => {
    onLockRef.current = onLock;
  });

  useEffect(() => {
    if (!isEnabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limitFor = (ownScreen: boolean) => (ownScreen ? Math.max(limitMs, OWN_SCREEN_LIMIT_MS) : limitMs);

    const stopWatching = watchPresence({
      left: ({ ownScreen }) => {
        clearTimeout(timer);
        const limit = limitFor(ownScreen);
        if (limit === 0) onLockRef.current();
        else timer = setTimeout(() => onLockRef.current(), limit);
      },
      // System może zatrzymać odliczanie w tle, więc przy powrocie rozstrzyga czas nieobecności.
      returned: ({ ownScreen, awayMs }) => {
        clearTimeout(timer);
        if (awayMs >= limitFor(ownScreen)) onLockRef.current();
      }
    });
    return () => {
      clearTimeout(timer);
      stopWatching();
    };
  }, [isEnabled, limitMs]);
}
