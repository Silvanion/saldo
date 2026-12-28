import { useEffect, useState } from "react";
import { getPhoneBackupStatus, isPhoneBackupAvailable, subscribePhoneBackup, type PhoneBackupStatus } from "../services/phoneBackup";

/** Stan kopii na telefonie, odświeżany po każdym zapisie. `null` na innych urządzeniach i przed wczytaniem. */
export function usePhoneBackupStatus(): PhoneBackupStatus | null {
  const [status, setStatus] = useState<PhoneBackupStatus | null>(null);

  useEffect(() => {
    if (!isPhoneBackupAvailable()) return;
    let cancelled = false;
    const refresh = () => {
      getPhoneBackupStatus().then((next) => { if (!cancelled) setStatus(next); }).catch((err) => console.warn("Nie udało się sprawdzić kopii:", err));
    };
    refresh();
    const unsubscribe = subscribePhoneBackup(refresh);
    return () => { cancelled = true; unsubscribe(); };
  }, []);

  return status;
}
