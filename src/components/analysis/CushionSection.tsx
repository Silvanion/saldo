import React, { useMemo, useState } from "react";
import type { Profile } from "../../types";
import { calculateEmergencySimulator } from "../../services/budgetCalculations";
import { formatMoney, getLocalDateIso } from "../../utils";
import { pluralize } from "../../utils/format";

const TARGETS = [3, 6, 12] as const;

export function CushionSection({ profile }: { profile: Profile }) {
  const currency = profile.currency || "PLN";
  const todayIso = getLocalDateIso();
  const [target, setTarget] = useState<(typeof TARGETS)[number]>(6);
  const cushion = useMemo(
    () => calculateEmergencySimulator(profile, new Date(`${todayIso}T12:00:00`), target),
    [profile, todayIso, target]
  );
  const money = (amount: number) => formatMoney(amount, currency);

  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-6" aria-labelledby="cushion-title" id="cushion-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="cushion-title" className="text-base font-semibold text-text-main">Poduszka finansowa</h3>
        <div className="flex gap-1" role="group" aria-label="Na ile miesięcy ma wystarczyć">
          {TARGETS.map((months) => (
            <button
              key={months}
              type="button"
              aria-pressed={target === months}
              onClick={() => setTarget(months)}
              className={`min-h-12 cursor-pointer rounded-xl px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
                target === months ? "bg-brand-subtle text-brand" : "text-text-muted hover:bg-surface-2"
              }`}
            >
              {months} mies.
            </button>
          ))}
        </div>
      </div>

      {cushion.status === "no_data" ? (
        <p className="mt-2 text-sm text-text-muted">Policzymy ją po dodaniu wydatków, bo zależy od ich średniej.</p>
      ) : (
        <>
          <p className="mt-2 text-base text-text-main">
            <strong className="text-2xl font-semibold tabular-nums">{money(cushion.currentLiquidCapital)}</strong>{" "}
            <span className="tabular-nums text-text-muted">z {money(cushion.requiredCapital)}</span>
          </p>
          <div
            className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-label="Postęp budowy poduszki finansowej"
            aria-valuenow={cushion.progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="h-full rounded-full bg-brand" style={{ width: `${cushion.progressPercent}%` }} />
          </div>
          <p className="mt-3 text-sm text-text-main" id="cushion-status">
            {cushion.status === "completed" && `Dostępne środki wystarczą na co najmniej ${pluralize(target, "miesiąc", "miesiące", "miesięcy")} średnich wydatków.`}
            {cushion.status === "on_track" &&
              `Brakuje ${money(cushion.shortfall)}. Przy średniej nadwyżce ${money(cushion.averageMonthlySavings)} miesięcznie zajmie to około ${pluralize(cushion.monthsToTarget || 0, "miesiąca", "miesięcy", "miesięcy")}.`}
            {cushion.status === "no_savings" && `Brakuje ${money(cushion.shortfall)}, a w ostatnich miesiącach nie było nadwyżki.`}
            {cushion.status === "deficit" &&
              `Brakuje ${money(cushion.shortfall)}, a wydatki przekraczały przychody średnio o ${money(-cushion.averageMonthlySavings)} miesięcznie.`}
          </p>
          <p className="mt-1 text-sm text-text-muted">
            Średnie wydatki: {money(cushion.monthlyBurnRate)} miesięcznie. Dostępne środki to saldo wszystkich kont, razem z odłożonym na cele, i inwestycje oznaczone jako poduszka.
          </p>
        </>
      )}
    </section>
  );
}
