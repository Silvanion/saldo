import React from "react";
import type { Transaction } from "../../types";
import { formatMoney } from "../../utils/format";

export interface ManualMatchItem {
  rowId: string;
  entry: Transaction;
  /** Brak = użytkownik jeszcze nie odpowiedział. */
  answer?: "same" | "different";
}

interface ManualMatchQuestionsProps {
  matches: ManualMatchItem[];
  rows: Transaction[];
  onAnswer: (rowIds: string[], answer: "same" | "different") => void;
}

const BUTTON =
  "min-h-[44px] cursor-pointer rounded-xl border px-4 text-sm font-medium text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[36px] md:px-3";
const buttonClass = (isPressed: boolean) =>
  `${BUTTON} ${isPressed ? "border-brand bg-brand-subtle" : "border-border bg-surface hover:bg-surface-2"}`;

/** Pytania o wiersze wyciągu, które mogą być wpisami dodanymi wcześniej ręcznie. Bez odpowiedzi import się nie zapisze. */
export function ManualMatchQuestions({ matches, rows, onAnswer }: ManualMatchQuestionsProps) {
  if (matches.length === 0) return null;
  const unanswered = matches.filter((match) => !match.answer);

  return (
    <section aria-labelledby="manual-matches-title" className="shrink-0 space-y-3 rounded-xl border border-warning/30 bg-warning-subtle p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 id="manual-matches-title" className="text-base font-semibold text-text-main">Czy to te same operacje?</h3>
          <p className="text-sm text-text-muted">
            Masz już ręczne wpisy z taką samą kwotą. Połączony wpis dostanie datę i opis z banku, a zachowa Twoją kategorię.
          </p>
        </div>
        {unanswered.length > 1 && (
          <button type="button" onClick={() => onAnswer(unanswered.map((match) => match.rowId), "same")} className={buttonClass(false)}>
            Wszystkie są te same
          </button>
        )}
      </div>
      <ul className="space-y-2 custom-scrollbar md:max-h-72 md:overflow-y-auto">
        {matches.map(({ rowId, entry, answer }) => {
          const row = rows.find((tx) => tx.id === rowId);
          if (!row) return null;
          return (
            <li key={rowId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3">
              <dl className="grid min-w-0 flex-1 basis-56 grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-text-muted">Twój wpis</dt>
                <dd className="break-words text-text-main">{entry.name}, {entry.isoDate}</dd>
                <dt className="text-text-muted">Wyciąg</dt>
                <dd className="break-words text-text-main">{row.name}, {row.isoDate}</dd>
                <dt className="text-text-muted">Kwota</dt>
                <dd className="font-medium tabular-nums text-text-main">{formatMoney(row.amount, row.currency)}</dd>
              </dl>
              <div role="group" aria-label={`${entry.name} i ${row.name}`} className="flex gap-2">
                <button type="button" aria-pressed={answer === "same"} onClick={() => onAnswer([rowId], "same")} className={buttonClass(answer === "same")}>
                  Ta sama
                </button>
                <button type="button" aria-pressed={answer === "different"} onClick={() => onAnswer([rowId], "different")} className={buttonClass(answer === "different")}>
                  Inna
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {unanswered.length > 0 && (
        <p role="status" className="text-sm text-text-main">Bez odpowiedzi: {unanswered.length}. Import zapisze się po wyborze przy każdej parze.</p>
      )}
    </section>
  );
}
