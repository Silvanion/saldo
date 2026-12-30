/** Strona telefonu: numeruje zmiany, przygotowuje paczkę i wczytuje stan z komputera. Niczego nie łączy. */
import type { AppState, ExchangeChange, ExchangeState, Profile, Transaction } from "../../types";
import { diffEntries, entryFingerprint, foldChanges, packEntry, putEntry, unpackEntry } from "./changes";
import { PROFILE_DATA_FIELDS } from "../profileFields";
import type { ChangesPackage, ComputerState } from "./computer";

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
  if (exchange?.role !== "phone") return true;
  return journalOf(profile).some((change) => change.entryId === entryId && change.base === null && change.no > exchange.lastAccepted);
}

export const PLAN_BLOCKED = "Plan prowadzisz na komputerze. Zmień to tam, a potem wczytaj stan w telefonie.";
export const ENTRY_BLOCKED = "Ten wpis jest już na komputerze. Zmień go tam.";
/** Zmieniają się same (historia majątku, dziennik) albo razem z wpisem (rachunek, saldo kredytu). */
const FREE_FIELDS: readonly string[] = ["transactions", "netWorthHistory", "exchangeJournal"];
const ENTRY_FIELDS: readonly string[] = ["payments", "debts"];

export const isPairedPhone = (state: Pick<AppState, "exchange">): boolean => state.exchange?.role === "phone";

/** Czemu telefon w parze nie może zapisać tej zmiany profilu; null = może. */
export function explainPhoneBlock(state: AppState, before: Profile, after: Profile): string | null {
  if (!isPairedPhone(state)) return null;
  const isEntryChanged = before.transactions !== after.transactions;
  const isPlanChanged = PROFILE_DATA_FIELDS.some(
    (field) => before[field] !== after[field] && !FREE_FIELDS.includes(field) && !(isEntryChanged && ENTRY_FIELDS.includes(field))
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
  const wasPaired = isPairedPhone(state);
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

/** Rachunki, kredyty i reguły z telefonu nie przechodzą na komputer, więc wpis nie może na nie wskazywać. */
function withoutPlanLinks({ sourcePaymentId: _p, debtId: _d, recurringRuleId: _r, ...tx }: Transaction): Transaction {
  return tx;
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
      .map((profile) => ({ profileId: profile.id, profileName: profile.name, changes: journalOf(profile).filter((change) => change.no > after) }))
      .filter((item) => item.changes.length > 0)
  };
}

export type LoadStateResult =
  | { status: "ok"; state: AppState; /** Niewysłane zmiany z profili usuniętych na komputerze. */ droppedChanges: number }
  | { status: "older"; currentCreatedAt: string }
  | { status: "otherPhone" };

/** Zastępuje dane telefonu stanem z komputera i dokłada zmiany, których komputer jeszcze nie przyjął. */
export function loadComputerState(state: AppState, incoming: ComputerState, todayIso: string): LoadStateResult {
  const exchange = requirePhone(state);
  if (incoming.phoneId !== exchange.phoneId) return { status: "otherPhone" };
  const isOlder = incoming.line < exchange.line || (incoming.line === exchange.line && incoming.version <= exchange.version);
  if (isOlder) return { status: "older", currentCreatedAt: exchange.stateCreatedAt };

  const keepFrom = new Date(`${todayIso}T12:00:00Z`);
  keepFrom.setUTCDate(keepFrom.getUTCDate() - KEEP_DAYS);
  const keepFromIso = keepFrom.toISOString().slice(0, 10);
  const isPrunable = (change: ExchangeChange) => change.no <= incoming.lastAccepted && change.isoDate < keepFromIso;

  const allChanges = state.profiles.flatMap(journalOf);
  const profiles = incoming.profiles.map((profile) => {
    const journal = journalOf(state.profiles.find((item) => item.id === profile.id) ?? profile);
    const pending = foldChanges(journal.filter((change) => change.no > incoming.lastAccepted));
    const kept = journal.filter((change) => !isPrunable(change));
    return { ...pending.reduce(applyPending, profile), exchangeJournal: kept };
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
