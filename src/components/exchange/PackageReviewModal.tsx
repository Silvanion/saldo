import React, { useMemo, useRef, useState } from "react";
import { useApp } from "../../app/providers/AppContext";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import { useScrollLock } from "../../hooks/useScrollLock";
import { findUndatedBalances, reviewPackage, unresolvedItems, type ChangesPackage, type PackageReview, type ReviewDecisions, type ReviewItem } from "../../services/exchange/computer";
import { formatExchangeTime } from "../../services/exchange/transfer";
import type { AppState, Transaction } from "../../types";
import { countEntries, formatMoney } from "../../utils/format";
import { StatedBalanceQuestion } from "../transactions/StatedBalanceQuestion";
import { fieldClass, primaryButtonClass, secondaryButtonClass } from "../settings/settingsUi";

interface PackageReviewModalProps {
  incoming: ChangesPackage;
  /** Przyjęcie planu z telefonu: dane telefonu, do których dochodzą wpisy z komputera. */
  base?: AppState;
  onClose: () => void;
  onAccept: (review: Extract<PackageReview, { status: "ok" }>, decisions: ReviewDecisions) => Promise<void>;
}

type Kind = ReviewItem["kind"];
type ItemOf<K extends Kind> = Extract<ReviewItem, { kind: K }>;

const choiceClass = (isPressed: boolean) =>
  `min-h-11 cursor-pointer rounded-xl border px-4 text-sm font-medium text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${isPressed ? "border-brand bg-brand-subtle" : "border-border bg-surface hover:bg-surface-2"}`;

const signed = (tx: Transaction) => `${tx.type === "expense" ? "−" : tx.type === "income" ? "+" : ""}${formatMoney(tx.amount, tx.currency)}`;

function Entry({ tx, label }: { tx: Transaction | null; label?: string }) {
  return (
    <span className="block min-w-0 text-base text-text-main">
      {label && <span className="block text-sm text-text-muted">{label}</span>}
      {tx ? (
        <>
          <span className="break-words font-medium">{tx.name}</span> <span className="whitespace-nowrap font-medium tabular-nums">{signed(tx)}</span>
          <span className="block text-sm text-text-muted">{tx.isoDate}, {tx.category}, {tx.account}{tx.toAccount ? ` → ${tx.toAccount}` : ""}</span>
        </>
      ) : "Wpis usunięty"}
    </span>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="text-base font-semibold text-text-main">{title}</h3>
      {hint && <p className="mt-0.5 text-sm text-text-muted">{hint}</p>}
      <ul className="mt-2 divide-y divide-border/60 rounded-xl border border-border/70">{children}</ul>
    </section>
  );
}

/** Lista zmian z telefonu do sprawdzenia. Dopóki użytkownik jej nie przyjmie, dane komputera się nie zmieniają. */
export function PackageReviewModal({ incoming, base, onClose, onAccept }: PackageReviewModalProps) {
  const { state: ownState } = useApp();
  const state = base ?? ownState;
  const isPlan = base !== undefined;
  // W przeglądzie planu role są odwrócone: dochodzą wpisy z komputera, a zostają te z telefonu.
  const [incomingLabel, ownLabel] = isPlan ? ["Komputer", "Telefon"] : ["Telefon", "Komputer"];
  const ref = useRef<HTMLDivElement>(null);
  useScrollLock(true);
  useFocusTrap(ref, true, onClose);
  const { busy, error, run } = useAsyncAction();
  const [accountMap, setAccountMap] = useState<Record<string, string>>({});
  const [same, setSame] = useState<Record<string, boolean>>({});
  const [usePhone, setUsePhone] = useState<Set<string>>(new Set());
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [balanceDays, setBalanceDays] = useState<Record<string, string>>(() => Object.assign({}, ...incoming.profiles.map((item) => item.balanceDays)));

  const review = useMemo(() => reviewPackage(state, incoming, accountMap), [state, incoming, accountMap]);
  if (review.status !== "ok") return null;

  const of = <K extends Kind>(kind: K) => review.items.filter((item): item is ItemOf<K> => item.kind === kind);
  const decisions: ReviewDecisions = { same, usePhone, skipped, balanceDays };
  const unresolved = unresolvedItems(review.items, decisions);
  const balances = unresolved.length === 0 ? findUndatedBalances(state, review.items, decisions) : [];
  const isDayMissing = balances.some((item) => item.balanceAfter === null);
  const toggle = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, key: string, isOn: boolean) =>
    setter((current) => {
      const next = new Set(current);
      if (isOn) next.add(key);
      else next.delete(key);
      return next;
    });

  const profileName = (id: string) => (state.profiles.length > 1 ? state.profiles.find((profile) => profile.id === id)?.name : undefined);
  const withoutAccount = of("missingAccount");
  const missingAccounts = withoutAccount.filter((item, index) =>
    withoutAccount.findIndex((other) => other.profileId === item.profileId && other.accountId === item.accountId) === index
  );
  const checkable = (item: ReviewItem, content: React.ReactNode) => (
    <li key={item.key}>
      <label className="flex cursor-pointer items-start gap-3 p-3">
        <input type="checkbox" checked={!skipped.has(item.key)} onChange={(e) => toggle(setSkipped, item.key, !e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-brand" />
        <span className="min-w-0 flex-1">
          {profileName(item.profileId) && <span className="block text-sm text-text-muted">{profileName(item.profileId)}</span>}
          {content}
        </span>
      </label>
    </li>
  );
  const adds = of("add");
  const updates = of("update");
  const removals = of("remove");
  const questions = of("question");
  const conflicts = of("conflict");
  const duplicates = of("duplicate");
  const missingProfiles = of("missingProfile");
  const openQuestions = questions.filter((item) => same[item.key] === undefined);

  return (
    <div className="dialog-backdrop z-[100]">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="exchange-review-title" id="exchange-review-modal" className="dialog-panel flex max-w-2xl flex-col overflow-hidden border border-border bg-surface">
        <header className="shrink-0 border-b border-border/70 p-5">
          <h2 id="exchange-review-title" className="text-xl font-semibold text-text-main">{isPlan ? "Wpisy z komputera" : "Zmiany z telefonu"}</h2>
          <p className="mt-1 text-sm text-text-muted">
            {isPlan
              ? "Dojdą do planu z telefonu. Odznaczone znikną z komputera."
              : `Wysłane ${formatExchangeTime(incoming.createdAt)}. Odznaczonych komputer nie zapisze i nie zapyta o nie ponownie.`}
          </p>
        </header>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5">
          {review.items.length === 0 && <p className="text-base text-text-main">{isPlan ? "Z komputera nie ma nic do dodania. Przyjmij, żeby zastąpić plan." : "Telefon nie ma nic do dodania. Przyjmij paczkę, żeby potwierdzić jej numer."}</p>}

          {missingAccounts.length > 0 && (
            <Section title="Na które konto?" hint={`Tych kont nie ma ${isPlan ? "w planie z telefonu" : "na komputerze"}. Wybór obejmie wszystkie ich wpisy.`}>
              {missingAccounts.map((item) => {
                const accounts = state.profiles.find((profile) => profile.id === item.profileId)?.accounts || [];
                const keys = withoutAccount.filter((other) => other.accountId === item.accountId && other.profileId === item.profileId).map((other) => other.key);
                return (
                  <li key={item.accountId} className="p-3">
                    <label className="block text-base font-medium text-text-main">
                      {item.accountName} <span className="font-normal text-text-muted">({countEntries(keys.length)})</span>
                      <select
                        className={`${fieldClass} mt-1`}
                        value={keys.every((key) => skipped.has(key)) ? "skip" : ""}
                        onChange={(e) => {
                          const { value } = e.target;
                          setSkipped((current) => new Set(value === "skip" ? [...current, ...keys] : [...current].filter((key) => !keys.includes(key))));
                          if (value && value !== "skip") setAccountMap((current) => ({ ...current, [item.accountId]: value }));
                        }}
                      >
                        <option value="">Wybierz konto</option>
                        {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                        <option value="skip">Nie przyjmuj tych wpisów</option>
                      </select>
                    </label>
                  </li>
                );
              })}
            </Section>
          )}

          {questions.length > 0 && (
            <Section title="Czy to te same operacje?" hint="Kwota się zgadza. Ta sama operacja zostanie jednym wpisem.">
              {openQuestions.length > 1 && (
                <li className="p-3">
                  <button type="button" onClick={() => setSame((current) => ({ ...current, ...Object.fromEntries(openQuestions.map((item) => [item.key, true])) }))} className={choiceClass(false)}>
                    Wszystkie są te same
                  </button>
                </li>
              )}
              {questions.map((item) => (
                <li key={item.key} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="min-w-0 flex-1 basis-64 space-y-2">
                    <Entry label={incomingLabel} tx={item.tx} />
                    <Entry label={ownLabel} tx={item.current} />
                  </div>
                  <div role="group" aria-label={`${item.tx.name} i ${item.current.name}`} className="flex gap-2">
                    <button type="button" aria-pressed={same[item.key] === true} onClick={() => setSame((current) => ({ ...current, [item.key]: true }))} className={choiceClass(same[item.key] === true)}>Ta sama</button>
                    <button type="button" aria-pressed={same[item.key] === false} onClick={() => setSame((current) => ({ ...current, [item.key]: false }))} className={choiceClass(same[item.key] === false)}>Inna</button>
                  </div>
                </li>
              ))}
            </Section>
          )}

          {conflicts.length > 0 && (
            <Section title="Zmienione na obu urządzeniach" hint="Zostaje wersja z komputera, chyba że wybierzesz inaczej.">
              {conflicts.map((item) => {
                const isPhone = usePhone.has(item.key);
                return (
                  <li key={item.key} className="flex flex-wrap items-center justify-between gap-3 p-3">
                    <div className="min-w-0 flex-1 basis-64 space-y-2">
                      <Entry label="Telefon" tx={item.tx} />
                      <Entry label="Komputer" tx={item.current} />
                    </div>
                    <div role="group" aria-label={`Wersja wpisu ${(item.current ?? item.tx)?.name}`} className="flex gap-2">
                      <button type="button" aria-pressed={!isPhone} onClick={() => toggle(setUsePhone, item.key, false)} className={choiceClass(!isPhone)}>Z komputera</button>
                      <button type="button" aria-pressed={isPhone} onClick={() => toggle(setUsePhone, item.key, true)} className={choiceClass(isPhone)}>Z telefonu</button>
                    </div>
                  </li>
                );
              })}
            </Section>
          )}

          {adds.length > 0 && <Section title={`Nowe (${adds.length})`}>{adds.map((item) => checkable(item, <Entry tx={item.tx} />))}</Section>}
          {updates.length > 0 && (
            <Section title={`Poprawione w telefonie (${updates.length})`}>
              {updates.map((item) => checkable(item, <span className="block space-y-2"><Entry label="Było" tx={item.current} /><Entry label="Będzie" tx={item.tx} /></span>))}
            </Section>
          )}
          {removals.length > 0 && <Section title={`Usunięte w telefonie (${removals.length})`}>{removals.map((item) => checkable(item, <Entry tx={item.current} />))}</Section>}
          {missingProfiles.map((item) => (
            <p key={item.key} className="text-sm text-text-main">Profilu „{item.profileName}” nie ma na komputerze. Pominiemy z niego: {countEntries(item.count)}.</p>
          ))}
          {duplicates.length > 0 && <p className="text-sm text-text-muted">Pominięte, bo {isPlan ? "telefon" : "komputer"} już je ma: {countEntries(duplicates.length)}.</p>}
          {balances.map((item) => (
            <StatedBalanceQuestion
              key={item.account.id}
              idPrefix={`exchange-${item.account.id}`}
              account={item.account}
              currentBalance={item.currentBalance}
              balanceAfter={item.balanceAfter}
              currency={item.currency}
              balanceDate={balanceDays[item.account.id] ?? ""}
              coveredCount={item.coveredCount}
              onChange={(day) => setBalanceDays((current) => ({ ...current, [item.account.id]: day }))}
            />
          ))}
        </div>

        <footer className="shrink-0 border-t border-border/70 p-5">
          {unresolved.length > 0 && <p role="status" className="mb-3 text-sm text-text-main">Do wyjaśnienia: {countEntries(unresolved.length)}. Przyjmiesz zmiany po odpowiedzi na wszystkie pytania.</p>}
          {error && <p role="alert" className="mb-3 text-sm text-danger">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onClose} className={secondaryButtonClass}>Anuluj</button>
            <button type="button" id="btn-exchange-accept" disabled={busy || unresolved.length > 0 || isDayMissing} onClick={() => void run(() => onAccept(review, decisions))} className={primaryButtonClass}>{isPlan ? "Zastąp plan" : "Przyjmij zmiany"}</button>
          </div>
        </footer>
      </div>
    </div>
  );
}
