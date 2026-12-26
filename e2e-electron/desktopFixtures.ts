import { jsPDF } from "jspdf";

// Fikcyjne dane z sumami policzonymi ręcznie, niezależnie od kodu aplikacji.
const pad = (n: number) => String(n).padStart(2, "0");
const now = new Date();
const iso = (monthsBack: number, day: number) => {
  const d = new Date(now.getFullYear(), now.getMonth() - monthsBack, day);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const [cy, cm, cd] = iso(0, 1).split("-");

export const DEMO = {
  profileName: "Anna Przykładowa",
  markerName: "Zażółć gęślą jaźń Qwxz",
  incomeText: "9200,50",
  // 780,10 + 230,20 + 149,95 = 1160,25
  expenseText: "1160,25",
  // Pół roku wpływów 55 203,00 − wydatki 8 461,50 + inwestycje 15 000 − kredyt 12 000 − rachunek 780,10.
  netWorth: /48\s961,40/,
  csvName: "Żółta księgarnia Łódź",
  csv: `Data;Kwota;Tytuł\r\n${cy}-${cm}-${cd};-1 234,56;Żółta księgarnia Łódź\r\n`,
  pdfName: "SKLEP PRZYKLADOWY",
};

export function buildDemoState() {
  let id = 0;
  const tx = (name: string, category: string, categoryIcon: string, amount: number, type: "income" | "expense", isoDate: string) =>
    ({ id: `tx-${++id}`, name, category, categoryIcon, account: "Konto osobiste", amount, type, isoDate, currency: "PLN" });
  const transactions = [0, 1, 2, 3, 4, 5].flatMap((m) => [
    tx("Wynagrodzenie", "Wynagrodzenie", "💰", 9200.5, "income", iso(m, 1)),
    tx(m === 0 ? DEMO.markerName : "Czynsz", "Dom i rachunki", "🏠", 780.1, "expense", iso(m, 1)),
    tx("Prąd", "Dom i rachunki", "🏠", 230.2, "expense", iso(m, 1)),
    tx("Zakupy", "Żywność", "🛒", 149.95 + m * 100, "expense", iso(m, 1)),
  ]);
  const next = iso(-1, 5);
  const profile = {
    id: "p-native", name: DEMO.profileName, kind: "personal", avatar: "🏡", color: "emerald", currency: "PLN",
    accounts: [{ id: "acc-1", name: "Konto osobiste", bankName: "Bank przykładowy", hasCreditLimit: false, creditLimit: 0 }],
    budgets: { "Żywność": 500, "Dom i rachunki": 1300 },
    transactions,
    payments: [{ id: "pay-1", name: "Czynsz", amount: 780.1, dueDate: next, status: "Do opłacenia", category: "Dom i rachunki", currency: "PLN" }],
    goals: [{ id: "goal-1", name: "Wakacje", target: 9000, saved: 1500, currency: "PLN", targetDate: iso(-8, 1) }],
    investments: [{ id: "inv-1", name: "Obligacje", amount: 15000, isoDate: iso(3, 1), type: "Obligacje", currency: "PLN" }],
    recurringRules: [],
    debts: [{ id: "debt-1", name: "Kredyt", institution: "Bank przykładowy", type: "cash_loan", currency: "PLN", balance: 12000, originalAmount: 20000, monthlyPayment: 600, interestRate: 9, remainingMonths: 22, nextPaymentDate: next, status: "active", createdAt: `${iso(5, 1)}T10:00:00.000Z` }],
  };
  return { profiles: [profile], activeProfileId: profile.id, schemaVersion: 1, updatedAt: new Date().toISOString() };
}

const CP1250: Record<string, number> = { "Ż": 0xaf, "ó": 0xf3, "ł": 0xb3, "ę": 0xea, "Ł": 0xa3, "ź": 0x9f, "Ź": 0x8f };

export function encodeWindows1250(text: string): Buffer {
  return Buffer.from([...text].map((ch) => {
    const code = ch.charCodeAt(0) < 128 ? ch.charCodeAt(0) : CP1250[ch];
    if (code === undefined) throw new Error(`Brak znaku ${ch} w tabeli testowej`);
    return code;
  }));
}

export function createStatementPdf(): Buffer {
  const doc = new jsPDF();
  doc.setFontSize(10);
  doc.text("Data", 15, 20); doc.text("Opis operacji", 50, 20); doc.text("Kwota", 150, 20);
  doc.text(`${cy}-${cm}-${cd}`, 15, 30); doc.text(DEMO.pdfName, 50, 30); doc.text("-87,65 PLN", 150, 30);
  return Buffer.from(doc.output("arraybuffer"));
}
