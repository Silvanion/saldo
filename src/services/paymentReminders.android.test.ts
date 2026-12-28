// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Payment, Profile } from "../types";

const notifications = vi.hoisted(() => ({
  pending: [] as Array<{ id: number }>,
  requestPermissions: vi.fn(),
  createChannel: vi.fn(),
  getPending: vi.fn(),
  cancel: vi.fn(),
  schedule: vi.fn(),
  // Prawdziwa wtyczka to Proxy: zwrócona z funkcji async wygląda na obietnicę i kończy się tym błędem.
  then: () => { throw new Error('"LocalNotifications.then()" is not implemented on android'); }
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => "android" } }));
vi.mock("@capacitor/local-notifications", () => ({ LocalNotifications: notifications }));

import { areRemindersEnabled, buildReminders, disablePaymentReminders, enablePaymentReminders, syncPaymentReminders } from "./paymentReminders";

const profile = (...payments: Array<Partial<Payment>>) => ({ payments: payments.map((p) => ({ name: "Czynsz Kwiatowa", amount: 1234, status: "Do opłacenia", ...p })) }) as unknown as Profile;
const now = new Date(2026, 11, 28, 12);
const farDate = `${new Date().getFullYear() + 1}-06-15`;

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  notifications.pending = [];
  notifications.requestPermissions.mockResolvedValue({ display: "granted" });
  notifications.getPending.mockImplementation(async () => ({ notifications: notifications.pending }));
  notifications.cancel.mockImplementation(async () => { notifications.pending = []; });
  notifications.schedule.mockImplementation(async (o: { notifications: Array<{ id: number }> }) => { notifications.pending = o.notifications; });
});

describe("treść i terminy przypomnień", () => {
  it("dzień przed i w dniu terminu, jedno na datę dla wszystkich profili", () => {
    const reminders = buildReminders([profile({ dueDate: "2027-01-10" }, { dueDate: "2027-01-10" }), profile({ dueDate: "2027-01-10" })], now);
    expect(reminders.map((r) => r.at)).toEqual([new Date(2027, 0, 9, 18), new Date(2027, 0, 10, 9)]);
    expect(reminders[0].body).toContain("3 rachunki");
  });

  it("nie zdradza nazw ani kwot, bo powiadomienie widać na zablokowanym ekranie", () => {
    const text = JSON.stringify(buildReminders([profile({ dueDate: "2027-01-10" })], now));
    expect(text).not.toMatch(/Czynsz|Kwiatowa|1234/);
  });

  it("pomija opłacone, minione i nieczytelne terminy", () => {
    expect(buildReminders([profile({ dueDate: "2027-01-10", status: "Opłacono" }, { dueDate: "2026-12-28" }, { dueDate: "brak" })], now)).toEqual([]);
  });

  it("przy wielu rachunkach zostawia najbliższe", () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ dueDate: `20${30 + i}-01-10` }));
    const reminders = buildReminders([profile(...many.reverse())], now);
    expect(reminders).toHaveLength(60);
    expect(reminders[0].at).toEqual(new Date(2030, 0, 9, 18));
  });

  it("odmienia liczbę rachunków", () => {
    const bodyFor = (count: number) => buildReminders([profile(...Array.from({ length: count }, () => ({ dueDate: "2027-01-10" })))], now)[0].body;
    expect([1, 2, 5, 12, 22].map((n) => bodyFor(n).match(/\d+ \S+?(?=\.)/)![0])).toEqual(["1 rachunek", "2 rachunki", "5 rachunków", "12 rachunków", "22 rachunki"]);
  });
});

describe("włączanie i odświeżanie", () => {
  it("bez zgody systemu nic nie planuje", async () => {
    notifications.requestPermissions.mockResolvedValue({ display: "denied" });
    expect(await enablePaymentReminders([profile({ dueDate: farDate })])).toBe(false);
    expect(areRemindersEnabled()).toBe(false);
    expect(notifications.schedule).not.toHaveBeenCalled();
  });

  it("po opłaceniu rachunku odwołuje jego przypomnienia", async () => {
    await enablePaymentReminders([profile({ dueDate: farDate })]);
    expect(notifications.pending).toHaveLength(2);
    await syncPaymentReminders([profile({ dueDate: farDate, status: "Opłacono" })]);
    expect(notifications.pending).toHaveLength(0);
  });

  it("wyłączenie wygrywa z wcześniejszym, jeszcze trwającym planowaniem", async () => {
    await enablePaymentReminders([]);
    const running = syncPaymentReminders([profile({ dueDate: farDate })]);
    await disablePaymentReminders();
    await running;
    expect(notifications.pending).toHaveLength(0);
  });

  it("gdy są wyłączone, zmiana danych ich nie włącza", async () => {
    await syncPaymentReminders([profile({ dueDate: farDate })]);
    expect(notifications.schedule).not.toHaveBeenCalled();
  });
});
