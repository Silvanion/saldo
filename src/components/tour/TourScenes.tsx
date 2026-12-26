import React, { useEffect, type CSSProperties } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { Check, FileText } from "lucide-react";
import { formatMoney } from "../../utils/format";

/**
 * Animowane ilustracje samouczka. Kwoty są przykładowe i zgadzają się rachunkowo.
 * Ruch jest w CSS (klasy `tour-*` w index.css): każda scena gra raz po wejściu, a przy „ogranicz ruch”
 * od razu widać jej stan końcowy.
 */
const after = (seconds: number): CSSProperties => ({ animationDelay: `${seconds}s` });

function Scene({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full flex-col justify-center gap-2.5">{children}</div>;
}

const card = "rounded-xl border border-border/70 bg-surface px-3.5 py-2.5";

const TO_SPEND = { balance: 5400, rent: 1800, power: 240, days: 14 };
const afterRent = TO_SPEND.balance - TO_SPEND.rent;
const afterBills = afterRent - TO_SPEND.power;

export function StartScene({ currency }: { currency: string }) {
  const still = useReducedMotion();
  const amount = useMotionValue(still ? afterBills : TO_SPEND.balance);
  const text = useTransform(amount, (value) => formatMoney(Math.round(value), currency));

  useEffect(() => {
    if (still) return;
    const controls = animate(amount, [TO_SPEND.balance, TO_SPEND.balance, afterRent, afterRent, afterBills], {
      duration: 2.4,
      times: [0, 0.25, 0.45, 0.7, 0.9]
    });
    return () => controls.stop();
  }, [amount, still]);

  return (
    <Scene>
      <div className="rounded-2xl bg-hero p-4 text-white">
        <p className="text-sm">Do wypłaty możesz wydać</p>
        <motion.p className="text-3xl font-bold tabular-nums">{text}</motion.p>
        <p className="tour-fade text-sm text-hero-muted" style={after(2.2)}>
          Około {formatMoney(afterBills / TO_SPEND.days, currency)} dziennie przez {TO_SPEND.days} dni
        </p>
        <svg viewBox="0 0 300 56" className="mt-2 w-full" fill="none">
          <path pathLength={1} d="M0 6H75V32H210V44H300" className="tour-draw stroke-hero-accent" strokeWidth="2.5" />
        </svg>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        {[
          { name: "Czynsz", value: TO_SPEND.rent, delay: 0.6 },
          { name: "Prąd", value: TO_SPEND.power, delay: 1.7 }
        ].map(({ name, value, delay }) => (
          <div key={name} className={`tour-rise ${card} text-sm`} style={after(delay)}>
            <p className="text-text-muted">{name}</p>
            <p className="font-semibold tabular-nums">{formatMoney(-value, currency)}</p>
          </div>
        ))}
      </div>
    </Scene>
  );
}

const ENTRIES = [
  { name: "Wynagrodzenie", amount: 6200, category: "💰 Wynagrodzenie" },
  { name: "Piekarnia pod Lipą", amount: -24.5, category: "🛒 Żywność" },
  { name: "Apteka na rogu", amount: -67, category: "💊 Zdrowie" }
];

export function TransactionsScene({ currency }: { currency: string }) {
  return (
    <Scene>
      <div className="tour-drop flex items-center gap-2 self-center rounded-xl border border-dashed border-brand/50 bg-brand-subtle px-3.5 py-2 text-sm font-semibold text-brand">
        <FileText className="h-4 w-4" /> wyciąg z banku
      </div>
      {ENTRIES.map((entry, i) => (
        <div key={entry.name} className={`tour-rise ${card} flex items-center justify-between gap-2`} style={after(0.6 + i * 0.2)}>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{entry.name}</p>
            <span
              className="tour-rise mt-0.5 inline-block rounded-full bg-surface-2 px-2 py-0.5 text-xs text-text-muted"
              style={after(1.4 + i * 0.2)}
            >
              {entry.category}
            </span>
          </div>
          <span className={`shrink-0 text-sm font-semibold tabular-nums ${entry.amount > 0 ? "text-success" : ""}`}>
            {formatMoney(entry.amount, currency)}
          </span>
        </div>
      ))}
    </Scene>
  );
}

function PlanBar({ label, value, limit, currency, delay }: { label: string; value: number; limit: number; currency: string; delay: number }) {
  return (
    <div className={`tour-rise ${card} text-sm`} style={after(delay)}>
      <div className="flex justify-between gap-2">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-text-muted">{formatMoney(value, currency)} z {formatMoney(limit, currency)}</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-offset">
        <div className="tour-grow h-full rounded-full bg-brand" style={{ ...after(delay + 0.3), width: `${(value / limit) * 100}%` }} />
      </div>
    </div>
  );
}

export function PlanScene({ currency }: { currency: string }) {
  return (
    <Scene>
      <PlanBar label="Żywność" value={630} limit={900} currency={currency} delay={0.1} />
      <div className={`tour-rise ${card} flex items-center justify-between gap-2 text-sm`} style={after(0.6)}>
        <div>
          <p className="font-medium">Czynsz</p>
          <p className="tabular-nums text-text-muted">{formatMoney(1800, currency)}</p>
        </div>
        <span className="tour-rise flex items-center gap-1.5 rounded-full bg-success-subtle px-2.5 py-1 font-semibold text-success" style={after(1.3)}>
          <Check className="h-4 w-4" /> Opłacone
        </span>
      </div>
      <PlanBar label="Wakacje" value={3000} limit={6000} currency={currency} delay={1.1} />
    </Scene>
  );
}

const WEALTH = [
  { label: "Mieszkanie", value: 420000, bar: "bg-brand" },
  { label: "Konta i inwestycje", value: 60000, bar: "bg-brand" },
  { label: "Kredyt", value: -300000, bar: "bg-warning" }
];

export function WealthScene({ currency }: { currency: string }) {
  return (
    <Scene>
      <div className={`${card} space-y-3 text-sm`}>
        {WEALTH.map((item, i) => (
          <div key={item.label} className="tour-rise" style={after(0.1 + i * 0.4)}>
            <div className="flex justify-between gap-2">
              <span className="font-medium">{item.label}</span>
              <span className="tabular-nums text-text-muted">{formatMoney(item.value, currency)}</span>
            </div>
            <div
              className={`tour-grow mt-1.5 h-2.5 rounded-full ${item.bar}`}
              style={{ ...after(0.2 + i * 0.4), width: `${(Math.abs(item.value) / WEALTH[0].value) * 100}%` }}
            />
          </div>
        ))}
      </div>
      <div className="tour-rise flex items-baseline justify-between gap-2 rounded-xl bg-hero px-3.5 py-3 text-white" style={after(1.5)}>
        <span className="text-sm">Majątek netto</span>
        <span className="text-xl font-bold tabular-nums">{formatMoney(WEALTH.reduce((sum, item) => sum + item.value, 0), currency)}</span>
      </div>
    </Scene>
  );
}

export function AnalysisScene() {
  return (
    <Scene>
      <div className={card}>
        <p className="text-sm font-medium">Saldo kont</p>
        <svg viewBox="0 0 300 130" className="mt-2 w-full" fill="none">
          <path d="M0 122H300" className="stroke-border" />
          <path d="M190 8V122" className="stroke-border" strokeDasharray="3 4" />
          <path pathLength={1} d="M4 96L42 78L80 88L118 62L154 70L190 48" className="tour-draw stroke-brand" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M190 48L226 56L262 38L296 24" className="tour-fade stroke-brand" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 7" style={after(1.4)} />
          {[[226, 56], [262, 38], [296, 24]].map(([x, y], i) => (
            <circle key={x} cx={x} cy={y} r="4" className="tour-fade fill-brand" style={after(1.6 + i * 0.2)} />
          ))}
        </svg>
        <div className="mt-1 flex justify-between text-xs text-text-muted">
          <span>Ostatnie miesiące</span>
          <span>Prognoza na 90 dni</span>
        </div>
      </div>
    </Scene>
  );
}
