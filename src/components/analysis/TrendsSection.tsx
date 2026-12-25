import React, { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Profile } from "../../types";
import { getMonthlyFlows, getSpendingTrends } from "../../services/monthAnalysis";
import { formatMoney, getLocalDateIso, getMonthName } from "../../utils";
import { pluralize } from "../../utils/format";

const MAX_CHANGES = 6;
const cardClass = "rounded-xl border border-border bg-surface p-4 sm:p-6";

const monthLabel = (month: string) => `${getMonthName(Number(month.slice(5, 7)) - 1).slice(0, 3).toLowerCase()} ${month.slice(2, 4)}`;
const compactMoney = (value: number) => value.toLocaleString("pl-PL", { notation: "compact", maximumFractionDigits: 1 });
const months = (count: number) => pluralize(count, "miesiąc", "miesiące", "miesięcy");

export function TrendsSection({ profile }: { profile: Profile }) {
  const currency = profile.currency || "PLN";
  const todayIso = getLocalDateIso();
  const [category, setCategory] = useState("");
  const flows = useMemo(() => getMonthlyFlows(profile, todayIso), [profile, todayIso]);
  const trends = useMemo(() => getSpendingTrends(flows, todayIso), [flows, todayIso]);
  const categories = useMemo(
    () => [...new Set<string>(flows.flatMap((flow) => Object.keys(flow.byCategory)))].sort((a, b) => a.localeCompare(b, "pl")),
    [flows]
  );
  const selected = categories.includes(category) ? category : "";
  const points = flows.map((flow) => ({
    label: monthLabel(flow.month),
    income: flow.income,
    expense: selected ? flow.byCategory[selected] || 0 : flow.expense
  }));

  if (flows.length === 0) {
    return (
      <section className={cardClass}>
        <p className="text-base text-text-main">Trendy pojawią się po dodaniu pierwszych transakcji.</p>
      </section>
    );
  }

  return (
    <>
      <section className={cardClass} aria-labelledby="trends-chart-title" id="trends-chart-card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 id="trends-chart-title" className="text-base font-semibold text-text-main">
            {selected ? `Wydatki: ${selected}` : "Przychody i wydatki"}
          </h3>
          <select
            value={selected}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Kategoria na wykresie"
            id="select-trends-category"
            className="min-h-12 max-w-full cursor-pointer rounded-xl border border-border bg-surface px-3 text-base text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          >
            <option value="">Wszystkie kategorie</option>
            {categories.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
        {!selected && (
          <div className="mb-2 flex gap-4 text-sm text-text-muted" aria-hidden="true">
            <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-brand" />Przychody</span>
            <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-warning" />Wydatki</span>
          </div>
        )}
        <div className="h-60 w-full sm:h-72" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={points} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} barGap={2}>
              <CartesianGrid vertical={false} stroke="var(--color-divider)" />
              <XAxis dataKey="label" tick={{ fill: "var(--color-text-muted)", fontSize: 12 }} axisLine={false} tickLine={false} minTickGap={12} />
              <YAxis width={64} tick={{ fill: "var(--color-text-muted)", fontSize: 12 }} axisLine={false} tickLine={false} tickFormatter={compactMoney} />
              <Tooltip
                cursor={{ fill: "var(--color-surface-2)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const point = payload[0].payload as (typeof points)[number];
                  return (
                    <div className="rounded-xl border border-border bg-surface p-3 text-sm shadow-lg">
                      <p className="text-text-muted">{point.label}</p>
                      {!selected && <p className="tabular-nums text-text-main">Przychody: {formatMoney(point.income, currency)}</p>}
                      <p className="tabular-nums text-text-main">Wydatki: {formatMoney(point.expense, currency)}</p>
                    </div>
                  );
                }}
              />
              {!selected && <Bar dataKey="income" fill="var(--color-brand)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />}
              <Bar dataKey="expense" fill="var(--color-warning)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <details className="mt-3 text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center font-medium text-brand">Pokaż liczby</summary>
          <table className="w-full tabular-nums">
            <thead>
              <tr className="text-left text-text-muted">
                <th scope="col" className="py-1 font-medium">Miesiąc</th>
                {!selected && <th scope="col" className="py-1 text-right font-medium">Przychody</th>}
                <th scope="col" className="py-1 text-right font-medium">Wydatki</th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((point) => (
                <tr key={point.label} className="border-t border-border text-text-main">
                  <th scope="row" className="py-2 text-left font-normal">{point.label}</th>
                  {!selected && <td className="py-2 text-right">{formatMoney(point.income, currency)}</td>}
                  <td className="py-2 text-right">{formatMoney(point.expense, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        <p className="mt-2 text-sm text-text-muted">Ostatni słupek to trwający miesiąc, więc jest niepełny.</p>
      </section>

      <section className={cardClass} aria-labelledby="trends-average-title" id="trends-average-card">
        <h3 id="trends-average-title" className="text-base font-semibold text-text-main">Średnio w miesiącu</h3>
        {trends.recentMonths === 0 ? (
          <p className="mt-1 text-sm text-text-muted">Średnie policzymy po pierwszym pełnym miesiącu.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-text-muted">
              Z ostatnich pełnych miesięcy: {trends.recentMonths}. Trwający miesiąc się nie liczy.
            </p>
            <dl className="mt-4 grid gap-2 sm:grid-cols-3 sm:gap-4">
              {[
                { label: "Przychody", value: trends.income },
                { label: "Wydatki", value: trends.expense },
                { label: "Różnica", value: trends.income - trends.expense }
              ].map((item) => (
                <div key={item.label} className="flex items-baseline justify-between gap-3 sm:block">
                  <dt className="text-sm text-text-muted">{item.label}</dt>
                  <dd className={`text-lg font-semibold tabular-nums ${item.value < 0 ? "text-danger" : "text-text-main"}`}>
                    {formatMoney(item.value, currency)}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </section>

      <section className={cardClass} aria-labelledby="trends-changes-title" id="trends-changes-card">
        <h3 id="trends-changes-title" className="text-base font-semibold text-text-main">Co się zmienia</h3>
        {trends.earlierMonths === 0 ? (
          <p className="mt-1 text-sm text-text-muted">
            Porównanie wymaga co najmniej 4 pełnych miesięcy z wpisami. Na razie: {months(trends.recentMonths)}.
          </p>
        ) : trends.changes.length === 0 ? (
          <p className="mt-1 text-sm text-text-muted">Średnie wydatki w kategoriach są takie same jak wcześniej.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-text-muted">
              Średnia z 3 ostatnich pełnych miesięcy i {trends.earlierMonths === 1 ? "jeden wcześniejszy miesiąc" : `średnia z ${trends.earlierMonths} wcześniejszych`}.
              Rzadkie, duże wydatki też wpływają na wynik.
            </p>
            <ul className="mt-2">
              {trends.changes.slice(0, MAX_CHANGES).map((trend) => (
                <li key={trend.category} className="flex items-center justify-between gap-3 border-t border-border py-3 first:border-t-0">
                  <span className="min-w-0">
                    <span className="block truncate text-base font-medium text-text-main">{trend.category}</span>
                    <span className="block text-sm tabular-nums text-text-muted">
                      {formatMoney(trend.earlier, currency)} → {formatMoney(trend.recent, currency)}
                    </span>
                  </span>
                  <span className="shrink-0 text-base font-semibold tabular-nums text-text-main">
                    {trend.change > 0 ? "+" : ""}{formatMoney(trend.change, currency)}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
