/** Strona komputera: jedyne miejsce, w którym zmiany z telefonu łączą się z resztą danych. */
import type { AppState, ExchangeChange, ExchangeState, Profile, Transaction } from "../../types";
import { checkDuplicate } from "../duplicateDetector";
import { plaintextStateForExport } from "../exportCrypto";
import { findManualMatches, findRecordedSplit, findRecordedTransfer, mergeManualEntry } from "../transactionReview";
import { entryFingerprint, foldChanges, putEntry, unpackEntry } from "./changes";

export interface ChangesPackage {
  phoneId: string;
  /** Paczka zawiera zmiany o numerach większych niż `after`, aż do `upTo` włącznie. */
  after: number;
  upTo: number;
  createdAt: string;
  profiles: { profileId: string; profileName: string; changes: ExchangeChange[] }[];
}

export interface ComputerState {
  phoneId: string;
  lastAccepted: number;
  line: number;
  version: number;
  createdAt: string;
  profiles: Profile[];
}

type ComputerExchange = Extract<ExchangeState, { role: "computer" }>;

interface ItemBase { key: string; profileId: string }
export type ReviewItem = ItemBase &
  (
    | { kind: "add"; tx: Transaction }
    | { kind: "update"; tx: Transaction; current: Transaction }
    | { kind: "remove"; current: Transaction }
    /** Ta sama operacja jest już zapisana; komputer pomija ją bez pytania. */
    | { kind: "duplicate"; tx: Transaction; current: Transaction }
    /** Prawdopodobnie ta sama operacja: decyduje użytkownik. `merged` = wpis komputera po połączeniu. */
    | { kind: "question"; tx: Transaction; current: Transaction; merged: Transaction }
    /** Wpis zmieniono na obu urządzeniach albo na jednym usunięto. `null` = usunięty. */
    | { kind: "conflict"; tx: Transaction | null; current: Transaction | null }
    | { kind: "missingAccount"; tx: Transaction; accountId: string; accountName: string }
    | { kind: "missingProfile"; profileName: string; count: number }
  );

export type PackageReview =
  | { status: "ok"; upTo: number; items: ReviewItem[] }
  /** Nic nowego: ta albo nowsza paczka jest już przyjęta. */
  | { status: "alreadyAccepted" }
  /** Komputer cofnięto do starszych danych: telefon musi najpierw wczytać stan z komputera i wysłać paczkę ponownie. */
  | { status: "gap" }
  | { status: "otherPhone" };

export interface ReviewDecisions {
  /** Odpowiedzi na pytania o tę samą operację, po `key`. */
  same?: Record<string, boolean>;
  /** Sporne wpisy, w których ma wygrać telefon. Domyślnie zostaje wersja z komputera. */
  usePhone?: ReadonlySet<string>;
  /** Pozycje odznaczone. Ich numery też są przyjęte, więc komputer nie zapyta o nie ponownie. */
  skipped?: ReadonlySet<string>;
}

function requireComputer(state: AppState): ComputerExchange {
  if (state.exchange?.role !== "computer") throw new Error("Ten komputer nie jest połączony z telefonem.");
  return state.exchange;
}

const isImported = (tx: Transaction) => Boolean(tx.rawSource || tx.sourceFile);

/** Ten sam wiersz tego samego wyciągu. Nazwę i kategorię mógł ktoś poprawić, więc liczy się opis źródłowy. */
const isSameBankRow = (a: Transaction, b: Transaction) =>
  isImported(a) && isImported(b) && a.type === b.type && a.amount === b.amount && a.currency === b.currency &&
  a.isoDate === b.isoDate && a.account === b.account && a.toAccount === b.toAccount &&
  (a.rawSource || b.rawSource ? a.rawSource === b.rawSource : a.name === b.name);

/** Do porównania z wyciągiem wpis z reguły albo opłaconego rachunku jest tak samo „ręczny” jak wpisany w formularzu. */
const asManual = (tx: Transaction): Transaction => ({ ...tx, recurringRuleId: undefined, sourcePaymentId: undefined });

/** `fromPhone`: wpisy z tej samej paczki. Telefon miał je obok siebie, więc na pewno są osobnymi operacjami. */
function reviewAdded(profile: Profile, added: { key: string; tx: Transaction }[], fromPhone: ReadonlySet<string>): ReviewItem[] {
  const profileId = profile.id;
  const items = new Map<string, ReviewItem>();
  const used = new Set<string>();
  const free = () => profile.transactions.filter((tx) => !used.has(tx.id) && !fromPhone.has(tx.id));
  const pending = () => added.filter(({ key }) => !items.has(key));
  const ask = (key: string, tx: Transaction, current: Transaction, merged: Transaction) => {
    used.add(current.id);
    items.set(key, { kind: "question", key, profileId, tx, current, merged });
  };

  // Najpierw przypadki pewne, żeby pytanie nie zajęło wpisu, który ma dokładny odpowiednik.
  for (const { key, tx } of added) {
    const current = profile.transactions.find((item) => item.id === tx.id) ?? free().find((item) =>
      isSameBankRow(item, tx) || (tx.sourcePaymentId !== undefined && item.sourcePaymentId === tx.sourcePaymentId)
    );
    if (!current) continue;
    used.add(current.id);
    items.set(key, { kind: "duplicate", key, profileId, tx, current });
  }

  // Wyciąg z telefonu i wpis z komputera.
  const keyOf = new Map(added.map(({ key, tx }) => [tx.id, key]));
  const accounts = new Set(added.map(({ tx }) => tx.account));
  for (const account of accounts) {
    const rows = pending().map(({ tx }) => tx).filter((tx) => tx.account === account && isImported(tx) && tx.type !== "transfer");
    for (const { row, entry } of findManualMatches(rows, account, free().map(asManual), used)) {
      const current = profile.transactions.find((tx) => tx.id === entry.id)!;
      ask(keyOf.get(row.id)!, row, current, mergeManualEntry({ row, entry: current }));
    }
    for (const row of rows.filter((tx) => !items.has(keyOf.get(tx.id)!))) {
      const recorded = findRecordedTransfer(row, account, free()) ?? findRecordedSplit(row, account, free());
      if (recorded) ask(keyOf.get(row.id)!, row, recorded, recorded);
    }
    // Wpis z telefonu i wyciąg z komputera: id i dane banku zostają, a kategoria, tagi i kredyt przychodzą z telefonu.
    const entries = pending().map(({ tx }) => tx).filter((tx) => tx.account === account && !isImported(tx));
    const bankRows = free().filter((tx) => tx.account === account && isImported(tx) && tx.type !== "transfer" && !tx.splitFrom);
    for (const { row, entry } of findManualMatches(bankRows, account, entries.map(asManual), new Set())) {
      const tx = entries.find((item) => item.id === entry.id)!;
      const merged = mergeManualEntry({ row, entry: tx });
      ask(keyOf.get(tx.id)!, tx, row, { ...row, ...merged, id: row.id, debtId: tx.debtId ?? row.debtId, sourcePaymentId: tx.sourcePaymentId ?? row.sourcePaymentId });
    }
  }

  // Ten sam zakup wpisany ręcznie na obu urządzeniach.
  for (const { key, tx } of pending()) {
    const { matchedTransactionId } = checkDuplicate(tx, free().filter((item) => item.account === tx.account));
    const current = matchedTransactionId && profile.transactions.find((item) => item.id === matchedTransactionId);
    if (current) ask(key, tx, current, current);
  }

  return added.map(({ key, tx }) => items.get(key) ?? { kind: "add", key, profileId, tx });
}

/**
 * Porównuje paczkę z danymi komputera; niczego nie zapisuje. `accountMap` wskazuje konto zastępcze (id → id)
 * dla kont usuniętych na komputerze. Po jego zmianie przegląd trzeba powtórzyć, bo od konta zależą duplikaty.
 */
export function reviewPackage(state: AppState, incoming: ChangesPackage, accountMap: Record<string, string> = {}): PackageReview {
  const { phoneId, lastAccepted } = requireComputer(state);
  if (incoming.phoneId !== phoneId) return { status: "otherPhone" };
  if (incoming.after > lastAccepted) return { status: "gap" };
  if (incoming.upTo <= lastAccepted) return { status: "alreadyAccepted" };

  const items = incoming.profiles.flatMap(({ profileId, profileName, changes }): ReviewItem[] => {
    const fresh = foldChanges(changes.filter((change) => change.no > lastAccepted));
    if (fresh.length === 0) return [];
    const profile = state.profiles.find((item) => item.id === profileId);
    if (!profile) return [{ kind: "missingProfile", key: profileId, profileId, profileName, count: fresh.length }];

    const accountIds = new Set((profile.accounts || []).map((acc) => acc.id));
    const result: ReviewItem[] = [];
    const added: { key: string; tx: Transaction }[] = [];
    for (const change of fresh) {
      const key = `${profileId}|${change.entryId}`;
      const entry = change.entry && {
        ...change.entry,
        accountId: change.entry.accountId && (accountMap[change.entry.accountId] ?? change.entry.accountId),
        toAccountId: change.entry.toAccountId && (accountMap[change.entry.toAccountId] ?? change.entry.toAccountId)
      };
      const tx = entry && unpackEntry(entry, profile);
      const missingId = [entry?.accountId, entry?.toAccountId].find((id) => id && !accountIds.has(id));
      if (tx && entry && missingId) {
        const accountName = missingId === entry.accountId ? entry.tx.account : entry.tx.toAccount!;
        result.push({ kind: "missingAccount", key, profileId, tx, accountId: missingId, accountName });
        continue;
      }
      if (change.base === null) {
        added.push({ key, tx: tx! });
        continue;
      }
      const current = profile.transactions.find((item) => item.id === change.entryId) ?? null;
      const isUntouched = current !== null && entryFingerprint(current, profile) === change.base;
      if (!isUntouched) {
        // Usunięty na obu urządzeniach: nie ma czego rozstrzygać.
        if (current || tx) result.push({ kind: "conflict", key, profileId, tx, current });
      } else if (tx) result.push({ kind: "update", key, profileId, tx, current });
      else result.push({ kind: "remove", key, profileId, current });
    }
    return [...result, ...reviewAdded(profile, added, new Set(changes.map((change) => change.entryId)))];
  });
  return { status: "ok", upTo: incoming.upTo, items };
}

/** Pozycje, bez których paczki nie da się przyjąć: pytania bez odpowiedzi i wpisy bez konta. */
export function unresolvedItems(items: ReviewItem[], decisions: ReviewDecisions): ReviewItem[] {
  return items.filter((item) => {
    if (decisions.skipped?.has(item.key)) return false;
    return item.kind === "missingAccount" || (item.kind === "question" && decisions.same?.[item.key] === undefined);
  });
}

/** Zapisuje przegląd w stanie komputera i przyjmuje numery zmian. */
export function acceptReview(state: AppState, review: Extract<PackageReview, { status: "ok" }>, decisions: ReviewDecisions = {}): AppState {
  const exchange = requireComputer(state);
  if (unresolvedItems(review.items, decisions).length > 0) throw new Error("Przed przyjęciem odpowiedz na wszystkie pytania.");

  const profiles = state.profiles.map((profile) =>
    review.items
      .filter((item) => item.profileId === profile.id && !decisions.skipped?.has(item.key))
      .reduce((current, item) => applyItem(current, item, decisions), profile)
  );
  return { ...state, profiles, exchange: { ...exchange, lastAccepted: review.upTo } };
}

function applyItem(profile: Profile, item: ReviewItem, decisions: ReviewDecisions): Profile {
  switch (item.kind) {
    case "add":
    case "update":
      return putEntry(profile, item.tx.id, item.tx);
    case "remove":
      return putEntry(profile, item.current.id, null);
    case "question":
      return decisions.same?.[item.key] ? putEntry(profile, item.current.id, item.merged) : putEntry(profile, item.tx.id, item.tx);
    case "conflict":
      return decisions.usePhone?.has(item.key) ? putEntry(profile, (item.tx ?? item.current)!.id, item.tx) : profile;
    default:
      return profile;
  }
}

/** Stan do wysłania na telefon i dane komputera z nowym numerem wersji, który trzeba zapisać razem z plikiem. */
export function buildComputerState(state: AppState, createdAt: string): { state: AppState; content: ComputerState } {
  const exchange = requireComputer(state);
  const version = exchange.version + 1;
  const profiles = plaintextStateForExport(state).profiles.filter((profile) => !profile.is_demo);
  const { phoneId, lastAccepted, line } = exchange;
  return {
    state: { ...state, exchange: { ...exchange, version } },
    content: { phoneId, lastAccepted, line, version, createdAt, profiles }
  };
}

/**
 * Oznacza dane przywrócone z kopii albo po cofnięciu wymiany. Bez nowej `line` telefon uznałby cofnięty stan za
 * przestarzały plik i nie wysłał ponownie zmian, których komputer już nie ma.
 */
export function markRestored(restored: AppState, replaced: AppState, now: number): AppState {
  if (replaced.exchange?.role !== "computer") return restored;
  const { phoneId, line } = replaced.exchange;
  const saved = restored.exchange;
  // Kopia sprzed połączenia nie zna żadnej zmiany z tego telefonu.
  const lastAccepted = saved?.role === "computer" && saved.phoneId === phoneId ? saved.lastAccepted : 0;
  return { ...restored, exchange: { role: "computer", phoneId, lastAccepted, line: Math.max(now, line + 1), version: 0 } };
}
