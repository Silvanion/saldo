import React, { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Profile } from "../../types";
import { getNetWorthHistory } from "../../services/netWorthHistory";
import { generateNetWorthTimeline } from "../../services/netWorthCalculations";
import { formatDate, formatMoney, getLocalDateIso, getMonthName } from "../../utils";

const PERIODS = [
  { months: 6, label: "6 mies." },
  { months: 12, label: "12 mies." },
  { months: Infinity, label: "Całość" }
];

const monthLabel = (month: string) => `${getMonthName(Number(month.slice(5, 7)) - 1).slice(0, 3)} ${month.slice(2, 4)}`;
const compactMoney = (value: number) =>
  value.toLocaleString("pl-PL", { notation: "compact", maximumFractionDigits: 1 });

/**
 * Wykres majątku z zapisanych miesięcy. Dopóki jest tylko jeden, pokazuje to, co da się odtworzyć:
 * konta i inwestycje, bez długów i nieruchomości, których dawnych wartości Saldo nie zna.
 */
export function NetWorthHistoryCard({ profile }: { profile: Profile }) {
  const [period, setPeriod] = useState(12);
  const history = useMemo(() => getNetWorthHistory(profile, getLocalDateIso()), [profile]);
  const hasHistory = history.length > 1;
  const points = useMemo(
    () =>
      hasHistory
        ? history.slice(-Math.min(period, history.length)).map((point) => ({
            label: monthLabel(point.month),
            value: point.netWorth,
            assets: point.assets,
            liabilities: point.liabilities,
            isoDate: point.isoDate
          }))
        : generateNetWorthTimeline(profile, 6).map((point) => ({ label: monthLabel(point.date), value: point.assets })),
    [hasHistory, history, period, profile]
  );
  const currency = profile.currency;
  const first = points[0];
  const last = points[points.length - 1];

  return (
    <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5" id="net-worth-history">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-text-main">{hasHistory ? "Historia majątku" : "Konta i inwestycje"}</h3>
        {history.length > 6 && (
          <div className="flex gap-1" role="group" aria-label="Zakres wykresu">
            {PERIODS.map((item) => (
              <button
                key={item.label}
                type="button"
                aria-pressed={period === item.months}
                onClick={() => setPeriod(item.months)}
                className={`min-h-11 cursor-pointer rounded-xl px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
                  period === item.months ? "bg-brand-subtle text-brand" : "text-text-muted hover:bg-surface-2"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        className="h-56 w-full sm:h-64"
        role="img"
        aria-label={`Wykres od ${first.label} do ${last.label}: z ${formatMoney(first.value, currency)} na ${formatMoney(last.value, currency)}`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--color-divider)" />
            <XAxis dataKey="label" tick={{ fill: "var(--color-text-muted)", fontSize: 12 }} axisLine={false} tickLine={false} minTickGap={16} />
            <YAxis
              width={64}
              tick={{ fill: "var(--color-text-muted)", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={compactMoney}
            />
            <ReferenceLine y={0} stroke="var(--color-border)" />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const point = payload[0].payload as { value: number; assets?: number; liabilities?: number; isoDate?: string; label: string };
                return (
                  <div className="rounded-xl border border-border bg-surface p-3 text-sm shadow-lg">
                    <p className="text-text-muted">{point.isoDate ? `Stan z ${formatDate(point.isoDate)}` : point.label}</p>
                    <p className="font-semibold tabular-nums text-text-main">{formatMoney(point.value, currency)}</p>
                    {point.assets !== undefined && point.liabilities !== undefined && (
                      <p className="tabular-nums text-text-muted">
                        {formatMoney(point.assets, currency)} minus {formatMoney(point.liabilities, currency)}
                      </p>
                    )}
                  </div>
                );
              }}
            />
            <Area
              type="linear"
              dataKey="value"
              stroke="var(--color-brand)"
              strokeWidth={2}
              fill="var(--color-brand-subtle)"
              dot={hasHistory && points.length <= 12 ? { r: 3, fill: "var(--color-brand)", strokeWidth: 0 } : false}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <p className="mt-3 text-sm text-text-muted">
        {hasHistory
          ? "Każdy miesiąc to ostatni stan znany aplikacji w tym miesiącu."
          : "Długów i nieruchomości tu nie ma, bo Saldo nie zna ich dawnych wartości. Od tego miesiąca zapisuje cały majątek, więc prawdziwa historia zacznie się w przyszłym."}
      </p>
    </section>
  );
}
