export interface HelpArticle {
  id: string;
  section: string;
  question: string;
  /** Akapity odpowiedzi. */
  answer: string[];
  /** Słowa, których nie ma w treści, a pod którymi ktoś może szukać (także dawne nazwy funkcji). */
  keywords?: string;
}

/** Kolejność jak w menu aplikacji. */
export const HELP_SECTIONS = [
  "Pierwsze kroki",
  "Start",
  "Transakcje",
  "Plan",
  "Majątek i kredyty",
  "Analizy",
  "Dane i bezpieczeństwo"
] as const;

export const helpArticles: HelpArticle[] = [
  {
    id: "first-steps",
    section: "Pierwsze kroki",
    question: "Od czego zacząć?",
    answer: [
      "1. W Ustawieniach → Konta dodaj swoje konta i wpisz ich stan z banku. Od tej chwili Saldo zmienia ten stan o każdy wpis.",
      "2. W Ustawieniach → Automatyzacja dodaj wypłatę jako wpis cykliczny. Bez niej kwota do wydania liczy się do końca miesiąca, a nie do wypłaty.",
      "3. W Planie → Płatności dodaj rachunki z terminami.",
      "4. W Transakcjach zaimportuj wyciąg z banku albo dodawaj wpisy ręcznie."
    ],
    keywords: "początek instrukcja szybki start"
  },
  {
    id: "search",
    section: "Pierwsze kroki",
    question: "Jak szybko coś znaleźć lub dodać?",
    answer: [
      "Naciśnij Cmd+K (Mac), Ctrl+K (Windows, Linux) albo „/”. Na telefonie dotknij lupy. Wyszukiwarka otwiera widoki, działy ustawień i pojedyncze transakcje.",
      "Możesz też wpisać całe zdanie, na przykład „kawa 18 zł” albo „prąd 340 zł za 3 dni”, i dodać z niego wydatek lub rachunek."
    ],
    keywords: "paleta komend skróty klawiszowe cmdk"
  },
  {
    id: "profiles",
    section: "Pierwsze kroki",
    question: "Jak prowadzić wspólny budżet?",
    answer: [
      "Utwórz profil wspólny w Ustawieniach → Profile. Każdy profil ma osobne konta, wpisy i cele.",
      "Przy wydatku zaznacz, kto płacił i jak dzielicie koszt. Saldo podaje jedną kwotę wyrównania. Wydatki w obcej walucie przelicza po kursie NBP.",
      "Gdy płacił partner, konto ustawia się na „Poza kontami w Saldo” i stan Twoich kont się nie zmienia. Jeśli prowadzisz tu także konto partnera, wybierz je z listy. Wpisy z wcześniejszych wersji zostają przy swoim koncie; popraw je przez edycję."
    ],
    keywords: "partner rozliczenia podział 50/50 domowy"
  },
  {
    id: "tour",
    section: "Pierwsze kroki",
    question: "Jak obejrzeć samouczek jeszcze raz?",
    answer: [
      "Samouczek pokazuje się raz, po utworzeniu pierwszego profilu. Możesz go obejrzeć ponownie w każdej chwili: wybierz „Pokaż samouczek” u góry tej strony."
    ],
    keywords: "wprowadzenie przewodnik tour animacja"
  },
  {
    id: "demo",
    section: "Pierwsze kroki",
    question: "Jak wypróbować Saldo bez własnych danych?",
    answer: [
      "Na pierwszym ekranie albo przy wyborze profilu włącz tryb demonstracyjny. Zobaczysz przykładowe konta, wpisy, rachunki, cele i kredyt.",
      "Zmiany w tym trybie nigdzie się nie zapisują, a Twoich profili w nim nie widać. Wyjdziesz przyciskiem na pasku u góry."
    ],
    keywords: "demo przykład test próba"
  },
  {
    id: "to-spend",
    section: "Start",
    question: "Jak liczy się kwota do wydania?",
    answer: [
      "Stan kont do wydawania − nieopłacone rachunki − opłaty cykliczne − raty kredytów − cele, których nie pokrywają konta oszczędnościowe.",
      "Okres trwa do dnia przed najbliższą wypłatą. Bez cyklicznego przychodu trwa do końca miesiąca.",
      "Konto oszczędnościowe wyłącz z tej kwoty w Ustawieniach → Konta. Cały rachunek zobaczysz na Starcie pod „Jak to policzyliśmy?”."
    ],
    keywords: "safe-to-spend bezpieczna kwota pulpit"
  },
  {
    id: "action-plans",
    section: "Start",
    question: "Czym są plany działania?",
    answer: [
      "To gotowe listy kroków: poduszka finansowa, spłata długów, przegląd stałych kosztów i budżet 50/30/20. Kwoty pochodzą z Twoich danych, a kroki odhaczasz.",
      "Plany powstają ze stałych reguł, bez sztucznej inteligencji."
    ],
    keywords: "doradca finansowy umiejętności skills"
  },
  {
    id: "import",
    section: "Transakcje",
    question: "Jak zaimportować wyciąg z banku?",
    answer: [
      "Pobierz wyciąg ze strony banku i wybierz „Importuj wyciąg”. Jeśli bank daje wybór, weź MT940, CAMT.053 albo OFX: nie trzeba w nich wskazywać kolumn, a Saldo sprawdza zgodność z saldem końcowym, o ile bank je podał.",
      "Przy pliku CSV wybierz bank. Gotowe układy mają mBank, PKO BP, ING, Erste (dawny Santander), Millennium, Pekao, Alior, BNP Paribas i Revolut. Działa też wklejony tekst i PDF, w którym da się zaznaczyć tekst.",
      "Przed zapisem zobaczysz podgląd. Operacje podobne do zapisanych wcześniej są oznaczone, żeby się nie podwoiły. Dotyczy to też wpisów cyklicznych i opłaconych rachunków, które bank nazywa inaczej.",
      "Jeśli wydatek był już dodany ręcznie, Saldo zapyta, czy to ta sama operacja. Wpisy łączą się wtedy w jeden: data i opis są z banku, a kategoria z Twojego wpisu.",
      "Import starszych operacji nie zmienia stanu konta, który wpisałeś w Ustawieniach → Konta. Saldo pamięta dzień, do którego ten stan jest aktualny, i pokazuje stan po imporcie, zanim cokolwiek zapisze. Dzień możesz tam poprawić.",
      "Na telefonie z Androidem nie trzeba szukać pliku: w aplikacji banku lub poczty użyj „Udostępnij” i wybierz Saldo."
    ],
    keywords: "csv sta xml excel duplikaty format santander"
  },
  {
    id: "own-transfer",
    section: "Transakcje",
    question: "Jak zapisać przelew między własnymi kontami?",
    answer: [
      "Wybierz typ „Przelew własny”. Zmieni stan obu kont, ale nie policzy się jako przychód ani wydatek. Tak samo zapisz spłatę własnej karty.",
      "Po imporcie dwóch wyciągów ten sam przelew bywa zapisany dwa razy. Zakładka „Do sprawdzenia” wskazuje takie pary i łączy je po Twojej zgodzie."
    ],
    keywords: "karta kredytowa oszczędności łączenie"
  },
  {
    id: "categories",
    section: "Transakcje",
    question: "Jak kategorie mogą nadawać się same?",
    answer: [
      "W Ustawieniach → Automatyzacja dodaj regułę, na przykład „Biedronka” → Żywność. Działa przy imporcie i podpowiada kategorię przy ręcznym wpisie.",
      "Gdy przy nowym wpisie wybierzesz inną kategorię, niż podpowiada Saldo, zapyta ono, czy zapamiętać ją jako regułę. Kategoria wybrana ręcznie zawsze wygrywa z regułą.",
      "Paragon z różnymi zakupami podziel w formularzu przyciskiem „Podziel na kilka kategorii”."
    ],
    keywords: "reguły smart rules automatyczna kategoryzacja podział"
  },
  {
    id: "own-categories",
    section: "Transakcje",
    question: "Jak dodać własną kategorię?",
    answer: [
      "W Ustawieniach → Kategorie wybierz „Dodaj kategorię”, na przykład Restauracje. Pojawi się przy wpisach, imporcie, limitach, regułach i w raportach.",
      "Zmiana nazwy obejmie też zapisane wpisy, limity i reguły. Po usunięciu kategorii wpisy ją zachowają, a znikną jej limit i reguły. Wbudowanych kategorii nie da się zmienić ani usunąć."
    ],
    keywords: "nowa kategoria restauracje ikona zmiana nazwy usunięcie"
  },
  {
    id: "edit-account",
    section: "Transakcje",
    question: "Co się stanie, gdy zmienię nazwę konta albo je usunę?",
    answer: [
      "Nazwę zmienisz ołówkiem w Ustawieniach → Konta. Dostaną ją też wpisy, rachunki i reguły tego konta, a saldo się nie zmieni.",
      "Po usunięciu konta jego wpisy zostają w historii, ale całe saldo przestaje się liczyć do majątku i kwoty do wydania.",
      "Jeśli konto zostało usunięte w wersji 1.8.0 lub starszej, a majątek dalej się nie zgadza, dodaj je ponownie pod tą samą nazwą i usuń jeszcze raz."
    ],
    keywords: "zmiana nazwy usunięcie konto majątek saldo bank"
  },
  {
    id: "currencies",
    section: "Transakcje",
    question: "Jak przeliczane są waluty?",
    answer: [
      "Po średnim kursie NBP z najnowszej pobranej tabeli, a nie po kursie z dnia operacji. Nowa tabela zmienia więc także przeliczenie starszych wpisów.",
      "Saldo pobiera tabelę najwyżej raz na dobę i tylko wtedy, gdy używasz obcej waluty. Bez internetu korzysta z ostatniej tabeli, a gdy jej nie ma, z kursów przybliżonych i mówi o tym.",
      "Raporty PDF i eksport budżetu też podają sumy w walucie profilu."
    ],
    keywords: "nbp eur usd gbp chf euro dolar kurs"
  },
  {
    id: "budget",
    section: "Plan",
    question: "Kiedy budżet ostrzega?",
    answer: [
      "Gdy wydasz 80% limitu kategorii i gdy go przekroczysz. Rachunki i raty znane z góry nie wywołują ostrzeżenia, dopóki mieszczą się w limicie.",
      "Przy ustalaniu limitów Saldo podpowiada średnią z ostatnich pełnych miesięcy."
    ],
    keywords: "limity kategorie przekroczenie"
  },
  {
    id: "payments",
    section: "Plan",
    question: "Co się dzieje po opłaceniu rachunku?",
    answer: [
      "„Opłać” pyta o datę, kwotę, konto i kategorię, a potem dodaje wydatek do Transakcji. Rachunek, który się powtarza, dostaje następny termin. Pomyłkę cofniesz.",
      "Saldo nie wykonuje przelewów. Rachunek trzeba opłacić w banku.",
      "Na telefonie z Androidem włącz w Płatnościach przypomnienia: przyjdą dzień przed terminem i w dniu terminu, także przy zamkniętym Saldo."
    ],
    keywords: "subskrypcje czynsz termin zaległe przypomnienie kalendarz ics"
  },
  {
    id: "goals",
    section: "Plan",
    question: "Czy wpłata na cel jest wydatkiem?",
    answer: [
      "Nie. Pieniądze zostają na Twoim koncie, a cel tylko je rezerwuje, więc spada kwota do wydania.",
      "Jeśli podasz termin, Saldo pokaże, ile odkładać co miesiąc."
    ],
    keywords: "skarbonka oszczędzanie wypłać"
  },
  {
    id: "net-worth",
    section: "Majątek i kredyty",
    question: "Co wchodzi do majątku netto?",
    answer: [
      "Konta, inwestycje i rzeczy z Twojej listy (mieszkanie, samochód), pomniejszone o długi i nieopłacone rachunki.",
      "Wartości rzeczy i inwestycji wpisujesz ręcznie, bo Saldo nie pobiera wycen. Mieszkanie powiązane z kredytem liczy się raz. Historia zapisuje się raz w miesiącu."
    ],
    keywords: "net worth aktywa pasywa inwestycje nieruchomość"
  },
  {
    id: "overpay",
    section: "Majątek i kredyty",
    question: "Jak sprawdzić, co da nadpłata kredytu?",
    answer: [
      "Otwórz szczegóły kredytu i wpisz kwotę nadpłaty. Zobaczysz nowy termin końca i oszczędność na odsetkach.",
      "Przy kilku długach otwórz „Plan spłaty”. Metoda lawiny zaczyna od najwyższego oprocentowania i kosztuje najmniej odsetek. Metoda kuli śnieżnej zaczyna od najmniejszego długu, więc pierwszy znika szybciej.",
      "Wynik jest szacunkiem przy stałym oprocentowaniu. Nie obejmuje prowizji banku za wcześniejszą spłatę."
    ],
    keywords: "hipoteka kula śnieżna lawina snowball avalanche what-if scenariusz symulator rata mortgage pro"
  },
  {
    id: "refinance",
    section: "Majątek i kredyty",
    question: "Jak porównać ofertę innego banku?",
    answer: [
      "W Kredytach otwórz „Refinansowanie” i wpisz oprocentowanie, okres i prowizję z oferty. Saldo nie pobiera ofert z rynku.",
      "Porównuj łączny koszt, nie samą ratę. Dłuższy okres obniża ratę, ale zwykle podnosi sumę odsetek."
    ],
    keywords: "przeniesienie kredytu konsolidacja"
  },
  {
    id: "analysis",
    section: "Analizy",
    question: "Z czym porównywany jest trwający miesiąc?",
    answer: [
      "Z tymi samymi dniami poprzedniego miesiąca. Porównanie kilku dni z całym miesiącem wyglądałoby na spadek wydatków.",
      "Dłuższe zmiany pokazuje zakładka „Trendy”, a saldo na 30, 60 i 90 dni „Prognoza”."
    ],
    keywords: "wykres statystyki"
  },
  {
    id: "cushion",
    section: "Analizy",
    question: "Na ile miesięcy wystarczy poduszka?",
    answer: [
      "Saldo dzieli dostępne oszczędności przez Twoje średnie miesięczne wydatki. Wynik jest w zakładce „Prognoza”.",
      "Często zaleca się 3–6 miesięcy. To ogólna wskazówka, a nie próg dobry dla każdego."
    ],
    keywords: "runway bufor płynność fundusz awaryjny burn rate"
  },
  {
    id: "rule",
    section: "Analizy",
    question: "Co oznacza podział 50/30/20?",
    answer: [
      "To popularna wskazówka: 50% dochodu na potrzeby, 30% na zachcianki, 20% na oszczędności. Saldo zalicza raty kredytów do potrzeb. Przy własnej kategorii zaznaczasz to samodzielnie."
    ],
    keywords: "potrzeby zachcianki oszczędności"
  },
  {
    id: "phone-and-computer",
    section: "Dane i bezpieczeństwo",
    question: "Jak używać Saldo na telefonie i komputerze?",
    answer: [
      "Na komputerze otwórz Ustawienia → Telefon i zapisz plik. Prześlij go na telefon z Androidem, wybierz w Ustawieniach → Komputer i przepisz kod. Kodu nie wysyłaj razem z plikiem. Na obu urządzeniach potrzebne jest Saldo 1.10.0 lub nowsze.",
      "Potem w telefonie dopisujesz wydatki, wyciągi i opłacone rachunki, a plan zmieniasz na komputerze. Telefon wysyła zaszyfrowany plik ze zmianami, komputer pokazuje je do sprawdzenia i zapisuje stan, który wczytujesz w telefonie.",
      "Jeśli oba urządzenia mają już dane, przy łączeniu wybierasz w telefonie, który plan zostaje. Gdy zostaje plan z telefonu, telefon wysyła go na komputer. Wpisy z drugiego urządzenia sprawdzasz na komputerze, więc nic się nie podwaja.",
      "Zgubiony albo wczytany dwa razy plik niczego nie psuje. Pięć ostatnich przyjęć możesz na komputerze cofnąć.",
      "Wymianę zakończysz w tym samym miejscu przyciskiem „Rozłącz”. Każde urządzenie zachowa swoje dane. Najpierw wyślij zmiany z telefonu, bo po rozłączeniu komputer ich nie przyjmie."
    ],
    keywords: "synchronizacja wymiana android połączenie para rozłączenie"
  },
  {
    id: "where-data",
    section: "Dane i bezpieczeństwo",
    question: "Gdzie są moje dane?",
    answer: [
      "Tylko na tym urządzeniu. Saldo nie ma konta, chmury ani statystyk użycia i nie korzysta ze sztucznej inteligencji. Logowanie Google i synchronizacja zostały usunięte w wersji 1.8.0.",
      "Na komputerze wszystkie dane są zaszyfrowane kluczem z sejfu systemu (Pęk kluczy na macOS, DPAPI na Windows). W przeglądarce chroni je Twoje hasło.",
      "Wyczyszczenie danych przeglądarki kasuje też Saldo. Na iPhonie dodaj je do ekranu głównego, bo Safari usuwa dane stron, na które długo nie wchodzisz. Kopię zapisuj poza tym urządzeniem.",
      "Z internetu pobiera kursy NBP, gdy używasz obcej waluty. Wersja na komputer sprawdza też aktualizacje, co wyłączysz w Ustawieniach → Wygląd i aplikacja."
    ],
    keywords: "prywatność serwer ai local-first internet szyfrowanie google synchronizacja chmura"
  },
  {
    id: "which-code",
    section: "Dane i bezpieczeństwo",
    question: "Który PIN, hasło albo klucz do czego służy?",
    answer: [
      "Na co dzień na Macu i Windowsie: jeden PIN do Saldo, wspólny dla wszystkich profili. Jest opcjonalny, ustawisz go w Ustawieniach → Bezpieczeństwo. W przeglądarce zamiast niego jest hasło, a na telefonie odcisk palca albo blokada ekranu.",
      "Awaryjnie: klucz odzyskiwania. Potrzebny, gdy zapomnisz PIN-u, zmienisz komputer albo otwierasz automatyczną kopię z innego urządzenia.",
      "Do pliku: hasło, które sam nadajesz przy zapisywaniu zaszyfrowanej kopii. Otwiera tylko ten plik.",
      "Starsze wersje miały też osobny PIN każdego profilu. Saldo na komputerze poprosi o niego ostatni raz i już go nie używa.",
      "Okno macOS z prośbą o hasło do Pęku kluczy pochodzi od systemu, a nie od Saldo. Wpisuje się w nim hasło do komputera."
    ],
    keywords: "pin hasło kod klucz odzyskiwania blokada pęk kluczy profil"
  },
  {
    id: "lost-password",
    section: "Dane i bezpieczeństwo",
    question: "Co, jeśli zapomnę hasła lub PIN-u?",
    answer: [
      "Dane otworzy klucz odzyskiwania, pokazany przy włączaniu szyfrowania. Trzymaj go poza tym urządzeniem.",
      "Na Androidzie Saldo otwiera odcisk palca albo blokada ekranu telefonu, więc osobnego PIN-u nie ma.",
      "Bez klucza i bez kopii danych nie odczyta nikt, także autorzy Saldo."
    ],
    keywords: "szyfrowanie recovery blokada"
  },
  {
    id: "auto-lock",
    section: "Dane i bezpieczeństwo",
    question: "Kiedy Saldo samo się blokuje?",
    answer: [
      "Po kilku minutach bez ruchu Saldo zasłania dane i prosi o PIN lub hasło, jeśli są ustawione. Domyślnie po 5 minutach. Czas zmienisz w Ustawieniach → Bezpieczeństwo → „Automatyczna blokada”: 1, 5, 15 lub 30 minut albo nigdy.",
      "Na komputerze Saldo blokuje się też od razu, gdy komputer przechodzi w uśpienie lub blokujesz ekran.",
      "Na telefonie Saldo blokuje się też po zminimalizowaniu i po zgaszeniu ekranu, domyślnie po minucie. W tym samym miejscu wybierzesz „Od razu” albo „Po 5 minutach”. Blokada zamyka niedokończony wpis, więc zapisz go przed wyjściem."
    ],
    keywords: "bezczynność uśpienie zminimalizowanie odcisk telefon zasłona pin hasło timeout"
  },
  {
    id: "backup",
    section: "Dane i bezpieczeństwo",
    question: "Jak zrobić kopię lub przenieść dane?",
    answer: [
      "W Ustawieniach → Kopie i raporty zapisz kopię zaszyfrowaną hasłem i wczytaj ją na drugim urządzeniu. Do używania telefonu i komputera na zmianę służy wymiana (na komputerze Ustawienia → Telefon), ale kopii nie zastępuje.",
      "Na komputerze Saldo samo trzyma kopie z ostatnich 7 dni, ale na tym samym dysku. W tym samym dziale wybierz folder na drugą kopię, na przykład na dysku zewnętrznym albo w folderze synchronizowanym z chmurą.",
      "Na telefonie wybierz w tym samym dziale folder na automatyczne kopie. Kopia w pamięci telefonu zginie razem z nim, więc co jakiś czas użyj „Wyślij kopię”.",
      "Do wybranego folderu trafiają tylko zaszyfrowane kopie. Na nowym urządzeniu otworzy je klucz odzyskiwania, więc trzymaj go osobno.",
      "Wczytanie kopii zastępuje obecne dane. Pomyłkę cofniesz przyciskiem „Cofnij wczytanie kopii” w tym samym dziale, ale tylko do zamknięcia Saldo."
    ],
    keywords: "backup eksport json nowy komputer przywracanie"
  },
  {
    id: "doctor",
    section: "Dane i bezpieczeństwo",
    question: "Jak znaleźć błędy we wpisach?",
    answer: [
      "W Ustawieniach → Kopie i raporty wybierz „Sprawdź dane”. Doktor Saldo szuka powtórzonych wpisów, brakujących kategorii i kont, błędnych dat oraz niezgodnych kwot.",
      "Przejrzyj listę przed naprawą: dwa takie same zakupy jednego dnia mogą być prawdziwe."
    ],
    keywords: "doktor saldo duplikaty samonaprawa self-healing audyt"
  }
];
