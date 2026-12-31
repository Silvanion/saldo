import React from "react";
import type { BankAccount, SupportedCurrency } from "../../types";
import { getLocalDateIso } from "../../utils";
import { formatMoney } from "../../utils/format";

interface StatedBalanceQuestionProps {
  /** Różny dla każdego pytania, gdy w oknie jest ich kilka. */
  idPrefix?: string;
  account: BankAccount;
  currentBalance: number;
  /** null = nie wiadomo jeszcze, które operacje stan już obejmuje. */
  balanceAfter: number | null;
  currency: SupportedCurrency;
  balanceDate: string;
  coveredCount: number;
  onChange: (date: string) => void;
}

/** Ustala, które operacje z wyciągu podany stan konta już obejmuje. Bez daty import się nie zapisze. */
export function StatedBalanceQuestion({ idPrefix = "import", account, currentBalance, balanceAfter, currency, balanceDate, coveredCount, onChange }: StatedBalanceQuestionProps) {
  return (
    <section
      id={`${idPrefix}-stated-balance`}
      aria-labelledby={`${idPrefix}-stated-balance-title`}
      className={`shrink-0 space-y-2 rounded-xl border p-3 ${balanceDate ? "border-border bg-surface" : "border-warning/30 bg-warning-subtle"}`}
    >
      <h3 id={`${idPrefix}-stated-balance-title`} className="text-base font-semibold text-text-main">
        Stan konta „{account.name}”: {formatMoney(currentBalance, currency)}
      </h3>
      <label className="flex flex-wrap items-center gap-2 text-sm text-text-main">
        Obejmuje operacje do dnia
        <input
          id={`input-${idPrefix}-balance-date`}
          type="date"
          max={getLocalDateIso()}
          value={balanceDate}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-[44px] rounded-xl border border-border bg-surface px-3 text-sm text-text-main focus-visible:ring-2 focus-visible:ring-focus-ring md:min-h-[36px]"
        />
      </label>
      <p className="text-sm text-text-muted" aria-live="polite">
        {balanceAfter === null
          ? "Podaj dzień, z którego pochodzi ten stan. Bez tego starsze operacje policzyłyby się drugi raz."
          : (
            <>
              Operacje, które stan już obejmuje: {coveredCount}. Zapiszą się w historii, ale go nie zmienią.{" "}
              Po zapisie konto pokaże <strong className="font-semibold tabular-nums text-text-main" id={`${idPrefix}-balance-after`}>{formatMoney(balanceAfter, currency)}</strong>.
            </>
          )}
      </p>
    </section>
  );
}
