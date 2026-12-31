import { describe, expect, it } from "vitest";
import type { AppState, Profile, Transaction } from "../../types";
import { validateAndMigrateState } from "../../utils/stateMigration";
import { applyAccountsChange, calculateAccountBalance, keepStatedBalances } from "../accountBalances";
import { applyCategoriesChange } from "../customCategories";
import { putEntry } from "./changes";
import {
  acceptPlanSwap, acceptReview, buildComputerState, checkPhonePlan, findUndatedBalances, markRestored, preparePlanSwap, reviewPackage, unresolvedItems,
  type ChangesPackage, type ComputerState, type ReviewDecisions, type ReviewItem
} from "./computer";
import {
  buildChangesPackage, buildPhonePlan, countUnconfirmed, ENTRY_BLOCKED, explainPhoneBlock, isEditableOnPhone, isPlanWaiting, joinComputer, joinWithOwnPlan, leavePair, loadComputerState, PLAN_BLOCKED, recordPhoneChanges
} from "./phone";
import { restoreBackup, undoTo } from "./restore";

const TODAY = "2026-12-30";
const NOW = "2026-12-30T10:00:00.000Z";

const tx = (id: string, patch: Partial<Transaction> = {}): Transaction => ({
  id, name: `Wpis ${id}`, amount: 10, type: "expense", category: "Żywność", account: "Osobiste", isoDate: "2026-12-10", currency: "PLN", ...patch
});
const profile = (patch: Partial<Profile> = {}): Profile => ({
  id: "p1", name: "Dom", kind: "personal", currency: "PLN", budgets: {}, goals: [], investments: [], payments: [], transactions: [],
  accounts: [
    { id: "a1", name: "Osobiste", bankName: "", hasCreditLimit: false, creditLimit: 0 },
    { id: "a2", name: "Wspólne", bankName: "", hasCreditLimit: false, creditLimit: 0 }
  ],
  ...patch
});

/** Para urządzeń w pamięci. Telefon zmienia dane tylko przez `edit`, tak jak robi to zapis stanu aplikacji. */
function pairOf(initial: Profile) {
  let computer: AppState = {
    profiles: [initial], activeProfileId: "p1", exchange: { role: "computer", phoneId: "tel", lastAccepted: 0, line: 1, version: 0 }
  };
  let phone: AppState = {
    profiles: [], activeProfileId: null,
    exchange: { role: "phone", phoneId: "tel", lastNo: 0, lastAccepted: 0, line: 0, version: 0, prunedTo: 0, stateCreatedAt: "" }
  };
  const device = {
    get computer() { return computer; },
    set computer(next) { computer = next; },
    get phone() { return phone; },
    onPhone: (change: (p: Profile) => Profile, day = TODAY) => {
      phone = recordPhoneChanges(phone, { ...phone, profiles: phone.profiles.map(change) }, day);
    },
    onComputer: (change: (p: Profile) => Profile) => { computer = { ...computer, profiles: computer.profiles.map(change) }; },
    pack: () => structuredClone(buildChangesPackage(phone, NOW)),
    sendState: (): ComputerState => {
      const built = buildComputerState(computer, NOW);
      computer = built.state;
      return structuredClone(built.content);
    },
    load: (state: ComputerState, day = TODAY) => {
      const result = loadComputerState(phone, state, day);
      if (result.status === "ok") phone = result.state;
      return result;
    },
    review: (incoming: ChangesPackage, accountMap?: Record<string, string>) => reviewPackage(computer, incoming, accountMap),
    accept: (incoming: ChangesPackage, decide: (items: ReviewItem[]) => ReviewDecisions = () => ({})) => {
      const review = reviewPackage(computer, incoming);
      if (review.status === "ok") computer = acceptReview(computer, review, decide(review.items));
      return review;
    }
  };
  device.load(device.sendState());
  return device;
}

const add = (item: Transaction) => (p: Profile) => putEntry(p, item.id, item);
const edit = (id: string, patch: Partial<Transaction>) => (p: Profile) =>
  ({ ...p, transactions: p.transactions.map((item) => (item.id === id ? { ...item, ...patch } : item)) });
const remove = (id: string) => (p: Profile) => putEntry(p, id, null);
const names = (state: AppState) => state.profiles[0].transactions.map((item) => item.name).sort();
const kinds = (review: ReturnType<typeof reviewPackage>) => (review.status === "ok" ? review.items.map((item) => item.kind) : review.status);

describe("numerowanie paczek", () => {
  it("ta sama paczka, starsza paczka i zgubiona paczka niczego nie podwajają ani nie gubią", () => {
    const d = pairOf(profile());
    d.onPhone(add(tx("t1")));
    const first = d.pack();
    d.onPhone(add(tx("t2")));
    const second = d.pack();
    expect(kinds(d.accept(second))).toEqual(["add", "add"]);
    expect(kinds(d.accept(second))).toBe("alreadyAccepted");
    expect(kinds(d.accept(first))).toBe("alreadyAccepted");
    expect(names(d.computer)).toEqual(["Wpis t1", "Wpis t2"]);
  });

  it("odmawia paczki z innego telefonu i starszego stanu z komputera", () => {
    const d = pairOf(profile());
    expect(kinds(d.review({ ...d.pack(), phoneId: "inny" }))).toBe("otherPhone");
    const older = d.sendState();
    d.load(d.sendState());
    expect(d.load(older)).toEqual({ status: "older", currentCreatedAt: NOW });
    expect(d.load({ ...d.sendState(), phoneId: "inny" }).status).toBe("otherPhone");
  });

  it("wpis usunięty na komputerze nie wraca z następną paczką", () => {
    const d = pairOf(profile());
    d.onPhone(add(tx("t1")));
    d.accept(d.pack());
    d.onComputer(remove("t1"));
    d.onPhone(add(tx("t2")));
    d.accept(d.pack());
    expect(names(d.computer)).toEqual(["Wpis t2"]);
    d.load(d.sendState());
    expect(names(d.phone)).toEqual(["Wpis t2"]);
  });

  it("po cofnięciu wymiany telefon wczytuje cofnięty stan i wysyła zmiany ponownie", () => {
    const d = pairOf(profile());
    const before = d.computer;
    d.onPhone(add(tx("t1")));
    d.accept(d.pack());
    d.load(d.sendState());
    expect(countUnconfirmed(d.phone)).toBe(0);
    d.onPhone(add(tx("t2")));

    d.computer = markRestored(before, d.computer, 5);
    expect(kinds(d.review(d.pack()))).toBe("gap");
    expect(d.load(d.sendState()).status).toBe("ok");
    expect(countUnconfirmed(d.phone)).toBe(2);
    d.accept(d.pack());
    expect(names(d.computer)).toEqual(["Wpis t1", "Wpis t2"]);
  });

  it("kopia sprzed połączenia zaczyna od pierwszej zmiany", () => {
    const d = pairOf(profile());
    d.onPhone(add(tx("t1")));
    d.accept(d.pack());
    const { exchange: _exchange, ...old } = d.computer;
    expect(markRestored({ ...old, profiles: [profile()] }, d.computer, 5).exchange).toMatchObject({ phoneId: "tel", lastAccepted: 0, line: 5 });
  });

  it("dziennik trzyma potwierdzone zmiany 90 dni, a niepotwierdzone do skutku", () => {
    const d = pairOf(profile());
    d.onPhone(add(tx("t1")), "2026-01-01");
    d.accept(d.pack());
    d.onPhone(add(tx("t2")), "2026-01-01");
    d.load(d.sendState());
    expect(d.phone.profiles[0].exchangeJournal?.map((change) => change.entryId)).toEqual(["t2"]);
    expect(d.phone.exchange).toMatchObject({ prunedTo: 1, lastAccepted: 1 });
    expect(names(d.phone)).toEqual(["Wpis t1", "Wpis t2"]);
  });
});

describe("poprawki i usunięcia", () => {
  it("poprawka po wysłaniu paczki trafia na komputer, a po potwierdzeniu wpis jest tylko do odczytu", () => {
    const d = pairOf(profile());
    d.onPhone(add(tx("t1")));
    d.accept(d.pack());
    expect(isEditableOnPhone(d.phone, d.phone.profiles[0], "t1")).toBe(true);
    d.onPhone(edit("t1", { amount: 25 }));
    expect(kinds(d.accept(d.pack()))).toEqual(["update"]);
    expect(d.computer.profiles[0].transactions[0].amount).toBe(25);
    d.load(d.sendState());
    expect(isEditableOnPhone(d.phone, d.phone.profiles[0], "t1")).toBe(false);
  });

  it("wpis dodany i usunięty przed wymianą nie trafia do paczki do sprawdzenia", () => {
    const d = pairOf(profile());
    d.onPhone(add(tx("t1")));
    d.onPhone(remove("t1"));
    expect(kinds(d.accept(d.pack()))).toEqual([]);
  });

  it("przy zmianie na obu urządzeniach zostaje komputer, chyba że użytkownik wybierze telefon", () => {
    const setup = () => {
      const d = pairOf(profile());
      d.onPhone(add(tx("t1")));
      d.accept(d.pack());
      d.onComputer(edit("t1", { amount: 20 }));
      d.onPhone(edit("t1", { amount: 30 }));
      return d;
    };
    const keep = setup();
    expect(kinds(keep.accept(keep.pack()))).toEqual(["conflict"]);
    expect(keep.computer.profiles[0].transactions[0].amount).toBe(20);
    const take = setup();
    take.accept(take.pack(), (items) => ({ usePhone: new Set(items.map((item) => item.key)) }));
    expect(take.computer.profiles[0].transactions[0].amount).toBe(30);
  });

  it("zmiana nazwy konta i kategorii na komputerze nie jest sporną zmianą, a wpis dostaje nowe nazwy", () => {
    const d = pairOf(profile({ customCategories: [{ id: "c1", name: "Kot", icon: "🐈", type: "expense" }] }));
    d.onPhone(add(tx("t1", { category: "Kot" })));
    d.accept(d.pack());
    d.onPhone(edit("t1", { amount: 33 }));
    d.onPhone(add(tx("t2", { category: "Kot" })));
    d.onComputer((p) => ({ ...p, ...applyAccountsChange(p, p.accounts!.map((acc) => (acc.id === "a1" ? { ...acc, name: "Główne" } : acc))) }));
    d.onComputer((p) => ({ ...p, ...applyCategoriesChange(p, [{ ...p.customCategories![0], name: "Zwierzęta" }]) }));
    expect(kinds(d.accept(d.pack()))).toEqual(["update", "add"]);
    expect(d.computer.profiles[0].transactions.map((item) => [item.account, item.category])).toEqual([["Główne", "Zwierzęta"], ["Główne", "Zwierzęta"]]);
  });

  it("wpis na usunięte konto czeka na wskazanie innego", () => {
    const d = pairOf(profile());
    d.onPhone(add(tx("t1", { account: "Wspólne" })));
    d.onComputer((p) => ({ ...p, ...applyAccountsChange(p, [p.accounts![0]]) }));
    const review = d.review(d.pack());
    if (review.status !== "ok") throw new Error(review.status);
    expect(review.items).toMatchObject([{ kind: "missingAccount", accountId: "a2", accountName: "Wspólne" }]);
    expect(unresolvedItems(review.items, {})).toHaveLength(1);
    expect(() => acceptReview(d.computer, review)).toThrow();
    const mapped = d.review(d.pack(), { a2: "a1" });
    expect(mapped).toMatchObject({ items: [{ kind: "add", tx: { account: "Osobiste" } }] });
  });

  it("zmiany z profilu usuniętego na komputerze są policzone, a nie przemilczane", () => {
    const d = pairOf(profile());
    d.onPhone(add(tx("t1")));
    const incoming = d.pack();
    d.computer = { ...d.computer, profiles: [profile({ id: "p2", name: "Nowy" })] };
    expect(d.review(incoming)).toMatchObject({ items: [{ kind: "missingProfile", profileName: "Dom", count: 1 }] });
    expect(d.load(d.sendState())).toMatchObject({ status: "ok", droppedChanges: 1 });
  });
});

describe("ta sama operacja na obu urządzeniach", () => {
  const bank = (id: string, patch: Partial<Transaction> = {}) => tx(id, { name: "BIEDRONKA 1234", rawSource: "10.12 | BIEDRONKA | -10", sourceFile: "w.csv", ...patch });

  it("łączy identyczne wiersze wyciągu jeden do jednego", () => {
    const d = pairOf(profile());
    d.onComputer(add(bank("k1")));
    d.onPhone(add(bank("t1")));
    d.onPhone(add(bank("t2")));
    expect(kinds(d.accept(d.pack()))).toEqual(["duplicate", "add"]);
    expect(d.computer.profiles[0].transactions.map((item) => item.id)).toEqual(["t2", "k1"]);
  });

  it("ręczny wpis z telefonu i wyciąg z komputera: pyta, a potem zostawia dane banku i kategorię z telefonu", () => {
    const d = pairOf(profile());
    d.onComputer(add(bank("k1", { isoDate: "2026-12-12", category: "Inne" })));
    d.onPhone(add(tx("t1", { name: "Zakupy", tags: ["dom"] })));
    const review = d.review(d.pack());
    if (review.status !== "ok") throw new Error(review.status);
    expect(kinds(review)).toEqual(["question"]);
    expect(unresolvedItems(review.items, {})).toHaveLength(1);
    const { key } = review.items[0];
    expect(acceptReview(d.computer, review, { same: { [key]: true } }).profiles[0].transactions).toMatchObject([
      { id: "k1", name: "BIEDRONKA 1234", isoDate: "2026-12-12", category: "Żywność", tags: ["dom"] }
    ]);
    expect(acceptReview(d.computer, review, { same: { [key]: false } }).profiles[0].transactions).toHaveLength(2);
    const skipped = acceptReview(d.computer, review, { skipped: new Set([key]) });
    expect(skipped.profiles[0].transactions).toHaveLength(1);
    expect(skipped.exchange).toMatchObject({ lastAccepted: 1 });
  });

  it("wyciąg z telefonu i ręczny wpis z komputera: wpis komputera dostaje dane banku", () => {
    const d = pairOf(profile());
    d.onComputer(add(tx("k1", { name: "Zakupy" })));
    d.onPhone(add(bank("t1", { category: "Transport" })));
    d.accept(d.pack(), (items) => ({ same: Object.fromEntries(items.map((item) => [item.key, true])) }));
    expect(d.computer.profiles[0].transactions).toMatchObject([{ id: "k1", name: "BIEDRONKA 1234", category: "Żywność" }]);
  });

  it("ten sam zakup wpisany ręcznie na obu urządzeniach", () => {
    const d = pairOf(profile());
    d.onComputer(add(tx("k1", { name: "Biedronka" })));
    d.onPhone(add(tx("t1", { name: "Biedronka" })));
    expect(kinds(d.accept(d.pack(), (items) => ({ same: { [items[0].key]: true } })))).toEqual(["question"]);
    expect(d.computer.profiles[0].transactions.map((item) => item.id)).toEqual(["k1"]);
  });
});

describe("kredyty, rachunki i reguły cykliczne", () => {
  const debt = { id: "d1", name: "Kredyt", institution: "", type: "cash_loan", currency: "PLN", balance: 1000, monthlyPayment: 100, interestRate: 0, status: "active", createdAt: "" } as any;
  const bill = { id: "r1", name: "Prąd", amount: 80, dueDate: "2026-12-15", status: "Do opłacenia", repeat: "monthly", currency: "PLN" } as any;

  it("spłata z telefonu zmniejsza kredyt raz, także po poprawce i ponownej paczce", () => {
    const d = pairOf(profile({ debts: [debt] }));
    d.onPhone(add(tx("t1", { debtId: "d1", amount: 100 })));
    d.accept(d.pack());
    d.accept(d.pack());
    expect(d.computer.profiles[0].debts![0].balance).toBe(900);
    d.onPhone(add(tx("t1", { debtId: "d1", amount: 150 })));
    d.accept(d.pack());
    expect(d.computer.profiles[0].debts![0].balance).toBe(850);
    d.load(d.sendState());
    expect(d.phone.profiles[0].debts![0].balance).toBe(850);
  });

  it("rachunek opłacony w telefonie, a potem cofnięty", () => {
    const d = pairOf(profile({ payments: [bill] }));
    d.onPhone(add(tx("t1", { sourcePaymentId: "r1", amount: 80 })));
    d.accept(d.pack());
    expect(d.computer.profiles[0].payments.map((item) => [item.id, item.status])).toEqual([["r1", "Opłacono"], ["r1@2027-01-15", "Do opłacenia"]]);
    d.onPhone(remove("t1"));
    d.accept(d.pack());
    expect(d.computer.profiles[0].payments.map((item) => [item.id, item.status])).toEqual([["r1", "Do opłacenia"]]);
  });

  it("rachunek opłacony na obu urządzeniach zapisuje się raz", () => {
    const d = pairOf(profile({ payments: [bill] }));
    d.onComputer(add(tx("k1", { sourcePaymentId: "r1", amount: 80 })));
    d.onPhone(add(tx("t1", { sourcePaymentId: "r1", amount: 80 })));
    expect(kinds(d.accept(d.pack()))).toEqual(["duplicate"]);
    expect(d.computer.profiles[0].payments).toHaveLength(2);
  });

  it("wpis z reguły cyklicznej nie jest wysyłany", () => {
    const d = pairOf(profile());
    d.onPhone(add(tx("tx-rec-r1-2026-12-10", { recurringRuleId: "r1" })));
    expect(countUnconfirmed(d.phone)).toBe(0);
  });
});

describe("zapis stanu wymiany", () => {
  it("przeżywa ponowne wczytanie danych, a niepełny jest odrzucany", () => {
    const d = pairOf(profile());
    d.onPhone(add(tx("t1")));
    const reopened = validateAndMigrateState(JSON.parse(JSON.stringify(d.phone)));
    expect(reopened.exchange).toEqual(d.phone.exchange);
    expect(reopened.profiles[0].exchangeJournal).toEqual(d.phone.profiles[0].exchangeJournal);
    expect(validateAndMigrateState({ profiles: [], exchange: { role: "phone", phoneId: "x", lastAccepted: 1 } }).exchange).toBeUndefined();
  });
});

describe("łączenie urządzeń", () => {
  const alone = (patch: Partial<Profile>): AppState => ({ profiles: [profile({ id: "tel-1", name: "Mój", accounts: [{ id: "x1", name: "Portfel", bankName: "", hasCreditLimit: false, creditLimit: 0 }], ...patch })], activeProfileId: "tel-1" });

  it("zostaje plan komputera, a wpisy telefonu czekają na sprawdzenie bez odwołań do planu z telefonu", () => {
    const d = pairOf(profile({ budgets: { Dom: 500 } }));
    const before = alone({ budgets: { Dom: 1 }, transactions: [tx("t2", { account: "Portfel" }), tx("t1", { account: "Portfel", debtId: "stary", sourcePaymentId: "stary" })] });
    const joined = joinComputer(before, d.sendState(), { "tel-1": "p1" }, TODAY);
    expect(joined).toMatchObject({ activeProfileId: "p1", profiles: [{ id: "p1", budgets: { Dom: 500 } }] });
    expect(names(joined)).toEqual(["Wpis t1", "Wpis t2"]);
    const review = d.review(buildChangesPackage(joined, NOW));
    expect(kinds(review)).toEqual(["missingAccount", "missingAccount"]);
    const mapped = d.review(buildChangesPackage(joined, NOW), { x1: "a1" });
    expect(kinds(mapped)).toEqual(["add", "add"]);
    expect(JSON.stringify(mapped)).not.toContain("stary");
    expect(countUnconfirmed(joinComputer(before, d.sendState(), {}, TODAY))).toBe(0);
  });

  it("ponowne połączenie przenosi tylko niepotwierdzone zmiany", () => {
    const d = pairOf(profile());
    d.onPhone(add(tx("t1")));
    d.accept(d.pack());
    d.load(d.sendState());
    d.onPhone(add(tx("t2", { amount: 77 })));
    d.computer = { ...d.computer, exchange: { role: "computer", phoneId: "nowy", lastAccepted: 0, line: 1, version: 0 } };
    const joined = joinComputer(d.phone, d.sendState(), { p1: "p1" }, TODAY);
    expect(names(joined)).toEqual(["Wpis t1", "Wpis t2"]);
    expect(kinds(d.accept(buildChangesPackage(joined, NOW)))).toEqual(["add"]);
  });
});

describe("zostaje plan z telefonu", () => {
  const goal = (id: string) => ({ id, name: id, target: 100, saved: 0, currency: "PLN" as const });
  const phoneAlone: AppState = {
    profiles: [profile({ id: "t1", name: "Telefon", goals: [goal("rower")], accounts: [{ id: "k1", name: "Portfel", bankName: "", hasCreditLimit: false, creditLimit: 0 }],
      transactions: [tx("m1", { name: "Kino", amount: 30, account: "Portfel" })] })],
    activeProfileId: "t1"
  };
  const computerAlone: AppState = {
    profiles: [profile({ goals: [goal("auto")], transactions: [tx("c1", { name: "Kino", amount: 30 }), tx("c2", { name: "Czynsz", amount: 900, debtId: "d1", sourcePaymentId: "r1" })] })],
    activeProfileId: "p1", exchange: { role: "computer", phoneId: "tel", lastAccepted: 0, line: 1, version: 1 }
  };
  const swap = (computer: AppState, phone: AppState) => {
    const plan = structuredClone(buildPhonePlan(phone, NOW));
    const { base, incoming } = preparePlanSwap(computer, plan, { p1: "t1" });
    const accountMap = { a1: "k1", a2: "k1" };
    const review = reviewPackage(base, incoming, accountMap);
    if (review.status !== "ok") throw new Error(review.status);
    const same = Object.fromEntries(review.items.filter((item) => item.kind === "question").map((item) => [item.key, true]));
    return { plan, review, computer: acceptPlanSwap(base, plan, review, { same }) };
  };

  it("komputer dostaje plan telefonu, a jego wpisy przechodzą przez ten sam przegląd", () => {
    let phone = joinWithOwnPlan(phoneAlone, "tel");
    expect(isPlanWaiting(phone)).toBe(true);
    phone = recordPhoneChanges(phone, { ...phone, profiles: phone.profiles.map(add(tx("m2", { name: "Kawa", account: "Portfel" }))) }, TODAY);
    const { plan, review, computer } = swap(computerAlone, phone);
    expect(plan.upTo).toBe(1);
    expect(review.items.map((item) => item.kind).sort()).toEqual(["add", "question"]);
    expect(computer.activeProfileId).toBe("t1");
    expect(computer.profiles[0].goals.map((item) => item.id)).toEqual(["rower"]);
    expect(names(computer)).toEqual(["Czynsz", "Kawa", "Kino"]);
    const rent = computer.profiles[0].transactions.find((item) => item.id === "c2")!;
    expect([rent.account, rent.debtId, rent.sourcePaymentId]).toEqual(["Portfel", undefined, undefined]);
    expect(checkPhonePlan(computer, plan)).toBe("alreadyAccepted");

    // Wpis dodany po wysłaniu planu dochodzi już zwykłą paczką.
    phone = recordPhoneChanges(phone, { ...phone, profiles: phone.profiles.map(add(tx("m3", { name: "Chleb", account: "Portfel", isoDate: "2026-12-29" }))) }, TODAY);
    const loaded = loadComputerState(phone, structuredClone(buildComputerState(computer, NOW).content), TODAY);
    if (loaded.status !== "ok") throw new Error(loaded.status);
    expect(isPlanWaiting(loaded.state)).toBe(false);
    expect(names(loaded.state)).toEqual(["Chleb", "Czynsz", "Kawa", "Kino"]);
    expect(countUnconfirmed(loaded.state)).toBe(1);
    expect(kinds(reviewPackage(computer, buildChangesPackage(loaded.state, NOW)))).toEqual(["add"]);
  });

  it("stan komputera bez planu z telefonu niczego w telefonie nie kasuje, także po cofnięciu", () => {
    const phone = joinWithOwnPlan(phoneAlone, "tel");
    expect(loadComputerState(phone, buildComputerState(computerAlone, NOW).content, TODAY).status).toBe("planMissing");

    const { computer } = swap(computerAlone, phone);
    const loaded = loadComputerState(phone, structuredClone(buildComputerState(computer, NOW).content), TODAY);
    if (loaded.status !== "ok") throw new Error(loaded.status);
    const undone = markRestored(computerAlone, computer, 50);
    expect(loadComputerState(loaded.state, buildComputerState(undone, NOW).content, TODAY).status).toBe("planMissing");

    // Ponownie wysłany plan zawiera już wpisy, które wcześniej przyszły z komputera: nic się nie podwaja.
    const again = swap(undone, loaded.state).computer;
    expect(names(again)).toEqual(names(computer));
    // Cofnięcie późniejszej paczki planu nie odbiera.
    expect(markRestored(computer, computer, 60).exchange).toMatchObject({ hasPhonePlan: true });
  });

  it("czekając na komputer, telefon może poprawić każdy swój wpis, a przy zmianie zdania wysyła wszystkie", () => {
    const phone = joinWithOwnPlan(phoneAlone, "tel");
    expect(isEditableOnPhone(phone, phone.profiles[0], "m1")).toBe(true);
    const joined = joinComputer(phone, buildComputerState(computerAlone, NOW).content, { t1: "p1" }, TODAY);
    expect(isPlanWaiting(joined)).toBe(false);
    expect(countUnconfirmed(joined)).toBe(1);
  });

  it("wybór planu przeżywa ponowne wczytanie danych", () => {
    const phone = validateAndMigrateState(JSON.parse(JSON.stringify(joinWithOwnPlan(phoneAlone, "tel"))));
    expect(isPlanWaiting(phone)).toBe(true);
  });
});

describe("stany kont podane z banku", () => {
  const stated = (balanceDate?: string) => profile({
    accounts: [{ id: "a1", name: "Osobiste", bankName: "", hasCreditLimit: false, creditLimit: 0, openingBalance: 1000, balanceDate }]
  });
  const balance = (state: AppState) => calculateAccountBalance(state.profiles[0], state.profiles[0].accounts![0]);
  const old = tx("m1", { isoDate: "2026-12-10", amount: 100 });
  const fresh = tx("m2", { isoDate: "2026-12-29", amount: 7 });

  it("wpis sprzed dnia stanu nie zmienia go na żadnym urządzeniu", () => {
    const pair = pairOf(stated("2026-12-20"));
    const save = (item: Transaction) => (p: Profile) => {
      const next = putEntry(p, item.id, item);
      const updated = { ...next, accounts: keepStatedBalances(p, next) };
      expect(explainPhoneBlock(pair.phone, p, updated)).toBeNull();
      return updated;
    };
    pair.onPhone(save(old));
    pair.onPhone(save(fresh));
    expect(balance(pair.phone)).toBe(993);
    pair.load(pair.sendState());
    expect(balance(pair.phone)).toBe(993);
    pair.accept(pair.pack());
    expect(balance(pair.computer)).toBe(993);
    pair.load(pair.sendState());
    expect(balance(pair.phone)).toBe(993);
  });

  it("konto bez dnia: komputer o niego pyta, a dzień podany w telefonie przychodzi z paczką", () => {
    const pair = pairOf(stated());
    pair.onPhone((p) => add(old)({ ...p, accounts: p.accounts!.map((acc) => ({ ...acc, balanceDate: "2026-12-20" })) }));
    const incoming = pair.pack();
    expect(incoming.profiles[0].balanceDays).toEqual({ a1: "2026-12-20" });
    const review = pair.review(incoming);
    if (review.status !== "ok") throw new Error(review.status);
    expect(findUndatedBalances(pair.computer, review.items, {})).toMatchObject([{ currentBalance: 1000, balanceAfter: null }]);
    const decisions = { balanceDays: incoming.profiles[0].balanceDays };
    expect(findUndatedBalances(pair.computer, review.items, decisions)).toMatchObject([{ balanceAfter: 1000, coveredCount: 1 }]);
    pair.accept(incoming, () => decisions);
    expect(balance(pair.computer)).toBe(1000);
    expect(findUndatedBalances(pair.computer, review.items, {})).toEqual([]);
  });
});

describe("telefon w parze", () => {
  it("nie zmienia planu ani wpisów z komputera, a własne wpisy i opłacanie rachunku działa", () => {
    const d = pairOf(profile({ transactions: [tx("k1")], payments: [{ id: "r1", name: "Prąd", amount: 80, dueDate: "2026-12-15", status: "Do opłacenia" } as any] }));
    const [current] = d.phone.profiles;
    const why = (after: Profile) => explainPhoneBlock(d.phone, current, after);
    expect(why({ ...current, budgets: { Dom: 5 } })).toBe(PLAN_BLOCKED);
    expect(why({ ...current, payments: [] })).toBe(PLAN_BLOCKED);
    expect(why(edit("k1", { amount: 5 })(current))).toBe(ENTRY_BLOCKED);
    expect(why(remove("k1")(current))).toBe(ENTRY_BLOCKED);
    expect(why(add(tx("t1"))(current))).toBeNull();
    expect(why(add(tx("t1", { sourcePaymentId: "r1" }))(current))).toBeNull();
    expect(explainPhoneBlock(leavePair(d.phone), current, { ...current, budgets: { Dom: 5 } })).toBeNull();
  });

  it("„Cofnij” wysyła usunięcie pod nowym numerem, zamiast użyć numeru drugi raz", () => {
    const d = pairOf(profile());
    const before = d.phone;
    d.onPhone(add(tx("t1")));
    d.accept(d.pack());
    const undone = recordPhoneChanges(d.phone, undoTo(before, d.phone, 9), TODAY);
    expect(undone.exchange).toMatchObject({ lastNo: 2 });
    expect(kinds(d.accept(buildChangesPackage(undone, NOW)))).toEqual(["remove"]);
    expect(names(d.computer)).toEqual([]);
  });

  it("kopia z telefonu wczytana na komputerze nie robi z komputera telefonu", () => {
    const d = pairOf(profile());
    d.onPhone(add(tx("t1")));
    const restored = restoreBackup(d.phone, { profiles: [], activeProfileId: null }, "computer", 9);
    expect(restored.exchange).toBeUndefined();
    expect(restored.profiles[0].exchangeJournal).toBeUndefined();
    expect(names(restored)).toEqual(["Wpis t1"]);
    expect(restoreBackup(d.phone, d.computer, "computer", 9).exchange).toMatchObject({ role: "computer", lastAccepted: 0, line: 9 });
  });
});

describe("losowe przebiegi", () => {
  // Pliki wczytywane w dowolnej kolejności, wielokrotnie albo wcale; po drodze zmiany na obu urządzeniach i cofanie.
  function run(seed: number) {
    let value = seed * 7919;
    const random = (n: number) => {
      value = (Math.imul(value, 1103515245) + 12345) & 0x7fffffff;
      return Math.floor((value / 0x80000000) * n);
    };
    const pick = <T>(list: T[]): T | undefined => list[random(list.length)];
    const d = pairOf(profile());
    const packages: ChangesPackage[] = [];
    const states: ComputerState[] = [];
    const backups: AppState[] = [];
    const added: string[] = [];
    const removed = new Set<string>();
    let line = 10;

    for (let step = 0; step < 60; step++) {
      const own = d.phone.profiles[0].transactions.filter((item) => isEditableOnPhone(d.phone, d.phone.profiles[0], item.id));
      const action = random(100);
      if (action < 30) {
        // Każdy wpis ma inną kwotę, więc pytania o tę samą operację nie zaciemniają wyniku.
        const item = tx(`t${added.length}`, { amount: 100 + added.length, account: random(2) ? "Osobiste" : "Wspólne" });
        if (d.phone.profiles[0].accounts!.some((acc) => acc.name === item.account)) { d.onPhone(add(item)); added.push(item.id); }
      } else if (action < 37 && own.length) d.onPhone(edit(pick(own)!.id, { name: `Telefon ${step}` }));
      else if (action < 42 && own.length) { const { id } = pick(own)!; d.onPhone(remove(id)); removed.add(id); }
      else if (action < 48) {
        const item = pick(d.computer.profiles[0].transactions);
        if (item && random(2)) d.onComputer(edit(item.id, { name: `Komputer ${step}` }));
        else if (item) { d.onComputer(remove(item.id)); removed.add(item.id); }
      } else if (action < 51) {
        d.onComputer((p) => ({ ...p, ...applyAccountsChange(p, p.accounts!.map((acc) => (acc.id === "a2" ? { ...acc, name: `Wspólne ${step}` } : acc))) }));
      } else if (action < 64) packages.push(d.pack());
      else if (action < 78 && packages.length) d.accept(pick(packages)!);
      else if (action < 85) states.push(d.sendState());
      else if (action < 94 && states.length) d.load(structuredClone(pick(states)!));
      else if (action < 97) backups.push(d.computer);
      else if (backups.length) d.computer = markRestored(pick(backups)!, d.computer, ++line);
    }
    for (let i = 0; i < 2; i++) { d.load(d.sendState()); d.accept(d.pack()); }
    d.load(d.sendState());

    const onComputer = d.computer.profiles[0].transactions;
    const ids = onComputer.map((item) => item.id);
    return {
      lost: added.filter((id) => !removed.has(id) && !ids.includes(id)),
      repeated: ids.length - new Set(ids).size,
      isSame: JSON.stringify(onComputer) === JSON.stringify(d.phone.profiles[0].transactions)
    };
  }

  it("żaden wpis nie ginie ani się nie podwaja, a po wymianie oba urządzenia mają te same dane", () => {
    for (let seed = 1; seed <= 400; seed++) {
      expect({ seed, ...run(seed) }).toEqual({ seed, lost: [], repeated: 0, isSame: true });
    }
  });
});
