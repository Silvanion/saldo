import type { AppState, Profile, Transaction } from "../types";
import { getLocalDateIso } from "../utils";
import { createEmptyState } from "../utils/stateMigration";

const MAIN = "Konto osobiste";
const SAVINGS = "Konto oszczędnościowe";
const CARD = "Karta kredytowa";
const MONTHS_OF_HISTORY = 6;

type Entry = [day: number, name: string, category: string, icon: string, amount: number, account?: string];

const MONTHLY_EXPENSES: Entry[] = [
  [1, "Czynsz administracyjny", "Dom i rachunki", "🏠", 780],
  [3, "Biedronka", "Żywność", "🛒", 142.37],
  [5, "Rata kredytu hipotecznego", "Kredyt hipoteczny", "🏦", 2650],
  [6, "Stacja paliw", "Transport", "🚗", 231.4],
  [7, "Lidl", "Żywność", "🛒", 118.92],
  [8, "Prąd i gaz", "Dom i rachunki", "🏠", 264.18],
  [9, "Internet i telefon", "Dom i rachunki", "🏠", 119.98],
  [11, "Biedronka", "Żywność", "🛒", 96.45],
  [13, "Restauracja", "Rozrywka", "🎬", 138, CARD],
  [15, "Streaming wideo", "Rozrywka", "🎬", 49, CARD],
  [16, "Lidl", "Żywność", "🛒", 187.6],
  [18, "Apteka", "Zdrowie", "❤️", 63.2],
  [19, "Stacja paliw", "Transport", "🚗", 208.75],
  [20, "Siłownia", "Rozrywka", "🎬", 139, CARD],
  [22, "Targ warzywny", "Żywność", "🛒", 74.3],
  [24, "Kino", "Rozrywka", "🎬", 62, CARD],
  [27, "Biedronka", "Żywność", "🛒", 156.81]
];

/** Zmyślony profil do trybu demonstracyjnego. Daty liczą się od `now`, żeby każdy ekran miał świeże dane. */
export function createDemoState(now = new Date()): AppState {
  const today = getLocalDateIso(now);
  const date = (monthOffset: number, day: number) => getLocalDateIso(new Date(now.getFullYear(), now.getMonth() + monthOffset, day));
  const inDays = (days: number) => getLocalDateIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));

  const transactions: Transaction[] = [];
  for (let i = 1 - MONTHS_OF_HISTORY; i <= 0; i++) {
    const add = (day: number, patch: Omit<Transaction, "id" | "isoDate" | "currency">) =>
      transactions.push({ id: `demo-tx-${transactions.length + 1}`, isoDate: date(i, day), currency: "PLN", ...patch });
    // Zakupy różnią się między miesiącami, żeby wykresy nie były płaskie.
    const factor = 1 + ((i + MONTHS_OF_HISTORY) % 3) * 0.08;
    for (const [day, name, category, categoryIcon, amount, account = MAIN] of MONTHLY_EXPENSES) {
      const varies = category === "Żywność" || category === "Transport";
      add(day, { name, category, categoryIcon, account, type: "expense", amount: varies ? Math.round(amount * factor * 100) / 100 : amount });
    }
    add(10, { name: "Wynagrodzenie, Firma XYZ", category: "Wynagrodzenie", categoryIcon: "💰", account: MAIN, type: "income", amount: 9200 });
    add(12, { name: "Przelew na oszczędności", category: "Przelew własny", account: MAIN, toAccount: SAVINGS, type: "transfer", amount: 1800 });
    add(25, { name: "Spłata karty kredytowej", category: "Przelew własny", account: MAIN, toAccount: CARD, type: "transfer", amount: 388 });
  }

  const account = { bankName: "Bank przykładowy", hasCreditLimit: false, creditLimit: 0 };
  const createdAt = `${date(-6, 1)}T10:00:00.000Z`;
  const profile: Profile = {
    id: "demo-profile",
    name: "Dane przykładowe",
    kind: "personal",
    is_demo: true,
    avatar: "🏡",
    color: "emerald",
    pinHash: "",
    currency: "PLN",
    accounts: [
      { ...account, id: "demo-acc-1", name: MAIN, openingBalance: 4200 },
      { ...account, id: "demo-acc-2", name: SAVINGS, openingBalance: 11000, excludeFromSpending: true },
      { ...account, id: "demo-acc-3", name: CARD, hasCreditLimit: true, creditLimit: 10000, openingBalance: 0 }
    ],
    transactions: transactions.filter((tx) => tx.isoDate <= today).sort((a, b) => b.isoDate.localeCompare(a.isoDate)),
    budgets: { "Żywność": 900, "Dom i rachunki": 1300, "Transport": 500, "Rozrywka": 400, "Kredyt hipoteczny": 2700 },
    payments: [
      { id: "demo-pay-1", name: "Ubezpieczenie OC/AC", amount: 1240, dueDate: inDays(6), status: "Do opłacenia", category: "Transport", account: MAIN, repeat: "yearly", currency: "PLN" },
      { id: "demo-pay-2", name: "Woda", amount: 96.4, dueDate: inDays(2), status: "Do opłacenia", category: "Dom i rachunki", account: MAIN, repeat: "quarterly", currency: "PLN" }
    ],
    goals: [
      { id: "demo-goal-1", name: "Poduszka bezpieczeństwa", target: 36000, saved: 14000, currency: "PLN", targetDate: date(18, 1) },
      { id: "demo-goal-2", name: "Wakacje w Portugalii", target: 9000, saved: 3600, currency: "PLN", targetDate: date(7, 1) }
    ],
    investments: [
      { id: "demo-inv-1", name: "Obligacje skarbowe EDO", amount: 15000, isoDate: date(-9, 15), type: "Obligacje", currency: "PLN" },
      { id: "demo-inv-2", name: "ETF na indeks globalny", amount: 21400, isoDate: date(-11, 20), type: "ETF", currency: "PLN" }
    ],
    debts: [
      {
        id: "demo-debt-1", name: "Kredyt hipoteczny", institution: "Bank przykładowy", type: "mortgage", currency: "PLN", balance: 386000,
        originalAmount: 440000, monthlyPayment: 2650, interestRate: 6.9, baseRate: 4.9, margin: 2, rateType: "variable",
        nextPaymentDate: date(1, 5), propertyValue: 620000, status: "active", createdAt
      },
      {
        id: "demo-debt-2", name: "Raty 0%, pralka", institution: "Sklep AGD", type: "bnpl", currency: "PLN", balance: 1100,
        originalAmount: 2200, monthlyPayment: 220, interestRate: 0, nextPaymentDate: date(1, 15), status: "active", createdAt
      }
    ]
  };

  return { ...createEmptyState(), profiles: [profile], activeProfileId: profile.id, updatedAt: now.toISOString() };
}
