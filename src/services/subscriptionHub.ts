import { Profile, Payment, RecurringRule, SupportedCurrency } from "../types";
import { addMonthsClamped, roundCurrency, getLocalDateIso } from "../utils";
import { convertAmountToCurrency } from "./currencyService";
import { AMOUNT_TOLERANCE, LOAN_TEXT } from "./debtInstallments";

export type FixedCostType = "subscription" | "fixed_bill" | "recurring_cost";

export interface FixedCostItem {
  id: string;
  name: string;
  amount: number;
  monthlyAmount: number;
  yearlyAmount: number;
  frequency: "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";
  nextDueDate: string;
  type: FixedCostType;
  category?: string;
  source: "recurring_rule" | "payment" | "debt";
  isPaidInCurrentCycle: boolean;
  status: "active" | "due_soon" | "due_today" | "overdue" | "paid";
  paidBy?: "me" | "partner" | "joint";
  splitMode?: "none" | "equal";
  currency: SupportedCurrency;
}

export interface FixedCostSummary {
  monthlyTotal: number;
  yearlyTotal: number;
  activeCount: number;
  subscriptionsCount: number;
  billsCount: number;
  otherCount: number;
  nextUpcomingItem: FixedCostItem | null;
  items: FixedCostItem[];
}

const SUBSCRIPTION_KEYWORDS = [
  "netflix", "spotify", "hbo", "max", "disney", "apple", "google", "icloud",
  "youtube", "yt premium", "adobe", "subskrypcja", "abonament", "karnet",
  "gym", "siłownia", "fitness", "chatgpt", "openai", "github", "patronite",
  "prime", "amazon prime", "audioteka", "storytel", "canva", "hosting",
  "domena", "vpn", "nordvpn", "playstation", "ps plus", "xbox", "game pass",
  "deezer", "tidal", "duolingo", "medium", "cursor", "setapp"
];

const FIXED_BILL_KEYWORDS = [
  "czynsz", "prąd", "energia", "gaz", "pge", "tauron", "enea", "energa",
  "pgnig", "internet", "światłowód", "woda", "ścieki", "odpady", "śmieci",
  "kredyt", "hipoteka", "leasing", "ubezpieczenie", "oc", "ac", "rata",
  "podatek", "orange", "play", "plus", "t-mobile", "vectra", "upc",
  "toya", "netia", "multimedia", "czesne", "przedszkole", "żłobek"
];

/** Krótkie słowa („oc”, „gaz”, „max”) muszą być całym słowem, bo inaczej pasują do „opłacono” czy „gazeta”. */
function matchesKeyword(text: string, keyword: string): boolean {
  const end = keyword.length <= 4 ? "(?!\\p{L})" : "";
  return new RegExp(`(?<!\\p{L})${keyword}${end}`, "u").test(text);
}

const keywordIn = (keywords: string[], ...texts: string[]) =>
  keywords.some((kw) => texts.some((text) => matchesKeyword(text, kw)));

export function classifyFixedCostType(name: string, category?: string): FixedCostType {
  const normName = (name || "").toLowerCase().trim();
  const normCat = (category || "").toLowerCase().trim();

  if (keywordIn(SUBSCRIPTION_KEYWORDS, normName, normCat)) return "subscription";
  if (keywordIn(FIXED_BILL_KEYWORDS, normName, normCat)) return "fixed_bill";

  if (normCat.includes("rachunk") || normCat.includes("opłat") || normCat.includes("dom") || normCat.includes("mieszkanie")) {
    return "fixed_bill";
  }

  return "recurring_cost";
}

export function normalizeRecurringAmounts(amount: number, frequency: FixedCostItem["frequency"]) {
  const amt = Math.max(0, amount);
  switch (frequency) {
    case "weekly":
      return {
        monthlyAmount: roundCurrency((amt * 52) / 12),
        yearlyAmount: roundCurrency(amt * 52),
      };
    case "biweekly":
      return {
        monthlyAmount: roundCurrency((amt * 26) / 12),
        yearlyAmount: roundCurrency(amt * 26),
      };
    case "quarterly":
      return {
        monthlyAmount: roundCurrency(amt / 3),
        yearlyAmount: roundCurrency(amt * 4),
      };
    case "yearly":
      return {
        monthlyAmount: roundCurrency(amt / 12),
        yearlyAmount: roundCurrency(amt),
      };
    case "monthly":
    default:
      return {
        monthlyAmount: roundCurrency(amt),
        yearlyAmount: roundCurrency(amt * 12),
      };
  }
}

/** Ubezpieczenia i podatki pasują do słów kluczowych rachunków, ale zwykle nie płaci się ich co miesiąc. */
const RARELY_MONTHLY = /(?<!\p{L})(oc|ac)(?!\p{L})|ubezpiecz|polis|podat/iu;

/** Spłata karty to zapłata za zakupy, które są już osobnymi wydatkami, a nie koszt stały. */
const CARD_REPAYMENT = /spłat\p{L}* kart/iu;

const paymentKey = (p: Payment) => (p.name || "").toLowerCase().trim();

function frequencyFromGap(days: number): FixedCostItem["frequency"] {
  if (days <= 10) return "weekly";
  if (days <= 20) return "biweekly";
  if (days <= 45) return "monthly";
  if (days <= 135) return "quarterly";
  return "yearly";
}

/**
 * Jak często powtarza się rachunek albo null, gdy jest jednorazowy. Pierwszeństwo ma wybór z formularza.
 * Starsze rachunki bez tego pola: odstęp od poprzedniego o tej samej nazwie, a dla pojedynczego nazwa,
 * która wskazuje na opłatę miesięczną (np. czynsz, Netflix).
 */
function resolvePaymentFrequency(payment: Payment, payments: Payment[]): FixedCostItem["frequency"] | null {
  if (payment.repeat === "none" || CARD_REPAYMENT.test(`${payment.name} ${payment.category || ""}`)) return null;
  if (payment.repeat) return payment.repeat;
  if (payment.isRecurring || payment.recurringRuleId) return "monthly";

  const previousDate = payments
    .filter((p) => p && paymentKey(p) === paymentKey(payment) && p.dueDate && p.dueDate < payment.dueDate)
    .map((p) => p.dueDate)
    .sort()
    .pop();
  if (previousDate) {
    return frequencyFromGap(Math.round((Date.parse(payment.dueDate) - Date.parse(previousDate)) / 86_400_000));
  }

  const name = paymentKey(payment);
  if (RARELY_MONTHLY.test(name)) return null;
  return keywordIn([...SUBSCRIPTION_KEYWORDS, ...FIXED_BILL_KEYWORDS], name) ? "monthly" : null;
}

function getItemDueStatus(dueDateStr: string, isPaid: boolean, todayStr: string): FixedCostItem["status"] {
  if (isPaid) return "paid";
  if (!dueDateStr) return "active";

  const today = new Date(`${todayStr}T00:00:00`);
  const due = new Date(`${dueDateStr}T00:00:00`);
  const diffDays = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return "overdue";
  if (diffDays === 0) return "due_today";
  if (diffDays <= 3) return "due_soon";
  return "active";
}

export function detectFixedCostItems(
  profile: Profile | null,
  recurringRules: RecurringRule[] = [],
  todayIsoStr?: string
): FixedCostItem[] {
  if (!profile) return [];

  const todayStr = todayIsoStr || getLocalDateIso();
  const profileCurrency = profile.currency || "PLN";
  const items: FixedCostItem[] = [];
  const processedRuleIds = new Set<string>();
  const processedNames = new Set<string>();

  // 1. Ingest active expense recurring rules (Strongest explicit signal)
  const activeRules = Array.isArray(recurringRules) && recurringRules.length > 0
    ? recurringRules
    : (Array.isArray(profile.recurringRules) ? profile.recurringRules : []);

  for (const rule of activeRules) {
    if (!rule || rule.isActive === false || rule.type !== "expense") continue;
    const amount = Number(rule.amount) || 0;
    if (amount <= 0) continue;

    processedRuleIds.add(rule.id);
    const normName = (rule.name || "").toLowerCase().trim();
    const ruleCurrency = rule.currency || profileCurrency;
    const duplicateKey = `${normName}_${roundCurrency(convertAmountToCurrency(amount, ruleCurrency, profileCurrency))}`;
    if (normName) processedNames.add(duplicateKey);

    const freq = rule.frequency || "monthly";
    const { monthlyAmount, yearlyAmount } = normalizeRecurringAmounts(amount, freq);
    const nextDueDate = rule.nextDueDate || todayStr;
    const type = classifyFixedCostType(rule.name, rule.category);

    items.push({
      id: `rule_${rule.id}`,
      name: rule.name || "Koszt cykliczny",
      amount: roundCurrency(amount),
      monthlyAmount,
      yearlyAmount,
      frequency: freq,
      nextDueDate,
      type,
      category: rule.category,
      source: "recurring_rule",
      isPaidInCurrentCycle: false,
      status: getItemDueStatus(nextDueDate, false, todayStr),
      paidBy: rule.paidBy,
      splitMode: rule.splitMode,
      currency: ruleCurrency,
    });
  }

  // 2. Ingest recurring or fixed-pattern payments
  const payments = Array.isArray(profile.payments) ? profile.payments : [];
  for (const p of payments) {
    if (!p) continue;
    const amount = Number(p.amount) || 0;
    if (amount <= 0) continue;

    // Skip if already represented by an ingested recurring rule
    if (p.recurringRuleId && processedRuleIds.has(p.recurringRuleId)) {
      continue;
    }

    // Z serii rachunków o tej samej nazwie liczy się tylko najnowszy, inaczej każdy miesiąc dodawałby się do sumy.
    const normName = paymentKey(p);
    if (payments.some((other) => other && paymentKey(other) === normName && other.dueDate > p.dueDate)) continue;

    const freq = resolvePaymentFrequency(p, payments);
    if (!freq) continue;

    // Deduplicate if we already have an item with the same name and amount
    const paymentCurrency = p.currency || profileCurrency;
    const duplicateKey = `${normName}_${roundCurrency(convertAmountToCurrency(amount, paymentCurrency, profileCurrency))}`;
    if (processedNames.has(duplicateKey)) {
      continue;
    }
    processedNames.add(duplicateKey);

    const { monthlyAmount, yearlyAmount } = normalizeRecurringAmounts(amount, freq);
    const nextDueDate = p.dueDate || todayStr;
    const isPaid = p.status === "Opłacono";

    items.push({
      id: `payment_${p.id}`,
      name: p.name || "Płatność stała",
      amount: roundCurrency(amount),
      monthlyAmount,
      yearlyAmount,
      frequency: freq,
      nextDueDate,
      type: classifyFixedCostType(p.name, p.category),
      category: p.category,
      source: "payment",
      isPaidInCurrentCycle: isPaid,
      status: getItemDueStatus(nextDueDate, isPaid, todayStr),
      paidBy: p.paidBy,
      splitMode: p.splitMode,
      currency: paymentCurrency,
    });
  }

  // 3. Raty aktywnych kredytów, chyba że ta sama rata jest już wyżej jako reguła lub rachunek
  const loanItems = items.filter((item) => LOAN_TEXT.test(`${item.name} ${item.category || ""}`));
  for (const debt of Array.isArray(profile.debts) ? profile.debts : []) {
    const installment = Number(debt?.monthlyPayment) || 0;
    if (!debt || debt.status === "closed" || installment <= 0 || !(Number(debt.balance) > 0)) continue;

    const debtCurrency = debt.currency || profileCurrency;
    const amount = convertAmountToCurrency(installment, debtCurrency, profileCurrency);
    const coveredBy = loanItems.findIndex((item) => {
      const itemAmount = convertAmountToCurrency(item.monthlyAmount, item.currency, profileCurrency);
      return Math.abs(itemAmount - amount) <= amount * AMOUNT_TOLERANCE;
    });
    if (coveredBy !== -1) {
      loanItems.splice(coveredBy, 1);
      continue;
    }

    // Termin wpisany przy kredycie nie przesuwa się sam po zapłacie, więc szukamy najbliższej raty od dziś.
    let nextDueDate = debt.nextPaymentDate || "";
    for (let i = 1; nextDueDate && nextDueDate < todayStr && i < 600; i++) {
      nextDueDate = addMonthsClamped(debt.nextPaymentDate as string, i);
    }
    items.push({
      id: `debt_${debt.id}`,
      name: debt.name || "Rata kredytu",
      amount: roundCurrency(installment),
      ...normalizeRecurringAmounts(installment, "monthly"),
      frequency: "monthly",
      nextDueDate,
      type: "fixed_bill",
      source: "debt",
      isPaidInCurrentCycle: false,
      status: getItemDueStatus(nextDueDate, false, todayStr),
      currency: debtCurrency,
    });
  }

  // Sort: Overdue/Due soon first, then by nextDueDate ascending
  return items.sort((a, b) => {
    if (a.status !== b.status) {
      const priority = { overdue: 1, due_today: 2, due_soon: 3, active: 4, paid: 5 };
      return (priority[a.status] || 99) - (priority[b.status] || 99);
    }
    return (a.nextDueDate || "").localeCompare(b.nextDueDate || "");
  });
}

export function summarizeFixedCosts(
  items: FixedCostItem[],
  targetCurrency?: SupportedCurrency
): FixedCostSummary {
  let monthlyTotal = 0;
  let yearlyTotal = 0;
  let subscriptionsCount = 0;
  let billsCount = 0;
  let otherCount = 0;

  for (const item of items) {
    monthlyTotal += targetCurrency
      ? convertAmountToCurrency(item.monthlyAmount, item.currency, targetCurrency)
      : item.monthlyAmount;
    yearlyTotal += targetCurrency
      ? convertAmountToCurrency(item.yearlyAmount, item.currency, targetCurrency)
      : item.yearlyAmount;
    if (item.type === "subscription") {
      subscriptionsCount++;
    } else if (item.type === "fixed_bill") {
      billsCount++;
    } else {
      otherCount++;
    }
  }

  // Find nearest upcoming unpaid item
  const unpaidItems = items.filter(i => i.status !== "paid" && i.nextDueDate);
  const nextUpcomingItem = unpaidItems.length > 0 ? unpaidItems[0] : null;

  return {
    monthlyTotal: roundCurrency(monthlyTotal),
    yearlyTotal: roundCurrency(yearlyTotal),
    activeCount: items.length,
    subscriptionsCount,
    billsCount,
    otherCount,
    nextUpcomingItem,
    items,
  };
}

export function getFixedCostHubData(
  profile: Profile | null,
  recurringRules: RecurringRule[] = [],
  todayIsoStr?: string
): FixedCostSummary {
  const items = detectFixedCostItems(profile, recurringRules, todayIsoStr);
  return summarizeFixedCosts(items, profile?.currency || "PLN");
}
