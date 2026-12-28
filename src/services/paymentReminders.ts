/**
 * Przypomnienia o rachunkach na Androidzie: przychodzą także przy zamkniętej aplikacji i bez internetu.
 *
 * System trzyma treść zaplanowanych powiadomień poza zaszyfrowaną bazą i pokazuje je na zablokowanym ekranie,
 * dlatego jest w nich tylko liczba rachunków, bez nazw i kwot.
 */
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { Profile } from "../types";

const ENABLED_KEY = "saldo_payment_reminders";
const CHANNEL_ID = "payments";
const EVE_HOUR = 18;
const DUE_DAY_HOUR = 9;
const MAX_REMINDERS = 60;

export interface Reminder { id: number; at: Date; title: string; body: string }

export const canRemindInBackground = (): boolean => Capacitor.getPlatform() === "android";
export const areRemindersEnabled = (): boolean => localStorage.getItem(ENABLED_KEY) === "1";

const countLabel = (count: number): string => {
  if (count === 1) return "1 rachunek";
  const few = count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14);
  return `${count} ${few ? "rachunki" : "rachunków"}`;
};

/** Dzień przed terminem i w dniu terminu, po jednym powiadomieniu na datę niezależnie od liczby rachunków. */
export function buildReminders(profiles: Profile[], now = new Date()): Reminder[] {
  const unpaidByDate = new Map<string, number>();
  for (const payment of profiles.flatMap((p) => p.payments ?? [])) {
    if (payment.status !== "Opłacono") unpaidByDate.set(payment.dueDate, (unpaidByDate.get(payment.dueDate) ?? 0) + 1);
  }

  const reminders = [...unpaidByDate].flatMap(([dueDate, count]) => {
    const [year, month, day] = dueDate.split("-").map(Number);
    const body = `Do zapłaty: ${countLabel(count)}. Szczegóły zobaczysz w Saldo.`;
    return [
      { at: new Date(year, month - 1, day - 1, EVE_HOUR), title: "Jutro termin płatności", body },
      { at: new Date(year, month - 1, day, DUE_DAY_HOUR), title: "Dziś termin płatności", body }
    ];
  });

  return reminders
    .filter(({ at }) => at > now) // odrzuca też datę, której nie da się odczytać
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, MAX_REMINDERS)
    .map((reminder, index) => ({ id: index + 1, ...reminder }));
}

async function cancelAll(): Promise<void> {
  const { notifications: pending } = await LocalNotifications.getPending();
  if (pending.length > 0) await LocalNotifications.cancel({ notifications: pending.map(({ id }) => ({ id })) });
}

async function replaceAll(profiles: Profile[]): Promise<void> {
  await cancelAll();
  if (!areRemindersEnabled()) return;
  const reminders = buildReminders(profiles);
  if (reminders.length === 0) return;
  await LocalNotifications.schedule({
    notifications: reminders.map(({ id, at, title, body }) => ({
      id, title, body, channelId: CHANNEL_ID, isExactNotification: false, schedule: { at, allowWhileIdle: true }
    }))
  });
}

// Zmiany idą po kolei, żeby wcześniejsza nie zaplanowała na nowo tego, co późniejsza już odwołała.
let queue: Promise<void> = Promise.resolve();

/** Ustawia przypomnienia od nowa według rachunków. Opłacony rachunek przestaje się przypominać. */
export function syncPaymentReminders(profiles: Profile[]): Promise<void> {
  if (!canRemindInBackground()) return Promise.resolve();
  const next = queue.then(() => replaceAll(profiles));
  queue = next.catch(() => {});
  return next;
}

/** `false` = system albo użytkownik nie pozwala na powiadomienia. */
export async function enablePaymentReminders(profiles: Profile[]): Promise<boolean> {
  const { display } = await LocalNotifications.requestPermissions();
  if (display !== "granted") return false;
  await LocalNotifications.createChannel({ id: CHANNEL_ID, name: "Terminy płatności", importance: 4 });
  localStorage.setItem(ENABLED_KEY, "1");
  await syncPaymentReminders(profiles);
  return true;
}

export async function disablePaymentReminders(): Promise<void> {
  localStorage.removeItem(ENABLED_KEY);
  await syncPaymentReminders([]);
}

/** Dotknięcie przypomnienia. Zdarzenie czeka, aż aplikacja zostanie odblokowana i zacznie słuchać. */
export function onReminderOpened(listener: () => void): () => void {
  if (!canRemindInBackground()) return () => {};
  const handle = LocalNotifications.addListener("localNotificationActionPerformed", listener);
  return () => { void handle.then((h) => h.remove()); };
}
