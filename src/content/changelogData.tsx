import React from "react";
import { Sparkles, CheckCircle2, Cloud, Shield, Wallet, Smartphone, TrendingUp, BookOpen, Sliders, Globe, Landmark, Database, Laptop } from "lucide-react";

export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  icon: React.ReactNode;
  features: string[];
}

export const changelogData: ChangelogEntry[] = [
  {
    version: "v1.10.0",
    date: "Styczeń 2027",
    title: "Wymiana telefonu z komputerem",
    icon: <Smartphone className="w-5 h-5 text-brand" />,
    features: [
      "[Telefon i Komputer] Telefon z Androidem dopisuje wydatki, wyciągi i opłacone rachunki, a plan prowadzisz na komputerze. Zacznij na komputerze: Ustawienia → Telefon.",
      "[Zaszyfrowane Pliki] Urządzenia przekazują sobie pliki, które przesyłasz samodzielnie. Pierwszy otwiera jednorazowy kod.",
      "[Sprawdzanie Zmian] Komputer pokazuje zmiany z telefonu przed zapisaniem i pyta o prawdopodobne duplikaty. Pięć ostatnich przyjęć można cofnąć.",
      "[Wybór Planu] Gdy oba urządzenia mają dane, przy łączeniu wybierasz, który plan zostaje.",
      "[Android] Okno odblokowania otwiera się zawsze po powrocie do Saldo."
    ]
  },
  {
    version: "v1.9.2",
    date: "Grudzień 2026",
    title: "Poprawki danych, kwot i blokad",
    icon: <Shield className="w-5 h-5 text-brand" />,
    features: [
      "[Dane Profilu z PIN-em] Otwarcie zablokowanego profilu w Ustawieniach nie zastępuje już jego danych pustym profilem.",
      "[Jeden PIN] Na komputerze PIN do Saldo otwiera wszystkie profile. O stary PIN profilu aplikacja zapyta ostatni raz.",
      "[Stan Konta] Wpisany stan ma datę, więc import starszych operacji go nie zmienia. Nowe wpisy biorą walutę konta, a wydatek opłacony przez partnera nie obciąża Twojego konta.",
      "[Import] Saldo pyta, czy wpis ręczny i wiersz wyciągu to ta sama operacja. Wklejony wiersz bez daty jest odrzucany.",
      "[Kredyty] Kalkulator, PDF i prognoza spłaty liczą prawdziwy okres i odsetki.",
      "[Cofanie Kopii] Wczytanie kopii da się cofnąć do zamknięcia aplikacji.",
      "[Mac] „Dodaj wpis” na górnej belce znów reaguje na kliknięcie.",
      "[Android] System rzadziej zamyka Saldo razem z Usługami Google."
    ]
  },
  {
    version: "v1.9.1",
    date: "Grudzień 2026",
    title: "Android: wydanie próbne",
    icon: <Smartphone className="w-5 h-5 text-brand" />,
    features: [
      "[Szyfrowanie na Telefonie] Wszystkie dane szyfruje klucz z sejfu telefonu. Otwiera go odcisk palca albo blokada ekranu, a w razie utraty klucz odzyskiwania.",
      "[Blokada] Saldo blokuje się po bezczynności i po zminimalizowaniu. Czas wybierzesz w Ustawieniach → Bezpieczeństwo.",
      "[Kopie na Telefonie] Zaszyfrowana kopia zapisuje się sama w wybranym folderze, a „Wyślij kopię” przekazuje ją poza telefon.",
      "[Wyciąg z Aplikacji Banku] Plik wysłany przez „Udostępnij” otwiera okno importu. Nic nie zapisuje się bez potwierdzenia.",
      "[Szybki Wydatek] Skrót po przytrzymaniu ikony Saldo i kafelek w szybkich ustawieniach.",
      "[Przypomnienia] Telefon przypomni o rachunku dzień przed terminem i w dniu terminu, bez nazw i kwot."
    ]
  },
  {
    version: "v1.9.0",
    date: "Grudzień 2026",
    title: "Samouczek, własne kategorie i nowe logo",
    icon: <Sparkles className="w-5 h-5 text-brand" />,
    features: [
      "[Samouczek] Po utworzeniu pierwszego profilu pięć krótkich scen pokazuje działy menu. Można go pominąć i obejrzeć ponownie z Pomocy.",
      "[Własne Kategorie] Dodasz własne kategorie wydatków i przychodów z ikoną (Ustawienia → Kategorie). Zmiana nazwy obejmuje też zapisane wpisy, reguły i limity.",
      "[Zmiana Nazwy Konta] Nowa nazwa trafia do wpisów, rachunków i reguł tego konta, a saldo się nie zmienia.",
      "[Druga Kopia] Na komputerze możesz wskazać folder, np. na dysku zewnętrznym, do którego trafia druga, zaszyfrowana kopia automatyczna.",
      "[Nowe Logo] Jeden znak we wszystkich miejscach: w Docku, na pasku zadań, w przeglądarce i w aplikacji.",
      "[Poprawki Obliczeń] Usunięte konto znika z majątku w całości, raporty PDF i eksporty przeliczają obce waluty, a konto w obcej walucie liczy się po kursie NBP.",
      "[Reguły Kategorii] Jedna lista reguł dla wpisów i importu. Pytanie o zapamiętanie reguły nie znika już po ułamku sekundy.",
      "[Import] Wpisy cykliczne i opłacone rachunki pod inną nazwą w banku są rozpoznane i domyślnie odznaczone."
    ]
  },
  {
    version: "v1.8.0",
    date: "Grudzień 2026",
    title: "Nowy układ, szyfrowanie wszystkich danych, bez konta i bez AI",
    icon: <Shield className="w-5 h-5 text-brand" />,
    features: [
      "[Nowy Układ] Menu Start, Transakcje, Plan, Majątek i Analizy. Start zaczyna się od kwoty do wydania, liczonej do najbliższej wypłaty, z rozpisanym rachunkiem („Jak to policzyliśmy?”).",
      "[Szyfrowanie] Aplikacja na komputerze szyfruje wszystkie dane kluczem z sejfu systemu (Pęk kluczy na macOS, DPAPI na Windows). Przy pierwszym uruchomieniu pokazuje klucz odzyskiwania: zapisz go, bo bez niego po utracie sejfu systemu danych nie da się odzyskać. W przeglądarce dane chroni hasło (co najmniej 12 znaków). Blokada po bezczynności lub uśpieniu chowa dane i wraca do ekranu PIN-u.",
      "[Konta i Przelewy] Każde konto ma saldo, które aktualizują transakcje. Przelew między własnymi kontami jest osobnym rodzajem wpisu i nie liczy się do przychodów ani wydatków.",
      "[Transakcje] Filtry miesiąca, konta i kategorii z sumami, zmiany wielu wpisów naraz z „Cofnij”, podział wpisu na kilka kategorii i lista „Do sprawdzenia” z podejrzanymi duplikatami i przelewami.",
      "[Import Wyciągów] Pliki MT940, CAMT.053 i OFX bez ustawiania kolumn, a CSV dopasowane do PKO BP, ING, mBanku, Millennium, Pekao, Aliora, Revoluta i Erste. Zwrot za kartę nie zapisuje się już jako wydatek, a numer przed kwotą w PDF nie skleja się z nią. Import ostrzega, gdy saldo w pliku nie zgadza się z kwotami. Kategorię i rodzaj wpisu poprawisz już w podglądzie.",
      "[Plan] Zwarty budżet z kategoriami najbliżej limitu na górze, płatności według terminu z opłacaniem, które można cofnąć, i cele z wpłatami, wypłatami i historią.",
      "[Majątek i Kredyty] Lista rzeczy i comiesięczna historia majątku netto. Kredyty z trzema najważniejszymi liczbami, planem spłaty i refinansowaniem.",
      "[Analizy] Trzy zakładki: „Ten miesiąc”, „Trendy” z 12 miesięcy i „Prognoza” salda na 30, 60 i 90 dni, która uwzględnia raty kredytów i nie liczy rachunków dwa razy.",
      "[Ustawienia, Okna i Pomoc] Ustawienia w sześciu działach z wyszukiwarką. Okna mają jeden styl, na telefonie wysuwają się od dołu, a animacje nie zacinają się przy liczeniu danych (systemowe „ogranicz ruch” je wyłącza). Pomoc napisana od nowa, krótkimi odpowiedziami. Doktor Saldo nie usuwa już wpisów ani nie zmienia dat bez pytania.",
      "[Bez Konta i Chmury] Usunęliśmy logowanie Google, synchronizację i kopię na Dysku Google. Dane są tylko na Twoim urządzeniu, a na inne przeniesiesz je zaszyfrowanym eksportem z osobnym hasłem.",
      "[Bez AI] Kategorie dopasowuje słownik sklepów i Twoja historia, faktury czyta lokalny parser, a „Plany działania” opierają się na jawnych regułach.",
      "[Poprawki Obliczeń] Kwoty w obcych walutach są przeliczane w budżecie, analizach i kredytach, cele nie są liczone podwójnie, a kwota z przecinkiem przy angielskim systemie nie traci już przecinka. Prognoza 30/60/90 dni uwzględnia zaległe rachunki, liczba miesięcy, na które starczy pieniędzy, nie jest zawyżona na początku miesiąca, a próg składki zdrowotnej na ryczałcie liczy się poprawnie.",
      "[Aktualizacja z 1.6.7] Odbywa się ręcznie: pobierz nową wersję ze strony wydania i zainstaluj ją na starą, dane zostają. Na Androidzie przed odinstalowaniem 1.6.7 wyeksportuj dane, bo nowy plik APK ma inny podpis."
    ]
  },
  {
    version: "v1.6.7",
    date: "Listopad 2026",
    title: "Poprawki Bezpieczeństwa i Prywatności po Audycie",
    icon: <Shield className="w-5 h-5 text-brand" />,
    features: [
      "[Aplikacja Mobilna i Rdzeń @saldo/core] Premiera Saldo Mobile (React Native / Expo) oraz współdzielonego pakietu domenowego @saldo/core. Wygodne rejestrowanie wydatków w 3 sekundy na telefonie z biometrią i lokalną bazą SQLite.",
      "[Blokada Profilu] Po zablokowaniu (bezczynność, uśpienie, blokada ekranu) profil zabezpieczony PIN-em jest szyfrowany i usuwany z pamięci aplikacji. Naprawiono błąd, przez który zapis w stanie zablokowanym mógł trafić na dysk jawnym tekstem.",
      "[Doradca AI — Claude i Gemini] Zaktualizowano listy modeli: wycofane modele Claude 3.x i Gemini 1.5/2.0 zniknęły, a Twoje zapisane ustawienia są automatycznie przenoszone na model domyślny (Claude Haiku 5.5). W przeglądarce klucz API jest teraz przechowywany tylko do zamknięcia karty — wpisz go ponownie przy następnym użyciu. Usunięto też funkcje AI o niskiej wartości (propozycje wydarzeń kalendarza i „Zapytaj AI” przy wyjaśnieniach); odczyt skanów PDF przez AI wymaga teraz Twojej zgody.",
      "[Zgłaszanie Błędów] Formularz otwiera gotowe zgłoszenie na GitHubie (publiczne, wymaga konta GitHub) zamiast zapisywać dane w bazie projektu.",
      "[Windows] Opcja „Windows Hello” została wyłączona, bo Electron nie pozwala na prawdziwe potwierdzenie biometryczne; używaj PIN-u. Zapisane wcześniej PIN-y są usuwane.",
      "[Eksport CSV] Pola tekstowe zaczynające się od =, +, - lub @ są neutralizowane, by arkusz nie wykonał ich jako formuł.",
      "[Dostępność] Lepszy kontrast kolorów kwot i ostrzeżeń, nazwy dla pasków postępu i przycisków oraz respektowanie ustawienia systemowego „ogranicz ruch”.",
      "[Prywatność i Szybkość] Czcionki ładowane lokalnie (bez Google Fonts), szybszy start wersji web i lżejsza instalacja PWA.",
      "[Automatyczna Kopia Lokalna] Aplikacja desktopowa zapisuje jedną kopię dziennie (ostatnie 7 dni) w folderze danych aplikacji. W Ustawieniach → Kopia zapasowa możesz zobaczyć listę, otworzyć folder i przywrócić wybraną kopię przez zwykły podgląd importu. Kopie mają taką samą ochronę jak dane w aplikacji: profile z PIN-em są zaszyfrowane, bez PIN-u nie.",
      "[Przygotowanie na Hasło Główne] Ta wersja rozpoznaje profile zaszyfrowane przyszłym formatem i pokazuje komunikat „zaktualizuj aplikację” zamiast ich uszkodzić."
    ]
  },
  {
    version: "v1.6.6",
    date: "Wrzesień 2026",
    title: "Poprawki Menu na macOS i Stabilniejsze AI z Własnym Kluczem",
    icon: <Sparkles className="w-5 h-5 text-brand" />,
    features: [
      "[Menu Boczne na macOS] Zwinięte menu nie zasłania już przycisków zamykania i minimalizowania okna.",
      "[Przeciążony Dostawca AI] Gdy Gemini lub Claude chwilowo zwraca błąd przeciążenia (np. „high demand”), aplikacja ponawia zapytanie kilka razy, a gdy to nie pomoże, wyświetla czytelny komunikat po polsku z podpowiedzią zmiany modelu.",
      "[Doradca AI — Właściwy Tryb] Okno doradcy nie twierdzi już, że AI jest wyłączone, gdy masz skonfigurowany własny klucz Gemini lub Claude — pokazuje aktywnego dostawcę."
    ]
  },
  {
    version: "v1.6.5",
    date: "Wrzesień 2026",
    title: "Nowe Menu Boczne, Folder z Wyciągami i Poprawiony Import z Polskich Banków",
    icon: <Sparkles className="w-5 h-5 text-brand" />,
    features: [
      "[Nowe Menu Boczne] Pozycje są pogrupowane (Codzienne, Planowanie, Majątek), a menu można zwinąć do samych ikon — aplikacja zapamięta Twój wybór. Majątek netto ma teraz własny widok w menu, a nie tylko okno dialogowe.",
      "[Import z Banków — Polskie Znaki] Pliki CSV zapisane w kodowaniu Windows-1250 (m.in. eksport z mBanku) były wcześniej czytane jako UTF-8, przez co polskie litery zamieniały się w znaki zapytania. Aplikacja sama rozpoznaje kodowanie pliku.",
      "[Folder z Wyciągami — Aplikacja Desktopowa] W Ustawieniach → Kopia i raporty możesz wskazać folder, do którego zapisujesz wyciągi z banku. Gdy pojawi się w nim nowy plik CSV lub PDF, dostaniesz powiadomienie; po jego kliknięciu zobaczysz zwykły podgląd importu. Nic nie jest importowane automatycznie.",
      "[Import z Aliora — CSV i PDF] Nazwą transakcji jest teraz kontrahent (przy braku — opis operacji, np. opłaty i odsetki), a nie własne imię z kolumny nadawcy. Wyciąg PDF w układzie blokowym jest czytany poprawnie i daje te same sumy co CSV. Operacje na koncie limitu/kredytu, które dublują inne wiersze, są oznaczone i domyślnie niezaznaczone, a przelewy między własnymi rachunkami mają ostrzeżenie.",
      "[Autoaktualizacja na Windows] W poprzednim wydaniu instalator miał na GitHubie inną nazwę, niż wskazywał plik aktualizacji, więc pobranie aktualizacji kończyło się błędem 404. Nazwy plików są ujednolicone, a proces wydania sprawdza zgodność przed publikacją.",
      "[Import PDF Znów Działa] W wersji przeglądarkowej i desktopowej każdy import PDF kończył się błędem („No GlobalWorkerOptions.workerSrc specified”), więc wyciągi PDF nie dawały się wczytać. Naprawione.",
      "[Import z Zen — CSV i PDF] Rozpoznawany jest eksport „Account Statement” Zen (angielska preambuła, daty typu „1 Sep 2026”). Nazwy transakcji są czyste (bez końcówek kart i adresu), a zasilenia konta kartą, przelewy z własnego rachunku i wymiany walut są oznaczone ostrzeżeniem, bo w wyciągu drugiego banku widać je jako wydatek lub wpływ.",
      "[Poprawne Daty] Daty w formacie „1 Sep 2026” mogły w Polsce cofać się o jeden dzień. Naprawione, a wykrywanie separatora CSV nie myli się już przy długiej preambule banku.",
      "[Sugestie Kategorii Lokalnego AI] Kategorie zaproponowane przez lokalny model (Ollama) w podglądzie importu są teraz oznaczone ikoną, abyś wiedział, które wiersze sprawdzić przed zatwierdzeniem.",
      "[Przejrzysta Informacja o Danych AI] Karta kluczy Gemini/Claude wyjaśnia, co dokładnie trafia do dostawcy (Twoje pytanie oraz zagregowane podsumowanie miesiąca) i wskazuje lokalne AI jako opcję, przy której nic nie opuszcza komputera.",
      "[Stabilność Aplikacji Desktopowej] Po awarii okna aplikacja próbuje się sama odświeżyć zamiast zostawiać puste okno, a zdarzenia diagnostyczne trafiają do dziennika aplikacji."
    ]
  },
  {
    version: "v1.6.4",
    date: "Wrzesień 2026",
    title: "Optymalizacja Wydajności, Bezpieczna Warstwa AI (BYOK: Gemini & Claude) i Nowy Wskaźnik Kondycji Finansowej",
    icon: <Sparkles className="w-5 h-5 text-brand" />,
    features: [
      "[Bezpieczne AI — Bring Your Own Key] Pełna integracja własnych kluczy API dla Google Gemini (2.5 Flash, 2.0 Flash, 1.5 Flash, Pro) oraz Anthropic Claude (3.5 Sonnet, 3.5 Haiku, Opus). Bezpośrednie szyfrowane połączenie HTTPS z poziomu Twojej aplikacji.",
      "[Maksymalna Ochrona Prywatności] Klucze API są zabezpieczone w macOS Keychain (wersja desktopowa) lub WebCrypto AES-GCM-256 z PBKDF2 (przeglądarka) — surowy klucz nigdy nie trafia do localStorage ani do bazy danych. Do modelu AI wysyłany jest wyłącznie zminimalizowany, zagregowany kontekst bez historii transakcji, numerów kont, PESEL czy danych osobowych.",
      "[Bezpieczne Mutacje AI] Doradca AI działa wyłącznie w trybie analizy i porad. Żadna transakcja ani reguła nie może zostać zmodyfikowana bez Twojego jawnego kliknięcia przycisku akceptacji w interfejsie.",
      "[Rzetelna Kondycja Finansowa] Pusty lub nowo utworzony profil bez transakcji nie pokazuje już fałszywego wyniku 83/100 ani alertu o niskim buforze. Wskaźnik uczciwie informuje o braku wystarczających danych do czasu dodania pierwszych wpływów lub wydatków.",
      "[Skok Wydajnościowy i Lżejsza Aplikacja] Nowy algorytm audytu duplikatów skrócił czas analizy z 5,8 s do 0,33 s (przyspieszenie o 94%). Zoptymalizowano kalkulacje budżetowe i wykresy, a moduły AI oraz generator PDF ładują się dynamicznie (lazy loading), nie obciążając startu aplikacji."
    ]
  },
  {
    version: "v1.6.3",
    date: "Wrzesień 2026",
    title: "Odporność Parserów Bankowych CSV i PDF, Eliminacja Anomalii oraz Audytor Danych",
    icon: <Database className="w-5 h-5 text-brand" />,
    features: [
      "[Nowy Odporny Parser CSV] Wprowadzono inteligentne rozpoznawanie struktury plików CSV mBanku oraz innych banków. Aplikacja automatycznie pomija preambułę bankową (nagłówki z danymi banku), co trwale wyeliminowało powstawanie fałszywych transakcji z adresu siedziby banku (np. \"Skrytka Pocztowa 2108\").",
      "[Ochrona Przed Błędami Kwotowymi] Rygorystyczny filtr uniemożliwia potraktowanie dat (np. 2026-09-04 jako 20 260 904,00 PLN), numerów rachunków bankowych (NRB/IBAN) ani identyfikatorów przelewów jako kwot finansowych.",
      "[Precyzyjny Parser PDF] Uodporniono rozpoznawanie tytułów operacji zawierających zakresy dat (np. świadczenia ZUS \"01.10-02.12.2025\" nie są już dzielone na fałszywe kwoty 1,10 PLN). Usprawniono automatyczną detekcję kolejności kolumn Kwota vs Saldo.",
      "[Nierozliczone Transakcje Kartowe] Transakcje kartowe bez podanego salda księgowego (\"-\") nie są już oznaczane jako błędne (VALIDATION_ERROR). Są w 100% poprawnie wczytywane z zachowaniem pełnej spójności budżetu.",
      "[Narzędzia Audytu i Bezpieczeństwo Reimportu] Dodano wbudowane mechanizmy audytu integralności danych (corruptedDataAuditor), walidator ciągłości salda oraz tryb bezpiecznego podglądu (Dry-Run), gwarantujący stuprocentową zgodność sum wpływów i wydatków z wyciągiem bankowym."
    ]
  },
  {
    version: "v1.6.2",
    date: "Wrzesień 2026",
    title: "Stabilny Start na macOS, Dane Zachowane po Restarcie i Naprawione Aktualizacje",
    icon: <Shield className="w-5 h-5 text-brand" />,
    features: [
      "[Dane Nie Znikają po Restarcie] Aplikacja desktopowa przy każdym uruchomieniu losowała nowy port lokalnego serwera, przez co przeglądarka wbudowana w aplikację widziała za każdym razem pustą bazę — dane nie były kasowane, tylko niewidoczne. Port jest teraz stały, a przy pierwszym uruchomieniu aplikacja wraca do bazy z największą ilością Twoich danych.",
      "[Start na macOS] Build macOS jest podpisywany (ad-hoc), więc zamiast komunikatu \"aplikacja jest uszkodzona\" można ją otworzyć przez Ustawienia → Prywatność i ochrona → \"Otwórz mimo to\". Lokalny serwer nasłuchuje wyłącznie na 127.0.0.1 — koniec z pytaniem zapory o połączenia przychodzące przy każdym starcie.",
      "[Aktualizacje] Aplikacja nie proponuje już \"aktualizacji\" do wersji, którą ma zainstalowaną; przycisk \"Uruchom ponownie i zainstaluj\" faktycznie instaluje pobraną wersję; na macOS bez podpisu Apple otwiera się strona wydania do ręcznego pobrania.",
      "[Czat AI] Czat działa także przy dużych profilach — wysyłany jest skrót ostatnich 100 transakcji zamiast całego profilu, który serwer odrzucał.",
      "[Kursy Walut] Zasady bezpieczeństwa (CSP) nie blokują już pobierania kursów z API NBP.",
      "[Bezpieczeństwo] Okna logowania Google/Firebase są dopuszczane po dokładnym sprawdzeniu adresu, a inne okna z dostępem do funkcji systemowych są blokowane."
    ]
  },
  {
    version: "v1.6.0",
    date: "Wrzesień 2026",
    title: "Natywny Wygląd Desktopu: Menu Kontekstowe, Panel \"O Programie\", Przeciąganie Plików z Systemu",
    icon: <Laptop className="w-5 h-5 text-brand" />,
    features: [
      "[Natywne Menu Kontekstowe] Kliknięcie prawym przyciskiem myszy na dowolnym polu tekstowym pokazuje teraz systemowe menu Wytnij/Kopiuj/Wklej wraz z podpowiedziami pisowni — wcześniej nie pokazywało się nic.",
      "[Panel \"O Programie\"] Menu aplikacji (macOS/Linux) pokazuje teraz właściwą, podpisaną marką Saldo wersję i prawa autorskie zamiast domyślnego, generycznego okna Electron.",
      "[Przeciąganie Wyciągów z Systemu] Plik CSV/PDF upuszczony bezpośrednio na okno aplikacji, na ikonę w Docku/pasku zadań, lub otwarty przez \"Otwórz za pomocą Saldo\" w Finderze/Eksploratorze — nawet gdy moduł importu nie jest jeszcze otwarty — automatycznie przełącza widok na Transakcje i uruchamia import. Wcześniej działało to wyłącznie wewnątrz już otwartego okna importu.",
      "[Płynniejszy Start] Wyeliminowano charakterystyczny biały błysk okna tuż przed załadowaniem aplikacji (szczególnie widoczny w trybie ciemnym) — tło okna dopasowuje się teraz do spodziewanego motywu."
    ]
  },
  {
    version: "v1.5.1",
    date: "Wrzesień 2026",
    title: "Naprawa Lokalnego AI w Wersji Desktop i Cichych Sprawdzeń Aktualizacji",
    icon: <CheckCircle2 className="w-5 h-5 text-brand" />,
    features: [
      "[Naprawa Lokalnego AI (Ollama) na Desktopie] Wbudowany serwer aplikacji desktopowej zawsze uruchamiał się w trybie produkcyjnym, co wyzwalało ochronę SSRF przeznaczoną dla prawdziwego hostingu webowego i blokowało czat AI oraz skanowanie faktur mimo poprawnie działającego, lokalnie uruchomionego Ollama.",
      "[Naprawa Sprawdzania Aktualizacji] Zasady bezpieczeństwa (CSP) blokowały połączenie z GitHub API z poziomu aplikacji desktopowej, przez co pływący widżet aktualizacji pokazywał błąd \"Failed to fetch\" przy każdym uruchomieniu. Dodatkowo: ciche, automatyczne sprawdzenie w tle nie pokazuje już żadnego powiadomienia, gdy nic nie znajdzie lub napotka błąd — widżet pojawia się teraz wyłącznie, gdy jest coś realnego do zgłoszenia, albo po ręcznym kliknięciu \"Sprawdź aktualizacje\"."
    ]
  },
  {
    version: "v1.5.0",
    date: "Wrzesień 2026",
    title: "Local-First Onboarding, Nowoczesne Awatary, Działająca Biometria w Ekranie Wyboru Profilu i Naprawione Zgłoszenia Błędów",
    icon: <Shield className="w-5 h-5 text-brand" />,
    features: [
      "[Kreator Pierwszego Uruchomienia] Aplikacja startuje teraz w 100% lokalnie — bez ekranu logowania Google/e-mail. Nowy profil, wektorowy awatar, waluta i opcjonalny PIN w jednym, płynnym kreatorze; logowanie Google zostało przeniesione do Ustawień jako w pełni opcjonalna synchronizacja.",
      "[Nowoczesne Awatary] 14 ikon wektorowych × 6 kolorów zamiast emotikonów — działają w pełni offline (bez CDN), ze wsteczną kompatybilnością dla istniejących profili.",
      "[Prawdziwie Działająca Biometria] Ekran wyboru profilu i kreator onboardingu podłączone do tego samego, natywnego mechanizmu Touch ID/Windows Hello co Ustawienia (Keychain/DPAPI) — wcześniej przycisk biometrii w ekranie wyboru profilu był martwy. Zmiana kodu PIN automatycznie unieważnia teraz stary zapis biometryczny.",
      "[Prosty Przycisk Sprawdzania Aktualizacji] Dostępny bezpośrednio w Historii Zmian, z jasną informacją gdy masz już najnowszą wersję.",
      "[Naprawione Zgłoszenia Błędów] Formularz zgłoszeń realnie zapisuje się teraz do bazy (brakowało reguły bezpieczeństwa Firestore); dodano odporny fallback e-mail + kopia do schowka, gdyby zapis się nie udał, żeby żadne zgłoszenie nie ginęło bez śladu.",
      "[Audyt przed wydaniem] Znaleziono i naprawiono kilka błędów sprzed publikacji: lukę pozwalającą pominąć uwierzytelnienie na profilach z zarejestrowaną biometrią bez PIN-u, ryzyko osieroconego wpisu w Keychain przy nieudanym zapisie profilu oraz zbędne, powtarzające się odczyty dysku przy każdej zmianie stanu profili."
    ]
  },
  {
    version: "v1.4.0",
    date: "Wrzesień 2026",
    title: "Zaawansowana Biometria (Touch ID / Windows Hello), Naprawa Menu Profilu, Skalowanie Okna i Auto-Update z Paskiem Postępu",
    icon: <Sparkles className="w-5 h-5 text-brand" />,
    features: [
      "[Autonaprawa i Detekcja Biometrii] Automatyczne wykrywanie Touch ID (macOS) oraz Windows Hello (Windows) z bezpiecznym szyfrowaniem w Apple Keychain / Windows DPAPI i fallbackiem dla Linuxa/Web.",
      "[Naprawa Menu Rozwijanego Profilu] Wyeliminowanie blokowania kliknięć w strefie drag paska okna poprzez przeniesienie menu do portalu z dynamicznym pozycjonowaniem, obsługą klawisza Esc i płynną animacją.",
      "[Menedżer Skalowania Okna i DPI] Likwidacja ucinania dolnych pasków i rozmycia czcionek przy skalowaniu Windows (125%, 150%, 200%) oraz dynamiczne bezpieczne marginesy dla kontrolek systemowych (Traffic Lights i WCO).",
      "[Twarde Bezpieczeństwo Zero-Leak] Całkowity brak statycznych kluczy API w paczkach ASAR, bezpieczny magazyn BYOK w pęku kluczy oraz natychmiastowe zerowanie pamięci RAM (Zeroization) po wykonaniu operacji.",
      "[Nowy Silnik Auto-Update z Paskiem Postępu] Odporność na limity GitHub API dzięki nagłówkom ETag, pływający widżet pobierania z prędkością MB/s i postępem w czasie rzeczywistym oraz weryfikacja sumy kontrolnej SHA-256."
    ]
  },
  {
    version: "v1.3.2",
    date: "Wrzesień 2026",
    title: "Poprawka Uruchamiania Wersji Desktop & Izolacja Zależności Serwera",
    icon: <Laptop className="w-5 h-5 text-brand" />,
    features: [
      "[Poprawka Startu Desktop] Wyeliminowano błąd braku modułu Vite w paczce produkcyjnej poprzez leniwy import w trybie deweloperskim.",
      "[Ścieżki Statyczne Asar] Zabezpieczono ładowanie zasobów aplikacji webowej niezależnie od katalogu roboczego systemu operacyjnego.",
      "[Obsługa CORS i Zmiennych Środowiskowych] Dostosowano weryfikację CORS oraz Firebase Admin do wbudowanego serwera desktopowego bez wymagania zewnętrznych zmiennych w środowisku użytkownika.",
      "[Zasoby Ikony i Paska Menu] Dołączono szablony ikon zasobnika i okna do archiwum produkcyjnego oraz dodano natywne okno błędu w razie problemów z inicjalizacją."
    ]
  },
  {
    version: "v1.3.1",
    date: "Wrzesień 2026",
    title: "Natywna Wersja Desktop (macOS & Windows), Auto-aktualizacje i Touch ID",
    icon: <Laptop className="w-5 h-5 text-brand" />,
    features: [
      "[Natywne Wydanie Desktop] Oficjalne instalatory dla systemów macOS (Apple Silicon arm64 i Intel x64) oraz Windows (NSIS & Portable).",
      "[Automatyczne Aktualizacje (electron-updater)] Ciche wykrywanie i pobieranie nowości w tle z GitHub Releases z promptem do natychmiastowego restartu.",
      "[Logowanie Biometryczne (Touch ID)] Szybkie odblokowywanie profilu chronionego PIN-em za pomocą odcisku palca i bezpiecznego systemowego magazynu haseł.",
      "[Zasobnik Systemowy i Skrót Klawiszowy] Dostęp z paska menu (Tray) oraz globalny skrót Cmd/Ctrl+Shift+E otwierający natychmiastowe okno dodawania wydatku.",
      "[Ochrona Przed Podglądem] Automatyczne blokowanie profilu przy uśpieniu komputera lub zablokowaniu ekranu.",
      "[Płynna Integracja z Systemem] Natywne okna dialogowe wyboru plików dla kopii zapasowej, odznaka w Docku macOS z liczbą zaległości oraz pasek postępu zadań w systemie."
    ]
  },
  {
    version: "v1.3.0",
    date: "Wrzesień 2026",
    title: "Majątek Netto, Plany Działania, Saldo Wrapped i Doktor Saldo",
    icon: <Database className="w-5 h-5 text-brand" />,
    features: [
      "[Majątek Netto] Pełny tracker aktywów i pasywów z podziałem na gotówkę, cele, nieruchomości, inwestycje oraz kredyty. Wyliczanie wskaźnika DTI (Debt-to-Assets), wskaźnika płynności (Runway) i historycznej trajektorii z dedykowanym widokiem i widgetem.",
      "[Deterministyczne Plany Działania] Zestaw deterministycznych asystentów: Akcelerator Lawiny Długów, 3-Etapowa Poduszka Bezpieczeństwa, Audyt Subskrypcji i Rebalansowanie Budżetu 50/30/20 z interaktywną checklistą i śledzeniem postępów.",
      "[Saldo Wrapped & Financial Stories] 6-slajdowe interaktywne podsumowanie miesiąca w stylu Stories z autoodtwarzaniem, analizą nawyków i bezpośrednim eksportem do grafiki PNG (format 9:16).",
      "[Doktor Saldo • Autonomiczny Audytor i Self-Healing] Inteligentne skanowanie bazy pod kątem 6 rodzajów anomalii (ukryte duplikaty, osierocone transakcje, desynchronizacja celów, brakujące kategorie) z automatyczną samonaprawą jednym kliknięciem i pełną historią cofania (Undo).",
      "[Centrum Raportów i Eksportu] Nowy panel pobierania zestawień w formatach PDF i CSV z opcją udostępniania Web Share oraz wyboru zakresu czasowego.",
      "[Modularyzacja Architektury] Podział monolitu Ustawień na izolowane, niezależne sekcje i optymalizacja ładowania modalów w asynchronicznych chunkach."
    ]
  },
  {
    version: "v1.2.0",
    date: "Sierpień 2026",
    title: "Kredyty i Hipoteka, Lokalne AI (Ollama) i Wzmocniona Jakość Danych",
    icon: <Landmark className="w-5 h-5 text-brand" />,
    features: [
      "[Kredyty i Hipoteka — nowy moduł] Portfel wszystkich zobowiązań (hipoteka, kredyty gotówkowe, karty kredytowe, limity odnawialne, raty 0%/BNPL) z wskaźnikami łącznego salda, miesięcznej obsługi, pozostałych odsetek i średniego ważonego kosztu długu (WACD).",
      "[Strategie Spłaty: Lawina vs. Kula Śnieżna] Porównanie side-by-side strategii Avalanche (najwyższe oprocentowanie najpierw) i Snowball (najmniejsze saldo najpierw) z rekomendacją dopasowaną do portfela.",
      "[Symulator Nadpłaty i Refinansowania] Sprawdź wpływ jednorazowej, miesięcznej lub rocznej nadpłaty na czas spłaty i sumę odsetek oraz porównaj do 3 ofert refinansowania jednocześnie.",
      "[Powiązane Transakcje] Rata spłacona z Księgi Transakcji może zostać połączona z konkretnym zobowiązaniem — historia płatności i postęp spłaty aktualizują się automatycznie.",
      "[Lokalne AI (Ollama), w pełni opcjonalne] Dodatkowa warstwa rozpoznawania tekstu wyciągów i sugestii kategorii oparta o model językowy uruchomiony lokalnie na Twoim komputerze — żadne dane nie opuszczają urządzenia. Zewnętrzne, chmurowe AI zostało z aplikacji całkowicie usunięte.",
      "[Karta Kondycji Finansowej na Pulpicie] Kompaktowy skrót wyniku zdrowia finansowego bezpośrednio na ekranie głównym, z odnośnikiem do pełnej analizy.",
      "[Zaawansowane Scenariusze i Wykresy (What-If)] Wprowadzono harmonogram wielokrotnych jednorazowych nadpłat, nową oś czasu spłaty oraz wykres porównawczy strategii spłaty w stosunku do planu bazowego.",
      "[Wzmocniona Jakość i Bezpieczeństwo Danych] Ujednolicona walidacja kwot odrzucająca błędne/nieskończone wartości we wszystkich formularzach i imporcie CSV, limit wierszy importu z czytelnym ostrzeżeniem zamiast cichego obcinania danych, wydajniejsze (mniejsze) szyfrowane kopie lokalne oraz naprawa rzadkiego przypadku utraty ochrony kodem PIN przy błyskawicznym odświeżeniu strony."
    ]
  },
  {
    version: "v1.1.0",
    date: "Sierpień 2026",
    title: "Centrum Pomocy 2.0, Żywe Makiety UI, Konta z Buforem i Globalny Polish",
    icon: <Sparkles className="w-5 h-5 text-brand" />,
    features: [
      "[Centrum Pomocy 2.0] Całkowicie przebudowana baza wiedzy z interaktywnymi makietami interfejsu (Live React UI), wzorami matematycznymi dla Safe-to-Spend i Runway oraz błyskawicznym wyszukiwaniem po słowach kluczowych.",
      "[Wzorce & Symulatory Finansowe] Szczegółowe przewodniki po regule 50/30/20, kalkulatorze poduszki finansowej (3/6/12M) oraz metodzie Kuli Śnieżnej (Debt Snowball) ze strategią uwalniania przepływów pieniężnych.",
      "[Zarządzanie Kontami Operacyjnymi] Wprowadzenie bufora bezpieczeństwa dla kont bankowych i gotówkowych — środki rezerwowe są ściśle odizolowane od kwoty wolnej do wydania (Safe-to-Spend).",
      "[Ujednolicenie Ustawień] Nowoczesny system zakładek, interaktywne kafelki motywu (Jasny / Ciemny / Systemowy), wektorowe akcje usuwania reguł (Trash2) oraz bezpieczny eksport danych i kopia zapasowa.",
      "[Precyzja Typograficzna tabular-nums] Konsekwentne zastosowanie cyfr o stałej szerokości we wszystkich kwotach, datach, tabelach i wskaźnikach procentowych w całej aplikacji.",
      "[Czysta Ikonografia i Semantyka] Zastąpienie surowych emoji profesjonalnymi ikonami wektorowymi Lucide oraz ujednolicenie stanów pustych (Dashed Empty States)."
    ]
  },
  {
    version: "v1.0.0",
    date: "Sierpień 2026",
    title: "Analytics & Insights v2, Majątek Netto (Net Worth v1) oraz Pełny UI Polish Pass",
    icon: <TrendingUp className="w-5 h-5 text-brand" />,
    features: [
      "[Analytics & Insights v2] Inteligentny silnik analityczny: średnie kroczące wydatków (3M / 6M), automatyczna identyfikacja sterowników kosztów (kategorie o największym wzroście i oszczędności) oraz podział 50/30/20.",
      "[Symulatory Strategiczne] Zintegrowany kalkulator poduszki bezpieczeństwa (3M, 6M, 12M w oparciu o miesięczny burn rate) oraz kaskada spłaty zadłużenia metodą Kuli Śnieżnej (Snowball) z symulacją przyspieszenia spłaty.",
      "[Majątek Netto (Net Worth v1)] Nadrzędna karta majątku netto w widoku Celów z podziałem na klasy aktywów i ścisłą separacją semantyczną od bieżącego budżetu operacyjnego.",
      "[Księga Transakcji Polish] Zunifikowany pasek narzędzi, natychmiastowe czyszczenie wyszukiwarki, przełączniki segmented controls, pigułki tagów i akcje wierszy z mikro-podpowiedziami DelayedTooltip.",
      "[Globalna Spójność UI] Ujednolicenie zaokrągleń, cieni (shadow-xs/shadow-sm), obramowań i typografii w widokach Ustawień, Pomocy, Pulpitu i Transakcji."
    ]
  },
  {
    version: "v0.9.5",
    date: "Sierpień 2026",
    title: "Wielowalutowość NBP, Paleta Komend ⌘K, Runway & 4 Filary Cashflow",
    icon: <Globe className="w-5 h-5 text-brand" />,
    features: [
      "[Wielowalutowość & CSV 2.0] Importer wyciągów dla 10 banków w Polsce (mBank, PKO BP, ING, Santander, Millennium, Pekao, Alior, BNP Paribas, Revolut, Generic) z auto-detekcją kolumn i walut oraz integracją z oficjalnymi kursami NBP.",
      "[Paleta Komend ⌘K] Globalna paleta komend i szybka wyszukiwarka (skrót Cmd+K / Ctrl+K lub /) — przeszukiwanie transakcji w czasie rzeczywistym, przełączanie profili i natychmiastowa nawigacja.",
      "[Analityka Płynności & Runway] Kafel poduszki finansowej informujący na ile miesięcy wystarczy płynnych środków przy obecnym tempie wydatków (ze statusem: Bezpieczny, Umiarkowany, Krytyczny).",
      "[Wskaźniki MoM & Reguła 50/30/20] Wskaźniki dynamiki miesiąc-do-miesiąca pod kartami przychodów i wydatków oraz interaktywny panel podziału budżetu 50/30/20 w module Analiz.",
      "[4 Filary Horyzontów Płatności] Kompleksowy pasek horyzontów (Zaległe, Dzisiaj, 7 Dni, 30 Dni) na Osi Czasu i w Płatnościach z harmonogramem kumulatywnym cashflow.",
      "[Hierarchia Pulpitu & Dark Polish] Zoptymalizowana kolejność widgetów od bilansu i poduszki po pilne terminy, usunięcie artefaktów wizualnych i neutralny grafitowy motyw ciemny."
    ]
  },
  {
    version: "v0.9.0",
    date: "Sierpień 2026",
    title: "Globalny Polish UX/UI i Nowe Etykiety Podpowiedzi",
    icon: <Sparkles className="w-5 h-5 text-brand" />,
    features: [
      "[UI Polish] Ujednolicone tła (surfaces), zaokrąglenia i kontrasty w jasnym i ciemnym motywie dla optymalnej czytelności.",
      "[Nawigacja] Interaktywne podpowiedzi (tooltipy) na urządzeniach mobilnych — przytrzymaj ikonę palcem, aby poznać jej funkcję.",
      "[Ekran Powitalny] Odświeżony widok logowania, powitania zależne od pory dnia oraz pełne wsparcie dla automatycznego motywu systemowego.",
      "[Centrum Pomocy] Zaktualizowana sekcja pomocy z lepszymi kontrastami i użyciem ustandaryzowanych kolorów aplikacji."
    ]
  },
  {
    version: "v0.8.9",
    date: "Sierpień 2026",
    title: "Priorytety, Statusy i Przejrzystość",
    icon: <Sparkles className="w-5 h-5 text-brand" />,
    features: [
      "[Płatności] Dodano filtry horyzontu czasowego (Dzisiaj, W tym tygodniu, W tym miesiącu) i mocniejsze oznaczenia zaległości.",
      "[Cele] Dodano czytelne odznaki postępu, statusy (W trakcie, Prawie u celu!, Osiągnięty 🎉) i estymacje czasu do osiągnięcia celu.",
      "[Analiza] Wprowadzono nową warstwę interpretacyjną dla budżetów (W normie, Uwaga, Przekroczony).",
      "[Pulpit] Przeprojektowano domyślną hierarchię, priorytetyzując oś czasu i pilne rachunki."
    ]
  },
  {
    version: "v0.8.8",
    date: "Lipiec 2026",
    title: "Rozszerzenia Osi Czasu i Spójność Interfejsu",
    icon: <Sparkles className="w-5 h-5 text-brand" />,
    features: [
      "[Oś Czasu] Filtr 'Zaległe' na osi czasu oraz karta z podsumowaniem kwot do zapłaty w bieżącym tygodniu.",
      "[Stany Aktywne] Subtelniejsze i bardziej spójne stany aktywne dla filtrów i tagów we wszystkich widokach list.",
      "[Optymalizacja] Wyeliminowano błąd kategoryzacji płatności na osi czasu związany ze zmianami czasu na letni/zimowy (DST)."
    ]
  },
  {
    version: "v0.8.7",
    date: "Lipiec 2026",
    title: "Ochrona Rezerw i Bezpieczny Import Transakcji",
    icon: <Shield className="w-5 h-5 text-brand" />,
    features: [
      "[Ochrona Celów] Blokada usuwania celów oszczędnościowych ze zgromadzonymi środkami (saved > 0) chroniąca rezerwy finansowe.",
      "[Deduplikacja CSV] Automatyczna detekcja duplikatów i deduplikacja podczas wielokrotnego importu plików CSV.",
      "[Sanityzacja Danych] Filtrowanie uszkodzonych wartości numerycznych (NaN) przy wprowadzaniu i imporcie transakcji.",
      "[Typowanie Metryk] Ścisłe typowanie wskaźników oraz danych wykresów w panelu głównym (Dashboard Metrics)."
    ]
  },
  {
    version: "v0.8.6",
    date: "Lipiec 2026",
    title: "Izolacja Profilowa i Bezpieczeństwo Danych",
    icon: <Shield className="w-5 h-5 text-brand" />,
    features: [
      "[Izolacja Profili] Pełna izolacja reguł cyklicznych i reguł transakcji dla każdego profilu (osobistego i wspólnego).",
      "[Prywatność] Gwarancja braku wycieków danych finansowych przy przełączaniu profili.",
      "[Type Guards] Ścisła walidacja typów w czasie rzeczywistym oraz ochrona przed uszkodzonymi danymi.",
      "[Migracje Bazy] Idempotentne i bezpieczne procedury migracji bazy danych i pamięci podręcznej."
    ]
  },
  {
    version: "v0.8.5",
    date: "Lipiec 2026",
    title: "Rozliczenia i Budżet Wspólny",
    icon: <Wallet className="w-5 h-5 text-brand" />,
    features: [
      "[Bilans Rozliczeń] Automatyczne wyliczanie salda rozliczeń między partnerami (kto komu jest winien).",
      "[Oznaczenie Płatnika] Możliwość oznaczania, kto opłacił dany wydatek (Ja, Partner, Wspólne/50-50).",
      "[Filtrowanie Płatników] Nowe filtry list transakcji i nadchodzących opłat według osoby płacącej.",
      "[Wyróżnienie Profilu] Wyraźne oznaczanie profili wspólnych w interfejsie aplikacji."
    ]
  },
  {
    version: "v0.8.4",
    date: "Lipiec 2026",
    title: "PWA i Bezpieczna Praca Offline",
    icon: <Smartphone className="w-5 h-5 text-brand" />,
    features: [
      "[Aplikacja PWA] Progresywna Aplikacja Internetowa z możliwością instalacji na ekranie głównym.",
      "[Tryb Offline] Pełne wsparcie dla pracy offline z lokalnym magazynem IndexedDB.",
      "[Stan Sieci] Ostrzeżenia o braku połączenia sieciowego podczas zapisu.",
      "[Service Worker] Zoptymalizowany manifest i cache aplikacji (App Shell)."
    ]
  },
  {
    version: "v0.8.3",
    date: "Lipiec 2026",
    title: "Synchronizacja w Chmurze i Dysk Google",
    icon: <Cloud className="w-5 h-5 text-brand" />,
    features: [
      "[Firestore] Integracja z Firebase Firestore dla bezpiecznej synchronizacji profili.",
      "[Google Drive] Kopie zapasowe na prywatnym Dysku Google z separacją uprawnień OAuth (drive.file).",
      "[Rozwiązywanie Konfliktów] Zautomatyzowana obsługa konfliktów zapisów pomiędzy urządzeniami.",
      "[Obsługa Błędów] Zabezpieczenia przed błędami dostępu (401/403/404) z Google Drive."
    ]
  },
  {
    version: "v0.8.2",
    date: "Czerwiec 2026",
    title: "Profile Zabezpieczone Kodem PIN i Detekcja Duplikatów",
    icon: <Shield className="w-5 h-5 text-brand" />,
    features: [
      "[Szyfrowanie PIN] Szyfrowanie profili kodem PIN za pomocą standardu AES-GCM.",
      "[Magazyn Kluczy] Bezpieczny magazyn kluczy, zapobiegający wyciekom danych finansowych w przeglądarce.",
      "[Detekcja Duplikatów] Inteligentna detekcja duplikatów dla cyklicznych oraz importowanych transakcji.",
      "[Higiena Pamięci] Mechanizmy automatycznego czyszczenia pamięci po wylogowaniu."
    ]
  },
  {
    version: "v0.8.1",
    date: "Maj 2026",
    title: "Kategoryzacja AI i Zaawansowane Budżety",
    icon: <Sparkles className="w-5 h-5 text-brand" />,
    features: [
      "[Asystent AI] Opcjonalna pomoc w analizowaniu płatności i sugerowaniu kategorii.",
      "[Eksport/Import] Funkcja eksportu i importu z/do CSV do integracji z bankami.",
      "[Podział Wydatków] Rozbudowany podział wydatków i cele oszczędnościowe.",
      "[Limity Budżetowe] Procentowe wskaźniki użycia limitów budżetowych."
    ]
  },
  {
    version: "v0.8.0",
    date: "Kwiecień 2026",
    title: "Pierwsze Wydanie Aplikacji Saldo",
    icon: <CheckCircle2 className="w-5 h-5 text-brand" />,
    features: [
      "[Silnik Finansowy] Uruchomienie podstawowego silnika zarządzania transakcjami i płatnościami.",
      "[Autoryzacja Google] Bezpieczne logowanie kontem Google.",
      "[Główny Pulpit] Panel dowodzenia z bilansami dziennymi i miesięcznymi."
    ]
  }
];
