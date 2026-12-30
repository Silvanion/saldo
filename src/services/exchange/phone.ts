/** Strona telefonu: numeruje zmiany, przygotowuje paczkę i wczytuje stan z komputera. Niczego nie łączy. */
import type { AppState, ExchangeChange, ExchangeState, Profile } from "../../types";
import { diffEntries, entryFingerprint, foldChanges, putEntry, unpackEntry } from "./changes";
import type { ChangesPackage, ComputerState } from "./computer";

/** Tyle potwierdzone zmiany czekają na wypadek cofnięcia wymiany albo przywrócenia kopii na komputerze. */
const KEEP_DAYS = 90;

type PhoneExchange = Extract<ExchangeState, { role: "phone" }>;

function requirePhone(state: AppState): PhoneExchange {
  if (state.exchange?.role !== "phone") throw new Error("To urządzenie nie jest telefonem połączonym z komputerem.");
  return state.exchange;
}

const journalOf = (profile: Profile): ExchangeChange[] => profile.exchangeJournal || [];

/** Dopisuje do dziennika zmiany wpisów między dwoma stanami. Poza trybem pary zwraca `after` bez zmian. */
export function recordPhoneChanges(before: AppState, after: AppState, todayIso: string): AppState {
  if (after.exchange?.role !== "phone") return after;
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
