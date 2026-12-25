import React, { useMemo } from "react";
import type { Profile, RecurringRule } from "../../types";
import { getFinancialHealthSummary, type HealthPillar } from "../../services/financialHealth";

const MAX_ALERTS = 4;

const PILLAR_STATUS: Record<HealthPillar["status"], { label: string; className: string }> = {
  good: { label: "dobrze", className: "text-success" },
  fair: { label: "średnio", className: "text-warning" },
  poor: { label: "słabo", className: "text-danger" },
  insufficient_data: { label: "brak danych", className: "text-text-muted" }
};

interface FinancialHealthSectionProps {
  profile: Profile;
  recurringRules?: RecurringRule[];
}

export function FinancialHealthSection({ profile, recurringRules = [] }: FinancialHealthSectionProps) {
  const health = useMemo(() => getFinancialHealthSummary(profile, recurringRules), [profile, recurringRules]);
  const { budget, payments, liquidity, fixedCosts } = health.pillars;
  const alerts = health.alerts.filter((alert) => alert.severity !== "positive").slice(0, MAX_ALERTS);

  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-6" id="financial-health-card" aria-labelledby="health-title">
      <h3 id="health-title" className="text-base font-semibold text-text-main">Kondycja finansowa</h3>
      {health.score === null ? (
        <p className="mt-1 text-sm text-text-muted">Ocena pojawi się po dodaniu transakcji. Rachunki i limity budżetu ją uzupełnią.</p>
      ) : (
        <>
          <p className="mt-1 text-text-main">
            <strong className="text-3xl font-semibold tabular-nums" id="financial-health-score">{health.score}</strong>{" "}
            <span className="text-text-muted">na 100, {health.gradeLabel.toLowerCase()}</span>
          </p>
          <ul className="mt-3">
            {[budget, payments, liquidity, fixedCosts].map((pillar) => (
              <li key={pillar.key} className="flex items-center justify-between gap-3 border-t border-border py-3 first:border-t-0">
                <span className="min-w-0">
                  <span className="block text-base font-medium text-text-main">{pillar.name}</span>
                  <span className="block text-sm text-text-muted">{pillar.summary}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-base font-semibold tabular-nums text-text-main">{pillar.score}/{pillar.maxScore}</span>
                  <span className={`block text-sm font-medium ${PILLAR_STATUS[pillar.status].className}`}>{PILLAR_STATUS[pillar.status].label}</span>
                </span>
              </li>
            ))}
          </ul>
          {alerts.length > 0 && (
            <>
              <h4 className="mt-3 text-base font-semibold text-text-main">Wymaga uwagi</h4>
              <ul className="mt-2 space-y-2" id="health-alerts">
                {alerts.map((alert) => (
                  <li key={alert.id} className={`rounded-xl px-4 py-3 text-sm ${alert.severity === "critical" ? "bg-danger-subtle" : "bg-warning-subtle"}`}>
                    <p className="font-medium text-text-main">{alert.title}</p>
                    <p className="text-text-main">{alert.description}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
          <details className="mt-3 text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium text-brand">Jak to liczymy?</summary>
            <p className="text-text-muted">
              Cztery obszary po 25 punktów: limity budżetu, terminowość rachunków, najniższe saldo w ciągu 30 dni i udział kosztów stałych w przychodach.
              Gdy ma zabraknąć pieniędzy na opłaty, wynik nie przekroczy 69. Progi i wagi to założenia Saldo, a nie uznany wskaźnik finansowy.
            </p>
          </details>
        </>
      )}
    </section>
  );
}
