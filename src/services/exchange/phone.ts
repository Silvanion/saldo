/** Strona telefonu: numeruje zmiany, przygotowuje paczkę i wczytuje stan z komputera. Niczego nie łączy. */
import type { AppState, ExchangeChange, ExchangeState, Profile } from "../../types";
import { balanceDaysOf, diffEntries, entryFingerprint, foldChanges, packEntry, putEntry, unpackEntry, withBalanceDays, withoutPlanLinks } from "./changes";
import { keepStatedBalances } from "../accountBalances";
import { plaintextStateForExport } from "../exportCrypto";
import { PROFILE_DATA_FIELDS } from "../profileFields";
import type { ChangesPackage, ComputerState, PhonePlan } from "./computer";

/** Tyle potwierdzone zmiany czekają na wypadek cofnięcia wymiany albo przywrócenia kopii na komputerze. */
const KEEP_DAYS = 90;

type PhoneExchange = Extract<ExchangeState, { role: "phone" }>;

function requirePhone(state: AppState): PhoneExchange {
  if (state.exchange?.role !== "phone") throw new Error("To urządzenie nie jest telefonem połączonym z komputerem.");
  return state.exchange;
}

const journalOf = (profile: Profile): ExchangeChange[] => profile.exchangeJournal || [];

/**
 * Dopisuje do dziennika zmiany wpisów między dwoma stanami. Poza trybem pary zwraca `after` bez zmian.
 * Nowy obiekt `exchange` oznacza wczytany stan z komputera albo nowe połączenie: to nie są zmiany użytkownika.
 */
export function recordPhoneChanges(before: AppState, after: AppState, todayIso: string): AppState {
  if (after.exchange?.role !== "phone" || before.exchange !== after.exchange) return after;
  let { lastNo } = after.exchange;
  const profiles = after.profiles.map((profile) => {
    const previous = before.profiles.find((item) => item.id === profile.id);
    if (!previous || previous === profile) return profile;
    const changes = diffEntries(previous, profile).map((change) => ({ ...change, no: ++lastNo, isoDate: todayIso }));
    return changes.length > 0 ? { ...profile, exchangeJournal: [...journalOf(profile), ...changes] } : profile;
  });
  return lastNo === after.exchange.lastNo ? after : { ...after, profiles, exchange: { ...after.exchange, lastNo } };
}

/** W telefonie można poprawić tylko wpis, którego przyjęcia komputer jeszcze nie potwierdził. */
export function isEditableOnPhone(state: AppState, profile: Profile, entryId: string): boolean {
  const { exchange } = state;
  if (exchange?.role !== "phone" || exchange.ownPlan === "waiting") return true;
  return journalOf(profile).some((change) => change.entryId === entryId && change.base === null && change.no > exchange.lastAccepted);
}

export const PLAN_BLOCKED = "Plan prowadzisz na komputerze. Zmień to tam, a potem wczytaj stan w telefonie.";
export const ENTRY_BLOCKED = "Ten wpis jest już na komputerze. Zmień go tam.";
/** Zmieniają się same (historia majątku, dziennik) albo razem z wpisem (rachunek, saldo kredytu). */
const FREE_FIELDS: readonly string[] = ["transactions", "netWorthHistory", "exchangeJournal"];
const ENTRY_FIELDS: readonly string[] = ["payments", "debts"];

export const isPairedPhone = (state: Pick<AppState, "exchange">): boolean => state.exchange?.role === "phone";

/** Telefon czeka, aż komputer przyjmie jego plan. Do tego czasu to jego dane są jedyną wersją planu. */
export const isPlanWaiting = ({ exchange }: Pick<AppState, "exchange">): boolean => exchange?.role === "phone" && exchange.ownPlan === "waiting";

/** Wpis sprzed dnia, z którego podano stan konta, przesuwa saldo początkowe. To skutek wpisu, a nie zmiana konta. */
const isOnlyOpeningBalanceChanged = (before: Profile, after: Profile): boolean => {
  const strip = (profile: Profile) => JSON.stringify((profile.accounts || []).map(({ openingBalance: _balance, ...acc }) => acc));
  return strip(before) === strip(after);
};

/** Czemu telefon w parze nie może zapisać tej zmiany profilu; null = może. */
export function explainPhoneBlock(state: AppState, before: Profile, after: Profile): string | null {
  if (!isPairedPhone(state)) return null;
  const isEntryChanged = before.transactions !== after.transactions;
  const isPlanChanged = PROFILE_DATA_FIELDS.some(
    (field) => before[field] !== after[field] && !FREE_FIELDS.includes(field) &&
      !(isEntryChanged && (ENTRY_FIELDS.includes(field) || (field === "accounts" && isOnlyOpeningBalanceChanged(before, after))))
  );
  if (isPlanChanged) return PLAN_BLOCKED;
  const touchesConfirmed = diffEntries(before, after).some((change) => change.base !== null && !isEditableOnPhone(state, before, change.entryId));
  return touchesConfirmed ? ENTRY_BLOCKED : null;
}

/** Dzień najstarszej zmiany, której komputer jeszcze nie potwierdził. */
export function oldestUnconfirmedDay(state: AppState): string | null {
  const { lastAccepted } = requirePhone(state);
  const days = state.profiles.flatMap((profile) => journalOf(profile).filter((change) => change.no > lastAccepted).map((change) => change.isoDate));
  return days.sort()[0] ?? null;
}

/**
 * Łączy telefon z komputerem. Zostaje plan komputera, a z telefonu przechodzą wpisy: wszystkie, gdy telefon działał
 * sam, albo tylko niepotwierdzone, gdy to ponowne połączenie. Komputer pokaże je do sprawdzenia przed zapisem.
 * `targets`: profil telefonu → profil komputera; brak = wpisy z tego profilu nie przechodzą.
 */
export function joinComputer(state: AppState, incoming: ComputerState, targets: Record<string, string>, todayIso: string): AppState {
  const wasPaired = isPairedPhone(state) && !isPlanWaiting(state);
  let no = 0;
  const journals = new Map<string, ExchangeChange[]>();
  for (const profile of state.profiles) {
    const target = targets[profile.id];
    if (!target) continue;
    const changes = wasPaired
      ? foldChanges(journalOf(profile).filter((change) => change.no > requirePhone(state).lastAccepted))
      : [...profile.transactions].reverse().map((tx) => ({ entryId: tx.id, base: null, isoDate: todayIso, entry: packEntry(withoutPlanLinks(tx), profile) }));
    journals.set(target, [...(journals.get(target) || []), ...changes.map((change) => ({ ...change, no: ++no, isoDate: todayIso }))]);
  }
  const base: AppState = {
    ...state,
    profiles: incoming.profiles.map((profile) => ({ ...profile, exchangeJournal: journals.get(profile.id) || [] })),
    exchange: { role: "phone", phoneId: incoming.phoneId, lastNo: no, lastAccepted: 0, line: 0, version: 0, prunedTo: 0, stateCreatedAt: "" }
  };
  const loaded = loadComputerState(base, incoming, todayIso);
  if (loaded.status !== "ok") throw new Error("Nie udało się wczytać stanu z komputera.");
  return loaded.state;
}

/** Łączy telefon z komputerem, gdy zostaje plan z telefonu. Dane telefonu się nie zmieniają: najpierw musi je przyjąć komputer. */
export function joinWithOwnPlan(state: AppState, phoneId: string): AppState {
  return {
    ...state,
    profiles: state.profiles.map((profile) => ({ ...profile, exchangeJournal: [] })),
    exchange: { role: "phone", phoneId, lastNo: 0, lastAccepted: 0, line: 0, version: 0, prunedTo: 0, stateCreatedAt: "", ownPlan: "waiting" }
  };
}

/** Komplet danych telefonu dla komputera. Zawiera też wszystkie zmiany z dziennika, więc komputer przyjmie od razu ich numery. */
export function buildPhonePlan(state: AppState, createdAt: string): PhonePlan {
  const { phoneId, lastNo } = requirePhone(state);
  const profiles = plaintextStateForExport(state).profiles.filter((profile) => !profile.is_demo);
  return { phoneId, upTo: lastNo, createdAt, profiles: profiles.map(({ exchangeJournal: _journal, ...profile }) => profile) };
}

/** Koniec pary: telefon zostaje z danymi, które ma, i dalej działa samodzielnie. */
export function leavePair({ exchange: _exchange, ...state }: AppState): AppState {
  return { ...state, profiles: state.profiles.map(({ exchangeJournal: _journal, ...profile }) => profile) };
}

export function countUnconfirmed(state: AppState): number {
  const { lastAccepted } = requirePhone(state);
  return state.profiles.reduce(
    (sum, profile) => sum + foldChanges(journalOf(profile).filter((change) => change.no > lastAccepted)).length,
    0
  );
}

/** Wszystkie niepotwierdzone zmiany. Paczka powtarza też wysłane wcześniej, więc zgubiony plik niczego nie psuje. */
export function buildChangesPackage(state: AppState, createdAt: string): ChangesPackage {
  const { phoneId, lastAccepted, lastNo, prunedTo } = requirePhone(state);
  const after = Math.max(lastAccepted, prunedTo);
  return {
    phoneId,
    after,
    upTo: lastNo,
    createdAt,
    profiles: state.profiles
      .map((profile) => ({ profileId: profile.id, profileName: profile.name, balanceDays: balanceDaysOf(profile), changes: journalOf(profile).filter((change) => change.no > after) }))
      .filter((item) => item.changes.length > 0)
  };
}

export type LoadStateResult =
  | { status: "ok"; state: AppState; /** Niewysłane zmiany z profili usuniętych na komputerze. */ droppedChanges: number }
  | { status: "older"; currentCreatedAt: string }
  /** Zostać miał plan z telefonu, a komputer go nie ma. Wczytanie jego stanu skasowałoby ten plan. */
  | { status: "planMissing" }
  | { status: "otherPhone" };

/** Zastępuje dane telefonu stanem z komputera i dokłada zmiany, których komputer jeszcze nie przyjął. */
export function loadComputerState(state: AppState, incoming: ComputerState, todayIso: string): LoadStateResult {
  const exchange = requirePhone(state);
  if (incoming.phoneId !== exchange.phoneId) return { status: "otherPhone" };
  const isOlder = incoming.line < exchange.line || (incoming.line === exchange.line && incoming.version <= exchange.version);
  if (isOlder) return { status: "older", currentCreatedAt: exchange.stateCreatedAt };

  if (exchange.ownPlan && !incoming.hasPhonePlan) return { status: "planMissing" };

  const keepFrom = new Date(`${todayIso}T12:00:00Z`);
  keepFrom.setUTCDate(keepFrom.getUTCDate() - KEEP_DAYS);
  const keepFromIso = keepFrom.toISOString().slice(0, 10);
  const isPrunable = (change: ExchangeChange) => change.no <= incoming.lastAccepted && change.isoDate < keepFromIso;

  const allChanges = state.profiles.flatMap(journalOf);
  const profiles = incoming.profiles.map((profile) => {
    const own = state.profiles.find((item) => item.id === profile.id);
    const journal = journalOf(own ?? profile);
    const pending = foldChanges(journal.filter((change) => change.no > incoming.lastAccepted));
    const kept = journal.filter((change) => !isPrunable(change));
    const before = own ? withBalanceDays(profile, balanceDaysOf(own)) : profile;
    const after = pending.reduce(applyPending, before);
    return { ...after, accounts: keepStatedBalances(before, after), exchangeJournal: kept };
  });
  const incomingIds = new Set(incoming.profiles.map((profile) => profile.id));
  const droppedChanges = state.profiles
    .filter((profile) => !incomingIds.has(profile.id))
    .reduce((sum, profile) => sum + foldChanges(journalOf(profile).filter((change) => change.no > incoming.lastAccepted)).length, 0);

  return {
    status: "ok",
    droppedChanges,
    state: {
      ...state,
      profiles,
      activeProfileId: state.activeProfileId && incomingIds.has(state.activeProfileId) ? state.activeProfileId : profiles[0]?.id ?? null,
      exchange: {
        ...exchange,
        lastAccepted: incoming.lastAccepted,
        line: incoming.line,
        version: incoming.version,
        stateCreatedAt: incoming.createdAt,
        ...(exchange.ownPlan ? { ownPlan: "taken" as const } : {}),
        prunedTo: Math.max(exchange.prunedTo, ...allChanges.filter(isPrunable).map((change) => change.no))
      }
    }
  };
}

/** Podgląd na telefonie: zmiana, z którą komputer się nie zgadza, czeka na rozstrzygnięcie tam. */
function applyPending(profile: Profile, change: ExchangeChange): Profile {
  const current = profile.transactions.find((tx) => tx.id === change.entryId);
  const isApplicable = change.base === null ? !current : current !== undefined && entryFingerprint(current, profile) === change.base;
  return isApplicable ? putEntry(profile, change.entryId, change.entry && unpackEntry(change.entry, profile)) : profile;
}
