<div align="center">

<img src="public/pwa-512x512.png" alt="Saldo Logo" width="100" height="100">

# Saldo

**Prywatne finanse osobiste i domowe. Dane zostają na Twoim urządzeniu, aplikacja działa offline i bez konta, a wszystkie wyliczenia są deterministyczne. Wolne oprogramowanie (AGPL-3.0) na macOS, Windows, Androida i jako PWA.**

[![Wydanie](https://img.shields.io/badge/wydanie-v1.8.0-137566?style=for-the-badge&logo=github)](https://github.com/Silvanion/saldo/releases/latest)
[![Licencja](https://img.shields.io/badge/licencja-GNU%20AGPL%20v3.0-blue?style=for-the-badge)](LICENSE)
[![Platformy](https://img.shields.io/badge/platformy-macOS%20%7C%20Windows%20%7C%20Android%20%7C%20PWA-7c3aed?style=for-the-badge)](https://github.com/Silvanion/saldo/releases/latest)
[![Prywatność](https://img.shields.io/badge/architektura-local--first%20%7C%20bez%20chmury-green?style=for-the-badge)](SECURITY_AUTH_PRIVACY.md)

<br>

[Pobierz](#-pobierz-i-zainstaluj) · [Zrzuty ekranu](#-przegląd-aplikacji) · [Co nowego](#-co-nowego) · [Android](#-android) · [Import z banków](#-import-wyciągów-bankowych) · [Prywatność](#-bezpieczeństwo-i-prywatność) · [Dla deweloperów](#-dla-deweloperów)

<br>

<img src="docs/screenshots/dashboard.png" alt="Pulpit Saldo: przychody, wydatki i bilans miesiąca, kondycja finansowa, portfel kredytów, prognoza i bezpieczna kwota do wydania" width="950">

<sub>Wszystkie zrzuty ekranu pokazują fikcyjne dane przykładowe.</sub>

</div>

---

## 💡 Dlaczego Saldo?

Wiele aplikacji finansowych wymaga konta w chmurze, łączy się z bankiem przez zewnętrznego pośrednika i przetwarza historię transakcji na cudzych serwerach. Saldo działa odwrotnie: wszystko liczy i przechowuje lokalnie, bez konta i bez chmury.

| | |
| :--- | :--- |
| 🛡️ **Lokalnie, bez konta** | Dane są zapisywane na urządzeniu (IndexedDB z kopią w localStorage). Nie ma konta, logowania ani synchronizacji w chmurze; do pełnego działania nie potrzeba internetu. |
| 🧮 **Deterministyczne wyliczenia** | Budżet, prognozy, harmonogramy kredytów, podatki i kategoryzacja działają według jawnych reguł. Ten sam wynik za każdym razem, bez modeli AI i bez wysyłania danych. Moduły AI usunięto w wersji 1.8.0. |
| 🧩 **Wspólny silnik `@saldo/core`** | Logika finansowa (podatki B2B 2026, strategie spłaty długów, 50/30/20, LTV, parsery wyciągów) jest wydzielona do pakietu bez zależności od interfejsu, wspólnego dla desktopu, Androida i PWA. |
| 🇵🇱 **Polskie realia** | Dedykowane parsery wyciągów Alior Bank i Zen, uniwersalny import CSV, kursy walut NBP, kalkulator rezerw podatkowych JDG na 2026 (ryczałt, liniowy, skala, ZUS, składka zdrowotna). |
| 🔏 **Otwarty kod** | Licencja AGPL-3.0, brak bibliotek telemetrycznych i reklamowych. Aktualizacje desktopu przez `electron-updater` sprawdzają sumy kontrolne SHA-512. |

---

## 📸 Przegląd aplikacji

<table width="100%">
<tr>
<td width="50%" valign="top">
  <h3>💳 Historia transakcji</h3>
  <p>Szybkie dodawanie wpisów (także z palety poleceń <code>Cmd/Ctrl+K</code>), wyszukiwanie z normalizacją polskich znaków, automatyczna kategoryzacja według reguł, filtry po dacie i kwocie, tagi i eksport.</p>
  <img src="docs/screenshots/transactions.png" alt="Księga transakcji z kategoriami, kontami i kwotami" width="100%">
</td>
<td width="50%" valign="top">
  <h3>🗂️ Budżet i limity</h3>
  <p>Miesięczne limity dla kategorii z paskiem wykorzystania, ostrzeżeniem przy zbliżaniu się do limitu i listą ostatnich wydatków. Na pulpicie podział wydatków według zasady 50/30/20 jako procent dochodu.</p>
  <img src="docs/screenshots/budget.png" alt="Budżety miesięczne z wykorzystaniem limitów" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <h3>🎯 Cele i oszczędności</h3>
  <p>Cele z datą docelową i wymaganą miesięczną wpłatą. Środki odłożone na cele są rezerwą w saldzie (wpłata nie tworzy wydatku), dlatego nie są liczone podwójnie w majątku netto ani w poduszce płynności.</p>
  <img src="docs/screenshots/goals.png" alt="Cele oszczędnościowe i podsumowanie majątku" width="100%">
</td>
<td width="50%" valign="top">
  <h3>📈 Analiza i kondycja finansowa</h3>
  <p>Wynik kondycji finansowej (0–100) z rozbiciem na budżet, płatności, płynność i koszty stałe, alerty z uzasadnieniem, trendy wydatków, raport PDF i kalkulator B2B zasilany danymi z aplikacji.</p>
  <img src="docs/screenshots/analysis.png" alt="Analiza i prognozy z oceną kondycji finansowej" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <h3>🏠 Kredyty i hipoteka</h3>
  <p>Cały portfel zadłużenia w jednym miejscu: koszt odsetek, średnie oprocentowanie, postęp spłaty, porównanie strategii kuli śnieżnej i lawiny, symulator nadpłat, test wzrostu stóp procentowych i monitor LTV.</p>
  <img src="docs/screenshots/debts.png" alt="Kredyty i hipoteka: podsumowanie portfela zadłużenia" width="100%">
</td>
<td width="50%" valign="top">
  <h3>📅 Rachunki i płatności cykliczne</h3>
  <p>Terminy opłat, subskrypcje i koszty stałe, filtry zaległych i nadchodzących płatności, oznaczanie jako opłacone i powiązanie z historią transakcji.</p>
  <img src="docs/screenshots/payments.png" alt="Rachunki i subskrypcje z terminami płatności" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <h3>🏛️ Majątek netto</h3>
  <p>Aktywa (środki płynne, cele, inwestycje, nieruchomości) minus zobowiązania, wskaźnik zadłużenia do aktywów, poduszka płynności w miesiącach i historia przepływów.</p>
  <img src="docs/screenshots/net-worth.png" alt="Bilans majątku netto z wykresem" width="100%">
</td>
<td width="50%" valign="top">
  <h3>🧾 Podatki B2B / JDG 2026</h3>
  <p>Porównanie ryczałtu, podatku liniowego i skali dla podanego przychodu i kosztów, ze składkami ZUS i zdrowotną, rezerwa podatkowa z transakcji i terminarz JDG. Wszystko liczone lokalnie.</p>
  <img src="docs/screenshots/b2b-tax.png" alt="Kalkulator podatkowy B2B porównujący formy opodatkowania" width="100%">
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <h3>📱 Widok mobilny</h3>
  <p>Ten sam interfejs na telefonie: w aplikacji na Androida i jako PWA. Zrzut pochodzi z przeglądarki w rozdzielczości telefonu.</p>
  <img src="docs/screenshots/mobile-dashboard.png" alt="Pulpit Saldo na ekranie telefonu" width="60%">
</td>
<td width="50%" valign="top">
  <h3>⚙️ Ustawienia, profile i kopie</h3>
  <p>Profile domowe z opcjonalnym PIN-em, konta bankowe, reguły automatyzacji, eksport i import pełnej bazy, automatyczne kopie lokalne na desktopie.</p>
  <img src="docs/screenshots/settings.png" alt="Ustawienia Saldo" width="100%">
</td>
</tr>
</table>

---

## 🆕 Co nowego

### Wersja 1.8.0 (grudzień 2026)

Pierwsze wydanie po 1.6.7. Zawiera też zmiany przygotowane jako 1.7.0, która nie została wydana osobno.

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
- 📱 **Android:** eksport kopii, CSV, Excela i PDF zapisuje plik w `Documents/Saldo` (w 1.6.7 plik nie powstawał), dane aplikacji są wyłączone z kopii Google, a APK jest podpisany stałym kluczem wydania i budowany w CI.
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
| **macOS** | Apple Silicon | `Saldo-1.8.0-arm64.dmg` |
| **macOS** | Intel | `Saldo-1.8.0.dmg` |
| **Windows** | Instalator | `Saldo-Setup-1.8.0.exe` |
| **Windows** | Wersja przenośna (bez instalacji) | `Saldo-1.8.0-portable.exe` |
| **Android** | APK spoza Google Play | [`Saldo-1.8.0.apk`](https://github.com/Silvanion/saldo/releases/download/v1.8.0/Saldo-1.8.0.apk) |
| **iPhone, iPad, przeglądarka** | PWA (brak natywnej aplikacji iOS) | Otwórz wersję webową i wybierz „Dodaj do ekranu głównego”; po pierwszym uruchomieniu działa offline |

> [!IMPORTANT]
> **Android, aktualizacja z 1.6.7:** APK 1.8.0 ma nowy podpis i nie zainstaluje się na wersji 1.6.7. Najpierw wyeksportuj dane w 1.6.7 i sprawdź, że plik powstał, dopiero potem odinstaluj starą wersję ([szczegóły](#-android)).
>
> **Aktualizacja z 1.6.7 na komputerze jest ręczna.** Pobierz plik z tabeli powyżej i zainstaluj go na starą wersję; dane zostają. Na Windowsie wersja 1.6.7 przyjmuje tylko aktualizacje podpisane przez SignPath Foundation, a 1.8.0 nie ma podpisu kodu, więc przycisk aktualizacji w 1.6.7 skończy się błędem. Na macOS aplikacja bez podpisu Apple otwiera stronę wydania zamiast instalować sama. Wersja przenośna Windows też otwiera stronę wydania.
>
> Przy pierwszym uruchomieniu 1.8.0 aplikacja na komputerze szyfruje wszystkie dane i pokazuje klucz odzyskiwania: zapisz go, bez niego po utracie sejfu systemu danych nie odzyskasz.

> [!NOTE]
> **Winget:** zgłoszenie pakietu `Silvanion.Saldo` do repozytorium winget czeka na akceptację. Do tego czasu instaluj z pliku `.exe`.

> [!TIP]
> **Pierwsze uruchomienie na Windowsie:** instalator nie ma jeszcze komercyjnego podpisu, więc SmartScreen może pokazać ostrzeżenie. Wybierz **Więcej informacji** → **Uruchom mimo to**.

---

## 📱 Android

Aplikacja na Androida to ta sama aplikacja webowa uruchomiona w natywnej powłoce [Capacitor](https://capacitorjs.com/) (WebView). Wszystkie moduły, dane i wyliczenia są identyczne jak na desktopie. Natywne dodatki to odblokowanie biometrią, haptyka, obsługa przycisku wstecz i paska stanu oraz pobieranie kursów NBP przez natywny HTTP.

- **Wymagania:** Android 7.0 (API 24) lub nowszy.
- **Instalacja:** pobierz APK z Releases i zezwól na instalację z nieznanego źródła. Aplikacji nie ma w Google Play ani F-Droid.
- **Aktualizacje:** APK nie aktualizuje się sam. Możesz śledzić wydania w [Obtainium](https://github.com/ImranR98/Obtainium), dodając adres `https://github.com/Silvanion/saldo`.
- **Kopia systemu Android:** od wersji 1.8.0 dane Saldo nie trafiają do kopii Google ani do przenoszenia danych na nowy telefon (`allowBackup=false` i reguły `data_extraction_rules`). Przy zmianie telefonu przenieś dane zaszyfrowanym eksportem. Wydanie 1.6.7 jeszcze na tę kopię pozwala.
- **Zmiana klucza podpisu w 1.8.0:** APK 1.6.7 był podpisany kluczem deweloperskim (debug). Od 1.8.0 APK jest podpisywany stałym kluczem wydania i budowany w CI. Tej wersji **nie da się zainstalować jako aktualizacji 1.6.7**: trzeba odinstalować 1.6.7, co usuwa dane aplikacji. Przed odinstalowaniem wyeksportuj dane i sprawdź, że plik kopii faktycznie powstał. Szczegóły i ograniczenia eksportu w 1.6.7: [docs/ANDROID_RELEASE.md](docs/ANDROID_RELEASE.md#przejście-z-wersji-167-klucz-debug).

---

## 🏦 Import wyciągów bankowych

Wyciągi są przetwarzane lokalnie, w aplikacji. Przed zapisaniem widzisz podgląd operacji, wykryte duplikaty i oznaczone przelewy własne (np. spłata karty, zasilenie konta oszczędnościowego).

| Bank / źródło | Format | Parser | Uwagi |
| :--- | :--- | :---: | :--- |
| **Alior Bank** | CSV, PDF | Dedykowany | Sprawdzony na prawdziwym eksporcie; CSV i PDF dają te same sumy; kodowanie Windows-1250 i UTF-8. |
| **Zen** | CSV, PDF | Dedykowany | Sprawdzony na prawdziwym eksporcie; kontrola ciągłości salda, wykrywanie wymiany walut i przelewów własnych. |
| **Pozostałe banki (np. mBank, PKO BP, ING)** | CSV | Uniwersalny | Kreator mapowania kolumn z podglądem. Formaty tych banków nie mają dedykowanych testów. |
| **Formaty bankowe MT940, CAMT.053, OFX** | `.sta`/`.mt940`, XML, `.ofx` | Standardowy | Bez mapowania kolumn; kontrola salda końcowego z pliku. Sprawdzone na plikach testowych, nie na prawdziwych wyciągach. |
| **Inne wyciągi PDF** | PDF z warstwą tekstową | Eksperymentalny | Parsowanie lokalne przez PDF.js. Skany bez tekstu nie są obsługiwane. |

---

## 🔒 Bezpieczeństwo i prywatność

Szczegóły: **[SECURITY_AUTH_PRIVACY.md](SECURITY_AUTH_PRIVACY.md)** · **[SECURITY.md](SECURITY.md)** (zgłaszanie podatności) · **[SIGNPATH_SETUP.md](SIGNPATH_SETUP.md)**

- **Szyfrowanie na urządzeniu:** od 1.8.0 aplikacja desktopowa szyfruje wszystkie dane kluczem z sejfu systemu, a przeglądarka i Linux bez keyringa kluczem chronionym Twoim hasłem. Na Androidzie szyfrowane są tylko profile z PIN-em (AES-GCM, klucz z PIN-u przez PBKDF2); **profile bez PIN-u są tam zapisywane jawnym tekstem**. Zwykły eksport `.json` jest zawsze jawny.
- **Szyfrowanie eksportu:** zaszyfrowany eksport (od 1.8.0) chroni całą bazę osobnym hasłem eksportu, niezależnie od PIN-ów.
- **Połączenia z internetem:** tylko tabela kursów NBP (tylko przy obcych walutach) i, na desktopie, sprawdzanie aktualizacji na GitHubie. Brak konta, chmury, analityki i skryptów śledzących. Od 1.8.0 logowanie Google, synchronizacja Firestore, kopia na Dysku Google i Kalendarz Google są usunięte.
- **Odporność na awarie:** zapis do IndexedDB czeka na zatwierdzenie transakcji, kopia w localStorage powstaje synchronicznie, a zamknięcie w trakcie zapisu jest wstrzymywane (przeglądarka pyta, desktop czeka do 5 s). Nagłego zabicia procesu przez system nie da się wykluczyć.
- **Kopie zapasowe:** desktop tworzy codziennie kopię bazy w katalogu danych użytkownika i trzyma ostatnie 7. Na każdej platformie możesz wyeksportować pełną bazę do pliku `.json`.

---

## 🛠️ Dla deweloperów

Monorepo (`npm workspaces`):

```
saldo/
├── packages/core/   # @saldo/core: logika finansowa, podatki 2026, parsery wyciągów (bez zależności od UI)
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
npm run lint                            # TypeScript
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
