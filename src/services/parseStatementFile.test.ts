/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import { detectStatementFormat, parseStatementFile } from "./parseStatementFile";

// Dane fikcyjne, układ pól według opisów formatu publikowanych przez banki.
const parse = (text: string) => {
  const format = detectStatementFormat(text);
  if (!format) throw new Error("nie rozpoznano formatu");
  return parseStatementFile(text, format, { currency: "PLN", account: "Konto", rules: [] });
};
const summary = (text: string) =>
  parse(text).transactions.map(({ isoDate, type, amount, currency, name, rawSource }) => [isoDate, type, amount, currency, name, rawSource]);

const mt940 = (entries: string, closing = "C261211PLN0,00", account = "PL00111122223333444455556666") =>
  `:20:MT940\r\n:25:/${account}\r\n:28C:1\r\n:60F:C261201PLN1000,00\r\n${entries}\r\n:62F:${closing}\r\n-`;

describe("MT940", () => {
  it("PKO BP: podpola po tyldzie i tytuł złamany na 27 znakach", () => {
    const file = mt940(
      [
        ":61:2612021202C777,77N150NONREF//3370500600001400",
        "150 0",
        ":86:020~00150",
        "~20ZAPŁATA ZA FAKTURĘ NUMER 12",
        "~213/2026",
        "~3010205561",
        "~32JAN KOWALSKI",
        "~33UL. PROSTA 1"
      ].join("\r\n"),
      "C261202PLN1777,77"
    );
    expect(summary(file)).toEqual([
      ["2026-12-02", "income", 777.77, "PLN", "JAN KOWALSKI UL. PROSTA 1", "ZAPŁATA ZA FAKTURĘ NUMER 123/2026"]
    ]);
    expect(parse(file)).toMatchObject({ format: "MT940", accountEnding: "6666", balanceMismatch: false, rejectedRows: [] });
  });

  it("Millennium: separator „<”, litera waluty i nazwa w polach 27–29", () => {
    const file = mt940(
      ":61:2612021202DN23,50NTRFNONREF//\r\nPRZELEW WYCHODZĄCY\r\n:NS:191530\r\n:86:020<00 PRZELEW WYCHODZĄCY<101<20CZYNSZ<27SPÓŁDZIELNIA<32TECHNICZNE"
    );
    expect(summary(file)).toEqual([["2026-12-02", "expense", 23.5, "PLN", "SPÓŁDZIELNIA", "CZYNSZ"]]);
  });

  it("mBank: opis z blokami po średnikach", () => {
    const file = mt940(":61:2612021202DN10,00NTRFNONREF//1\n944\n:86:944;PRZELEW ZEWNĘTRZNY;DLA: ANNA NOWAK;TYT.: ZWROT ZA BILETY");
    expect(summary(file)).toEqual([["2026-12-02", "expense", 10, "PLN", "ANNA NOWAK", "ZWROT ZA BILETY"]]);
  });

  it("wycofania odwracają kierunek, a data księgowania może wypaść w sąsiednim roku", () => {
    const file = mt940(":61:2701021231RC5,00NTRFA\n:86:020~20WYCOFANIE\n:61:2612310102RD7,00NTRFB\n:86:020~20ZWROT");
    expect(summary(file).map((row) => row.slice(0, 3))).toEqual([
      ["2026-12-31", "expense", 5],
      ["2027-01-02", "income", 7]
    ]);
  });

  it("zgłasza niezgodne saldo końcowe i operacje, których nie da się odczytać", () => {
    const entry = ":61:2612021202D100,00NTRFX\n:86:020~20ZAKUPY";
    expect(parse(mt940(entry, "C261202PLN900,00")).balanceMismatch).toBe(false);
    expect(parse(mt940(entry, "C261202PLN800,00")).balanceMismatch).toBe(true);
    expect(parse(mt940(":61:2613450000D100,00N")).rejectedRows).toHaveLength(1);
  });

  it("odrzuca plik z wyciągami z kilku kont", () => {
    expect(() => parse(`${mt940("")}\n${mt940("", undefined, "PL99")}`)).toThrow(/z 2 kont/);
  });
});

describe("CAMT.053", () => {
  const camt = (entries: string) => `<?xml version="1.0"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt><Stmt>
<Acct><Id><IBAN>PL00111122223333444455556666</IBAN></Id></Acct>
<Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="PLN">100.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="PLN">5.31</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
${entries}</Stmt></BkToCstmrStmt></Document>`;
  const entry = (amount: string, details: string, status = "<Cd>BOOK</Cd>") =>
    `<Ntry><Amt Ccy="PLN">${amount}</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>${status}</Sts><BookgDt><Dt>2026-12-02</Dt></BookgDt><NtryDtls>${details}</NtryDtls></Ntry>`;

  it("odczytuje kontrahenta i tytuł w wersji 08 i starszej", () => {
    const v08 = "<TxDtls><RltdPties><Dbtr><Pty><Nm>Ja</Nm></Pty></Dbtr><Cdtr><Pty><Nm>Sklep &amp; Syn</Nm></Pty></Cdtr></RltdPties><RmtInf><Ustrd>Zamówienie</Ustrd></RmtInf></TxDtls>";
    const v02 = "<TxDtls><RltdPties><Cdtr><Nm>Gazownia</Nm></Cdtr></RltdPties><RmtInf><Ustrd>Faktura</Ustrd><Ustrd>12</Ustrd></RmtInf></TxDtls>";
    const file = camt(entry("50.00", v08) + entry("44.69", v02, "BOOK"));
    expect(summary(file)).toEqual([
      ["2026-12-02", "expense", 50, "PLN", "Sklep & Syn", "Zamówienie"],
      ["2026-12-02", "expense", 44.69, "PLN", "Gazownia", "Faktura 12"]
    ]);
    expect(parse(file)).toMatchObject({ accountEnding: "6666", balanceMismatch: false });
  });

  it("rozdziela przelew zbiorczy tylko wtedy, gdy kwoty składowe się zgadzają", () => {
    const part = (amount: string) => `<TxDtls><Amt Ccy="PLN">${amount}</Amt></TxDtls>`;
    expect(summary(camt(entry("30.00", part("10.00") + part("20.00")))).map((row) => row[2])).toEqual([10, 20]);
    expect(summary(camt(entry("30.00", part("10.00") + part("15.00")))).map((row) => row[2])).toEqual([30]);
  });

  it("pomija operacje niezaksięgowane i odrzuca uszkodzony XML oraz DOCTYPE", () => {
    const result = parse(camt(entry("10.00", "", "<Cd>PDNG</Cd>")));
    expect(result.transactions).toEqual([]);
    expect(result.rejectedRows[0].reason).toMatch(/zaksięgowana/);
    expect(() => parse(camt("<Ntry>"))).toThrow(/uszkodzony/);
    expect(() => parse(`<!DOCTYPE x [<!ENTITY a "a">]>${camt("")}`)).toThrow(/DOCTYPE/);
  });
});

describe("OFX", () => {
  it("odczytuje OFX 1.x bez znaczników zamykających i 2.x w XML", () => {
    const sgml = `OFXHEADER:100\n\n<OFX><STMTRS><CURDEF>EUR\n<BANKACCTFROM><ACCTID>12345678\n</BANKACCTFROM><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT\n<DTPOSTED>20261202120000[+1:CET]\n<TRNAMT>-12.30\n<NAME>Cafe &amp; Bar\n<MEMO>Lunch\n</STMTTRN>
</BANKTRANLIST></STMTRS></OFX>`;
    const xml = "<OFX><CCSTMTRS><CURDEF>CZK</CURDEF><STMTTRN><DTPOSTED>20261203</DTPOSTED><TRNAMT>5,00</TRNAMT><NAME>Zwrot</NAME></STMTTRN></CCSTMTRS></OFX>";
    expect(summary(sgml)).toEqual([["2026-12-02", "expense", 12.3, "EUR", "Cafe & Bar", "Lunch"]]);
    expect(parse(sgml).accountEnding).toBe("5678");
    expect(parse(xml).rejectedRows[0].reason).toMatch(/waluty CZK/);
  });
});

it("nie bierze CSV za wyciąg o stałej budowie", () => {
  expect(detectStatementFormat("Data;Kwota;Tytuł\n2026-12-01;-1,00;:20: test")).toBeNull();
});
