# Changelog

Ten plik zawiera historię zmian (repo-level release history).
Wewnątrz aplikacji, treść "Co nowego" jest generowana z pliku `src/content/changelogData.tsx`.

Zasady bazują na [Keep a Changelog](https://keepachangelog.com/pl/1.0.0/).

## [Unreleased]

### Dodano
- **Przeglądarka: przypomnienie o kopii.** Start przypomina, gdy nie ma jeszcze kopii albo ostatnia ma ponad 30 dni. Saldo prosi też przeglądarkę, żeby nie kasowała danych sama.
- Przygotowanie publikacji wersji w przeglądarce na Cloudflare Pages (`docs/WEB_RELEASE.md`). Publiczny adres nie jest jeszcze włączony.

### Naprawiono
- **Komunikat „Jesteś offline” nie obiecuje już synchronizacji**, której w Saldo nie ma.

## [v1.10.0] - Styczeń 2027
Wymiana danych między telefonem z Androidem a komputerem. **Zanim połączysz urządzenia, zainstaluj 1.10.0 na obu.** Starsze wersje nie znają wymiany, więc połączonego telefonu nie cofaj do 1.9.2.

### Dodano
- **Wymiana telefonu z komputerem.** Telefon z Androidem dopisuje wydatki, wyciągi i opłacone rachunki, a plan prowadzisz na komputerze. Urządzenia przekazują sobie zaszyfrowane pliki, które przesyłasz samodzielnie; pierwszy otwiera jednorazowy kod. Komputer pokazuje zmiany do sprawdzenia, pyta o prawdopodobne duplikaty i pozwala cofnąć pięć ostatnich przyjęć.
- **Wybór planu przy łączeniu.** Gdy oba urządzenia mają dane, zostaje plan z komputera albo z telefonu, a wpisy z drugiego przechodzą do sprawdzenia.

### Naprawiono
- **Android: okno odblokowania pojawia się zawsze po powrocie do Saldo.** Przy szybkim powrocie albo po wolnym starcie telefonu mogło się nie otworzyć i trzeba było stuknąć „Odblokuj”.

## [v1.9.2] - Grudzień 2026
Wydanie poprawek na macOS, Windows i Androida, wspólne pierwszy raz od 1.6.7. **Zaktualizuj, jeśli profil ma PIN z wcześniejszej wersji:** 1.8.0, 1.9.0 i 1.9.1 mogły zastąpić jego dane pustym profilem.

### Zmieniono
- **Jeden PIN do całego Saldo na Macu, Windowsie i Linuksie z magazynem haseł.** Osobne PIN-y profili ze starszych wersji znikają: Saldo prosi o każdy ostatni raz przy starcie, a potem wszystkie profile otwiera PIN do Saldo. Jeśli go nie było, zostaje nim stary PIN profilu, a gdy ma mniej niż 6 cyfr, Saldo proponuje ustawić nowy.
- „PIN skarbca” nazywa się teraz „PIN do Saldo”, a Pomoc wyjaśnia, który PIN, hasło albo klucz do czego służy.
- **Raporty: „Kopia bazy” nie zapisuje już jawnego pliku** ze wszystkimi danymi. Prowadzi do Ustawień → Kopie i raporty, gdzie kopia jest szyfrowana hasłem.
- **Wpisany stan konta ma datę.** Dopisanie, zmiana albo usunięcie operacji sprzed tego dnia nie rusza stanu konta. Przy koncie z wcześniejszych wersji import zapyta o ten dzień raz.

### Naprawiono
- **Wpis dostaje walutę wybranego konta.** Wydatek z konta w EUR zapisywał się jako PLN, jeśli nie zmieniono waluty ręcznie. To samo dotyczyło importu pliku bez kolumny waluty.
- **Wydatek opłacony przez partnera nie zmniejsza stanu Twojego konta.** Nowe wpisy i rachunki dostają konto „Poza kontami w Saldo”; można też wskazać konto z listy. Wcześniejsze wpisy zostają bez zmian.
- **Wklejony wyciąg: wiersz bez daty jest odrzucany** i widać go na liście. Wcześniej dostawał dzisiejszą datę.
- **Pobranie kursów NBP nie zamyka otwartego importu ani formularza.** Przy koncie lub wpisach w obcej walucie znikało wtedy to, co wpisano.
- **Stan konta i limit, które nie są liczbą, dają komunikat.** Wcześniej były pomijane po cichu.
- **Bufor KNF wynosi 2,5 p.p. na ekranie i w PDF.** Ekran podawał 3 p.p.
- **Nowy widok otwiera się od góry**, a nie w miejscu przewinięcia poprzedniego.
- **Import starszych operacji nie zawyża stanu konta.** Wyciąg sprzed dnia, w którym podano stan, był do niego doliczany drugi raz. Okno importu pokazuje teraz stan po imporcie.
- **Wczytanie kopii da się cofnąć.** Saldo to obiecywało, ale przycisku nie było. Działa do zamknięcia aplikacji.
- **Hipoteka: kalkulator i PDF liczą prawdziwy okres kredytu**, z kwoty, raty i oprocentowania. Wcześniej zawsze przyjmowały 20 lat.
- **Kredyty: prognoza progu spłaty i skutek nadpłaty uwzględniają odsetki.** Wcześniej cała rata liczyła się jako kapitał, więc data wychodziła za wczesna.
- **Rozliczenie z partnerem przelicza waluty** po kursie NBP. Wcześniej 100 EUR liczyło się jak 100 zł.
- **Tryb demonstracyjny ma przykładowe dane** i nie pokazuje prawdziwych profili. Nic się w nim nie zapisuje.
- **„Utwórz nowy profil” na ekranie wyboru profilu działa.** Wcześniej kliknięcie nic nie robiło.
- **Utrata danych profilu z PIN-em.** Otwarcie zablokowanego profilu w Ustawieniach pokazywało okno „Ustaw kod PIN” zamiast prośby o PIN, a zapisanie w nim nowego PIN-u zastępowało zaszyfrowane dane pustym profilem. Teraz Saldo prosi o obecny PIN, a zablokowanemu profilowi nie da się ustawić nowego.
- **macOS: „Dodaj wpis” na górnej belce działa.** Od wersji 1.3.1 system traktował kliknięcie w ten przycisk jak chwycenie okna. To samo dotyczyło ustawień na belce w wąskim oknie oraz górnych krawędzi wysokich okien dialogowych.
- **„Edytuj reguły” otwiera listę reguł.** Zamiast niej pojawiał się komunikat o błędzie.
- **Kredyty: historia płatności nie wywraca się**, gdy po filtrach w bieżącym okresie nie zostaje żadna płatność.
- **Import PDF: odrzucone wiersze pokazują numer linii i treść.** Wcześniej lista była pusta.
- **Licznik rachunków na ikonie** liczy dzień według czasu lokalnego, a nie UTC.
- **Kopia, której nie da się odczytać albo ma ponad 100 MB, daje komunikat** w Ustawieniach.
- **Komputer:** tło okna przy starcie zgadza się z motywem systemu.
- **Import pyta, czy wpis ręczny i wiersz wyciągu to ta sama operacja**, zamiast dopisywać ją drugi raz.
- **Android: system rzadziej zamyka Saldo razem z Usługami Google.** Zbędna biblioteka emoji łączyła się z ich procesem. Drugie powiązanie zostało, więc nadal może się to zdarzyć.
- **Motyw „auto”:** pasek stanu na Androidzie i przełącznik motywu w wyszukiwarce zgadzają się z tym, co widać na ekranie.

### Bezpieczeństwo
- **Komputer:** okno ma dostęp tylko do powiadomień i zapisu do schowka, a lokalny serwer przyjmuje zapytania wyłącznie z własnego adresu. Pliki z kluczem i danymi biometrii może czytać tylko właściciel konta (macOS i Linux). Wyciąg otwierany z systemu może mieć do 50 MB.
- **macOS:** przy starcie znikają zaszyfrowane klucze usług AI, które mogły zostać po starszych wersjach. Windows i Linux usuwały je już wcześniej.
- **Android:** Capacitor 8.7.2.

## [v1.9.1] - Grudzień 2026, tylko Android, wydanie próbne
Pierwszy APK po 1.6.7. Na macOS i Windows najnowsza pozostaje wersja 1.9.0. APK ma nowy podpis, więc 1.6.7 trzeba odinstalować; to usuwa jej dane. Sprawdzone na jednym telefonie z Androidem 13.

### Dodano
- **Android: automatyczna kopia w wybranym folderze** (Ustawienia → Kopie i raporty). Zaszyfrowany plik powstaje po zmianach, zostaje po odinstalowaniu aplikacji, a Saldo trzyma ostatnie 7 dni. Na nowym telefonie otwiera go klucz odzyskiwania.
- **Android: „Wyślij kopię”** przekazuje zaszyfrowany plik wybranej aplikacji. Start przypomina, gdy nie ma folderu na kopie, zapis się nie udał albo przez 30 dni nic nie trafiło poza telefon.
- **Android: wyciąg przez „Udostępnij”.** Plik z aplikacji banku, poczty albo menedżera plików otwiera okno importu; nic nie zapisuje się bez potwierdzenia.
- **Android: szybki wydatek** ze skrótu (przytrzymaj ikonę Saldo) i z kafelka w szybkich ustawieniach.
- **Android: blokada po zminimalizowaniu** (Ustawienia → Bezpieczeństwo): od razu, po 1 minucie (domyślnie) albo po 5 minutach. Obejmuje też zgaszenie ekranu, a po powrocie okno odcisku palca otwiera się samo.
- **Android: przypomnienia o rachunkach przy zamkniętej aplikacji** (Plan → Płatności), dzień przed terminem i w dniu terminu. Nie pokazują nazw ani kwot.

### Bezpieczeństwo
- **Android szyfruje wszystkie dane**, tak jak komputer. Klucz leży w sejfie telefonu i działa dopiero po odcisku palca albo blokadzie ekranu; przy pierwszym uruchomieniu Saldo pokazuje klucz odzyskiwania. Telefon bez blokady ekranu musi ją najpierw włączyć.
- **Android usuwa jawne resztki po zaszyfrowaniu danych**, tak jak desktop: uruchamia się raz ponownie i zapisuje bazę od nowa. Czego to nie obejmuje: `SECURITY_AUTH_PRIVACY.md`.

### Naprawiono
- Android: klawiatura nie chowa się i nie wysuwa ponownie po otwarciu wyszukiwania. Ta sama poprawka obejmuje pola w pozostałych oknach.
- Android: szare pole zasłaniające górę ekranu Transakcji przy kilku wpisach.
- Android i wąskie okno: przełączenie opcji w Płatnościach mogło zsunąć cały ekran razem z dolnym menu.
- Blokada po bezczynności działa też po powrocie do aplikacji z tła: system zatrzymuje wtedy odliczanie, więc Saldo sprawdza czas przy powrocie.

## [v1.9.0] - Grudzień 2026
Wydanie na macOS i Windows. Samouczek dla nowych użytkowników, własne kategorie, zmiana nazwy konta, druga kopia automatyczna w wybranym folderze, nowe logo i poprawki obliczeń przy kilku walutach i usuniętych kontach. APK na Androida nadal pojawi się wkrótce.

**Aktualizacja z 1.8.0:** na Windowsie instalator pobierze i zainstaluje się sam. Na macOS aplikacja bez podpisu Apple otwiera stronę wydania; pobierz dmg i zastąp starą wersję, dane zostają. Kto aktualizuje z 1.6.7, niech przeczyta uwagi przy [v1.8.0].

### Dodano
- **Samouczek po utworzeniu pierwszego profilu**: pięć krótkich animowanych scen, po jednej na dział menu, i trzy pierwsze kroki do wyboru. Można go pominąć i otworzyć ponownie z Pomocy.
- **Własne kategorie** wydatków i przychodów (Ustawienia → Kategorie), z ikoną i oznaczeniem wydatku koniecznego dla podziału 50/30/20. Zmiana nazwy obejmuje też zapisane wpisy, reguły i limity.
- **Zmiana nazwy konta**: nową nazwę dostają też jego wpisy, rachunki i reguły, a saldo się nie zmienia.
- **Druga kopia automatyczna w wybranym folderze** (desktop), na przykład na dysku zewnętrznym. Trafiają tam tylko zaszyfrowane kopie, a Ustawienia pokazują, gdy zapis się nie uda.

### Zmieniono
- **Nowe logo Saldo**, jedno we wszystkich miejscach: ikona na Macu, Windowsie i Androidzie, w przeglądarce, na pasku menu i w aplikacji.

### Naprawiono
- Ikony instalowanej aplikacji webowej (PWA) były uszkodzone i nie wyświetlały się; Android pokazywał domyślną ikonę i ekran startowy Capacitora.
- **Usunięcie konta** zabiera z majątku i kwoty do wydania całe jego saldo. Wcześniej znikało tylko saldo początkowe, a wpisy z tego konta dalej się liczyły.
- **Reguły kategorii są jedną listą.** Reguła zapamiętana przy wpisie działa przy imporcie i widać ją w Ustawieniach, a przycisk „Reguły” w Transakcjach stosuje także reguły z Ustawień. Kategoria wybrana ręcznie wygrywa z regułą.
- **Pytanie o regułę po zapisaniu wpisu** znikało po ułamku sekundy, więc nie dało się na nie odpowiedzieć. Teraz czeka na wybór.
- **Raporty PDF oraz eksport budżetu i kredytów** przeliczają obce waluty na walutę profilu. Wcześniej 1000 € liczyło się jako 1000 zł.
- **Konto w obcej walucie** bez wpisów w tej walucie jest liczone po kursie NBP, a nie po stałym kursie zapisanym w aplikacji.
- **Import rozpoznaje wpisy cykliczne i opłacone rachunki**, które bank podaje pod inną nazwą, i domyślnie je odznacza.
- **Podpowiedzi kategorii**: wypłata z bankomatu nie trafia już do wynagrodzenia, a PlayStation do rachunków.

## [v1.8.0] - Grudzień 2026
Pierwsze wydanie po 1.6.7: bez AI, bez konta i chmury. Komputer szyfruje wszystkie dane kluczem z sejfu systemu, a przeglądarka hasłem. Nowy układ (Start, Transakcje, Plan, Majątek, Analizy), ustawienia w sześciu działach, płynniejsze okna i nowa pomoc, salda kont, przelewy własne i import MT940, CAMT.053 i OFX. Zawiera też wszystkie zmiany z sekcji [v1.7.0] poniżej; wersja 1.7.0 nie została wydana osobno.

**Przed aktualizacją:** na desktopie pierwsze uruchomienie szyfruje wszystkie dane i pokazuje klucz odzyskiwania, który trzeba zapisać. APK na Androida nie jest częścią wydania 1.8.0 i pojawi się wkrótce; będzie miał nowy podpis i nie zainstaluje się na 1.6.7 (najpierw eksport danych, potem odinstalowanie; docs/ANDROID_RELEASE.md). Kto korzystał z synchronizacji Google, powinien przed aktualizacją upewnić się, że ma dane lokalnie lub w pliku eksportu.

**Aktualizacja z 1.6.7 jest ręczna:** pobierz plik ze strony wydania i zainstaluj go na starą wersję, dane zostają. Na Windowsie 1.6.7 przyjmuje tylko aktualizacje podpisane przez SignPath Foundation, a 1.8.0 nie ma podpisu kodu, więc jej przycisk aktualizacji kończy się błędem. Kolejne wersje po 1.8.0 zainstalują się na Windowsie same.

### Nowości
- **Saldo każdego konta** (Ustawienia → Konta): wpisz stan z banku, a Saldo aktualizuje go transakcjami. Konto może mieć własną walutę i może być wyłączone z kwoty do wydania (np. oszczędności). Konta bez podanego stanu liczą się jak dotąd, z samych transakcji.
- **Przelew własny** jako trzeci typ wpisu obok wydatku i przychodu: przenosi pieniądze między kontami, nie wchodzi do przychodów, wydatków ani budżetów. Osobny filtr na liście transakcji; eksport CSV ma kolumnę „Konto docelowe”, a w Excelu przelew to dwa wiersze (minus i plus).
- PIN skarbca można ustawić, zmienić i zdjąć w Ustawieniach.
- Desktop: przełącznik „Sprawdzaj aktualizacje przy starcie”.
- **Opłacanie rachunku** pyta o datę, kwotę, konto i kategorię, a opłacenie można cofnąć. Rachunek może się powtarzać: po opłaceniu powstaje następny. Spłatę własnej karty można zapisać jako przelew.
- **Cele**: termin, edycja i osobna wypłata, która nie może przekroczyć odłożonej kwoty. Wpłata bez pokrycia daje ostrzeżenie.
- **Inwestycje**: data wpłaty, edycja i usuwanie. **Reguły cykliczne** można edytować.
- Wyszukiwarki znajdują polskie słowa wpisane bez polskich znaków.
- **Nowe menu**: Start, Transakcje, Plan (budżet, płatności, cele), Majątek (majątek netto, kredyty) i Analizy, a osobno „Dane i ustawienia” z pomocą. Na telefonie jest na dole ekranu zamiast wysuwanej szuflady.
- **Nowy ekran Start** zaczyna się od kwoty do wydania: z wykresem opłat do najbliższej wypłaty i rozpisanym rachunkiem („Jak to policzyliśmy?”).
- **Transakcje**: filtry miesiąca, konta i kategorii z sumą wpływów i wydatków, zaznaczanie wielu wpisów (kategoria, konto, tag, usunięcie) i „Cofnij” po każdej takiej zmianie. Na telefonie zwarta lista podzielona na dni.
- **„Do sprawdzenia”** w Transakcjach: Saldo wskazuje wpisy, które wyglądają na dwie strony przelewu między Twoimi kontami, i łączy je po potwierdzeniu. Zbiera też zaimportowane wpisy bez rozpoznanej kategorii.
- **Import**: kategorię i rodzaj wpisu można poprawić już w podglądzie, a operacje zapisane wcześniej jako przelew własny są domyślnie odznaczone.
- **Budżet jako zwarta lista** z nazwą i przełącznikiem miesiąca: kategorie najbliżej limitu na górze, wpisy po rozwinięciu, puste kategorie w jednym zdaniu. Okno limitów podpowiada średnią z 3 ostatnich pełnych miesięcy.
- **Cele** pokazują sumę, brakującą kwotę i potrzebną wpłatę miesięczną, mają osobne przyciski „Wpłać” i „Wypłać” oraz historię.
- **Majątek netto**: własna lista rzeczy (mieszkanie, samochód, inne) i historia zapisywana raz w miesiącu, razem z długami. Mieszkanie powiązane z kredytem liczy się raz i zostaje w majątku po jego spłacie.
- **Kredyty**: trzy najważniejsze liczby i lista na górze, reszta w zakładkach „Plan spłaty”, „Refinansowanie” oraz „Stopy i wiedza”. Polskie nazwy zamiast „Mortgage Pro”, „WACD” i „Status Quo”. Przy stopie NBP osobno data zmiany i data sprawdzenia.
- **Wartość inwestycji dziś**, wpisywana ręcznie. Liczy się do majątku od dnia wpisania; wcześniej liczy się wpłacony kapitał.
- **Analizy w trzech zakładkach**: „Ten miesiąc” (bilans, kategorie ze zmianą i wpisami, 50/30/20), „Trendy” (12 miesięcy, także jednej kategorii, i zmiany średnich) oraz „Prognoza” (saldo na 30, 60 i 90 dni, poduszka, kondycja). Teksty są w formie neutralnej.
- **Import MT940, CAMT.053 i OFX** bez wskazywania kolumn. Saldo sprawdza, czy operacje z pliku dają saldo końcowe podane przez bank, i pokazuje końcówkę numeru rachunku. Odczytuje też kodowania CP852 i ISO 8859-2.
- **Podział wpisu na kilka kategorii** (np. paragon z marketu) i podpowiedź kategorii podczas wpisywania opisu, na podstawie reguł i historii.
- **Ustawienia w sześciu działach**: Profile, Konta, Automatyzacja, Kopie i raporty, Bezpieczeństwo oraz Wygląd i aplikacja. Na telefonie jest spis, z którego wchodzi się do działu. Każdy dział można otworzyć z wyszukiwarki.

### Zmienione
- **Odczyt wyciągów CSV** dopasowany do układów PKO BP, ING, mBanku, Millennium, Pekao, Aliora, Revoluta i Erste (dawnego Santandera, którego plik nie ma nagłówków). Nazwą wpisu jest sklep albo druga strona przelewu, a kategoria banku jest zamieniana na odpowiednik w Saldo, gdy nie pasuje żadna reguła ani znany sklep. Przelewy na cele w mBanku zapisują się jako przelewy własne, więc nie zawyżają wydatków. Import ostrzega, gdy plik ma operacje z kilku rachunków albo saldo nie zgadza się z kwotami.
- **Odczyt PDF** sprawdza kwoty i kierunek ze zmianą salda po każdej operacji.
- **Pomoc napisana od nowa**: krótkie odpowiedzi ułożone jak menu i wyszukiwarka, która zna też dawne nazwy funkcji. Stare zrzuty ekranu zniknęły, więc aplikacja jest mniejsza o 3,5 MB.
- **Doktor Saldo** nie usuwa już zbiorczo domniemanych duplikatów i nie zmienia dat bez pytania. Pomija wpisy oznaczone „To nie błąd”, a każdą poprawkę można cofnąć. Wcześniej nadawał też kategorie, których nie ma w budżecie („Spożywcze”, „Różne”).
- **Okna w jednym stylu**, na telefonie wysuwane od dołu, z polami w czytelnym rozmiarze. Animacje są krótkie i jednakowe, a systemowe „ogranicz ruch” je wyłącza.
- **Płynniejsze przejścia**: animacje okien, widoków i zakładek nie zacinają się, gdy Saldo liczy dane. Start i Majątek z kilkoma tysiącami wpisów otwierają się około dwa razy szybciej. Zniknęło rozmycie tła, które obciążało kartę graficzną.
- Motyw „automatyczny” idzie za ustawieniem systemu. Wcześniej włączał ciemny między 18 a 6.
- Usunięcie konta, profilu i danych wymaga potwierdzenia, a eksport czytelnej kopii zawsze pokazuje ostrzeżenie.
- **Trwający miesiąc jest porównywany z tymi samymi dniami poprzedniego.** Wcześniej kilka dni zestawione z całym miesiącem wyglądało na spadek wydatków.
- **Prognoza salda** nie liczy już dwa razy rachunku, który mieści się w limicie swojej kategorii. Kategorie bez limitu mają teraz przewidywane codzienne wydatki z ostatnich pełnych miesięcy, zamiast zera. Zmienia to także ocenę płynności w kondycji finansowej.
- **Poduszka finansowa** w Analizach i raporcie PDF liczy wpisane salda kont i średnią nadwyżkę z pełnych miesięcy. Bez wydatków nie zakłada już 3000 zł miesięcznie.
- Symulator spłaty długów jest tylko w Kredytach, a „Doradca Finansowy” w nagłówku nazywa się „Plany działania”.
- Kredyty w różnych walutach są sumowane po przeliczeniu na walutę profilu. Wcześniej 1000 € i 1000 zł dawało 2000.
- Z Majątku netto zniknął symulator spłaty długu: pokazywał wzrost majątku, choć spłata z własnych pieniędzy go nie zmienia.
- **Nowe kolory** w trybie jasnym i ciemnym, większe napisy i przyciski na Starcie. Kafelki zdrowia finansowego, prognozy, osi płatności i wykresu są domyślnie ukryte; włącza się je w układzie ekranu Start.
- **Bezpieczna kwota do wydania liczy do najbliższej wypłaty** (cykliczny przychód, najpierw z kategorii Wynagrodzenie, do 35 dni naprzód), a nie do końca miesiąca. Odejmuje też raty aktywnych kredytów, o ile nie są już wpisane jako płatność, reguła lub zapłacony wydatek. Bez cyklicznej wypłaty okres nadal kończy się z końcem miesiąca.
- **Opłacone rachunki wchodzą do budżetu.** Dawna kategoria „Rachunki” spoza listy zmienia się w istniejących danych na „Dom i rachunki”, więc wydatki budżetowe za minione miesiące mogą wzrosnąć.
- **Koszty stałe** liczą też raty kredytów, a rachunek jednorazowy nie jest już traktowany jak miesięczny.
- **Budżet obejmuje wszystkie kategorie wydatków**, także Zdrowie i Inne. Wydatki w kategoriach bez limitu są pokazane osobno.
- **50/30/20**: raty kredytów są w „Potrzebach”, a nie w „Oszczędnościach”.
- Zmiana waluty profilu przelicza limity budżetu; pozostałe dane zachowują swoje waluty.
- Kalkulator B2B ma stawki ZUS na 2027 r. (od 1 stycznia). Zdrowotna na ryczałcie zostaje z 2026 r. do czasu ogłoszenia nowych kwot.

### Bezpieczeństwo
- **Przeglądarka i Linux bez systemowego magazynu haseł szyfrują wszystkie dane** kluczem chronionym hasłem (co najmniej 12 znaków). Hasło wpisuje się przy każdym otwarciu i przeładowaniu strony, a zapomniane zastępuje klucz odzyskiwania. Istniejące dane są szyfrowane przy pierwszym otwarciu. Android zostaje na razie przy PIN-ie profilu.
- **Desktop usuwa jawne resztki po zaszyfrowaniu danych.** Stare pliki bazy zachowywały dane sprzed szyfrowania. Saldo uruchamia się raz ponownie i zapisuje bazę od nowa. Czego to nie obejmuje: `SECURITY_AUTH_PRIVACY.md`.
- „Zresetuj urządzenie” zgłasza błąd, gdy danych nie udało się usunąć z bazy.
- Desktop: przy zajętym porcie Saldo z założonym skarbcem nie proponuje już innego portu, bo nowy skarbiec mógłby zastąpić klucz w sejfie systemu.
- Zaktualizowane zależności, w tym Electron 44.13.3; `npm audit` nie zgłasza podatności w paczkach, które trafiają do aplikacji.
- W skarbcu szyfrowane są także nazwa profilu, imię partnera i awatar.
- Desktop: wyłączone sprawdzanie pisowni (Chromium pobierał słownik z serwera Google), żadnych okien potomnych, IPC tylko z okna głównego, narzędzia deweloperskie tylko w wersji deweloperskiej, `.env` z katalogu roboczego ignorowany, kontrola integralności pakietu aplikacji (fuses ASAR), macOS bez uprawnienia `allow-dyld-environment-variables`.
- Android i hosting statyczny mają CSP w samym `index.html`. Android ukrywa zawartość na ekranie ostatnich aplikacji.
- Akcje GitHub są przypięte do konkretnych commitów.
- Przy starcie aplikacja usuwa pozostałości po starszych wersjach: sesję logowania Firebase (z tokenem odświeżania) w `localStorage`, `sessionStorage` i IndexedDB oraz znaczniki synchronizacji.
- CSP: `connect-src` bez hostów Google/Firebase (web: tylko `'self'` i `api.nbp.pl`), `script-src 'self'`, `frame-src 'none'`, `img-src` bez `googleusercontent.com`, `Cross-Origin-Opener-Policy: same-origin`.
- Aplikacja desktopowa nie otwiera już żadnych okien pop-up (wcześniej dopuszczała okna logowania Google i `about:blank`).
- **Desktop: szyfrowanie wszystkich danych jest teraz domyślne i obowiązkowe.** Przy pierwszym uruchomieniu aplikacja tworzy klucz w sejfie systemu (Keychain/DPAPI/libsecret), pokazuje klucz odzyskiwania do zapisania i szyfruje wszystkie profile, także te bez PIN-u. Nie ma już przycisku „Nie teraz”. Wyjątek: Linux bez keyringa (backend `basic_text`), gdzie zostaje dotychczasowy tryb. Build z `VITE_DEVICE_VAULT=false` wyłącza skarbiec.
- **Nowe kody PIN mają co najmniej 6 cyfr** (PIN profilu 6–8, PIN odblokowania skarbca 6–12). Istniejące 4-cyfrowe PIN-y nadal otwierają profil. Na komputerze ze skarbcem nie ustawia się osobnego PIN-u profilu (chroni go skarbiec).
- Ekran wyboru profilu nie sprawdza już PIN-u automatycznie po 4. cyfrze (przy dłuższym PIN-ie każda taka próba liczyła się jako błędna i przybliżała blokadę); PIN zatwierdza się przyciskiem.
- **Jawne kopie zapasowe są sprzątane:** po włączeniu skarbca kopia „saldo-przed-szyfrowaniem” i dawne kopie dzienne z jawnymi danymi są usuwane przy kolejnym uruchomieniu, gdy mają co najmniej 3 dni i istnieje już zaszyfrowana kopia dzienna. Zwykłe usunięcie pliku nie nadpisuje danych na dysku SSD.

### Naprawione
- **Import CSV**: zwrot za kartę w PKO BP, Millennium i Pekao zapisywał się jako wydatek, kwoty z eurokonta w mBanku jako złote, a zakup w obcej walucie w Aliorze w walucie sklepu zamiast kwoty pobranej z rachunku. W Revolucie opłaty były pomijane, a wchodziły operacje cofnięte i oczekujące.
- **Import PDF**: numer przed kwotą („BIEDRONKA 1234 45,00”) dawał 123 445 zł, a stopka z saldem końcowym doklejała się do ostatniej operacji.
- **Prognoza na 30, 60 i 90 dni** pomijała zaległe rachunki. Kwota do wydania i prognoza na koniec miesiąca już je uwzględniały.
- **Liczba miesięcy, na które starczy pieniędzy**, liczy średnią z pełnych miesięcy. Na początku miesiąca wychodziła zawyżona. Procent zmiany na Starcie porównuje te same dni obu miesięcy.
- **Podatki B2B**: próg składki zdrowotnej na ryczałcie liczy się od przychodu po odjęciu składek społecznych, a „szpital” w nazwie wydatku nie jest już brany za PIT.
- Procenty i liczby miesięcy w Kredytach, raportach i na Starcie mają przecinek zamiast kropki.
- Filtry w Transakcjach nie są ucięte na węższym oknie, a nagłówek na Macu nie ma zbędnego odstępu przy widocznym menu bocznym.
- Podgląd importu z PDF pokazuje walutę operacji. Wcześniej pole było puste albo pokazywało walutę z poprzedniego pliku.
- Szybkie klikanie w menu potrafiło zostawić na ekranie poprzedni widok, choć menu pokazywało już nowy.
- **Kwota z przecinkiem** przy angielskim systemie lub przeglądarce gubiła przecinek: „19,99” zapisywało się jako 1999. Teraz pola kwot przyjmują przecinek i kropkę w każdym języku.
- Wyciąg otwarty przez system („Otwórz za pomocą”, ikona aplikacji, powiadomienie o nowym pliku), gdy Saldo czekało na PIN, znikał bez śladu. Teraz import otwiera się po odblokowaniu.
- Windows, wersja przenośna: wyciąg przeciągnięty na plik .exe działającego Saldo nie otwierał importu, bo drugie uruchomienie kasowało pliki pierwszego. Restart po włączeniu szyfrowania zachowuje teraz parametry uruchomienia, np. własny katalog danych.
- **Prognoza na koniec miesiąca i prognoza 30/60/90 dni uwzględniają raty kredytów** z modułu Kredyty i Hipoteka. Rata wpisana też jako rachunek (także o nieco innej kwocie) liczy się raz.
- Edycja istniejącej transakcji nie jest już blokowana ostrzeżeniem o duplikacie jej samej ani podobnego wpisu.
- Raty, opłacone rachunki i wpisy cykliczne nie wywołują ostrzeżenia „blisko limitu”, bo są zaplanowane. Przekroczenie limitu nadal jest zgłaszane.
- Powiadomienia obejmują rachunki po terminie i mówią wprost, że działają tylko przy otwartej aplikacji. Sumy w Płatnościach przeliczają waluty, a przyciski rachunku mieszczą się na telefonie.
- Podobny wpis można dodać mimo ostrzeżenia o duplikacie, a powiązanie z kredytem lub długiem da się zdjąć w edycji.
- Raport tagów przelicza waluty.
- **Import wyciągu** wymaga wyboru konta, gdy jest ich kilka, i nie gubi dwóch jednakowych operacji z jednego dnia. Podejrzane duplikaty są odznaczone, ale można je zaznaczyć.
- **Majątek netto** liczy tę samą kartę raz, także gdy jest wpisana jako konto, dług i rachunek.
- Raty bez terminu, których nie da się odjąć od kwoty do wydania, są wskazane na pulpicie i w Kredytach.
- Analiza nie chwali budżetu przy deficycie, a ocena kondycji uwzględnia ujemną kwotę do wydania.
- Usunięcie celu, inwestycji i reguły cyklicznej wymaga potwierdzenia.
- **Transakcje cykliczne** (Ustawienia → Automatyzacja) naprawdę dopisują się do historii. Wcześniej reguły tylko trafiały do prognoz, a termin nigdy się nie przesuwał. Bez nadrabiania wstecz: przy pierwszym uruchomieniu reguły (i po jej ponownym włączeniu) terminy z przeszłości są tylko przesuwane, transakcja pojawia się od najbliższego terminu.
- **Budżet przy dokładnie 100% limitu** pokazuje „Limit wykorzystany w całości” zamiast „Przekroczono budżet o 0,00 zł”; pulpit, kondycja finansowa, Budżet i Analiza oceniają przekroczenie tą samą regułą.
- **Kwoty w obcych walutach** w widoku Budżet, w Analizie i na wykresie pulpitu są przeliczane na walutę profilu (wcześniej 100 EUR liczyło się jako 100 zł).
- **Symulator spłaty długu** (Analiza, raport PDF) liczy aktywne kredyty z modułu Kredyty i Hipoteka, z odsetkami, zamiast nieopłaconych rachunków i niewykorzystanych limitów kart.
- Dwie zmiany wykonane tuż po sobie (przed odświeżeniem ekranu) nie kasują już pierwszej z nich.
- **Blokada na desktopie** (bezczynność, uśpienie, blokada ekranu) naprawdę chowa dane i wraca do ekranu PIN-u skarbca. Wcześniej dane zostawały na ekranie, a każda zmiana po blokadzie przepadała. Trwający zapis kończy się przed skasowaniem klucza. Skarbiec bez PIN-u się nie blokuje i mówią o tym Ustawienia. Nowy przycisk „Zablokuj teraz”.
- **Automatyczna kopia ze skarbca** zawiera klucz danych opakowany kluczem odzyskiwania, więc da się ją otworzyć na nowym komputerze (na ekranie powitalnym i w Ustawieniach). W tym samym skarbcu przywraca się od razu, bez ponownego uruchamiania.
- Wczytanie kopii nie gubi już reguł kategoryzacji ani zapisanych scenariuszy spłaty długów.
- **Plany działań** z Doradcy Finansowego nie znikają po ponownym uruchomieniu i są szyfrowane razem z resztą profilu.
- Reset urządzenia usuwa też klucz z sejfu systemu i zapisane PIN-y biometrii, a na życzenie także automatyczne kopie.
- Windows, wersja przenośna: przycisk aktualizacji otwiera stronę wydania. Wcześniej pobierał instalator i instalował obok osobną kopię, a uruchamiany plik `.exe` zostawał stary.

### Usunięte
- Karta „Skarbiec v2 • Hasło Główne” w Ustawieniach: tworzyła klucz, ale niczego nim nie szyfrowała.
- **Logowanie Google i e-mail, synchronizacja z Firestore i kopia na Dysku Google.** Saldo nie ma już konta ani chmury: dane są tylko na urządzeniu, a na inne urządzenie przenosi się je eksportem pliku. Plik `saldo_budget.json` z Dysku Google wczytasz zwykłym importem JSON. Usunięte też: SDK `firebase`, `firestore.rules`, `firebase.json` (hosting), testy reguł i krok CI z emulatorem Firestore.
- **Kalendarz Google:** przypomnienie o płatności pobiera teraz plik `.ics`, który otworzy każdy kalendarz (Apple, Outlook, Google, Thunderbird, Android), bez konta i bez internetu.

## [v1.7.0] - niewydana osobno, zawarta w 1.8.0
Pierwsze wydanie bez modułów AI. **Android:** APK od 1.8.0 jest podpisany nowym kluczem wydania, więc nie zainstaluje się jako aktualizacja 1.6.7 (patrz „Bezpieczeństwo” i docs/ANDROID_RELEASE.md).

### Nowości
- **Bez AI, w pełni deterministycznie:** usunięte wszystkie moduły AI/LLM (doradca AI, kategoryzacja i skan PDF przez model, Ollama). Zastępują je reguły: słownik polskich i europejskich kontrahentów z uczeniem się kategorii z historii, „Dopasuj kategorie” w podglądzie importu, parser faktur, rachunków i e-maili w oknie płatności, gotowy polski zestaw reguł automatyzacji oraz „Doradca Finansowy” (plany i diagnostyka oparte na regułach) w nagłówku i palecie poleceń.
- Eksport do Excela (`.xlsx`) w sekcji kopii zapasowej, obsługa franka szwajcarskiego (CHF) i przywracanie kopii już na ekranie powitalnym.
- **Wersja w pełni lokalna:** build z `VITE_DISABLE_FIREBASE=true` nie ma logowania Google ani synchronizacji; Ustawienia pokazują „Wersja w pełni lokalna”. Domyślny build zachowuje opcjonalną synchronizację (#33).
- **Kursy NBP tylko przy obcych walutach:** pobierane, gdy profil ma pozycje w obcej walucie lub walutę bazową inną niż PLN; cache 24 h; formularz transakcji pokazuje datę tabeli NBP, a offline „Kurs przybliżony”. Pomoc uczciwie opisuje, że to kurs bieżący, nie z dnia operacji (#32). Na Androidzie zapytanie idzie przez natywny HTTP Capacitora, bez zależności od CORS (#35).
- Nagłówek pokazuje „Zapisywanie…” w trakcie zapisu i „Zapisano lokalnie” bez konta Google (zamiast mylącego „Zsynchronizowano”) (#36).

### Poprawki
- **Android: eksport danych nie zapisywał pliku.** Kopia czytelna i zaszyfrowana, CSV, Excel i PDF szły przez `<a download>` z adresem blob, którego WebView Capacitora nie obsługuje (Web Share API w WebView też nie ma), więc plik nie powstawał i nie było komunikatu. Teraz plik trafia do `Documents/Saldo` (zostaje po odinstalowaniu aplikacji), a gdy ten zapis się nie uda (Android 7–10), otwiera się systemowe okno „Udostępnij”. Wybór pliku kopii przy imporcie na Androidzie nie filtruje typu MIME, bo pliki z Dysku czy poczty często mają typ inny niż `application/json` i były wyszarzone. Desktop i PWA bez zmian.
- **Utrata ostatniej zmiany przy szybkim zamknięciu:** transakcja lub reset danych znikały po natychmiastowym przeładowaniu (powtarzalnie). Kopia w localStorage zapisuje się teraz synchronicznie, IndexedDB czeka na zatwierdzenie transakcji, starszy zapis nie nadpisuje nowszego; przeglądarka pyta przed zamknięciem karty w trakcie zapisu, a desktop wstrzymuje zamknięcie okna do końca zapisu (maks. 5 s); błędy zapisu są pokazywane użytkownikowi (#36).
- Reset danych działa bez serwera (Android, hosting statyczny, PWA offline); usunięty endpoint `/api/state/reset` (#32).
- Eksport czytelnych danych pobiera jeden plik zamiast dwóch; „Eksport zaszyfrowanej kopii” ostrzega, gdy profile bez PIN-u zostaną zapisane jawnie (#32; od #40 zastąpione eksportem z osobnym hasłem).
- Onboarding: PIN ma 4 cyfry i nie gubi szybko wpisywanych cyfr (#32).
- „Połącz z Google” bez internetu pokazuje komunikat o braku sieci zamiast o kluczu API; nieudana inicjalizacja może być ponowiona (#32).
- Cele oszczędnościowe nie są już liczone podwójnie w majątku netto i runway; runway i symulator poduszki = saldo + inwestycje-poduszka; 50/30/20 jako % dochodu (#31).
- Naprawiono przeliczanie walut oraz spójność kalkulatorów budżetu, prognozy przepływów, majątku netto, rezerw celów, kondycji finansowej, podatków i subskrypcji.
- Zweryfikowano pracę offline po pierwszym cache PWA: onboarding, główne widoki, zapis transakcji z odtworzeniem po przeładowaniu i leniwy moduł PDF po pierwszym użyciu.

### Usunięte
- Moduły AI/LLM wraz z ustawieniami kluczy API i integracją Ollama.
- `firebase-admin`, martwy middleware tokenu lokalnego API (`SALDO_API_TOKEN`, IPC `get-api-token`, `apiToken` w preload) (#33).

### Bezpieczeństwo
- **Zaszyfrowany eksport z osobnym hasłem:** cały stan (wszystkie profile) szyfrowany jednym hasłem eksportu (min. 12 znaków, PBKDF2-SHA256 600 000 iteracji, AES-GCM-256). Wcześniej profile bez PIN-u trafiały do „zaszyfrowanego” eksportu jawnie, a profile z PIN-em chronił tylko 4-cyfrowy kod. Zablokowany profil blokuje eksport; okno hasła przy imporcie w Ustawieniach i na ekranie powitalnym; stare kopie nadal się wczytują (#40).
- **Android:** `allowBackup=false` i reguły `data_extraction_rules`; dane aplikacji nie trafiają do kopii Google ani do transferu na nowe urządzenie (#40).
- **Android: własny klucz podpisu i build w CI.** APK wydania jest podpisywany kluczem z sekretów GitHuba zamiast klucza debug i budowany przy tagu `v*` (workflow `Android APK`, wywoływany z `Release Desktop`). Build release bez klucza się zatrzymuje, CI odrzuca APK z certyfikatem debug lub innym niż `ANDROID_CERT_SHA256` oraz niezgodną wersję. **Uwaga przy aktualizacji z 1.6.7:** inny podpis oznacza, że nowej wersji nie da się zainstalować na 1.6.7; trzeba odinstalować starą wersję, co usuwa dane, więc najpierw wyeksportuj kopię i sprawdź, że plik powstał (docs/ANDROID_RELEASE.md).
- Szyfrowanie danych kluczem z sejfu systemu (SEC-02): keyring v2 ze slotem urządzenia (Keychain/DPAPI/Keystore przez Electron `safeStorage`), na desktopie bramka odblokowania i migracja z kopią przed szyfrowaniem. Za flagą `VITE_DEVICE_VAULT`, domyślnie wyłączone do czasu testów na prawdziwym sprzęcie (#38, #39).
- Zawężono `connect-src` do wymaganych usług Google/Firebase; usunięto wildcard `*.googleapis.com`, który niepotrzebnie dopuszczał Gemini API. CSP blokuje endpointy OpenAI, Anthropic, Gemini i Ollama.

### Zależności
- Aktualizacje minor/patch (grupa dependabota, #34): m.in. `pdfjs-dist` 6.5, `recharts` 3.11, `papaparse` 5.7, `esbuild` 0.28, `tailwindcss` 4.3.5, `@playwright/test` 1.65.

### Dokumentacja
- README zgodne ze stanem aplikacji, nowe zrzuty ekranu na fikcyjnych danych, instrukcja wydania Androida `docs/ANDROID_RELEASE.md` (#37, #41, #42).

### Testy
- Nowy zestaw `e2e-prod/local-only.spec.ts`: tryb w pełni lokalny na buildzie produkcyjnym z blokadą każdego żądania poza `localhost` (onboarding, widoki, trwałość, PIN, kopie, NBP, zamknięcie karty w trakcie zapisu) (#32, #36).
- E2E Electrona: zamknięcie aplikacji zaraz po zapisie (z PIN-em i bez, także przy pełnym localStorage i wolnym IndexedDB) (#36).
- Zaktualizowano E2E Electrona do istniejącego lokalnego endpointu zdrowia i platform wieloplatformowych; usunięto oczekiwania wobec wycofanego API AI.

## [v1.6.7] - Listopad 2026
### Nowości: Pełna aplikacja Android (Capacitor APK & PWA), Monorepo `@saldo/core` oraz weryfikacja wydań
- **Aplikacja mobilna (Android APK & PWA)**: samodzielny instalator `.apk` (`Saldo-1.6.7.apk`) dla systemu Android oparty o natywną powłokę Capacitor, uruchamiający 100% pełnej aplikacji Saldo (wszystkie 15 modułów, baza IndexedDB, zaawansowane wykresy, importy wyciągów z 20+ banków, reguły, zero atrap i fikcyjnych danych). Na urządzeniach z systemem iOS i w przeglądarkach aplikacja działa w pełnym trybie offline jako PWA z możliwością dodania do ekranu głównego.
- **Architektura Monorepo i pakiet `@saldo/core`**: wydzielenie logiki biznesowej, kalkulatorów (podatki B2B 2026, strategie spłaty długów Snowball/Avalanche, reguła 50/30/20, hipoteka LTV) oraz parserów bankowych do bezstanowego pakietu `@saldo/core` (`packages/core`) współdzielonego między webem, Electronem i mobilem.
- **Dystrybucja Windows i weryfikacja wydań**: wdrożenie skryptów automatycznej weryfikacji sum kontrolnych SHA-512 dla `electron-updater`, dystrybucja instalatora oraz wersji Portable na Windows, integracja z repozytorium `winget`.

### Poprawki bezpieczeństwa i prywatności po audycie (szczegóły: `audit-2026-11/`)
- **Szyfrowanie lokalne**: zapis profilu z PIN-em w stanie zablokowanym nie trafia już na dysk jawnym tekstem; blokada sesji (`lockSession`) szyfruje profil i usuwa klucz oraz dane z pamięci także przy uśpieniu/blokadzie ekranu.
- **Przygotowanie pod hasło główne**: profil w formacie v2 jest rozpoznawany, traktowany jako tylko do odczytu i nigdy nadpisywany; zamiast okna PIN-u pojawia się komunikat „zaktualizuj aplikację”.
- **AI**: wycofane modele Claude 3.x i Gemini 1.5/2.0 usunięte (zapisane ustawienia przenoszone na model domyślny, Claude Haiku 5.5); bez `temperature` w żądaniach Claude; klucz API w przeglądarce tylko na czas sesji; usunięte `suggest-event` i `explain`; skan PDF przez AI za zgodą.
- **CSP**: dodany `api.anthropic.com` (Claude nie działał w buildzie produkcyjnym), `api.nbp.pl` i Ollama w `firebase.json`; `script-src` bez `'unsafe-inline'`; czcionki lokalnie.
- **Electron**: token i kontrola `Host` dla lokalnego API; fuses (`runAsNode`, `NODE_OPTIONS`, `--inspect` wyłączone); biometria na Windows wyłączona; komunikat przy zajętym porcie.
- **Automatyczna kopia lokalna (desktop)**: jeden plik dziennie, ostatnie 7 dni, zapis atomowy; ochrona przed nadpisaniem dobrej kopii znacznie mniejszą; lista i przywracanie w Ustawieniach (przez istniejący podgląd importu).
- **Zgłoszenia**: GitHub Issues zamiast anonimowego zapisu w Firestore (reguła `bug_reports` zamknięta — wymaga wdrożenia reguł).
- **Eksport CSV**: neutralizacja formuł (CWE-1236).
- **Zależności**: `npm audit` 44 → 19 (0 krytycznych); Electron 44.11.
- **Dostępność**: kontrast WCAG AA, nazwy pasków postępu i przycisków, `prefers-reduced-motion`; skan axe w CI.
- **Wydajność**: start 424 → 241 kB gzip; precache PWA 4,6 → 3,5 MB.
- **Projekt**: licencja AGPL-3.0, `SECURITY.md`, Dependabot, CodeQL, bramka `npm audit` w CI.

## [v1.6.6] - Wrzesień 2026
### Poprawki: menu na macOS, przeciążenie dostawców AI, tryb doradcy
- **Interfejs (macOS)**: zwinięte menu boczne wjeżdżało pod przyciski zamykania/minimalizowania okna — `lg:p-3` (zwinięte) nadpisywało `pt-12`. Dodano `lg:pt-12` dla Electrona i test regresyjny.
- **AI (BYOK)**:
  - Przejściowe błędy dostawców (HTTP 500/502/503/504/529, np. Gemini „high demand”) są ponawiane dwukrotnie z rosnącą przerwą (`services/ai/fetchRetry.ts`); po wyczerpaniu prób użytkownik dostaje polski komunikat z podpowiedzią zmiany modelu zamiast surowego błędu API. Błędy klucza, limitów i nieistniejącego modelu nie są ponawiane.
  - Naprawa: nagłówek doradcy i ostrzeżenie „Doradca AI jest wyłączony” patrzyły tylko na Ollamę, choć skonfigurowany klucz BYOK ma pierwszeństwo i wiadomość szła do Gemini/Claude. Teraz tryb pokazuje aktywnego dostawcę.

## [v1.6.5] - Wrzesień 2026
### Nowe menu boczne, folder z wyciągami i poprawiony import z polskich banków
- **Interfejs**:
  - Nowy sidebar (`src/app/Sidebar.tsx`): nawigacja generowana z jednej listy, grupy (Codzienne / Planowanie / Majątek), zwijanie do ikon z zapamiętaniem stanu (`localStorage`), animowana zmiana szerokości. Zachowane identyfikatory `#nav-<widok>` używane przez testy e2e.
  - Majątek netto jest osobnym widokiem (`wealth/NetWorthView`) zamiast modalu; usunięto `NetWorthModal` i typ modalu `netWorth`. Podatki B2B pozostają modalem (kalkulator przyjmujący dane z Analizy).
- **Import z banków**:
  - Naprawa: `FileReader.readAsText` zawsze czytał plik jako UTF-8, więc eksporty w Windows-1250 traciły polskie znaki. Nowe `decodeCsvBytes`: ścisłe UTF-8, a przy błędnych bajtach fallback do Windows-1250.
  - Alior Bank (CSV „Historia operacji” i PDF „Historia transakcji”), zweryfikowane na prawdziwym eksporcie: nazwą jest druga strona operacji (przy braku kontrahenta — „Szczegóły transakcji”); dedykowany parser bloków PDF (`aliorImport.ts`) zamiast sklejania linii; ostrzeżenia `credit-line` (wiersze `Nr transakcji:` / „Spłata kredytu”, domyślnie niezaznaczone) i `own-transfer` (nadawca = odbiorca). CSV i PDF dają identyczne sumy.
- **Wydanie / autoaktualizacja**:
  - Naprawa: w v1.6.4 `latest.yml` wskazywał `Saldo-Setup-1.6.4.exe` (electron-builder zamienia spacje na myślniki), a `gh release upload` publikował plik jako `Saldo.Setup.1.6.4.exe` (GitHub zamienia spacje na kropki) — pobranie aktualizacji na Windows dawało 404. `nsis.artifactName` i `portable.artifactName` nie zawierają teraz spacji, a workflow przed uploadem sprawdza, czy każdy `url`/`path` z `latest*.yml` istnieje w `dist-electron`. Klienci v1.6.4 zaktualizują się do v1.6.5, bo adres pobierania czytają z `latest.yml` nowego wydania.
  - **Naprawa krytyczna: import PDF nie działał w przeglądarce/Electronie** — pdf.js 6 wymaga `GlobalWorkerOptions.workerSrc`, którego nigdy nie ustawiono (w Node/Vitest działa zastępczy worker, więc testy tego nie łapały). Nowe `loadPdfjs()` ustawia worker z `?url`; test regresyjny w `pdfWorker.test.ts`.
  - Zen (CSV „PLN – Account Statement” i PDF), zweryfikowane na prawdziwym eksporcie (`zenImport.ts`): czyste nazwy, ostrzeżenia `own-transfer` (zasilenie kartą, przelew od właściciela konta, wymiana walut), saldo z PDF do kontroli ciągłości. Sumy zgadzają się z podsumowaniem banku, CSV = PDF.
  - Naprawa: `parseCsvDate("1 Sep 2026")` przechodziło przez `new Date().toISOString()` i w strefie +01/+02 dawało dzień wcześniej; fallback używa teraz składników lokalnych, a formaty „D Mon YYYY” są parsowane jawnie. `detectCsvSeparator` próbkuje 60 linii zamiast 15 (preambuła Zen ma 24 linie bez separatora).
  - Wspólne typy ostrzeżeń w `importHints.ts`.
  - Wiersze z kategorią zaproponowaną przez lokalne AI (Ollama) są oznaczone w podglądzie importu.
- **Aplikacja desktopowa**:
  - Obserwowanie wskazanego folderu z wyciągami (`electron/statementWatcher.cjs`, `fs.watch`, bez nowych zależności): nowy CSV/PDF po ustabilizowaniu rozmiaru wywołuje powiadomienie systemowe; import nadal wymaga potwierdzenia w podglądzie.
  - Obsługa `render-process-gone` (automatyczny reload, maks. 3 razy na minutę), `unresponsive`, `did-fail-load` oraz `unhandledRejection` z logowaniem.
- **AI (BYOK)**: karta ustawień opisuje, jakie dane trafiają do Google/Anthropic, i wskazuje Ollamę jako opcję w pełni lokalną.
- **CI**: dodano workflow `winget.yml` (wyłączony do czasu ustawienia `WINGET_ENABLED` i sekretu `WINGET_TOKEN`) oraz manifest `.github/winget/` do pierwszego zgłoszenia w `winget-pkgs`. Podpisywanie kodu na Windows nadal nie działa (brak certyfikatu) — poprawiono status w `TODO_DESKTOP.md`.

## [v1.6.4] - Wrzesień 2026
### Optymalizacja Wydajności, Bezpieczna Warstwa AI (BYOK: Gemini & Claude) i Nowy Wskaźnik Kondycji Finansowej
- **Bezpieczna warstwa AI (Bring Your Own Key — BYOK)**:
  - Pełne wsparcie dla własnych kluczy API użytkownika dla modeli **Google Gemini** (`gemini-2.5-flash`, `gemini-2.0-flash`, `gemini-1.5-flash`, `gemini-1.5-pro`) oraz **Anthropic Claude** (`claude-3-5-sonnet-latest`, `claude-3-5-haiku-latest`, `claude-3-opus-latest`).
  - Bezpieczny magazyn kluczy `SecurityVault`: natywna ochrona z użyciem **macOS Keychain** (`safeStorage` w wersji Electron desktop) oraz `WebCrypto AES-GCM-256` z `PBKDF2` (100 000 iteracji SHA-256) w wersji przeglądarkowej. Surowy klucz API nigdy nie jest zapisywany w postaci jawnej w `localStorage` ani przesyłany do zewnętrznych baz danych.
  - Natychmiastowe zerowanie buforów pamięci RAM (`zeroizeBuffer`) po wykonaniu operacji kryptograficznych.
  - Zabezpieczenie prywatności i minimalizacja danych (`FinancialSummaryContext`): do modeli AI przesyłane są wyłącznie zagregowane wskaźniki miesięczne i podsumowania top 5 kategorii. Żadne numery kont (IBAN), numery PESEL, adresy, nazwiska, tytuły przelewów ani pełna historia transakcji nie są udostępniane modelom.
  - Pełna kontrola nad mutacjami: AI posiada uprawnienia wyłącznie READ-ONLY. Wszelkie sugestie operacji (np. utworzenie reguły, dodanie transakcji) wymagają jawnej akceptacji użytkownika w interfejsie.
  - Lazy loading: kod AI oraz komponenty czatu zostały wydzielone do asynchronicznych chunków (brak narzutu na rozmiar początkowego pakietu aplikacji).
- **Zabezpieczenie Kondycji Finansowej (Financial Health)**:
  - Pusty lub nowo utworzony profil bez historii transakcji zwraca teraz deterministyczny status `INSUFFICIENT_DATA` z wartością `score: null` (wyświetlaną w UI jako neutralny znak `—` i etykieta „Brak wystarczających danych”) zamiast mylącego domyślnego wyniku 83/100.
  - Wyeliminowano fałszywy alert „Niski bufor gotówkowy +1” na profilach bez zarejestrowanych wpływów i wydatków.
  - Prawidłowa obsługa filtrowania i kalkulacji płynności we wszystkich widokach (Dashboard, Financial Story, analiza kondycji).
- **Optymalizacja wydajności i redukcja obciążenia CPU/RAM**:
  - `dataAuditor`: Wprowadzono indeksowanie kubełkowe $O(1)$ dla detekcji duplikatów (redukcja czasu audytu 50 000 transakcji z 5,8 s do 0,33 s — przyspieszenie o 94%).
  - `useDashboardMetrics`: Agregacja 6-miesięcznego wykresu zredukowana do pojedynczego przejścia $O(N)$ z mapą prefiksów oraz algorytm jednoprzebiegowy dla top-4 ostatnich transakcji zamiast pełnego klonowania i sortowania $O(N \log N)$.
  - `budgetCalculations`: Wyeliminowano setki tysięcy niepotrzebnych alokacji obiektów `new Date()` w pętlach kalkulacyjnych na rzecz natywnego dopasowywania prefiksów stringów ISO (`YYYY-MM`).
  - `MortgageProModal`: Dynamiczny import generatora raportów PDF (`lazy loading`), redukujący rozmiar głównego chunka aplikacji.

## [v1.6.3] - Wrzesień 2026
### Odporność parserów bankowych CSV/PDF, eliminacja anomalii i walidacja ciągłości salda
- **Krytyczne usprawnienia parsera CSV (mBank i inne formaty)**:
  - Inteligentne wykrywanie i pomijanie wieloliniowej preambuły bankowej (do 50 wierszy metadanych banku) — wyeliminowano powstawanie fałszywych transakcji z tekstu adresu banku (np. „Skrytka Pocztowa 2108”).
  - Rygorystyczna ochrona przed traktowaniem dat jako kwot (`DATE_AS_AMOUNT`, np. 20260904 jako 20 260 904,00 PLN) oraz odrzucanie numerów rachunków bankowych (NRB/IBAN) i identyfikatorów z pól kwotowych.
  - Precyzyjne wykrywanie separatorów dziesiętnych i tysięcy ze spacjami (`1 234,56 PLN`).
- **Uodpornienie parsera PDF**:
  - Prawidłowe ignorowanie zakresów dat w tytułach przelewów (np. świadczenia ZUS `01.10-02.12.2025` nie generują już fałszywych kwot 1,10 PLN).
  - Automatyczne rozpoznawanie układu tabeli transakcji i kolejności kolumn (Kwota vs Saldo).
  - Rozdzielenie walidacji poprawności transakcji (`VALID`) od ciągłości salda — nierozliczone transakcje kartowe bez salda po operacji (`-`) zachowują pełny status `VALID` zamiast błędnego `VALIDATION_ERROR`.
- **Audytor danych i bezpieczny reimport**:
  - Nowe narzędzia audytorskie (`corruptedDataAuditor`, `reimportAuditor`, `balanceValidator`) umożliwiające bezpieczną inspekcję, diagnostykę rozbieżności oraz podgląd reimportu (Dry-Run) ze źródeł wyciągowych.

## [v1.6.2] - Wrzesień 2026
### Stabilność desktopu (macOS), aktualizacje i poprawki audytu
- **Krytyczne: dane „znikały” po restarcie** — `electron/main.cjs` losował port serwera przy każdym starcie, a IndexedDB/localStorage są izolowane per origin (z portem). Port jest teraz utrwalany w `userData/server-port.json`; przy pierwszym starcie wybierany jest port największej istniejącej bazy (odzyskanie danych). Przy starcie czyszczone są pozostałe service workery/Cache Storage (nie dane).
- **Serwer desktopowy nasłuchuje na `127.0.0.1`** zamiast `0.0.0.0` (API niewidoczne w LAN, brak monitu zapory macOS).
- **Release macOS podpisywany ad-hoc**, gdy brak certyfikatu Developer ID (wcześniej całkowicie niepodpisany → „aplikacja jest uszkodzona” na Apple Silicon).
- **Aktualizacje**: wersja z `package.json` (`__APP_VERSION__`) zamiast `changelogData[0]` (v1.6.1 raportowała się jako 1.6.0); w Electronie pobieranie zawsze przez `electron-updater` (wcześniej .dmg trafiał do pamięci renderera, a instalacja nic nie robiła); `autoDownload` wyłączone, bez podwójnych okien; błędy pobierania przekazywane do UI; na niepodpisanym macOS otwierana jest strona wydania; plik `latest*.yml` nie jest już używany jako suma SHA-256; odpowiedź 304 pokazuje zapamiętane nowsze wydanie.
- **Czat AI**: wysyłany skrócony profil (`src/services/aiChatPayload.ts`), limit body dla `/chat` 150 KB — wcześniej profile >100 transakcji / >20 KB dawały 400/413.
- **CSP**: dodano `https://api.nbp.pl` (kursy walut były blokowane w produkcji).
- **Bezpieczeństwo okien**: `setWindowOpenHandler`/`will-navigate` sprawdzają sparsowany host zamiast podciągu URL; nieznane schematy są blokowane.
- **CI**: naprawiono 41 błędów `tsc` (pola legacy w `AppState` przywrócone jako `@deprecated` dla migracji, typ `onUpdateError`, ścieżka importu `SecurityVault`, test `App.test.tsx`).

## [v1.6.1] - Wrzesień 2026
### Refaktoryzacja i Optymalizacja Kodu (wersja stabilizująca)
- **Naprawiono duplikację pól w typach** — usunięto z `AppState` pola `recurringRules`, `transactionRules`, `smartRules`, `debts`, `debtPayoffScenarios` (pozostają tylko w `Profile`), eliminując ryzyko niespójności danych między profilami.
- **Nowe narzędzie generowania ID** (`src/utils/id.ts`) — funkcja `generateEntityId()` z predefiniowanymi prefiksami (`tx-`, `pay-`, `goal-`, `inv-`, `rule-`, `debt-`, `scenario-`, `set-`, `csv-`, `pdf-`, `heal-`). Wyeliminowano 10+ powtórzonych wzorców `Date.now() + Math.random()` w kodzie.
- **Centralna normalizacja tekstu** (`src/utils/text.ts`) — 3 ujednolicone funkcje: `normalizeText()` (dla deduplikacji, usuwa interpunkcję), `cleanPolishChars()` (dla wyświetlania, zamienia polskie znaki), `normalizeSmartRuleText()` (dla Smart Rules, zachowuje interpunkcję, obsługuje `ł`→`l`).
- **Optymalizacja detekcji duplikatów** — dodano pre-filtrowanie kandydatów (waluta, typ, kwota ±0.01, data ±1.1 dnia) przed kosztowną normalizacją tekstu, redukujące złożoność z O(n²) do O(n) przy dużych profilach.
- **Zaktualizowano 8 plików źródłowych** do używania nowych centralnych narzędzi: `useAppActions`, `useTransactionActions`, `parseCsv`, `parsePdf`, `dataAuditor`, `smartRules`, `duplicateDetector`, `pdfGenerator`.
- Wszystkie 1172 testy przechodzą, CI zielone.

## [v1.6.0] - Wrzesień 2026
### Refaktoryzacja i Optymalizacja Kodu
- **Usunięto duplikowane pola z AppState** — `recurringRules`, `transactionRules`, `smartRules`, `debts`, `debtPayoffScenarios` przeniesiono wyłącznie do `Profile`, eliminując ryzyko niespójności danych.
- **Centralne generowanie ID** (`src/utils/id.ts`) — wyeliminowano 10+ powtórzonych wzorców generowania identyfikatorów. Nowe API: `generateEntityId('transaction')` → `tx-...`, `generateEntityId('payment')` → `pay-...`, itd.
- **Centralna normalizacja tekstu** (`src/utils/text.ts`) — 3 ujednolicone funkcje: `normalizeText()` (dla deduplikacji), `cleanPolishChars()` (dla wyświetlania), `normalizeSmartRuleText()` (dla reguł Smart Rules, z obsługą `ł`→`l`).
- **Zoptymalizowano `duplicateDetector`** — dodano pre-filtrowanie kandydatów (waluta, typ, kwota ±0.01, data ±1.1 dnia) redukujące złożoność z O(n²) do O(n) przy dużych profilach.
- **Zaktualizowano 8 plików źródłowych** do używania nowych centralnych narzędzi: `useAppActions`, `useTransactionActions`, `parseCsv`, `parsePdf`, `dataAuditor`, `smartRules`, `duplicateDetector`, `pdfGenerator`.
- Wszystkie 1172 testy przechodzą.

## [v0.8.7] - Lipiec 2026
### Ochrona Rezerw i Bezpieczny Import Transakcji
- Blokada usuwania celów oszczędnościowych ze zgromadzonymi środkami (saved > 0) chroniąca rezerwy finansowe.
- Automatyczna detekcja duplikatów i deduplikacja podczas wielokrotnego importu plików CSV.
- Filtrowanie uszkodzonych wartości numerycznych (NaN) przy wprowadzaniu i imporcie transakcji.
- Ścisłe typowanie wskaźników oraz danych wykresów w panelu głównym (Dashboard Metrics).

## [v0.8.6] - Lipiec 2026
### Izolacja Profilowa i Bezpieczeństwo Danych
- Pełna izolacja reguł cyklicznych i reguł transakcji dla każdego profilu (osobistego i wspólnego).
- Gwarancja braku wycieków danych finansowych przy przełączaniu profili.
- Ścisła walidacja typów w czasie rzeczywistym (Type Guards) oraz ochrona przed uszkodzonymi danymi.
- Idempotentne i bezpieczne procedury migracji bazy danych i pamięci podręcznej.

## [v0.8.5] - Lipiec 2026
### Rozliczenia i Budżet Wspólny
- Automatyczne wyliczanie salda rozliczeń między partnerami (kto komu jest winien).
- Możliwość oznaczania, kto opłacił dany wydatek (Ja, Partner, Wspólne/50-50).
- Nowe filtry list transakcji i nadchodzących opłat według osoby płacącej.
- Wyraźne oznaczanie profili wspólnych w interfejsie aplikacji.

## [v0.8.4] - Lipiec 2026
### PWA i Bezpieczna Praca Offline
- Aplikacja jako PWA (Progresywna Aplikacja Internetowa) - możliwość instalacji na ekranie głównym.
- Pełne wsparcie dla trybu offline z lokalnym cache.
- Ostrzeżenia o braku połączenia sieciowego podczas zapisu.
- Zoptymalizowany manifest i service worker do przechowywania interfejsu (app shell).

## [v0.8.3] - Lipiec 2026
### Synchronizacja w Chmurze i Dysku
- Integracja z Firebase Firestore dla bezpiecznej synchronizacji profili.
- Kopie zapasowe na koncie Google Drive z separacją uprawnień OAuth.
- Zautomatyzowane konflikty zapisów pomiędzy urządzeniami.
- Zabezpieczenia przed błędami dostępu (401/403/404) z Google Drive.

## [v0.8.2] - Czerwiec 2026
### Profile Bezpieczne PIN i Detekcja Duplikatów
- Szyfrowanie profili kodem PIN za pomocą AES-GCM.
- Bezpieczny magazyn kluczy, zapobiegający wyciekom danych finansowych w przeglądarce.
- Inteligentna detekcja duplikatów dla cyklicznych oraz importowanych transakcji.
- Mechanizmy automatycznego czyszczenia pamięci po wylogowaniu.

## [v0.8.1] - Maj 2026
### Kategoryzacja AI i Zaawansowane Budżety
- Asystent AI analizujący płatności i sugerujący kategorie za pomocą modelu Gemini.
- Funkcja eksportu i importu z/do CSV do integracji z bankami.
- Rozbudowany podział wydatków i cele oszczędnościowe.
- Limitery i procentowe wskaźniki użycia budżetów.

## [v0.8.0] - Kwiecień 2026
### Pierwsze Wydanie
- Uruchomienie podstawowego silnika zarządzania transakcjami.
- Logowanie kontem Google.
- Główny dashboard ze wskaźnikami dziennymi.
