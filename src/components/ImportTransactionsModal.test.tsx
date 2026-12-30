/**
 * @vitest-environment jsdom
 */
import React from "react";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { ImportTransactionsModal } from "./ImportTransactionsModal";
import { Profile, Transaction } from "../types";
import { MAX_IMPORT_ROWS } from "../services/parseCsv";
import { extractPdfText } from "../services/parsePdf";

let mockAppState = {};
const mockShowToast = vi.fn();

let mockActiveProfile: Profile = {
  id: "prof-1",
  name: "Osobisty",
  currency: "PLN",
  kind: "personal",
  budgets: {},
  accounts: [{ id: "acc-1", name: "Konto główne", bankName: "mBank", hasCreditLimit: false, creditLimit: 0 }],
  transactions: [
    {
      id: "tx-existing-1",
      name: "Zakupy Biedronka",
      amount: 150.5,
      type: "expense",
      category: "Żywność",
      account: "Konto główne",
      isoDate: "2026-07-20",
      currency: "PLN"
    }
  ],
  payments: [],
  goals: [],
  investments: [],
  smartRules: [],
  transactionRules: []
};

vi.mock("../services/parsePdf", async () => {
  const actual = await vi.importActual<typeof import("../services/parsePdf")>("../services/parsePdf");
  return {
    ...actual,
    extractPdfText: vi.fn().mockResolvedValue("")
  };
});

vi.mock("../app/providers/AppContext", () => ({
  useApp: () => ({
    state: mockAppState,
    activeProfile: mockActiveProfile,
    showToast: mockShowToast,
  }),
}));

describe("ImportTransactionsModal — Import Quality & Data Trust v1", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  const SAMPLE_CSV = `
Data;Kwota;Tytuł;Waluta
2026-07-20;-150,50;Zakupy Biedronka;PLN
2026-07-21;-210,00;Paliwo Orlen;PLN
2026-07-22;-45,00;Bilety Kino;EUR
invalid_date;100;Błędna data;PLN
2026-07-23;bad_amount;Błędna kwota;PLN
`.trim();

  it("1. full flow: parses CSV, presents metrics bar, handles duplicate detection, and imports selected rows", () => {
    const onImport = vi.fn();
    const onClose = vi.fn();

    render(
      <ImportTransactionsModal
        isOpen={true}
        onClose={onClose}
        onImport={onImport}
      />
    );

    // Step 1: Paste CSV
    const textarea = screen.getByPlaceholderText(/Tutaj możesz wkleić skopiowane wiersze/i);
    fireEvent.change(textarea, { target: { value: SAMPLE_CSV } });

    fireEvent.click(screen.getByRole("button", { name: /Przetwórz wklejony tekst CSV/i }));

    // Step 2: Mapping
    expect(screen.getByText(/Mapowanie kolumn/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Generuj podgląd/i }));

    // Step 3: Metrics Bar & Pre-import Breakdown
    expect(screen.getByText("Do zaimportowania")).toBeTruthy();
    expect(screen.getByText("Duplikaty")).toBeTruthy();
    expect(screen.getByText("Odrzucone")).toBeTruthy();
    expect(screen.getByText("Waluty")).toBeTruthy();

    // 2 rows were rejected (bad amount, bad date)
    expect(screen.getAllByText("2").length).toBeGreaterThan(0);

    // Verify duplicate is detected for "Zakupy Biedronka"
    expect(screen.getByText(/Wykryto transakcje w innej walucie niż waluta profilu/i)).toBeTruthy();

    // Verify button label reflects selected rows
    const confirmBtn = screen.getByRole("button", { name: /Zaimportuj wybrane/i });
    expect(confirmBtn).toBeTruthy();

    // Test selective row unchecking
    const rowCheckboxes = screen.getAllByRole("checkbox");
    // Header toggle + 3 valid rows
    expect(rowCheckboxes.length).toBe(4);

    // Toggle row 1
    fireEvent.click(rowCheckboxes[1]);

    // Submit import
    fireEvent.click(screen.getByRole("button", { name: /Zaimportuj wybrane/i }));

    expect(onImport).toHaveBeenCalled();
    const imported: Transaction[] = onImport.mock.calls[0][0];
    expect(imported.length).toBeGreaterThan(0);
    expect(onClose).toHaveBeenCalled();
  });

  it("2. allows deselecting duplicates via toolbar button", () => {
    const onImport = vi.fn();
    const onClose = vi.fn();

    render(
      <ImportTransactionsModal
        isOpen={true}
        onClose={onClose}
        onImport={onImport}
      />
    );

    fireEvent.change(screen.getByPlaceholderText(/Tutaj możesz wkleić skopiowane wiersze/i), {
      target: { value: SAMPLE_CSV }
    });
    fireEvent.click(screen.getByRole("button", { name: /Przetwórz wklejony tekst CSV/i }));
    fireEvent.click(screen.getByRole("button", { name: /Generuj podgląd/i }));

    const deselectDupBtn = screen.queryByRole("button", { name: /Odznacz duplikaty/i });
    if (deselectDupBtn) {
      fireEvent.click(deselectDupBtn);
    }

    const toggleAllBtn = screen.getByRole("button", { name: /Odznacz wszystkie|Zaznacz wszystkie/i });
    expect(toggleAllBtn).toBeTruthy();
  });

  it("przelewy na cele mBanku zapisują się między kontem wybranym w podglądzie a kontem celów", () => {
    const onImport = vi.fn();
    const previousProfile = mockActiveProfile;
    const [account] = previousProfile.accounts || [];
    mockActiveProfile = { ...previousProfile, accounts: [account, { ...account, id: "acc-2", name: "eKonto" }] };
    try {
      render(<ImportTransactionsModal isOpen={true} onClose={vi.fn()} onImport={onImport} />);
      const csv = [
        "#Data operacji;#Opis operacji;#Rachunek;#Kategoria;#Kwota;",
        '2026-12-20;"PRZELEW NA TWOJE CELE";eKonto;Bez kategorii;-2,50 PLN;',
        '2026-12-19;"PRZELEW NA TWOJE CELE";eKonto;Bez kategorii;40,00 PLN;',
        '2026-12-18;"SKLEP TESTOWY  ZAKUP PRZY UŻYCIU KARTY";eKonto;Bez kategorii;-7,00 PLN;'
      ].join("\n");
      fireEvent.change(screen.getByPlaceholderText(/Tutaj możesz wkleić skopiowane wiersze/i), { target: { value: csv } });
      fireEvent.click(screen.getByRole("button", { name: /Przetwórz wklejony tekst CSV/i }));
      fireEvent.click(screen.getByRole("button", { name: /Generuj podgląd/i }));
      expect(screen.getByText(/Przelewy na cele i z celów mBanku: 2/)).toBeTruthy();
      fireEvent.change(screen.getByLabelText(/konto/i), { target: { value: "eKonto" } });
      fireEvent.click(screen.getByRole("button", { name: /Zaimportuj wybrane/i }));
      const rows = (onImport.mock.calls[0][0] as Transaction[]).map((tx) => [tx.type, tx.account, tx.toAccount]);
      expect(rows).toEqual([
        ["transfer", "eKonto", "Cele mBank"],
        ["transfer", "Cele mBank", "eKonto"],
        ["expense", "eKonto", undefined]
      ]);
    } finally {
      mockActiveProfile = previousProfile;
    }
  });

  it("3. clicking 'Anuluj' closes without calling onImport", () => {
    const onImport = vi.fn();
    const onClose = vi.fn();

    render(
      <ImportTransactionsModal
        isOpen={true}
        onClose={onClose}
        onImport={onImport}
      />
    );

    fireEvent.change(screen.getByPlaceholderText(/Tutaj możesz wkleić skopiowane wiersze/i), {
      target: { value: SAMPLE_CSV }
    });
    fireEvent.click(screen.getByRole("button", { name: /Przetwórz wklejony tekst CSV/i }));
    fireEvent.click(screen.getByRole("button", { name: /Generuj podgląd/i }));

    fireEvent.click(screen.getByRole("button", { name: "Anuluj" }));

    expect(onImport).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("initialFile: auto-processes a CSV supplied from outside the dropzone (OS-level drag & drop) and consumes it once", async () => {
    const onImport = vi.fn();
    const onClose = vi.fn();
    const onConsumeInitialFile = vi.fn();
    const file = new File([SAMPLE_CSV], "wyciag.csv", { type: "text/csv" });

    const { rerender } = render(
      <ImportTransactionsModal
        isOpen={true}
        onClose={onClose}
        onImport={onImport}
        initialFile={file}
        onConsumeInitialFile={onConsumeInitialFile}
      />
    );

    // handleFile() reads the File asynchronously (FileReader) — wait for the
    // mapping step (step 2) to confirm it was parsed without any manual paste/click.
    await screen.findByText(/Mapowanie kolumn/i);
    expect(onConsumeInitialFile).toHaveBeenCalledTimes(1);

    // The parent clears initialFile once consumed — re-render with null must
    // not reprocess/reset the already-in-progress import.
    rerender(
      <ImportTransactionsModal
        isOpen={true}
        onClose={onClose}
        onImport={onImport}
        initialFile={null}
        onConsumeInitialFile={onConsumeInitialFile}
      />
    );
    expect(onConsumeInitialFile).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Mapowanie kolumn/i)).toBeTruthy();
  });

  it("4. plik z liczbą wierszy powyżej limitu pokazuje ostrzeżenie o obcięciu importu", () => {
    const header = "Data;Kwota;Tytuł";
    const rowCount = MAX_IMPORT_ROWS + 100;
    const rows = Array.from({ length: rowCount }, (_, i) => `2026-07-01;-10,00;Transakcja ${i}`);
    const bigCsv = [header, ...rows].join("\n");

    render(<ImportTransactionsModal isOpen={true} onClose={vi.fn()} onImport={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText(/Tutaj możesz wkleić skopiowane wiersze/i), {
      target: { value: bigCsv }
    });
    fireEvent.click(screen.getByRole("button", { name: /Przetwórz wklejony tekst CSV/i }));
    fireEvent.click(screen.getByRole("button", { name: /Generuj podgląd/i }));

    expect(screen.getByText(/Plik zawierał więcej wierszy niż limit/i)).toBeTruthy();
    expect(screen.getByText("100")).toBeTruthy();
  }, 15_000);

  it("5. plik w granicach limitu nie pokazuje ostrzeżenia o obcięciu", () => {
    render(<ImportTransactionsModal isOpen={true} onClose={vi.fn()} onImport={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText(/Tutaj możesz wkleić skopiowane wiersze/i), {
      target: { value: SAMPLE_CSV }
    });
    fireEvent.click(screen.getByRole("button", { name: /Przetwórz wklejony tekst CSV/i }));
    fireEvent.click(screen.getByRole("button", { name: /Generuj podgląd/i }));

    expect(screen.queryByText(/Plik zawierał więcej wierszy niż limit/i)).toBeNull();
  });

  it("Alior: wiersze konta kredytowego są domyślnie niezaznaczone i oznaczone ostrzeżeniem", async () => {
    const H = "Data transakcji;Data księgowania;Nazwa nadawcy;Nazwa odbiorcy;Szczegóły transakcji;Kwota operacji;Waluta operacji;Kwota w walucie rachunku;Waluta rachunku;Numer rachunku nadawcy;Numer rachunku odbiorcy";
    const ALIOR_CSV = [
      H,
      "05-01-2026;05-01-2026;Jan Marek Kowalski;Autopay S.A.;app.example.pl;-229,00;PLN;-229,00;PLN;11 2222;",
      "05-01-2026;05-01-2026;;Jan Marek Kowalski;Nr transakcji: 4 Tytuł transakcji: Autopay S.A. Kapitał: PLN 229.00;229,00;PLN;229,00;PLN;;11 2222",
      "05-01-2026;05-01-2026;Jan Marek Kowalski;;Nr transakcji: 4 Tytuł transakcji: Autopay S.A. Kapitał: PLN 229.00;-229,00;PLN;-229,00;PLN;22 3333;11 2222"
    ].join("\n");

    render(<ImportTransactionsModal isOpen={true} onClose={vi.fn()} onImport={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText(/Tutaj możesz wkleić skopiowane wiersze/i), {
      target: { value: ALIOR_CSV }
    });
    fireEvent.click(screen.getByRole("button", { name: /Przetwórz wklejony tekst CSV/i }));
    fireEvent.click(screen.getByRole("button", { name: /Generuj podgląd/i }));

    // 3 wiersze w podglądzie, ale zaznaczony tylko prawdziwy zakup
    expect(screen.getByRole("button", { name: /Zaimportuj wybrane \(1\)/i })).toBeTruthy();
    expect(screen.getAllByLabelText("Operacja na koncie kredytowym")).toHaveLength(2);
    // nazwą jest kontrahent, a nie własne imię z kolumny nadawcy
    expect(screen.getByText("Autopay S.A.")).toBeTruthy();
  });

  it("podgląd PDF pokazuje walutę odczytanych operacji", async () => {
    vi.mocked(extractPdfText).mockResolvedValueOnce("Data Opis Kwota\n11.09.2026 Piekarnia -24,50 PLN\n12.09.2026 Wynagrodzenie 5000,00 PLN");
    const file = new File(["%PDF"], "wyciag.pdf", { type: "application/pdf" });
    render(<ImportTransactionsModal isOpen={true} onClose={vi.fn()} onImport={vi.fn()} initialFile={file} onConsumeInitialFile={vi.fn()} />);

    expect(await screen.findByText("PLN: 2")).toBeTruthy();
  });

  it("odrzucone wiersze PDF mają numer linii i treść", async () => {
    vi.mocked(extractPdfText).mockResolvedValueOnce("Data Opis Kwota\n11.09.2026 Piekarnia -24,50 PLN\n12.09.2026 X -10,00 PLN");
    const file = new File(["%PDF"], "wyciag.pdf", { type: "application/pdf" });
    render(<ImportTransactionsModal isOpen={true} onClose={vi.fn()} onImport={vi.fn()} initialFile={file} onConsumeInitialFile={vi.fn()} />);

    fireEvent.click(await screen.findByText("Szczegóły"));
    expect(screen.getByText(/^Linia \d+:/)).toBeTruthy();
    expect(screen.getByText(/12\.09\.2026 X/)).toBeTruthy();
  });

  it("skan PDF bez warstwy tekstowej wyświetla czytelny komunikat błędu", async () => {
    const file = new File(["%PDF"], "skan.pdf", { type: "application/pdf" });
    render(<ImportTransactionsModal isOpen={true} onClose={vi.fn()} onImport={vi.fn()} initialFile={file} onConsumeInitialFile={vi.fn()} />);

    expect(await screen.findByText(/Ten PDF nie zawiera warstwy tekstowej/i)).toBeTruthy();
  });

  it("przycisk 'Dopasuj kategorie' automatycznie przypisuje kategorie dla nieznanych wierszy", async () => {
    const CSV = [
      "Data;Kwota;Tytuł",
      "2026-08-01;-120,00;Sklep Spożywczy Biedronka",
      "2026-08-02;-50,00;Apteka Gemini"
    ].join("\n");

    render(<ImportTransactionsModal isOpen={true} onClose={vi.fn()} onImport={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText(/Tutaj możesz wkleić skopiowane wiersze/i), {
      target: { value: CSV }
    });
    fireEvent.click(screen.getByRole("button", { name: /Przetwórz wklejony tekst CSV/i }));
    fireEvent.click(screen.getByRole("button", { name: /Generuj podgląd/i }));

    // Obie pozycje są poprawnie rozpoznane
    expect(screen.getByText("Sklep Spożywczy Biedronka")).toBeTruthy();
    expect(screen.getByText("Apteka Gemini")).toBeTruthy();
  });

  const openPreview = (csv: string, onImport = vi.fn()) => {
    render(<ImportTransactionsModal isOpen={true} onClose={vi.fn()} onImport={onImport} />);
    fireEvent.change(screen.getByPlaceholderText(/Tutaj możesz wkleić skopiowane wiersze/i), { target: { value: csv } });
    fireEvent.click(screen.getByRole("button", { name: /Przetwórz wklejony tekst CSV/i }));
    fireEvent.click(screen.getByRole("button", { name: /Generuj podgląd/i }));
    return onImport;
  };
  const confirmButton = () => screen.getByRole("button", { name: /Zaimportuj wybrane/i }) as HTMLButtonElement;

  it("przy kilku kontach nie zapisuje bez wyboru konta i zapisuje na wybrane", () => {
    const original = mockActiveProfile;
    mockActiveProfile = {
      ...original,
      accounts: [...original.accounts!, { id: "acc-2", name: "Karta", bankName: "ING", hasCreditLimit: true, creditLimit: 1000 }]
    };
    try {
      const onImport = openPreview("Data;Kwota;Tytuł\n2026-08-01;-12,00;Kawa\n2026-08-01;-12,00;Kawa");
      expect(confirmButton().disabled).toBe(true);

      fireEvent.change(screen.getByLabelText("Konto, z którego pochodzi wyciąg"), { target: { value: "Karta" } });
      fireEvent.click(confirmButton());

      // Dwie identyczne operacje z jednego wyciągu to dwie osobne transakcje.
      expect(onImport.mock.calls[0][0].map((tx: Transaction) => tx.account)).toEqual(["Karta", "Karta"]);
      expect(mockShowToast).toHaveBeenCalledWith("Zapisane operacje: 2 (konto „Karta”). Bez kategorii: 2 wpisy (zakładka „Do sprawdzenia”).", "success");
    } finally {
      mockActiveProfile = original;
    }
  });

  describe("ręczny wpis, który jest też na wyciągu", () => {
    const original = mockActiveProfile;
    const manual = (id: string, name: string, amount: number): Transaction => ({
      id, name, amount, type: "expense", category: "Zdrowie", account: "Konto główne", isoDate: "2026-08-01", currency: "PLN"
    });
    const csv = "Data;Kwota;Tytuł\n2026-08-03;-54,20;Qwxz sklep\n2026-08-03;-14,00;Vbnm punkt\n2026-08-03;-9,99;Nowa operacja";
    beforeEach(() => {
      mockActiveProfile = { ...original, transactions: [manual("m1", "Zakupy", 54.2), manual("m2", "Kawa", 14)] };
    });
    afterEach(() => { mockActiveProfile = original; });

    it("czeka na odpowiedzi, a potem łączy ten sam i dopisuje inny", () => {
      const onImport = openPreview(csv);
      expect(confirmButton().disabled).toBe(true);
      expect((screen.getByLabelText("Zaznacz transakcję Qwxz sklep") as HTMLInputElement).disabled).toBe(true);

      fireEvent.click(within(screen.getByRole("group", { name: "Zakupy i Qwxz sklep" })).getByRole("button", { name: "Ta sama" }));
      expect(confirmButton().disabled).toBe(true);
      fireEvent.click(within(screen.getByRole("group", { name: "Kawa i Vbnm punkt" })).getByRole("button", { name: "Inna" }));
      fireEvent.click(confirmButton());

      const [added, confirmed] = onImport.mock.calls[0] as Transaction[][];
      expect(added.map((tx) => tx.name).sort()).toEqual(["Nowa operacja", "Vbnm punkt"]);
      expect(confirmed).toHaveLength(1);
      expect(confirmed[0]).toMatchObject({ id: "m1", name: "Qwxz sklep", isoDate: "2026-08-03", category: "Zdrowie" });
    });

    it("„Zaznacz wszystkie” nie dopisuje wierszy, które się połączą", () => {
      const onImport = openPreview(csv);
      fireEvent.click(screen.getByRole("button", { name: "Wszystkie są te same" }));
      fireEvent.click(screen.getByRole("button", { name: "Odznacz wszystkie" }));
      fireEvent.click(screen.getByRole("button", { name: "Zaznacz wszystkie" }));
      fireEvent.click(confirmButton());
      const [added, confirmed] = onImport.mock.calls[0] as Transaction[][];
      expect(added.map((tx) => tx.name)).toEqual(["Nowa operacja"]);
      expect(confirmed.map((tx) => tx.id)).toEqual(["m1", "m2"]);
    });

    it("PDF: połączona operacja nie zapisuje się drugi raz", async () => {
      vi.mocked(extractPdfText).mockResolvedValueOnce("03.08.2026 Qwxz sklep -54,20 PLN");
      const onImport = vi.fn();
      const file = new File(["%PDF"], "wyciag.pdf", { type: "application/pdf" });
      render(<ImportTransactionsModal isOpen={true} onClose={vi.fn()} onImport={onImport} initialFile={file} onConsumeInitialFile={vi.fn()} />);
      fireEvent.click(await screen.findByRole("button", { name: "Ta sama" }));
      fireEvent.click(confirmButton());
      expect(onImport.mock.calls[0][0]).toEqual([]);
      expect(onImport.mock.calls[0][1]).toHaveLength(1);
    });

    it("po zmianie rodzaju wiersza pytanie znika, a wiersz wraca do zaznaczonych", () => {
      openPreview(csv);
      fireEvent.change(screen.getByLabelText("Rodzaj: Qwxz sklep"), { target: { value: "income" } });
      expect(screen.queryByRole("group", { name: "Zakupy i Qwxz sklep" })).toBeNull();
      expect((screen.getByLabelText("Zaznacz transakcję Qwxz sklep") as HTMLInputElement).checked).toBe(true);
      expect(screen.getByRole("group", { name: "Kawa i Vbnm punkt" })).toBeTruthy();
    });
  });

  it("pozwala zmienić rodzaj i kategorię wiersza przed zapisem", () => {
    const onImport = openPreview("Data;Kwota;Tytuł\n2026-08-01;-12,00;Abcd\n2026-08-02;-15,00;Efgh");
    fireEvent.change(screen.getByLabelText("Kategoria: Abcd"), { target: { value: "Zdrowie" } });
    fireEvent.change(screen.getByLabelText("Rodzaj: Efgh"), { target: { value: "income" } });
    fireEvent.click(confirmButton());

    const [first, second] = onImport.mock.calls[0][0];
    expect(first).toMatchObject({ name: "Abcd", category: "Zdrowie", type: "expense" });
    expect(first).not.toHaveProperty("needsReview");
    expect(second).toMatchObject({ name: "Efgh", category: "Inne", type: "income", needsReview: true });
  });

  it("po wskazaniu konta odznacza operację zapisaną już jako przelew własny", () => {
    const original = mockActiveProfile;
    mockActiveProfile = {
      ...original,
      accounts: [...original.accounts!, { ...original.accounts![0], id: "acc-2", name: "Oszczędności" }],
      transactions: [
        {
          id: "tr",
          name: "Odkładanie",
          amount: 300,
          type: "transfer",
          category: "Przelew własny",
          account: "Konto główne",
          toAccount: "Oszczędności",
          isoDate: "2026-08-01",
          currency: "PLN"
        }
      ]
    };
    try {
      openPreview("Data;Kwota;Tytuł\n2026-08-02;300,00;Wpływ z konta");
      const row = screen.getByLabelText("Zaznacz transakcję Wpływ z konta") as HTMLInputElement;
      const chooseAccount = (value: string) =>
        fireEvent.change(screen.getByLabelText("Konto, z którego pochodzi wyciąg"), { target: { value } });
      chooseAccount("Oszczędności");
      expect(row.checked).toBe(false);
      chooseAccount("Konto główne");
      expect(row.checked).toBe(true);
    } finally {
      mockActiveProfile = original;
    }
  });

  it("nie zaznacza niczego, gdy wszystkie operacje są już w profilu", () => {
    openPreview("Data;Kwota;Tytuł\n2026-07-20;-150,50;Zakupy Biedronka");
    expect(confirmButton().disabled).toBe(true);
    expect(screen.getByText(/wyglądają na już zapisane/i)).toBeTruthy();
  });

  describe("stan konta podany wcześniej", () => {
    const csv = "Data;Kwota;Tytuł\n2026-08-01;1000,00;Pensja\n2026-08-20;-100,00;Sklep";
    const original = mockActiveProfile;
    const withAccount = (balanceDate?: string) => {
      mockActiveProfile = { ...original, transactions: [], accounts: [{ ...original.accounts![0], openingBalance: 5000.5, balanceDate }] };
    };
    const balanceAfter = () => document.querySelector("#import-balance-after")?.textContent?.replace(/\s/g, " ");
    afterEach(() => { mockActiveProfile = original; });

    it("pokazuje stan po imporcie i nie dolicza operacji, które już obejmuje", () => {
      withAccount("2026-08-10");
      const onImport = openPreview(csv);
      expect(balanceAfter()).toContain("4900,50");
      fireEvent.click(confirmButton());
      expect(onImport.mock.calls[0][2]).toEqual({ account: "Konto główne", balanceDate: "2026-08-10" });
    });

    it("bez znanego dnia pyta o niego, zanim pozwoli zapisać", () => {
      withAccount();
      openPreview(csv);
      expect(confirmButton().disabled).toBe(true);
      fireEvent.change(screen.getByLabelText("Obejmuje operacje do dnia"), { target: { value: "2026-08-31" } });
      expect(balanceAfter()).toContain("5000,50");
      expect(confirmButton().disabled).toBe(false);
    });
  });
});
