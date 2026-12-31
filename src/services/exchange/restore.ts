/** Zastąpienie danych urządzenia starszymi (cofnięcie, kopia) bez zgubienia numeracji wymiany. */
import { Capacitor } from "@capacitor/core";
import type { AppState, ExchangeState } from "../../types";
import { markRestored } from "./computer";
import { leavePair } from "./phone";

/** Rola urządzenia w parze. Przeglądarka nie bierze udziału w wymianie. */
export function exchangeDevice(): ExchangeState["role"] | null {
  if (Capacitor.getPlatform() === "android") return "phone";
  return typeof window !== "undefined" && window.electronAPI ? "computer" : null;
}

/** „Cofnij” w aplikacji. Telefon cofa wpisy, ale nie dziennik: użyty numer nie może oznaczać dwóch różnych zmian. */
export function undoTo(previous: AppState, current: AppState, now: number): AppState {
  if (current.exchange?.role !== "phone") return markRestored(previous, current, now);
  const profiles = previous.profiles.map((profile) => ({
    ...profile,
    exchangeJournal: current.profiles.find((item) => item.id === profile.id)?.exchangeJournal || []
  }));
  return { ...previous, profiles, exchange: current.exchange };
}

/** Wczytanie kopii. Kopia z drugiego urządzenia przenosi dane, ale nie jego rolę w parze. */
export function restoreBackup(backup: AppState, current: AppState, device: ExchangeState["role"] | null, now: number): AppState {
  const own = backup.exchange && device && backup.exchange.role !== device ? leavePair(backup) : backup;
  return markRestored(own, current, now);
}
