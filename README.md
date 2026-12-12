<div align="center">

<img src="public/pwa-512x512.png" alt="Saldo Logo" width="100" height="100">

# Saldo

**Prywatne finanse osobiste i domowe — local-first, działa w pełni offline i bez konta, deterministyczne (FOSS, bez AI/LLM). Desktop (macOS, Windows), Android i PWA, wspólny silnik domenowy `@saldo/core`.**

[![Wydanie](https://img.shields.io/badge/wersja-v1.6.7-137566?style=for-the-badge&logo=github)](https://github.com/Silvanion/saldo/releases/latest)
[![Licencja](https://img.shields.io/badge/licencja-GNU%20AGPL%20v3.0-blue?style=for-the-badge)](LICENSE)
[![Platformy](https://img.shields.io/badge/platformy-macOS%20%7C%20Windows%20%7C%20Android%20%7C%20PWA-7c3aed?style=for-the-badge)](https://github.com/Silvanion/saldo/releases/latest)
[![Prywatność](https://img.shields.io/badge/architektura-local--first%20%7C%20chmura%20opcjonalna-green?style=for-the-badge)](SECURITY_AUTH_PRIVACY.md)
[![Dostępność](https://img.shields.io/badge/dostępność-WCAG%202.1%20AA-059669?style=for-the-badge)](e2e/axe.spec.ts)

<br>

[Pobierz aplikację](#-pobierz-i-zainstaluj) · [Nowości](#-nowości-od-wersji-167-niewydane) · [v1.6.7](#-nowości-w-wersji-167) · [Kluczowe moduły](#-przegląd-modułów-aplikacji) · [Import z banków](#-import-wyciągów-bankowych) · [Architektura](#-architektura-i-deweloperzy) · [Bezpieczeństwo](#-bezpieczeństwo-i-prywatność)

<br>

<img src="public/assets/help/02-dashboard.png" alt="Pulpit Saldo — bilans miesiąca, kondycja finansowa i prognoza" width="950" style="border-radius: 12px; box-shadow: 0 10px 30px rgba(0,0,0,0.3);">

</div>

---

## 💡 Dlaczego Saldo?

Większość aplikacji finansowych wymaga połączenia z bankiem przez zewnętrznych agregatorów, zakłada obowiązkowe konta w chmurze i przetwarza poufne dane transakcyjne na obcych serwerach. **Saldo powstało w opozycji do tego modelu.**

| Filar | Jak to działa w Saldo? |
| :--- | :--- |
| 🛡️ **Local-First, chmura tylko na życzenie** | Twoje finanse należą wyłącznie do Ciebie. Dane są zapisywane na urządzeniu (IndexedDB + kopia w localStorage; profile z PIN-em szyfrowane AES-GCM). Aplikacja nie wymaga konta ani internetu do pełnego działania. Synchronizacja z Google (Firebase) jest opcjonalna, a build z `VITE_DISABLE_FIREBASE=true` usuwa ją całkowicie. |
| 📱 **Desktop, Android i PWA** | Ta sama pełna aplikacja: desktop (Electron, macOS i Windows), Android (Capacitor, APK) z biometrią oraz PWA w przeglądarce (także na iPhonie/iPadzie, bez natywnej aplikacji iOS). |
| 🧠 **Współdzielony silnik domenowy** | Pakiet `@saldo/core` gwarantuje identyczne, deterministyczne wyliczenia hipoteki, podatków B2B 2026 i budżetu 50/30/20 na każdej platformie, bez zależności od środowiska wykonawczego. |
| ⚡ **100% Deterministyczna matematyka** | Zero czarnych skrzynek i modeli LLM (moduły AI usunięte w listopadzie 2026). Wszystkie wyliczenia budżetowe, harmonogramy kredytowe i reguły kategoryzacji są w 100% przejrzyste, powtarzalne i działają natychmiast offline. |
| 🔏 **Bezpieczeństwo i Przejrzystość** | Kod w 100% otwarty (AGPL-3.0), automatyczna weryfikacja sum kontrolnych SHA-512 przy aktualizacji przez `electron-updater` i zero telemetrycznych bibliotek śledzących. |
| 🇵🇱 **Polskie banki i Podatki B2B 2026** | Dedykowane parsery Alior Bank, Zen oraz uniwersalny parser CSV z autodetekcją przelewów wewnętrznych. Aktualny kalkulator rezerw podatkowych 2026 (ZUS, składka zdrowotna, ryczałt, liniowy, skala). |

---

## 🆕 Nowości od wersji 1.6.7 (niewydane)

- 🔌 **Tryb w pełni lokalny, sprawdzany testami:** zestaw e2e blokuje każde żądanie poza `localhost` i sprawdza onboarding, wszystkie widoki, zapis, szyfrowanie PIN-em i przywracanie kopii.
- ☁️ **Firebase opcjonalny:** `VITE_DISABLE_FIREBASE=true` buduje wersję bez logowania Google („Wersja w pełni lokalna”). Usunięty `firebase-admin` i nieużywany token lokalnego API.
- 💱 **Kursy NBP tylko wtedy, gdy są potrzebne:** pobierane wyłącznie przy pozycjach w obcej walucie lub walucie bazowej innej niż PLN, cache 24 h, data tabeli widoczna w formularzu, „Kurs przybliżony” offline. Na Androidzie przez natywny HTTP.
- 💾 **Trwały zapis:** zmiana nie ginie przy natychmiastowym zamknięciu karty lub aplikacji (web pyta przed zamknięciem w trakcie zapisu, desktop czeka z zamknięciem okna); błędy zapisu są widoczne.
- 🧮 **Poprawione wyliczenia:** cele oszczędnościowe liczone raz w majątku netto i runway, 50/30/20 jako % dochodu, przeliczanie walut.

Pełna lista: [CHANGELOG.md](CHANGELOG.md).

## 🚀 Nowości w wersji 1.6.7

- 🛡️ **Kompleksowy Audyt Bezpieczeństwa & Architektury 2026-11:**
  - **SEC-01 / SEC-05:** Blokada sesji PIN chroni przed wyciekiem jawnym tekstem do pamięci i na dysk; natychmiastowe szyfrowanie po wygaśnięciu sesji.
  - **UX-01:** Automatyczne, rotacyjne lokalne kopie zapasowe na komputerze (jedna dziennie, ostatnie 7 dni).
  - **A11Y-01..04:** Pełna zgodność z normą **WCAG 2.1 AA** (kontrast, nawigacja klawiaturą, skany axe-core dla 9 widoków w obu motywach).
  - **LEGAL-01:** Kanoniczna licencja **GNU Affero General Public License v3.0** (`AGPL-3.0-only`).
- 📱 **Android (Capacitor):** pełna aplikacja Saldo jako instalator APK, z biometrią.
- 🧩 **Czysty pakiet domenowy (`@saldo/core`):**
  - Wyodrębnienie czystej logiki finansowej do `packages/core` — podatki 2026, algorytmy spłaty zadłużenia (Kula śnieżna, Lawina), MortgagePro LTV oraz parsery bankowe.
- 🇵🇱 **Aktualizacja stawek podatkowych 2026:**
  - Nowe oficjalne parametry ZUS i składki zdrowotnej dla jednoosobowych działalności gospodarczych (JDG).
- ⚡ **Niezrównany rygor testowy:**
  - Testy jednostkowe i integracyjne (Vitest) oraz e2e (Playwright: dev, build produkcyjny z CSP, prawdziwy Electron) w CI.

---

## 📸 Przegląd modułów aplikacji

<table width="100%">
<tr>
<td width="50%" valign="top">
  <h3>📊 Pulpit i Budżet 50/30/20</h3>
  <p>Kompleksowy przegląd kondycji finansowej, prognoza do końca miesiąca, bezpieczna kwota do wydania (Safe-to-Spend) oraz dynamiczny podział budżetu wg zasady 50/30/20 (Potrzeby / Zachcianki / Oszczędności).</p>
  <img src="public/assets/help/08-budget.png" alt="Budżet i limity" width="100%" style="border-radius: 8px;">
</td>
<td width="50%" valign="top">
  <h3>💳 Historia Transakcji & Szybkie Dodawanie</h3>
  <p>Błyskawiczne dodawanie wydatków za pomocą skrótów klawiszowych lub palety poleceń (<code>Cmd+K</code>). Normalizacja polskich znaków diakrytycznych, autokategoryzacja oraz filtry zaawansowane.</p>
  <img src="public/assets/help/06-transactions.png" alt="Transakcje" width="100%" style="border-radius: 8px;">
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <h3>🏠 Kredyty i Hipoteka Pro</h3>
  <p>Symulator nadpłat, test warunków skrajnych KNF (+100 do +400 pb.), harmonogramy rat malejących i równych, symulacje wakacji kredytowych oraz bieżący monitoring wskaźnika LTV.</p>
  <img src="public/assets/help/10-debts.png" alt="Moduł Hipoteka Pro" width="100%" style="border-radius: 8px;">
</td>
<td width="50%" valign="top">
  <h3>⚡ Strategie Spłaty Zobowiązań</h3>
  <p>Wizualne porównanie strategii Kuli Śnieżnej (najmniejszy dług najpierw) oraz Lawiny (najwyższy procent najpierw). Oszczędność na odsetkach i symulacja przyspieszenia wolności finansowej.</p>
  <img src="public/assets/help/14-debts-strategies.png" alt="Strategie spłaty" width="100%" style="border-radius: 8px;">
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <h3>📅 Rachunki i Płatności Cykliczne</h3>
  <p>Pełna kontrola nad stałymi opłatami, subskrypcjami i terminami płatności. Automatyczne oznaczanie zapłaconych rachunków, powiązania z transakcjami oraz integracja z Kalendarzem.</p>
  <img src="public/assets/help/07-payments.png" alt="Rachunki i płatności cykliczne" width="100%" style="border-radius: 8px;">
</td>
<td width="50%" valign="top">
  <h3>📈 Analizy, Trendy i Majątek Netto</h3>
  <p>Struktura wydatków, trendy miesięczne i roczne, weryfikator płynności oraz monitorowanie majątku netto (aktywa płynne, nieruchomości, inwestycje vs. zobowiązania).</p>
  <img src="public/assets/help/11-analysis.png" alt="Analiza finansowa" width="100%" style="border-radius: 8px;">
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <h3>📱 Saldo na Androidzie</h3>
  <p>Ta sama pełna aplikacja w telefonie: szybkie dodawanie wydatków z haptyką, limity 50/30/20, rezerwa podatkowa B2B i odblokowanie biometrią.</p>
  <img src="public/assets/help/mobile-dashboard.png" alt="Saldo Mobile" width="100%" style="border-radius: 8px;">
</td>
<td width="50%" valign="top">
  <h3>🔒 Centrum Bezpieczeństwa & Kopie Zapasowe</h3>
  <p>Wygodne zarządzanie profilami, ochrona kodem PIN, blokada sesji bezczynności, automatyczne lokalne kopie zapasowe na dysku oraz pełny eksport/import bazy danych.</p>
  <img src="public/assets/help/12-settings.png" alt="Ustawienia i kopie zapasowe" width="100%" style="border-radius: 8px;">
</td>
</tr>
</table>

---

## 🏦 Import wyciągów bankowych

Saldo posiada wbudowany silnik inteligentnego przetwarzania wyciągów bankowych z automatyczną deduplikacją w czasie $O(n)$:

| Bank / Źródło | Obsługiwany format | Status parsera | Cechy specjalne |
| :--- | :--- | :---: | :--- |
| **Alior Bank** | CSV, PDF | Dedykowany | Identyczne sumy kontrolne dla CSV i PDF, obsługa kodowania Windows-1250 i UTF-8. |
| **Zen.com** | CSV, PDF | Dedykowany | Weryfikacja salda początkowego i końcowego, automatyczna detekcja walut. |
| **mBank / PKO / ING** | CSV | Uniwersalny | Interaktywny kreator mapowania kolumn z natychmiastowym podglądem. |
| **Inne banki** | PDF (tekstowy) | Eksperymentalny | Parsowanie lokalne przez bibliotekę PDF.js bez wysyłania plików na obcy serwer. |

> [!NOTE]
> **Bezpieczeństwo importu:** Wyciągi bankowe są parsowane **wyłącznie w przeglądarce / procesie lokalnym**. Przed zatwierdzeniem transakcji użytkownik ma pełny wgląd w podgląd operacji oraz oznaczenia transferów wewnętrznych (np. spłata karty, zasilenie konta oszczędnościowego).

---

## 📦 Pobierz i zainstaluj

Wszystkie oficjalne paczki instalacyjne są dostępne w sekcji **[Releases](https://github.com/Silvanion/saldo/releases/latest)**:

| Platforma | Wariant | Plik instalacyjny |
| :--- | :--- | :--- |
| **macOS** | Apple Silicon (M1/M2/M3/M4/M5) | `Saldo-1.6.7-arm64.dmg` |
| **macOS** | Procesory Intel (x64) | `Saldo-1.6.7.dmg` |
| **Windows** | Instalator klasyczny (.exe) | `Saldo-Setup-1.6.7.exe` |
| **Windows** | Wersja Portable (bez instalacji) | `Saldo-1.6.7-portable.exe` |
| **Windows (Winget)** | Menedżer pakietów systemu Windows | `winget install Silvanion.Saldo` |
| **Android** | Samodzielny instalator APK (pełna wersja Saldo) | **[Saldo-1.6.7.apk](https://github.com/Silvanion/saldo/releases/download/v1.6.7/Saldo-1.6.7.apk)** |
| **Android (Obtainium)** | Automatyczne aktualizacje wydań GitHub | [![Obtainium](https://img.shields.io/badge/Obtainium-Auto--Update-2563eb?style=flat-square&logo=android)](obtainium://add/https://github.com/Silvanion/saldo) |
| **iOS / Web** | iPhone, iPad & Przeglądarka internetowa | PWA (brak natywnej aplikacji iOS); po pierwszym uruchomieniu działa offline (Zainstaluj na ekranie głównym) |

> [!TIP]
> **Automatyczne aktualizacje na Androidzie (Obtainium):** Jeśli preferujesz instalowanie aplikacji Open Source z automatycznymi aktualizacjami w tle (jak w F-Droid), zalecamy darmową aplikację [Obtainium](https://github.com/ImranR98/Obtainium). Możesz dodać Saldo bezpośrednio linkiem: [Dodaj Saldo do Obtainium](obtainium://add/https://github.com/Silvanion/saldo) (adres repozytorium: `https://github.com/Silvanion/saldo`).

> [!TIP]
> **Pierwsze uruchomienie na Windowsie:** Ponieważ Saldo jest nowym, w 100% niezależnym projektem Open Source bez wykupionego certyfikatu komercyjnego, filtr Windows Defender SmartScreen może przy pierwszym uruchomieniu wyświetlić informacyjny komunikat. Aby uruchomić aplikację, kliknij: **Więcej informacji** (*More info*) → **Uruchom mimo to** (*Run anyway*). Wraz ze wzrostem liczby pobrań na świecie SmartScreen automatycznie buduje reputację pliku. Alternatywnie możesz użyć wersji Portable lub zainstalować przez `winget install Silvanion.Saldo`.

---

## 🛠️ Architektura i deweloperzy

Projekt jest zorganizowany jako nowoczesne monorepo (`npm workspaces`):

```
saldo/
├── android/             # Natywna powłoka Android (Capacitor) dla pełnej aplikacji Saldo
├── packages/
│   └── core/            # @saldo/core: Czysta logika biznesowa, finanse, podatki 2026, parsery (0 zależności UI)
├── src/                 # Aplikacja Desktop / Web / Mobile: React 19, Vite, Tailwind CSS v4, Lucide
├── electron/            # Główny proces Electrona, tray, auto-updater, integracja z OS
├── scripts/             # Narzędzia pomocnicze (aktualizacja manifestu SignPath, zrzuty ekranu)
└── server.ts            # Lokalny serwer Express 5 (dev i okno Electrona; w produkcji tylko statyczne pliki i /api/health)
```

### ⚡ Wymagania środowiskowe
- **Node.js:** `^22.0.0` (zalecany Node 22 LTS)
- **npm:** `>=10` (repo deklaruje `npm@11.17.0` w `packageManager`; użyj `corepack npm …`)

### 💻 Szybki start deweloperski

1. **Sklonuj repozytorium i zainstaluj zależności:**
   ```bash
   git clone https://github.com/Silvanion/saldo.git
   cd saldo
   npm ci
   cp .env.example .env   # opcjonalnie: VITE_DISABLE_FIREBASE=true = wersja bez Google
   ```

2. **Uruchom wersję webową (Vite + Express):**
   ```bash
   npm run dev
   # Aplikacja dostępna pod adresem: http://localhost:3000
   ```

3. **Zbuduj instalator Android APK:**
   ```bash
   npm run build:android # Kompiluje dist i buduje instalator Saldo-1.6.7.apk
   ```

4. **Uruchom aplikację desktopową (Electron):**
   ```bash
   npm run dev:desktop
   ```

### 🧪 Testy i jakość kodu

Testy uruchamiane w CI przy każdym PR:
```bash
npm run lint         # Sprawdzenie typów TypeScript we wszystkich modułach (0 błędów)
npm test -- --run    # Vitest: testy jednostkowe i integracyjne
npm run test:e2e     # Playwright na serwerze deweloperskim
npm run build && npm run test:e2e:prod  # Playwright na buildzie produkcyjnym (CSP, offline, tryb w pełni lokalny)
npm run test:e2e:electron               # prawdziwa aplikacja Electron (xvfb)
npm run build        # Produkcyjny build aplikacji web i serwera
```

---

## 🔒 Bezpieczeństwo i prywatność

Szczegółowy opis polityki przetwarzania danych i architektury kryptograficznej znajdziesz w dokumentach:
- 📄 **[SECURITY_AUTH_PRIVACY.md](SECURITY_AUTH_PRIVACY.md)**
- 📄 **[SECURITY.md](SECURITY.md)**
- 📄 **[SIGNPATH_SETUP.md](SIGNPATH_SETUP.md)**

* **Brak telemetrii komercyjnej:** Zero trackerów Google Analytics, Meta Pixel czy zewnętrznych skryptów śledzących.
* **Kryptografia profilu:** Profile chronione PIN-em są szyfrowane AES-GCM kluczem wyprowadzonym z PIN-u (PBKDF2). Profile bez PIN-u są zapisywane jawnym tekstem na urządzeniu.
* **Połączenia zewnętrzne:** tylko opcjonalna synchronizacja z Google (po zalogowaniu) i tabela kursów NBP (tylko przy obcych walutach).
* **Odporność na awarie:** Zapis do IndexedDB czeka na zatwierdzenie transakcji, kopia w localStorage powstaje synchronicznie, a zamknięcie w trakcie zapisu jest wstrzymywane (web pyta, desktop czeka do 5 s). Zabicia procesu przez system nie da się wykluczyć.
* **Automatyczne kopie:** Wersja desktopowa tworzy rotacyjne, lokalne backupy bazy w katalogu danych użytkownika.

---

## 📄 Licencja & Autor

* **Autor:** Seweryn Pawłowski ([Silvanion](https://github.com/Silvanion))
* **Licencja:** [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`). Copyright © 2026 Silvanion.
* **Zgłaszanie uwag:** [GitHub Issues](https://github.com/Silvanion/saldo/issues).

Saldo jest wolnym oprogramowaniem. Możesz używać, studiować, zmieniać i rozpowszechniać program, także komercyjnie. Jeśli udostępnisz zmodyfikowaną wersję innym osobom — również jako usługę przez sieć — musisz udostępnić im kod źródłowy tej wersji na tej samej licencji (sekcja 13 AGPLv3). Wiążący jest tekst w pliku [LICENSE](LICENSE).
