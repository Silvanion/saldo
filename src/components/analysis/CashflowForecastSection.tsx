import React, { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Profile, RecurringRule } from "../../types";
import { calculateCashflowForecast, type EverydaySpending } from "../../services/cashflowForecast";
import { formatDate, formatMoney } from "../../utils";

const HORIZONS = [30, 60, 90] as const;
const MAX_EVENTS = 6;

const compactMoney = (value: number) => value.toLocaleString("pl-PL", { notation: "compact", maximumFractionDigits: 1 });
const shortDate = (isoDate: string) => `${Number(isoDate.slice(8, 10))}.${isoDate.slice(5, 7)}`;

const EVERYDAY_SOURCE: Record<EverydaySpending["basis"], string> = {
  limits: "według limitów budżetu",
  history: "według ostatnich pełnych miesięcy",
  both: "według limitów budżetu, a w kategoriach bez limitu według ostatnich pełnych miesięcy",
  none: ""
};

interface CashflowForecastSectionProps {
  profile: Profile;
  recurringRules?: RecurringRule[];
}

export function CashflowForecastSection({ profile, recurringRules = [] }: CashflowForecastSectionProps) {
  const currency = profile.currency || "PLN";
  const [horizon, setHorizon] = useState<(typeof HORIZONS)[number]>(30);
  const [showAllEvents, setShowAllEvents] = useState(false);
  const forecast = useMemo(() => calculateCashflowForecast(profile, recurringRules), [profile, recurringRules]);

  const summary = { 30: forecast.summary30, 60: forecast.summary60, 90: forecast.summary90 }[horizon];
  const points = forecast.timeline.slice(0, horizon + 1);
  const events = forecast.upcomingEvents.filter((event) => event.date <= summary.targetDate);
  const visibleEvents = showAllEvents ? events : events.slice(0, MAX_EVENTS);
  const hasIncome = events.some((event) => event.type === "income");
  const { monthlyAmount, basis } = forecast.everydaySpending;
  const money = (amount: number) => formatMoney(amount, currency);
  const lowest = summary.lowestPoint;

  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-6" id="cashflow-forecast-card" aria-labelledby="forecast-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="forecast-title" className="text-base font-semibold text-text-main">Prognoza salda</h3>
        <div className="flex gap-1" role="group" aria-label="Okres prognozy">
          {HORIZONS.map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={horizon === days}
              onClick={() => setHorizon(days)}
              id={`btn-horizon-${days}`}
              className={`min-h-12 cursor-pointer rounded-xl px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
                horizon === days ? "bg-brand-subtle text-brand" : "text-text-muted hover:bg-surface-2"
              }`}
            >
              {days} dni
            </button>
          ))}
        </div>
      </div>

      <dl className="mt-3 grid gap-2 sm:grid-cols-3 sm:gap-4">
        {[
          { id: "kpi-projected-balance", label: `Saldo ${formatDate(summary.targetDate)}`, value: summary.projectedBalance },
          { id: "kpi-lowest-balance", label: `Najniżej, ${formatDate(lowest.date)}`, value: lowest.amount },
          { id: "kpi-total-outflows", label: "Przewidywane wydatki", value: summary.totalExpenses }
        ].map((item) => (
          <div key={item.id} className="flex items-baseline justify-between gap-3 sm:block">
            <dt className="text-sm text-text-muted">{item.label}</dt>
            <dd id={item.id} className={`text-lg font-semibold tabular-nums sm:text-2xl ${item.value < 0 ? "text-danger" : "text-text-main"}`}>
              {money(item.value)}
            </dd>
          </div>
        ))}
      </dl>

      {forecast.hasRiskDip && summary.riskDaysCount > 0 && (
        <p
          id="forecast-warning"
          className={`mt-4 rounded-xl px-4 py-3 text-sm text-text-main ${lowest.amount < 0 ? "bg-danger-subtle" : "bg-warning-subtle"}`}
        >
          {lowest.amount < 0
            ? `Według prognozy ${formatDate(lowest.date)} zabraknie ${money(-lowest.amount)}.`
            : `Według prognozy saldo spadnie poniżej ${money(forecast.safetyBuffer)}, najniżej ${formatDate(lowest.date)}.`}
          {!hasIncome && " W prognozie nie ma żadnego przychodu: dodaj wypłatę jako regułę cykliczną w Ustawieniach."}
        </p>
      )}

      <div
        className="mt-4 h-56 w-full sm:h-64"
        role="img"
        aria-label={`Wykres salda: dziś ${money(forecast.currentBalance)}, najniżej ${money(lowest.amount)} ${formatDate(lowest.date)}, ${formatDate(summary.targetDate)} ${money(summary.projectedBalance)}`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--color-divider)" />
            <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: "var(--color-text-muted)", fontSize: 12 }} axisLine={false} tickLine={false} minTickGap={32} />
            <YAxis width={64} tick={{ fill: "var(--color-text-muted)", fontSize: 12 }} axisLine={false} tickLine={false} tickFormatter={compactMoney} />
            <ReferenceLine y={0} stroke="var(--color-text-muted)" />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const point = payload[0].payload as (typeof points)[number];
                return (
                  <div className="rounded-xl border border-border bg-surface p-3 text-sm shadow-lg">
                    <p className="text-text-muted">{formatDate(point.date)}</p>
                    <p className="font-semibold tabular-nums text-text-main">{money(point.projectedBalance)}</p>
                    {point.events.map((event) => (
                      <p key={event.id} className="tabular-nums text-text-muted">
                        {event.name}: {event.type === "income" ? "+" : "-"}{money(event.amount)}
                      </p>
                    ))}
                  </div>
                );
              }}
            />
            <Line type="stepAfter" dataKey="projectedBalance" stroke="var(--color-brand)" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <p className="mt-3 text-sm text-text-muted" id="forecast-basis">
        Prognoza dodaje do salda wpływy i odejmuje rachunki, raty i opłaty cykliczne.{" "}
        {basis === "none"
          ? "Nie ma w niej codziennych wydatków, bo brakuje limitów i historii pełnych miesięcy."
          : `Do tego codzienne wydatki, około ${money(monthlyAmount)} miesięcznie, ${EVERYDAY_SOURCE[basis]}.`}
      </p>

      <h4 className="mt-5 text-base font-semibold text-text-main">Zaplanowane w tym okresie</h4>
      {events.length === 0 ? (
        <p className="mt-1 text-sm text-text-muted">Brak rachunków, rat i wpływów cyklicznych.</p>
      ) : (
        <ul className="mt-1" id="forecast-events">
          {visibleEvents.map((event) => (
            <li key={event.id} className="flex items-center justify-between gap-3 border-t border-border py-3 first:border-t-0">
              <span className="min-w-0">
                <span className="block truncate text-base text-text-main">{event.name}</span>
                <span className="block text-sm text-text-muted">{formatDate(event.date)}</span>
              </span>
              <span className={`shrink-0 text-base font-semibold tabular-nums ${event.type === "income" ? "text-success" : "text-text-main"}`}>
                {event.type === "income" ? "+" : "-"}{money(event.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {events.length > MAX_EVENTS && (
        <button
          type="button"
          onClick={() => setShowAllEvents(!showAllEvents)}
          className="min-h-12 cursor-pointer rounded-lg text-sm font-medium text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
        >
          {showAllEvents ? "Pokaż mniej" : `Pokaż wszystkie (${events.length})`}
        </button>
      )}
    </section>
  );
}
