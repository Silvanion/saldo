import { describe, expect, it } from "vitest";
import { autoDetectBankColumns, parseAndMapCsv, type BankPresetId } from "./parseCsv";
import { jsPDF } from "jspdf";
import { extractPdfText, parsePdfTransactions } from "./parsePdf";
import { checkDuplicate } from "./duplicateDetector";

// Układy kolumn odpowiadają eksportom banków; osoby, sklepy, numery i kwoty są zmyślone.

/** Tak samo jak okno importu: najpierw propozycja kolumn, potem odczyt z tą propozycją. */
function importLikeModal(rawCsvText: string, presetId: BankPresetId = "generic") {
  const { headers } = parseAndMapCsv({ rawCsvText, presetId });
  return parseAndMapCsv({ rawCsvText, presetId, ...autoDetectBankColumns(headers, presetId) });
}

const signed = (result: ReturnType<typeof importLikeModal>) =>
  result.transactions.map((t) => (t.type === "expense" ? -t.amount : t.amount));
const names = (result: ReturnType<typeof importLikeModal>) => result.transactions.map((t) => t.name);

const PKO = `"Data operacji","Data waluty","Typ transakcji","Kwota","Waluta","Saldo po transakcji","Opis transakcji","","","",""
"2026-12-07","2026-12-06","Płatność kartą","-12.87","PLN","+6255.79","Tytuł: 000483849 74838490339599601149536 ","Lokalizacja: Adres: PIEKARNIA TESTOWA 08 Miasto: WARSZAWA Kraj: POLSKA","Data wykonania operacji: 2026-12-06","Oryginalna kwota operacji: 12.87","Numer karty: 425125******0000"
"2026-12-06","2026-12-05","Zwrot płatności kartą","+99.00","PLN","+6268.66","Tytuł: 000483849 74838490339599593291015 ","Lokalizacja: Kraj: POLSKA Miasto: GDANSK Adres: SKLEP ODZIEZOWY 12","Data wykonania operacji: 2026-12-05","Oryginalna kwota operacji: 99.00","Numer karty: 425125******0000"
"2026-12-05","2026-12-05","Przelew z rachunku","-1500.00","PLN","+6169.66","Rachunek odbiorcy: 11 1111 0000 0000 0000 0000 0001","Nazwa odbiorcy: ANNA PRZYKLADOWA","Adres odbiorcy: UL. TESTOWA 1","Tytuł: CZYNSZ GRUDZIEŃ",""
"2026-12-01","2026-12-01","Przelew na konto","+7000.00","PLN","+7669.66","Rachunek nadawcy: 22 2222 0000 0000 0000 0000 0002","Nazwa nadawcy: FIRMA TESTOWA SP. Z O.O.","Tytuł: WYNAGRODZENIE","",""
"2026-11-30","2026-11-30","Opłata","-7.00","PLN","+669.66","Tytuł: OPŁATA ZA KARTĘ","","","",""`;

const ING = `"Lista transakcji";;;;;;;;;;;;;;;;;;;;
"Dokument nr 0001/26122026";"Wygenerowany dnia: 2026-12-26";;;;;;;;;;;;;;;;;;;

"Użytkownik:";;;;;;;;;;;;;;;;;;;;
"JAN TESTOWY";;;;;;;;;;;;;;;;;;;;
"Zastosowane kryteria wyboru";;;;;;;;;;;;;;;;;;;;
"Zakres dat:";;"2026-12-01 - 2026-12-26";;;;;;;;;;;;;;;;;;
"Liczba transakcji:";;"4";;;;;;;;;;;;;;;;;;
;;;;;"Suma uznań (1):";1500,00;PLN;;;;;;;;;;;;;
;;;;;"Suma obciążeń (2):";145,50;PLN;;;;;;;;;;;;;

"Data transakcji";"Data księgowania";"Dane kontrahenta";"Tytuł";"Nr rachunku";"Nazwa banku";"Szczegóły";"Nr transakcji";"Kwota transakcji (waluta rachunku)";"Waluta";"Kwota blokady/zwolnienie blokady";"Waluta";"Kwota płatności w walucie";"Waluta";"Konto";"Saldo po transakcji";"Waluta";;;;
2026-12-24;;" SKLEP TESTOWY ";" Płatność kartą 24.12.2026";'';;;'';;;-31,20;PLN;;;"KONTO Direct";;;;;;
2026-12-03;2026-12-03;" Firma Przykład Sp. z o.o. ";" Wynagrodzenie";;;"PRZELEW ";'100000000000000003';1500,00;PLN;;;;;"KONTO Direct";6400,00;PLN;;;;
2026-12-02;2026-12-02;" Anna Przykładowa ";" Zwrot za obiad";'33000044445555666677778888 ';"Bank Testowy";"PRZELEW ";'100000000000000002';-100,00;PLN;;;;;"KONTO Direct";4900,00;PLN;;;;
2026-12-01;2026-12-01;" Biedronka 123 ";" Płatność kartą 01.12.2026";;;"TR.KART ";'100000000000000001';-45,50;PLN;;;;;"KONTO Direct";5000,00;PLN;;;;

"Dokument ma charakter informacyjny, nie stanowi dowodu księgowego";;;;;;;;;;;;;;;;;;;;`;

const MBANK = `mBank S.A. Bankowość Detaliczna;
Skrytka Pocztowa 2108;
90-959 Łódź 2;
www.mBank.pl;

#Klient;
JAN TESTOWY;

Lista operacji;

#Za okres:;
01.12.2026 - 26.12.2026;

#zgodnie z wybranymi filtrami wyszukiwania;
#dla rachunków:;
eKonto - 00114020040000300000000000;

#Lista nie jest dokumentem w rozumieniu art. 7 Ustawy Prawo Bankowe;

#Waluta;#Wpływy;#Wydatki;
PLN;5 000,00;-1 300,49;

#Data operacji;#Opis operacji;#Rachunek;#Kategoria;#Kwota;#Saldo po operacji;
2026-12-20;"BIEDRONKA 0001  WARSZAWA                 ZAKUP PRZY UŻYCIU KARTY";"eKonto 0011 ... 0000";"Żywność i chemia domowa";-65,99 PLN;4 199,51 PLN;
2026-12-11;"ANNA PRZYKŁADOWA  CZYNSZ                 PRZELEW ZEWNĘTRZNY WYCHODZĄCY";"eKonto 0011 ... 0000";"Bez kategorii";-1 234,50 PLN;4 265,50 PLN;
2026-12-10;"FIRMA TESTOWA  WYNAGRODZENIE             PRZELEW ZEWNĘTRZNY PRZYCHODZĄCY";"eKonto 0011 ... 0000";"Wpływy - inne";5 000,00 PLN;5 500,00 PLN;`;

const MILLENNIUM = `\uFEFF"Numer rachunku/karty","Data transakcji","Data rozliczenia","Rodzaj transakcji","Na konto/Z konta","Odbiorca/Zleceniodawca","Opis","Obciążenia","Uznania","Saldo","Waluta"
"PL00 1160 0000 0000 0000 0000 0001","2026-12-12","2026-12-12","ZWROT PŁATNOŚCI KARTĄ","","","SKLEP ODZIEŻOWY","","60.00","1132.08","PLN"
"PL00 1160 0000 0000 0000 0000 0001","2026-12-11","2026-12-11","OPŁATA","","Bank Millennium SA","OPŁ. MIES. KARTA","-7.00","","1072.08","PLN"
"PL00 1160 0000 0000 0000 0000 0001","2026-12-10","2026-12-10","TRANSAKCJA KARTĄ PŁATNICZĄ","","","ŻABKA Z0001 KRAKÓW","-20.92","","1079.08","PLN"
"PL00 1160 0000 0000 0000 0000 0001","2026-12-09","2026-12-09","PRZELEW PRZYCHODZĄCY","00 1090 0000 0000 0000 0000 0003","JAN PRZYKŁADOWY","Przelew","","1100.00","1100.00","PLN"`;

const PEKAO = `Data księgowania;Data waluty;Nadawca / Odbiorca;Adres nadawcy / odbiorcy;Rachunek źródłowy;Rachunek docelowy;Tytułem;Kwota operacji;Waluta;Numer referencyjny;Typ operacji;Kategoria
12.12.2026;11.12.2026;ŻABKA Z0001;KRAKÓW;'11124000000000000000000001;;*********0000000;-14,30;PLN;'C000000000000001;TRANSAKCJA KARTĄ PŁATNICZĄ;Artykuły spożywcze
11.12.2026;11.12.2026;;;'11124000000000000000000001;;PROWIZJA ZA PROWADZENIE RACHUNKU;-6,00;PLN;'C000000000000002;OPŁATA;Opłaty bankowe
10.12.2026;10.12.2026;SKLEP ODZIEŻOWY;GDAŃSK;;'11124000000000000000000001;ZWROT TOWARU;1 089,00;PLN;'C000000000000003;ZWROT PŁATNOŚCI KARTĄ;Bez kategorii`;

const SANTANDER = `26-12-2026,01-12-2026,'11 1090 0000 0000 0000 0000 0001,JAN TESTOWY UL. TESTOWA 1 00-001 WARSZAWA,PLN,"1000,00","5733,60",3,
24-12-2026,23-12-2026,"DOP. MC 000000******0000 PŁATNOŚĆ KARTĄ 45.40 PLN APTEKA TESTOWA WARSZAWA",,,"-45,40","5733,60",1,
11-12-2026,11-12-2026,"CZYNSZ, GRUDZIEŃ",ANNA PRZYKŁADOWA UL. INNA 2,11 1020 0000 0000 0000 0000 0002,"-1221,00","5779,00",2,
10-12-2026,10-12-2026,WYNAGRODZENIE,FIRMA TESTOWA SP. Z O.O.,22 1140 0000 0000 0000 0000 0003,"6000,00","7000,00",3,`;

const REVOLUT = `Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance
Topup,Current,2026-12-01 09:15:00,2026-12-01 09:15:05,Top-up by *0000,500.00,0.00,PLN,COMPLETED,500.00
Card Payment,Current,2026-12-02 14:32:00,2026-12-03 10:00:00,Uber,-18.50,0.00,PLN,COMPLETED,481.50
ATM,Current,2026-12-04 12:00:00,2026-12-05 08:00:00,Cash withdrawal,-100.00,2.00,PLN,COMPLETED,379.50
Card Payment,Current,2026-12-06 12:00:00,,Hotel Testowy,-300.00,0.00,PLN,REVERTED,
Card Payment,Current,2026-12-07 12:00:00,,Kino Testowe,-40.00,0.00,PLN,PENDING,
Card Refund,Current,2026-12-08 12:00:00,2026-12-08 13:00:00,Sklep Testowy,20.50,0.00,PLN,COMPLETED,400.00`;

const ALIOR = `Kryteria transakcji: Okres: 01-12-2026 - 26-12-2026
Data transakcji;Data księgowania;Nazwa nadawcy;Nazwa odbiorcy;Szczegóły transakcji;Kwota operacji;Waluta operacji;Kwota w walucie rachunku;Waluta rachunku;Numer rachunku nadawcy;Numer rachunku odbiorcy
12-12-2026;14-12-2026;Jan Testowy;HOTEL TESTOWY BERLIN;Płatność kartą;-100,00;EUR;-431,27;PLN;11 2222 0000 0000 0000 0000 0001;
11-12-2026;11-12-2026;Jan Testowy;Biedronka;Płatność kartą;-1 020,00;PLN;-1 020,00;PLN;11 2222 0000 0000 0000 0000 0001;`;

describe("Eksporty CSV polskich banków", () => {
  describe.each(["generic", "pko"] as const)("PKO BP, wybór „%s”", (preset) => {
    const result = importLikeModal(PKO, preset);
    it("zwrot za kartę jest wpływem, mimo słowa „płatność” w typie", () => {
      expect(signed(result)).toEqual([-12.87, 99, -1500, 7000, -7]);
    });
    it("nazwą jest sklep albo druga strona przelewu, nie numer referencyjny", () => {
      expect(names(result)).toEqual([
        "PIEKARNIA TESTOWA 08",
        "SKLEP ODZIEZOWY 12",
        "ANNA PRZYKLADOWA",
        "FIRMA TESTOWA SP. Z O.O.",
        "OPŁATA ZA KARTĘ"
      ]);
    });
  });

  describe.each(["generic", "ing"] as const)("ING, wybór „%s”", (preset) => {
    const result = importLikeModal(ING, preset);
    it("czyta kwoty, a blokadę odrzuca z jasnym powodem", () => {
      expect(signed(result)).toEqual([1500, -100, -45.5]);
      expect(result.rejectedRows).toHaveLength(1);
      expect(result.rejectedRows[0].reason).toContain("Blokada");
    });
    it("nazwą jest kontrahent", () => {
      expect(names(result)).toEqual(["Firma Przykład Sp. z o.o.", "Anna Przykładowa", "Biedronka 123"]);
    });
  });

  describe.each(["generic", "mbank"] as const)("mBank, wybór „%s”", (preset) => {
    const result = importLikeModal(MBANK, preset);
    it("pomija długą preambułę i czyta kwoty z walutą", () => {
      expect(signed(result)).toEqual([-65.99, -1234.5, 5000]);
      expect(result.rejectedRows).toHaveLength(0);
      expect(result.transactions[2].balanceAfter).toBe(5500);
    });
    it("nazwą jest sklep albo druga strona, a kategoria pasuje do budżetu", () => {
      expect(result.transactions.map((t) => t.category)).toEqual(["Żywność", "Dom i rachunki", expect.any(String)]);
      expect(names(result)).toEqual(["BIEDRONKA 0001", "ANNA PRZYKŁADOWA", "FIRMA TESTOWA"]);
    });
  });

  describe("mBank, układ z numerem rachunku w opisie", () => {
    const pad = (text: string, length: number) => text.padEnd(length);
    const line = (description: string, category: string, amount: string) =>
      `2026-12-20;"${description}";"eKonto 0011 ... 0000";"${category}";${amount} PLN;`;
    const file = (...lines: string[]) => ["#Data operacji;#Opis operacji;#Rachunek;#Kategoria;#Kwota;", ...lines].join("\n");
    const goal = pad("PRZELEW NA TWOJE CELE  JAN TESTOWY", 90) + pad("AL.TESTOWA 5", 35) + pad("00-850 WARSZAWA", 36) + "PRZELEW NA TWOJE CELE";
    const account = "00000000000000000000000000";

    it("przelewy na cele i z celów nie są wydatkiem ani wpływem", () => {
      const [saved, withdrawn] = importLikeModal(file(line(goal, "Regularne oszczędzanie", "-2,50"), line(goal, "Bez kategorii", "100,00"))).transactions;
      expect(saved).toMatchObject({ type: "transfer", amount: 2.5, account: "Konto główne", toAccount: "Cele mBank", category: "Przelew własny" });
      expect(withdrawn).toMatchObject({ type: "transfer", amount: 100, account: "Cele mBank", toAccount: "Konto główne", name: "Wypłata z celów mBank" });
    });

    it("saldo sprawdza się także przy przelewach na cele", () => {
      const text = [
        "#Data operacji;#Opis operacji;#Rachunek;#Kategoria;#Kwota;#Saldo po operacji;",
        `2026-12-20;"${goal}";eKonto;Inne;50,00 PLN;150,00 PLN;`,
        `2026-12-19;"${goal}";eKonto;Inne;-20,00 PLN;100,00 PLN;`,
        `2026-12-18;"SKLEP  ZAKUP PRZY UŻYCIU KARTY";eKonto;Inne;-5,00 PLN;120,00 PLN;`
      ].join("\n");
      expect(importLikeModal(text).transactions.map((t) => t.balanceContinuity)).toEqual(["VALID", "VALID", "CONTINUITY_UNVERIFIABLE"]);
    });

    it("z opisu przelewu zostaje nazwa bez adresu, rodzaju operacji i rachunku", () => {
      const rows = [
        pad("JAN PRZYKŁADOWY  UL.TESTOWA 1", 60) + pad("00-000 MIASTO", 60) + pad("PRZELEW ZEWNĘTRZNY WYCHODZĄCY", 82) + account,
        `JAN PRZYKŁADOWY UL. TESTOWA 1 00-000 MIASTO PRZELEW ZEWNĘTRZNY WYCHODZĄCY ${account}`,
        pad("WSPÓLNOTA PRZYKŁADOWA, CZYNSZ 12/2026", 118) + pad("PRZELEW ZEWNĘTRZNY WYCHODZĄCY", 82) + account,
        pad("APTEKA DELTA", 81) + pad("BLIK ZAKUP E-COMMERCE", 84),
        pad("OPŁATA ZA KARTĘ", 31),
        "BLIK WYPŁATA ATM"
      ];
      expect(names(importLikeModal(file(...rows.map((row) => line(row, "Bez kategorii", "-1,00")))))).toEqual([
        "JAN PRZYKŁADOWY",
        "JAN PRZYKŁADOWY",
        "WSPÓLNOTA PRZYKŁADOWA, CZYNSZ 12/2026",
        "APTEKA DELTA",
        "OPŁATA ZA KARTĘ",
        "BLIK WYPŁATA ATM"
      ]);
    });

    it("kategoria banku działa, gdy nazwa nic nie mówi, a reguła użytkownika ma pierwszeństwo", () => {
      const rawCsvText = file(
        line("XYZ 1  ZAKUP PRZY UŻYCIU KARTY", "Paliwo", "-1,00"),
        line("XYZ 2  ZAKUP PRZY UŻYCIU KARTY", "Elektronika", "-1,00"),
        line("XYZ 3  ZAKUP PRZY UŻYCIU KARTY", "Paliwo", "1,00"),
        line("BIEDRONKA  ZAKUP PRZY UŻYCIU KARTY", "Zdrowie i uroda", "-1,00")
      );
      expect(importLikeModal(rawCsvText).transactions.map((t) => t.category)).toEqual(["Transport", "Inne", "Inne", "Żywność"]);
      const rules = [{ id: "r1", pattern: "XYZ 1", category: "Rozrywka" }];
      expect(parseAndMapCsv({ rawCsvText, rules, ...autoDetectBankColumns(parseAndMapCsv({ rawCsvText }).headers) }).transactions[0].category).toBe("Rozrywka");
    });

    it("„Przelew własny” dostaje ostrzeżenie", () => {
      const result = importLikeModal(file(line(pad("JAN TESTOWY", 81) + pad("PRZELEW WŁASNY", 82) + account, "Bez kategorii", "-10,00")));
      expect(Object.values(result.importHints).map((hint) => hint.kind)).toEqual(["own-transfer"]);
    });

    it("starszy układ z osobnym tytułem i nadawcą bierze nazwę z nich, a nie z rodzaju operacji", () => {
      const text = [
        "#Data operacji;#Data księgowania;#Opis operacji;#Tytuł;#Nadawca/Odbiorca;#Numer konta;#Kwota;#Saldo po operacji;",
        `2026-12-17;2026-12-19;ZAKUP PRZY UŻYCIU KARTY;"SKLEP TESTOWY /WARSZAWA";"  ";'';-21,99;978,01;`,
        `2026-12-16;2026-12-16;PRZELEW ZEWNĘTRZNY WYCHODZĄCY;"CZYNSZ";"SPÓŁDZIELNIA PRZYKŁAD  UL.TESTOWA 5   00-950 WARSZAWA";'${account}';-600,00;1 000,00;`
      ].join("\n");
      expect(names(importLikeModal(text))).toEqual(["SKLEP TESTOWY /WARSZAWA", "SPÓŁDZIELNIA PRZYKŁAD"]);
    });
  });

  describe.each(["generic", "millennium"] as const)("Millennium, wybór „%s”", (preset) => {
    const result = importLikeModal(MILLENNIUM, preset);
    it("kolumny Obciążenia i Uznania decydują o kierunku", () => {
      expect(signed(result)).toEqual([60, -7, -20.92, 1100]);
    });
    it("bez kontrahenta nazwą jest opis", () => {
      expect(names(result)).toEqual(["SKLEP ODZIEŻOWY", "Bank Millennium SA", "ŻABKA Z0001 KRAKÓW", "JAN PRZYKŁADOWY"]);
    });
  });

  it.each(["generic", "pekao"] as const)("Pekao, wybór „%s”", (preset) => {
    const result = importLikeModal(PEKAO, preset);
    expect(signed(result)).toEqual([-14.3, -6, 1089]);
    expect(names(result)).toEqual(["ŻABKA Z0001", "PROWIZJA ZA PROWADZENIE RACHUNKU", "SKLEP ODZIEŻOWY"]);
    expect(result.transactions[0].category).toBe("Żywność");
  });

  it.each([
    ["generic", SANTANDER],
    ["santander", SANTANDER],
    // Ten sam eksport bywa rozdzielany średnikami.
    ["santander", SANTANDER.replace(/("[^"]*")|,/g, (match, quoted) => quoted ?? ";")]
  ] as const)("Santander (Erste) bez wiersza nagłówków, wybór „%s”", (preset, text) => {
    const result = importLikeModal(text, preset);
    expect(result.structureError).toBeUndefined();
    expect(signed(result)).toEqual([-45.4, -1221, 6000]);
    expect(names(result)).toEqual([
      "DOP. MC 000000******0000 PŁATNOŚĆ KARTĄ 45.40 PLN APTEKA TESTOWA WARSZAWA",
      "ANNA PRZYKŁADOWA UL. INNA 2",
      "FIRMA TESTOWA SP. Z O.O."
    ]);
    expect(result.transactions[0].isoDate).toBe("2026-12-23");
    expect(result.transactions.map((t) => t.balanceAfter)).toEqual([5733.6, 5779, 7000]);
  });

  it.each(["generic", "revolut"] as const)("Revolut, wybór „%s”: opłata zmniejsza saldo, a cofnięte i oczekujące nie wchodzą", (preset) => {
    const result = importLikeModal(REVOLUT, preset);
    expect(signed(result)).toEqual([500, -18.5, -102, 20.5]);
    expect(result.rejectedRows).toHaveLength(2);
    expect(signed(result).reduce((sum, amount) => sum + amount, 0)).toBeCloseTo(400, 2);
  });

  it.each(["generic", "alior"] as const)("Alior, wybór „%s”: liczy się kwota pobrana z rachunku, nie kwota w walucie zakupu", (preset) => {
    const result = importLikeModal(ALIOR, preset);
    expect(result.transactions.map((t) => [t.amount, t.currency])).toEqual([
      [431.27, "PLN"],
      [1020, "PLN"]
    ]);
  });

  it.each([
    ["PKO BP", PKO],
    ["ING", ING],
    ["mBank", MBANK],
    ["Millennium", MILLENNIUM],
    ["Santander", SANTANDER],
    ["Revolut", REVOLUT]
  ])("%s: odczytane kwoty zgadzają się ze zmianami salda w pliku", (_bank, text) => {
    const statuses = importLikeModal(text).transactions.map((t) => t.balanceContinuity);
    expect(statuses.slice(0, -1).every((status) => status === "VALID")).toBe(true);
  });

  it("ręcznie wybrana kolumna kwoty ma pierwszeństwo i dobiera swoją walutę", () => {
    const { headers } = parseAndMapCsv({ rawCsvText: ALIOR });
    const columns = { ...autoDetectBankColumns(headers), mapAmount: "Kwota operacji", mapCurrency: "Waluta operacji" };
    expect(parseAndMapCsv({ rawCsvText: ALIOR, ...columns }).transactions[0]).toMatchObject({ amount: 100, currency: "EUR" });
  });

  it("waluta zapisana przy kwocie ma pierwszeństwo przed walutą profilu", () => {
    const text = "#Data operacji;#Opis operacji;#Rachunek;#Kategoria;#Kwota;#Saldo po operacji;\n2026-12-20;SKLEP;eKonto walutowe;Inne;-65,99 EUR;100,00 EUR;";
    expect(importLikeModal(text).transactions[0]).toMatchObject({ amount: 65.99, currency: "EUR" });
  });

  it("plik z kilku rachunków podaje ich listę", () => {
    expect(importLikeModal(ING).sourceAccounts).toEqual(["KONTO Direct"]);
    const twoAccounts = importLikeModal(ING.replace('"KONTO Direct";5000,00', '"Konto Oszczędnościowe";5000,00'));
    expect(twoAccounts.sourceAccounts).toEqual(["KONTO Direct", "Konto Oszczędnościowe"]);
  });

  it("wiersz z wcześniejszego importu jest duplikatem, choć zapisano go pod inną nazwą i ze złym kierunkiem", () => {
    const refund = importLikeModal(PKO).transactions[1];
    const savedBefore = { ...refund, id: "stary", name: "Tytuł: 000483849 74838490339599593291015", type: "expense" as const };
    expect(checkDuplicate(refund, [savedBefore])).toMatchObject({ isLikelyDuplicate: true, matchedTransactionId: "stary" });
  });

  it("jeden separator i trzy cyfry to tysiące", () => {
    const amounts = importLikeModal("Data;Opis;Kwota\n2026-12-01;Laptop;-1.500\n2026-12-02;Kawa;-12,5").transactions.map((t) => t.amount);
    expect(amounts).toEqual([1500, 12.5]);
  });

  it("zły wybór banku nie psuje separatora", () => {
    expect(signed(importLikeModal(PKO, "mbank"))).toHaveLength(5);
    expect(signed(importLikeModal(MBANK, "pko"))).toEqual([-65.99, -1234.5, 5000]);
  });
});

describe("Wyciągi PDF", () => {
  const options = { currency: "PLN" as const, account: "Konto", rules: [] };
  const read = (...lines: string[]) => parsePdfTransactions(lines.join("\n"), options);

  it("numer tuż przed kwotą nie dokleja się do kwoty", () => {
    const result = read(
      "Data operacji Opis operacji Kwota Saldo po operacji",
      "2026-12-02 BIEDRONKA 1234 45,00 PLN 955,00 PLN",
      "2026-12-03 PRZELEW 11 1140 2004 0000 3000 0000 0001 1 200,00 PLN 2 155,00 PLN"
    );
    expect(result.transactions.map((t) => [t.amount, t.balanceAfter])).toEqual([[45, 955], [1200, 2155]]);
    expect(result.transactions[0].name).toBe("BIEDRONKA 1234");
  });

  it("stopka i saldo końcowe nie doklejają się do ostatniej operacji", () => {
    const result = read(
      "Data operacji Opis operacji Kwota Saldo po operacji",
      "2026-12-02 SKLEP TESTOWY -45,00 955,00",
      "Saldo końcowe 955,00",
      "Suma obciążeń 45,00",
      "Strona 1 z 1"
    );
    expect(result.transactions).toHaveLength(1);
    expect(result.transactions[0]).toMatchObject({ name: "SKLEP TESTOWY", amount: 45, type: "expense", balanceAfter: 955 });
  });

  it("dwie daty w wierszu nie zostają w nazwie", () => {
    const result = read(
      "Data operacji Data księgowania Opis operacji Kwota Saldo po operacji",
      "2026-12-01 2026-12-02 SKLEP TESTOWY -45,00 955,00"
    );
    expect(result.transactions[0]).toMatchObject({ name: "SKLEP TESTOWY", isoDate: "2026-12-01" });
  });

  it("osobne kolumny obciążeń i uznań: kierunek wynika ze zmiany salda", () => {
    const result = read(
      "Data Opis Obciążenia Uznania Saldo",
      "Saldo początkowe 1 000,00",
      "2026-12-01 SKLEP TESTOWY 45,00 955,00",
      "2026-12-02 JAN PRZYKŁADOWY 100,00 1 055,00",
      "2026-12-03 KIOSK 5,00 1 050,00"
    );
    expect(result.transactions.map((t) => t.type)).toEqual(["expense", "income", "expense"]);
  });

  it("prawdziwy plik PDF z kolumnami, dwiema stronami i opisem w dwóch wierszach", async () => {
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    doc.setFontSize(9);
    const row = (y: number, ...cells: [number, string][]) => cells.forEach(([x, text]) => doc.text(text, x, y));
    const header = (y: number) => row(y, [10, "Data"], [35, "Opis operacji"], [140, "Kwota"], [170, "Saldo"]);
    row(10, [10, "Wyciag nr 12/2026"], [100, "Okres 01.12.2026 - 31.12.2026"]);
    header(20);
    row(28, [10, "01.12.2026"], [35, "FIRMA TESTOWA"], [140, "6 000,00"], [170, "7 000,00"]);
    row(33, [35, "WYNAGRODZENIE 11 1140 0000 0000 0000 0000 0001"]);
    row(40, [10, "02.12.2026"], [35, "SKLEP 0123"], [140, "-1 045,10"], [170, "5 954,90"]);
    row(280, [10, "Strona 1 z 2"]);
    doc.addPage();
    header(20);
    row(28, [10, "03.12.2026"], [35, "KIOSK 24"], [140, "-5,00"], [170, "5 949,90"]);
    row(40, [10, "Suma operacji 4 949,90"]);
    const file = new File([doc.output("arraybuffer")], "wyciag.pdf", { type: "application/pdf" });

    const result = parsePdfTransactions(await extractPdfText(file), options);
    expect(result.rejectedRows).toHaveLength(0);
    expect(result.transactions.map((t) => [t.name, t.type, t.amount, t.balanceAfter])).toEqual([
      ["FIRMA TESTOWA WYNAGRODZENIE 11 1140 0000 0000 0000 0000 0001", "income", 6000, 7000],
      ["SKLEP 0123", "expense", 1045.1, 5954.9],
      ["KIOSK 24", "expense", 5, 5949.9]
    ]);
  });

  it("Alior: przy zakupie w obcej walucie bierze kwotę z rachunku", () => {
    const result = read(
      "12-12-2026 14-12-2026 Nadawca: Jan Testowy -100,00 EUR -431,27 PLN",
      "Odbiorca: HOTEL TESTOWY BERLIN",
      "Opis transakcji: Płatność kartą"
    );
    expect(result.transactions[0]).toMatchObject({ amount: 431.27, currency: "PLN", type: "expense", name: "HOTEL TESTOWY BERLIN" });
  });
});
