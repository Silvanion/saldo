<div align="center">

<img src="public/pwa-512x512.png" alt="Saldo Logo" width="100" height="100">

# Saldo

**Prywatne finanse osobiste i domowe. Dane zostają na Twoim urządzeniu, aplikacja działa offline i bez konta, a wszystkie wyliczenia są deterministyczne. Wolne oprogramowanie (AGPL-3.0) na macOS, Windows, Androida i jako PWA.**

[![Wydanie](https://img.shields.io/badge/wydanie-v1.10.0-137566?style=for-the-badge&logo=github)](https://github.com/Silvanion/saldo/releases/latest)
[![Licencja](https://img.shields.io/badge/licencja-GNU%20AGPL%20v3.0-blue?style=for-the-badge)](LICENSE)
[![Platformy](https://img.shields.io/badge/platformy-macOS%20%7C%20Windows%20%7C%20Android%20%7C%20PWA-7c3aed?style=for-the-badge)](https://github.com/Silvanion/saldo/releases/latest)
[![Prywatność](https://img.shields.io/badge/architektura-local--first%20%7C%20bez%20chmury-green?style=for-the-badge)](SECURITY_AUTH_PRIVACY.md)

<br>

[Pobierz](#-pobierz-i-zainstaluj) · [Zrzuty ekranu](#-przegląd-aplikacji) · [Co nowego](#-co-nowego) · [Android](#-android) · [Import z banków](#-import-wyciągów-bankowych) · [Prywatność](#-bezpieczeństwo-i-prywatność) · [Dla deweloperów](#-dla-deweloperów)

<br>

<img src="docs/screenshots/start.png" alt="Ekran Start Saldo: kwota do wydania do najbliższej wypłaty, wykres salda, najbliższe opłaty i ostatnie transakcje" width="950">

<sub>Wszystkie zrzuty ekranu pokazują fikcyjne dane przykładowe.</sub>

</div>

---

## 💡 Dlaczego Saldo?

Wiele aplikacji finansowych wymaga konta w chmurze, łączy się z bankiem przez zewnętrznego pośrednika i przetwarza historię transakcji na cudzych serwerach. Saldo działa odwrotnie: wszystko liczy i przechowuje lokalnie, bez konta i bez chmury.

| | |
| :--- | :--- |
| 🛡️ **Lokalnie, bez konta** | Dane są zapisywane na urządzeniu (IndexedDB z kopią w localStorage). Nie ma konta, logowania ani synchronizacji w chmurze, a telefon i komputer wymieniają dane zaszyfrowanymi plikami; do pełnego działania nie potrzeba internetu. |
| 🧮 **Deterministyczne wyliczenia** | Budżet, prognozy, harmonogramy kredytów, podatki i kategoryzacja działają według jawnych reguł. Ten sam wynik za każdym razem, bez modeli AI i bez wysyłania danych. Moduły AI usunięto w wersji 1.8.0. |
| 🧩 **Deterministyczna logika domenowa** | Logika finansowa (podatki B2B 2026/2027, strategie spłaty długów, 50/30/20, LTV, parsery wyciągów) jest oddzielona od warstwy interfejsu i pokryta testami jednostkowymi. |
| 🇵🇱 **Polskie realia** | Import wyciągów w formatach MT940, CAMT.053 i OFX, dedykowane parsery Alior Bank i Zen, uniwersalny import CSV, kursy walut NBP, kalkulator rezerw podatkowych JDG na 2026/2027 (ryczałt, liniowy, skala, ZUS, składka zdrowotna). |
| 🔏 **Otwarty kod** | Licencja AGPL-3.0, brak bibliotek telemetrycznych i reklamowych. Aktualizacje desktopu przez `electron-updater` sprawdzają sumy kontrolne SHA-512. |

---

## 📸 Przegląd aplikacji

<table width="100%">
<tr>
<td width="50%" valign="top">
  <h3>💳 Transakcje</h3>
  <p>Jedna lista wpisów z filtrami (rodzaj, miesiąc, konto, kategoria), wyszukiwaniem i działaniami na wielu wpisach naraz. Wpis można podzielić na kilka kategorii, a przelew między własnymi kontami nie liczy się do przychodów ani wydatków.</p>
  <img src="docs/screenshots/transactions.png" alt="Lista transakcji z filtrami, kategoriami i kontami" width="100%">
</td>
<td width="50%" valign="top">
  <h3>📥 Import wyciągów</h3>
  <p>MT940, CAMT.053 i OFX bez ustawiania kolumn, a także CSV i PDF. Przed zapisem widać podgląd, duplikaty i odrzucone wiersze, a „Dopasuj kategorie” podpowiada kategorie na podstawie historii. Na zrzucie zmyślony plik MT940.</p>
  <img src="docs/screenshots/import.png" alt="Podgląd importu wyciągu MT940 z kategoriami i kontrolą duplikatów" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <h3>🗂️ Plan: budżet</h3>
  <p>Ile zostało w limitach w tym miesiącu i jak wykorzystane są limity poszczególnych kategorii.</p>
  <img src="docs/screenshots/budget.png" alt="Budżet miesięczny z wykorzystaniem limitów kategorii" width="100%">
</td>
<td width="50%" valign="top">
  <h3>📅 Plan: płatności</h3>
  <p>Rachunki, subskrypcje i koszty stałe ułożone według terminu, z przyciskiem „Opłać”, który zapisuje też transakcję. Przypomnienie można zapisać do kalendarza jako plik <code>.ics</code>.</p>
  <img src="docs/screenshots/payments.png" alt="Rachunki i subskrypcje z terminami płatności" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <h3>🎯 Plan: cele</h3>
  <p>Cele z kwotą docelową, terminem i potrzebną miesięczną wpłatą. Pieniądze odłożone na cel zostają w saldzie jako rezerwa, więc nie są liczone podwójnie w majątku ani w kwocie do wydania.</p>
  <img src="docs/screenshots/goals.png" alt="Cele oszczędnościowe z postępem i wymaganą wpłatą" width="100%">
</td>
<td width="50%" valign="top">
  <h3>🏛️ Majątek netto</h3>
  <p>Co masz (konta, cele, inwestycje, nieruchomości) i co masz do spłaty, z historią zapisywaną od bieżącego miesiąca.</p>
  <img src="docs/screenshots/net-worth.png" alt="Majątek netto z wykresem i listą aktywów oraz zobowiązań" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <h3>🏠 Kredyty</h3>
  <p>Wszystkie kredyty i karty z kwotą do spłaty, ratą i oprocentowaniem. Osobne zakładki: plan spłaty (kula śnieżna, lawina, nadpłaty), refinansowanie oraz stopy i wiedza. Dla kredytu hipotecznego jest test wzrostu stóp i monitor LTV.</p>
  <img src="docs/screenshots/debts.png" alt="Lista kredytów z ratami, oprocentowaniem i wykorzystaniem limitu karty" width="100%">
</td>
<td width="50%" valign="top">
  <h3>📈 Analizy</h3>
  <p>Trzy zakładki: ten miesiąc (na co poszły pieniądze w porównaniu z poprzednim), trendy z 12 miesięcy i prognoza. Stąd otworzysz też raport PDF i kalkulator podatków B2B 2026/2027 (ryczałt, liniowy, skala, ZUS).</p>
  <img src="docs/screenshots/analysis.png" alt="Analiza bieżącego miesiąca z podziałem wydatków na kategorie" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <h3>🔮 Prognoza salda</h3>
  <p>Saldo na 30, 60 lub 90 dni: wpływy, rachunki, raty i opłaty cykliczne oraz codzienne wydatki szacowane z limitów budżetu i poprzednich miesięcy.</p>
  <img src="docs/screenshots/analysis-forecast.png" alt="Wykres prognozy salda na 30 dni z listą zaplanowanych operacji" width="100%">
</td>
<td width="50%" valign="top">
  <h3>🔐 Dane i ustawienia</h3>
  <p>Profile, konta z saldem początkowym, automatyzacja, kopie i raporty (JSON, CSV, Excel, PDF), bezpieczeństwo i wygląd. Na zrzucie wersja przeglądarkowa: dane chroni hasło, a w aplikacji na komputer klucz z sejfu systemu.</p>
  <img src="docs/screenshots/settings.png" alt="Ustawienia bezpieczeństwa: szyfrowanie danych, automatyczna blokada i usuwanie danych" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <h3>📱 Telefon</h3>
  <p>Ten sam układ na telefonie, z dolnym menu i przyciskiem „Dodaj”. Zrzut pochodzi z przeglądarki w rozdzielczości telefonu, nie z aplikacji na Androida.</p>
  <img src="docs/screenshots/mobile-start.png" alt="Ekran Start Saldo na telefonie z kwotą do wydania i najbliższymi opłatami" width="70%">
</td>
<td width="50%" valign="top">
  <h3>🧭 Układ aplikacji</h3>
  <p>Pięć działów: <b>Start</b> (ile możesz wydać do wypłaty, najbliższe opłaty, ostatnie wpisy), <b>Transakcje</b>, <b>Plan</b> (budżet, płatności, cele), <b>Majątek</b> (majątek netto, kredyty) i <b>Analizy</b>. Ustawienia i pomoc są w „Dane i ustawienia”. Paleta poleceń otwiera się skrótem <code>Cmd/Ctrl+K</code>.</p>
</td>
</tr>
</table>

---

## 🆕 Co nowego

### Wersja 1.10.0 (styczeń 2027)

Wymiana danych między telefonem z Androidem a komputerem. **Zanim połączysz urządzenia, zainstaluj 1.10.0 na obu.**

- 🔄 **Telefon i komputer:** w telefonie dopisujesz wydatki, wyciągi i opłacone rachunki, a plan prowadzisz na komputerze. Zacznij na komputerze: Ustawienia → Telefon.
- 🔐 **Zaszyfrowane pliki, które przesyłasz samodzielnie.** Pierwszy otwiera jednorazowy kod, a Saldo nie wysyła niczego w tle.
- ✅ **Sprawdzanie przed zapisem:** komputer pokazuje zmiany z telefonu, pyta o duplikaty i pozwala cofnąć pięć ostatnich przyjęć.
- 📱 **Android:** okno odblokowania otwiera się zawsze po powrocie do Saldo.

### Wersja 1.9.2 (grudzień 2026)

Wydanie poprawek na macOS, Windows i Androida. **Zaktualizuj, jeśli profil ma PIN z wcześniejszej wersji:** 1.8.0, 1.9.0 i 1.9.1 mogły zastąpić jego dane pustym profilem.

- 🔑 **Jeden PIN do całego Saldo** na komputerze zamiast osobnych PIN-ów profili.
- 🏦 **Stan konta ma datę**, więc import starszych operacji już go nie zawyża.
- 💱 **Waluty:** wpis i import dostają walutę konta, a rozliczenie z partnerem przelicza kwoty po kursie NBP.
- 🏠 **Kredyty:** hipoteka liczy prawdziwy okres spłaty, a skutek nadpłaty uwzględnia odsetki.
- ↩️ **Wczytanie kopii da się cofnąć**, a „Kopia bazy” w Raportach nie zapisuje już jawnego pliku.
- 📱 **Android:** system rzadziej zamyka Saldo razem z Usługami Google.

### Android 1.9.1, wydanie próbne (grudzień 2026)

Pierwszy APK po 1.6.7: [pobierz i przeczytaj, jak zainstalować](https://github.com/Silvanion/saldo/releases/tag/android-v1.9.1). Sprawdzony na jednym telefonie z Androidem 13.

- 🔐 **Wszystkie dane są zaszyfrowane**, a Saldo otwiera odcisk palca albo blokada ekranu.
- ⏱️ **Blokada** po bezczynności i po zminimalizowaniu.
- 💽 **Zaszyfrowana kopia automatyczna** w wybranym folderze i „Wyślij kopię”.
- 📥 **Wyciąg przez „Udostępnij”**, szybki wydatek ze skrótu i kafelka, przypomnienia o rachunkach.

### Wersja 1.9.0 (grudzień 2026)

Wydanie na macOS i Windows.

- 🎬 **Samouczek** po utworzeniu pierwszego profilu: pięć krótkich scen, do pominięcia i ponownego obejrzenia z Pomocy.
- 🏷️ **Własne kategorie** wydatków i przychodów oraz **zmiana nazwy konta**, która obejmuje też zapisane wpisy, rachunki i reguły.
- 💽 **Druga kopia automatyczna** w wybranym folderze, np. na dysku zewnętrznym (tylko zaszyfrowane kopie).
- 🎨 **Nowe logo**, jedno na Macu, Windowsie, w przeglądarce i w aplikacji.
- 🧮 **Poprawki:** usunięte konto znika z majątku w całości, raporty PDF i eksporty przeliczają waluty, reguły kategorii są jedną listą, a import rozpoznaje wpisy cykliczne i opłacone rachunki.

### Wersja 1.8.0 (grudzień 2026)

Pierwsze wydanie po 1.6.7. Zawiera też zmiany przygotowane jako 1.7.0, która nie została wydana osobno. Wydanie obejmuje macOS i Windows.

- 🧭 **Nowy układ:** Start, Transakcje, Plan (budżet, płatności, cele), Majątek (majątek netto, kredyty) i Analizy. Start zaczyna się od kwoty do wydania liczonej do najbliższej wypłaty.
- 🏦 **Salda kont i przelewy własne:** każde konto ma saldo aktualizowane transakcjami, a przelew między własnymi kontami nie liczy się do przychodów ani wydatków.
- 📥 **Import MT940, CAMT.053 i OFX** bez ustawiania kolumn, z kontrolą salda końcowego z banku. Wpis można podzielić na kilka kategorii.
- 📊 **Analizy w trzech zakładkach** (ten miesiąc, trendy z 12 miesięcy, prognoza na 30/60/90 dni) i Kredyty z planem spłaty i refinansowaniem.
- ⚙️ **Ustawienia w sześciu działach, okna w jednym stylu i nowa pomoc:** okna na telefonie wysuwają się od dołu, animacje nie zacinają się przy liczeniu danych, a Doktor Saldo nie usuwa wpisów bez pytania.
- 🚫 **Bez konta i chmury:** usunięte logowanie Google i e-mail, synchronizacja Firestore i kopia na Dysku Google. Dane są tylko na urządzeniu, a na inne urządzenie przenosi się je eksportem pliku. Przypomnienia o płatnościach zapisują plik `.ics` zamiast Kalendarza Google.
- 🤖 **Bez AI:** usunięte wszystkie moduły AI/LLM (doradca AI, kategoryzacja przez model, skan PDF przez AI, Ollama). Zastępują je reguły: słownik kontrahentów z uczeniem się z historii („Dopasuj kategorie” w imporcie), lokalny parser faktur i rachunków oraz „Doradca Finansowy” z planami opartymi na regułach.
- 🔌 **Tryb w pełni lokalny sprawdzany testami:** zestaw e2e blokuje każde żądanie poza `localhost` i sprawdza onboarding, wszystkie widoki, zapis, szyfrowanie PIN-em i przywracanie kopii.
- 💱 **Kursy NBP tylko wtedy, gdy są potrzebne:** pobierane wyłącznie przy pozycjach w obcej walucie lub walucie bazowej innej niż PLN, cache 24 h, data tabeli widoczna w formularzu, „Kurs przybliżony” offline. Na Androidzie przez natywny HTTP.
- 💾 **Trwały zapis:** zmiana nie ginie przy natychmiastowym zamknięciu karty lub aplikacji (przeglądarka pyta przed zamknięciem w trakcie zapisu, desktop czeka z zamknięciem okna), a błędy zapisu są widoczne.
- 🧮 **Poprawione wyliczenia:** cele oszczędnościowe liczone raz w majątku netto i poduszce płynności, 50/30/20 jako procent dochodu, przeliczanie walut.
- 🔑 **Zaszyfrowany eksport z osobnym hasłem:** „Eksport zaszyfrowanej kopii” szyfruje całą bazę, wszystkie profile, jednym hasłem eksportu (co najmniej 12 znaków, PBKDF2-SHA256 600 000 iteracji, AES-GCM). Wcześniej profile bez PIN-u trafiały do tego pliku jawnie. Plik otworzysz na dowolnym urządzeniu, znając hasło. Starsze kopie nadal da się wczytać.
- 📱 **Android (w APK od 1.9.1):** eksport kopii, CSV, Excela i PDF zapisuje plik w `Documents/Saldo` (w 1.6.7 plik nie powstawał), dane aplikacji są wyłączone z kopii Google, a APK jest podpisany stałym kluczem wydania i budowany w CI.
- 📊 Eksport do Excela, obsługa CHF i przywracanie kopii na ekranie powitalnym.
- 🔢 **Nowe kody PIN mają co najmniej 6 cyfr.** Dawne 4-cyfrowe PIN-y nadal otwierają profil.
- 🔐 **Aplikacja desktopowa szyfruje wszystkie dane** kluczem z sejfu systemu (Keychain na macOS, DPAPI na Windows, libsecret na Linuksie) z obowiązkowym kluczem odzyskiwania; opcjonalny PIN odblokowania ma 6–12 cyfr. Wersja przeglądarkowa i Linux bez keyringa (backend `basic_text`) też szyfrują wszystkie dane, ale kluczem chronionym hasłem (co najmniej 12 znaków), które wpisujesz przy każdym otwarciu. Android: szyfrowane są profile z PIN-em (nowy PIN: 6–8 cyfr); pełne szyfrowanie jest w planie.

Pełna lista: [CHANGELOG.md](CHANGELOG.md).

### Wersja 1.6.7 (listopad 2026)

- 📱 Pierwsze wydanie Androida (Capacitor, APK) z odblokowaniem biometrią.
- 🧩 Wydzielony pakiet `@saldo/core` z logiką finansową i parserami.
- 🛡️ Poprawki po audycie bezpieczeństwa (`audit-2026-11/`): profil z PIN-em nie trafia na dysk jawnym tekstem po zablokowaniu sesji, rotacyjne kopie lokalne na desktopie (jedna dziennie, 7 dni), zaostrzone CSP i bezpieczniki Electrona.
- ♿ Poprawki dostępności (kontrast, nazwy kontrolek, `prefers-reduced-motion`) i automatyczny skan axe-core (reguły WCAG 2.1 AA) w CI. To nie jest pełny audyt zgodności z WCAG.
- 🇵🇱 Parametry ZUS i składki zdrowotnej na 2026.

---

## 📦 Pobierz i zainstaluj

Paczki są w sekcji **[Releases](https://github.com/Silvanion/saldo/releases/latest)**.

| Platforma | Wariant | Plik |
| :--- | :--- | :--- |
| **macOS** | Apple Silicon | `Saldo-1.10.0-arm64.dmg` |
| **macOS** | Intel | `Saldo-1.10.0.dmg` |
| **Windows** | Instalator | `Saldo-Setup-1.10.0.exe` |
| **Windows** | Wersja przenośna (bez instalacji) | `Saldo-1.10.0-portable.exe` |
| **Android** | APK spoza Google Play | `Saldo-1.10.0.apk` |
| **iPhone, iPad, przeglądarka** | PWA (brak natywnej aplikacji iOS) | Publiczny adres w przygotowaniu. Na razie tylko z własnego serwera: otwórz stronę i wybierz „Dodaj do ekranu głównego”; po pierwszym uruchomieniu działa offline |

> [!IMPORTANT]
> **Android:** APK zainstaluje się na wersji 1.9.1 lub 1.9.2 i zachowa jej dane. Telefonu połączonego z komputerem nie cofaj do 1.9.2, bo jego wpisy nie trafią na komputer. Na wersji 1.6.7 się nie zainstaluje, bo ma inny podpis: trzeba ją odinstalować, a to usuwa jej dane. Najpierw je wyeksportuj ([szczegóły](#-android)).
>
> **Aktualizacja z 1.6.7 na komputerze jest ręczna.** Pobierz plik z tabeli powyżej i zainstaluj go na starą wersję; dane zostają. Na Windowsie wersja 1.6.7 przyjmuje tylko aktualizacje podpisane przez SignPath Foundation, a nowe wersje nie mają podpisu kodu, więc przycisk aktualizacji w 1.6.7 skończy się błędem. Od 1.8.0 aktualizacje na Windowsie instalują się same. Na macOS aplikacja bez podpisu Apple otwiera stronę wydania zamiast instalować sama. Wersja przenośna Windows też otwiera stronę wydania.
>
> Przy pierwszym uruchomieniu wersji 1.8.0 lub nowszej aplikacja na komputerze szyfruje wszystkie dane i pokazuje klucz odzyskiwania: zapisz go, bez niego po utracie sejfu systemu danych nie odzyskasz.

> [!NOTE]
> **Winget:** zgłoszenie pakietu `Silvanion.Saldo` do repozytorium winget czeka na akceptację. Do tego czasu instaluj z pliku `.exe`.

> [!TIP]
> **Pierwsze uruchomienie na Windowsie:** instalator nie ma jeszcze komercyjnego podpisu, więc SmartScreen może pokazać ostrzeżenie. Wybierz **Więcej informacji** → **Uruchom mimo to**.

---

## 📱 Android

Aplikacja na Androida to ta sama aplikacja webowa uruchomiona w natywnej powłoce [Capacitor](https://capacitorjs.com/) (WebView). Wszystkie moduły, dane i wyliczenia są identyczne jak na desktopie. Natywne dodatki to odblokowanie biometrią, haptyka, obsługa przycisku wstecz i paska stanu oraz pobieranie kursów NBP przez natywny HTTP.

- **Wymagania:** Android 7.0 (API 24) lub nowszy.
- **Stan:** 1.10.0 przechodzi testy na emulatorach z Androidem 13 i 16, razem z aktualizacją z 1.9.1. Wersję 1.9.1 uruchomiono na jednym telefonie (Redmi Note 8, Android 13). Zacznij od zmyślonych danych i ustaw folder na kopie.
- **Instalacja:** pobierz APK z [najnowszego wydania](https://github.com/Silvanion/saldo/releases/latest), otwórz go i zezwól na instalację z nieznanego źródła. Telefon musi mieć blokadę ekranu. Zapisz klucz odzyskiwania, który Saldo pokaże przy pierwszym uruchomieniu. Aplikacji nie ma w Google Play ani F-Droid.
- **Aktualizacje:** APK nie aktualizuje się sam. Możesz śledzić wydania w [Obtainium](https://github.com/ImranR98/Obtainium), dodając adres `https://github.com/Silvanion/saldo`.
- **Kopia systemu Android:** od wersji 1.8.0 dane Saldo nie trafiają do kopii Google ani do przenoszenia danych na nowy telefon (`allowBackup=false` i reguły `data_extraction_rules`). Przy zmianie telefonu przenieś dane zaszyfrowanym eksportem. Wydanie 1.6.7 jeszcze na tę kopię pozwala.
- **Zmiana klucza podpisu:** APK 1.6.7 był podpisany kluczem deweloperskim (debug). Od 1.9.1 APK podpisuje stały klucz wydania, a buduje CI. Nowego APK **nie da się zainstalować jako aktualizacji 1.6.7**: trzeba odinstalować 1.6.7, co usuwa dane aplikacji. Przed odinstalowaniem wyeksportuj dane i sprawdź, że plik kopii faktycznie powstał. Szczegóły i ograniczenia eksportu w 1.6.7: [docs/ANDROID_RELEASE.md](docs/ANDROID_RELEASE.md#przejście-z-wersji-167-klucz-debug).

---

## 🏦 Import wyciągów bankowych

Wyciągi są przetwarzane lokalnie, w aplikacji. Przed zapisaniem widzisz podgląd operacji, wykryte duplikaty i oznaczone przelewy własne (np. spłata karty, zasilenie konta oszczędnościowego).

| Bank / źródło | Format | Parser | Uwagi |
| :--- | :--- | :---: | :--- |
| **Alior Bank** | CSV, PDF | Dedykowany | Sprawdzony na prawdziwym eksporcie; CSV i PDF dają te same sumy; kodowanie Windows-1250 i UTF-8. |
| **Zen** | CSV, PDF | Dedykowany | Sprawdzony na prawdziwym eksporcie; kontrola ciągłości salda, wykrywanie wymiany walut i przelewów własnych. |
| **mBank** | CSV | Rozpoznawany układ | Sprawdzony na jednym prawdziwym eksporcie (sumy zgodne co do grosza). Przelewy na cele zapisują się jako przelewy własne. |
| **PKO BP, ING, Millennium, Pekao, Revolut, Erste** | CSV | Rozpoznawany układ | Układ odtworzony z publicznych przykładów i sprawdzony na zmyślonych plikach, nie na prawdziwych wyciągach. |
| **Inne banki** | CSV | Uniwersalny | Kreator mapowania kolumn z podglądem. |
| **Formaty bankowe MT940, CAMT.053, OFX** | `.sta`/`.mt940`, XML, `.ofx` | Standardowy | Bez mapowania kolumn; kontrola salda końcowego z pliku. Sprawdzone na plikach testowych, nie na prawdziwych wyciągach. |
| **Inne wyciągi PDF** | PDF z warstwą tekstową | Eksperymentalny | Parsowanie lokalne przez PDF.js. Skany bez tekstu nie są obsługiwane. |

---

## 🔒 Bezpieczeństwo i prywatność

Szczegóły: **[SECURITY_AUTH_PRIVACY.md](SECURITY_AUTH_PRIVACY.md)** · **[SECURITY.md](SECURITY.md)** (zgłaszanie podatności) · **[SIGNPATH_SETUP.md](SIGNPATH_SETUP.md)**

- **Szyfrowanie na urządzeniu:** Saldo szyfruje wszystkie dane (AES-GCM). Na komputerze i na Androidzie klucz leży w sejfie systemu (na telefonie działa po odcisku palca albo blokadzie ekranu), a w przeglądarce i na Linuksie bez keyringa chroni go Twoje hasło. Na Androidzie dotyczy to APK od 1.9.1: **w starszym APK 1.6.7 profile bez PIN-u są zapisywane jawnym tekstem**. Zwykły eksport `.json` jest zawsze jawny.
- **Szyfrowanie eksportu:** zaszyfrowany eksport (od 1.8.0) chroni całą bazę osobnym hasłem eksportu, niezależnie od PIN-ów.
- **Połączenia z internetem:** tylko tabela kursów NBP (tylko przy obcych walutach) i, na desktopie, sprawdzanie aktualizacji na GitHubie. Brak konta, chmury, analityki i skryptów śledzących. Od 1.8.0 logowanie Google, synchronizacja Firestore, kopia na Dysku Google i Kalendarz Google są usunięte.
- **Odporność na awarie:** zapis do IndexedDB czeka na zatwierdzenie transakcji, kopia w localStorage powstaje synchronicznie, a zamknięcie w trakcie zapisu jest wstrzymywane (przeglądarka pyta, desktop czeka do 5 s). Nagłego zabicia procesu przez system nie da się wykluczyć.
- **Kopie zapasowe:** desktop tworzy codziennie kopię bazy w katalogu danych użytkownika i trzyma ostatnie 7. Na każdej platformie możesz wyeksportować pełną bazę do pliku `.json`.

---

## 🛠️ Dla deweloperów

Struktura repozytorium:

```
saldo/
├── src/             # aplikacja: React 19, Vite, Tailwind CSS v4
├── electron/        # proces główny Electrona, tray, autoaktualizacje, sejf systemu
├── android/         # powłoka Capacitor dla Androida
├── e2e*/            # testy Playwright: dev, build produkcyjny, Electron
├── scripts/         # skrypty pomocnicze (manifest Windows, ikony, pomiary)
└── server.ts        # serwer Express 5: dev i okno Electrona; w produkcji pliki statyczne i /api/health
```

**Wymagania:** Node.js 22 (`.nvmrc`), npm 10 lub nowszy (repo deklaruje `npm@11.17.0`; możesz użyć `corepack npm …`).

```bash
git clone https://github.com/Silvanion/saldo.git
cd saldo
npm ci
cp .env.example .env      # opcjonalnie (ALLOWED_ORIGINS dla samodzielnego serwera)

npm run dev               # wersja webowa: http://localhost:3000
npm run dev:desktop       # build + aplikacja Electron
npm run build:android     # APK; JDK 21, Android SDK i klucz wydania (docs/ANDROID_RELEASE.md)
```

**Testy uruchamiane w CI:**

```bash
npm run typecheck                       # TypeScript
npm run lint                            # Biome
npm test                                # Vitest: testy jednostkowe i integracyjne
npm run test:e2e                        # Playwright na serwerze deweloperskim
npm run build && npm run test:e2e:prod  # Playwright na buildzie produkcyjnym (CSP, offline, tryb w pełni lokalny)
npm run test:e2e:electron               # prawdziwa aplikacja Electron (xvfb)
```

---

## 📄 Licencja i autor

- **Autor:** Seweryn Pawłowski ([Silvanion](https://github.com/Silvanion))
- **Licencja:** [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`). Copyright © 2026 Silvanion.
- **Uwagi i błędy:** [GitHub Issues](https://github.com/Silvanion/saldo/issues)

Saldo jest wolnym oprogramowaniem. Możesz go używać, badać, zmieniać i rozpowszechniać, także komercyjnie. Jeśli udostępnisz zmodyfikowaną wersję innym osobom, również jako usługę przez sieć, musisz udostępnić im jej kod źródłowy na tej samej licencji (sekcja 13 AGPLv3). Wiążący jest tekst w pliku [LICENSE](LICENSE).
