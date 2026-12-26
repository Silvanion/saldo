import React, { useEffect } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type Variants } from "motion/react";
import { Check, FileText } from "lucide-react";
import { formatMoney } from "../../utils/format";

/**
 * Animowane ilustracje samouczka. Kwoty są przykładowe i zgadzają się rachunkowo.
 * Każda scena gra raz po wejściu. Przy „ogranicz ruch” od razu widać jej stan końcowy.
 */
const ease = [0.16, 1, 0.3, 1] as const;

const rise: Variants = {
  hidden: { opacity: 0, y: 8 },
  shown: (delay: number) => ({ opacity: 1, y: 0, transition: { duration: 0.35, delay, ease } })
};
const fade: Variants = {
  hidden: { opacity: 0 },
  shown: (delay: number) => ({ opacity: 1, transition: { duration: 0.35, delay } })
};
const growX: Variants = {
  hidden: { scaleX: 0 },
  shown: (delay: number) => ({ scaleX: 1, transition: { duration: 0.7, delay, ease } })
};
const draw: Variants = {
  hidden: { pathLength: 0 },
  shown: { pathLength: 1, transition: { duration: 1.2, delay: 0.2, ease: "easeInOut" } }
};

export function Scene({ children }: { children: React.ReactNode }) {
  const still = useReducedMotion();
  return (
    <motion.div initial={still ? false : "hidden"} animate="shown" className="flex h-full flex-col justify-center gap-2.5">
      {children}
    </motion.div>
  );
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
        <motion.p variants={fade} custom={2.2} className="text-sm text-hero-muted">
          Około {formatMoney(afterBills / TO_SPEND.days, currency)} dziennie przez {TO_SPEND.days} dni
        </motion.p>
        <svg viewBox="0 0 300 56" className="mt-2 w-full" fill="none">
          <motion.path variants={draw} d="M0 6H75V32H210V44H300" className="stroke-hero-accent" strokeWidth="2.5" />
        </svg>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        {[["Czynsz", TO_SPEND.rent, 0.6], ["Prąd", TO_SPEND.power, 1.7]].map(([name, value, delay]) => (
          <motion.div key={name} variants={rise} custom={delay} className={`${card} text-sm`}>
            <p className="text-text-muted">{name}</p>
            <p className="font-semibold tabular-nums">{formatMoney(-value, currency)}</p>
          </motion.div>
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
      <motion.div
        variants={{ hidden: { opacity: 0, y: -24 }, shown: { opacity: 1, y: 0, transition: { duration: 0.5, ease } } }}
        className="flex items-center gap-2 self-center rounded-xl border border-dashed border-brand/50 bg-brand-subtle px-3.5 py-2 text-sm font-semibold text-brand"
      >
        <FileText className="h-4 w-4" /> wyciąg z banku
      </motion.div>
      {ENTRIES.map((entry, i) => (
        <motion.div key={entry.name} variants={rise} custom={0.6 + i * 0.2} className={`${card} flex items-center justify-between gap-2`}>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{entry.name}</p>
            <motion.span
              variants={rise}
              custom={1.4 + i * 0.2}
              className="mt-0.5 inline-block rounded-full bg-surface-2 px-2 py-0.5 text-xs text-text-muted"
            >
              {entry.category}
            </motion.span>
          </div>
          <span className={`shrink-0 text-sm font-semibold tabular-nums ${entry.amount > 0 ? "text-success" : ""}`}>
            {formatMoney(entry.amount, currency)}
          </span>
        </motion.div>
      ))}
    </Scene>
  );
}

function PlanBar({ label, value, limit, currency, delay }: { label: string; value: number; limit: number; currency: string; delay: number }) {
  return (
    <motion.div variants={rise} custom={delay} className={`${card} text-sm`}>
      <div className="flex justify-between gap-2">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-text-muted">{formatMoney(value, currency)} z {formatMoney(limit, currency)}</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-offset">
        <motion.div variants={growX} custom={delay + 0.3} className="h-full origin-left rounded-full bg-brand" style={{ width: `${(value / limit) * 100}%` }} />
      </div>
    </motion.div>
  );
}

export function PlanScene({ currency }: { currency: string }) {
  return (
    <Scene>
      <PlanBar label="Żywność" value={630} limit={900} currency={currency} delay={0.1} />
      <motion.div variants={rise} custom={0.6} className={`${card} flex items-center justify-between gap-2 text-sm`}>
        <div>
          <p className="font-medium">Czynsz</p>
          <p className="tabular-nums text-text-muted">{formatMoney(1800, currency)}</p>
        </div>
        <motion.span variants={rise} custom={1.3} className="flex items-center gap-1.5 rounded-full bg-success-subtle px-2.5 py-1 font-semibold text-success">
          <Check className="h-4 w-4" /> Opłacone
        </motion.span>
      </motion.div>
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
          <motion.div key={item.label} variants={rise} custom={0.1 + i * 0.4}>
            <div className="flex justify-between gap-2">
              <span className="font-medium">{item.label}</span>
              <span className="tabular-nums text-text-muted">{formatMoney(item.value, currency)}</span>
            </div>
            <motion.div
              variants={growX}
              custom={0.2 + i * 0.4}
              className={`mt-1.5 h-2.5 origin-left rounded-full ${item.bar}`}
              style={{ width: `${(Math.abs(item.value) / WEALTH[0].value) * 100}%` }}
            />
          </motion.div>
        ))}
      </div>
      <motion.div variants={rise} custom={1.5} className="flex items-baseline justify-between gap-2 rounded-xl bg-hero px-3.5 py-3 text-white">
        <span className="text-sm">Majątek netto</span>
        <span className="text-xl font-bold tabular-nums">{formatMoney(WEALTH.reduce((sum, item) => sum + item.value, 0), currency)}</span>
      </motion.div>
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
          <motion.path variants={draw} d="M4 96L42 78L80 88L118 62L154 70L190 48" className="stroke-brand" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <motion.path variants={fade} custom={1.4} d="M190 48L226 56L262 38L296 24" className="stroke-brand" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 7" />
          {[[226, 56], [262, 38], [296, 24]].map(([x, y], i) => (
            <motion.circle key={x} variants={fade} custom={1.6 + i * 0.2} cx={x} cy={y} r="4" className="fill-brand" />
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
