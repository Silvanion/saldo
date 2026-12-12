# Harmonogram wdrożenia audytu

Źródło: `RAPORT-AUDYTU.md` §10 i `BACKLOG.csv`. Sprinty dwutygodniowe (założenie: jedna osoba + agent). Status aktualizowany po każdej pozycji; zielone = zacommitowane, z testami.

Legenda: ✅ zrobione · 🟡 w toku / częściowo · ⏳ czeka na decyzję · ⬜ zaplanowane

## Decyzje właściciela (2026-11-12)

| Temat | Decyzja |
|---|---|
| Licencja | AGPL-3.0-only |
| Model kluczy (SEC-02) | ~~hasło główne dla wszystkiego, obowiązkowe~~ → **zmiana 2026-12-12:** losowy DEK w sejfie systemu (safeStorage / Android Keystore) + **obowiązkowy klucz odzyskiwania**; hasło główne opcjonalne (wymagane na web i do synchronizacji). Patrz `DESIGN-HASLO-GLOWNE.md` |
| Wersja web | w pełni wspierana (priorytet bezpieczeństwa i wydajności web) |
| Zgłoszenia (SEC-10) | GitHub Issues |
| Biometria na Windows (SEC-07) | ukryta do czasu prawdziwego Windows Hello |
| Kopia zapasowa (UX-01) | folder aplikacji, 7 dziennych (zaszyfrowane po SEC-02) |
| AI | usunięte: suggest-event, explain; import skanu za zgodą; nazwy Wealthfolio/Claude Skills zmienione |

## Aktualizacja 2026-12-12 (po usunięciu AI)

17.11.2026 (`4c46122`, `5a7206c`) moduły AI/LLM zostały usunięte w całości. Pozycje **AI-01…AI-11** oraz **SEC-06** (klucz BYOK w webowym vaulcie) są przez to **nieaktualne (✖ bezprzedmiotowe)**: kod, którego dotyczyły, już nie istnieje. Statusy w tabelach niżej zostają jako zapis historyczny.

| Zmiana | Status | Uwagi |
|---|---|---|
| PR #32 tryb w pełni lokalny | ✅ | e2e `local-only.spec.ts` (zero żądań poza localhost), 6 poprawek; kursy NBP tylko przy walutach obcych, cache 24 h |
| PR #33 Firebase opcjonalny | ✅ | usunięty `firebase-admin`, SEC-11 (token/middleware); `VITE_DISABLE_FIREBASE=true` = wersja bez Google |
| Kursy NBP na Androidzie | 🟡 | natywny HTTP Capacitora (bez CORS); **nie sprawdzone na urządzeniu**, web/Electron nadal `fetch` z niezweryfikowanym CORS |

## Wdrożone 2026-11-12 (po decyzjach)

| ID | Status | Uwagi |
|---|---|---|
| SEC-18 CSV injection | ✅ | test z parserem, najpierw czerwony |
| AI-11 Gemini | ✅ | modele 1.5 i 2.0 usunięte, zapisane ID zastępowane domyślnym (2.0-flash-lite nie potwierdzone osobno; domyślny `gemini-3.8-flash` NIE zweryfikowany) |
| AI-02/03/04 | ✅ | klient i serwer; skan PDF przez AI tylko po zgodzie |
| Nazwy cudzych produktów | ✅ | UI, pomoc, changelog, tytuły e2e |
| SEC-07 Windows | ✅ | `biometricsPolicy.cjs` + testy; **nie uruchomione w Electronie** |
| SEC-10 GitHub Issues | ✅ | szablony, formularz; **wymaga wdrożenia reguł Firestore** (`bug_reports` zamknięte) |
| SEC-12 fuses | 🟡 | `runAsNode`, `NODE_OPTIONS`, `--inspect` wyłączone; config zwalidowany, instalator niebudowany; asar-integrity/cookie-encryption świadomie pominięte |
| SEC-14 SECURITY.md | ✅ | wymaga włączenia „private vulnerability reporting” w ustawieniach repo |
| A11Y-03 reduced motion | ✅ | |
| ARCH-01 port | 🟡 | komunikat zamiast cichej zmiany originu; **nie uruchomione w Electronie** |
| SEC-02 faza 1 | ✅ | `cryptoV2.ts`, 18 testów, mutacje wykrywane; **niepodpięte do aplikacji** |

## Wdrożone w kolejnej turze (2026-11-12)

| ID | Status | Uwagi |
|---|---|---|
| PRIV-03 fonty lokalnie | ✅ | IBM Plex Sans + JetBrains Mono (OFL), zero żądań do Google Fonts; test e2e na buildzie produkcyjnym wykrył ukryte drugie ładowanie (nieużywane Plus Jakarta Sans/Inter) |
| PERF-03 precache | ✅ | 4,6 → 3,5 MB; PDF/canvas/zrzuty pomocy z cache przy użyciu |
| A11Y-04 axe w e2e | ✅ | 18 skanów (9 widoków × 2 motywy) w CI; naprawione: kontrast (menu, ciemny akcent), 7 etykiet `aria-label`, 15 pasków postępu. Sprawdzane tylko `serious`/`critical` |
| SEC-06 web | ✅ | klucz BYOK tylko w `sessionStorage`; stare wpisy z `localStorage` usuwane; użytkownicy web wpiszą klucz ponownie |
| SEC-11 token lokalnego API | ✅ → usunięte | 12.12.2026: middleware nigdy nie był podpięty, a po usunięciu AI lokalne API ma tylko /api/health; token, IPC i middleware usunięte |
| SEC-13 CSP bez `unsafe-inline` | ✅ | 52 testy e2e na serwerze produkcyjnym bez naruszeń CSP; **nie sprawdzono logowania Google** |
| PERF-02 | 🟡 | 243 → 241 kB gzip; dalej wymaga decyzji o `LazyMotion` (patrz niżej) |
| ARCH-07 | ✖ | dwa pliki `useAppActions.payment.test.ts` są **różne** (nie duplikat) — bez zmian |

## SEC-02 — postęp
| Faza | Status |
|---|---|
| 1 moduł kryptograficzny | ✅ |
| 2a wersja rozpoznająca v2 (1.6.7) | ✅ gotowe do wydania |
| 2b warstwa danych (keyring, sesja, szyfrowanie profili) | ✅ niepodpięta |
| 2-dev slot urządzenia (sejf systemu) | ✅ PR A: `cryptoV2` (wrapDev, hasło opcjonalne), `electron/deviceKeyStore.cjs` (safeStorage, odrzuca `basic_text`, licznik prób PIN w procesie głównym), `deviceKey.ts` (Electron/Android), `vaultV2` — za flagą `VITE_DEVICE_VAULT`, **niepodpięte**; DPAPI/Keychain/Keystore nie sprawdzone na prawdziwym sprzęcie |
| 2c podpięcie + UI (desktop) | ✅ PR B: `DeviceVaultGate` (konfiguracja, klucz odzyskiwania z potwierdzeniem, PIN, odzyskiwanie), zapis profili bez PIN-u DEK-iem z odczytem zwrotnym (IndexedDB, localStorage, auto-kopie, eksport „zaszyfrowany”), migracja z kopią `saldo-przed-szyfrowaniem-*.json`, profile z PIN-em przechodzą na v2 przy odblokowaniu; chmura i Dysk wyłączone w trybie skarbca. Za flagą, **nie uruchomione w prawdziwym Electronie z sejfem** |
| Android | ⬜ po sprawdzeniu `getCredentials` bez monitu na urządzeniu |
| 3 migracja / 4 szybkie odblokowanie / 5 chmura | ⬜ |

## Następne (kolejność)
1. SEC-02 faza 2c — po decyzjach.
2. ~~UX-01 auto-kopia~~ ✅ (wariant tymczasowy: forma jak w bazie; po haśle głównym kopie będą szyfrowane DEK-iem).
3. **Decyzja:** PERF-02 przez `LazyMotion` (41 plików) — pozwoliłoby zejść ok. 20–30 kB gzip; ryzyko wizualnych regresji.
4. THIRD_PARTY_NOTICES, DEVOPS-01/02, TEST-03 (coverage), PERF-05 (test obciążeniowy). ~~AI-05/06/07~~ (AI usunięte).

## S0 — hotfix (wydanie 1.6.7) · 2026-11-12

| ID | Status | Commit / uwagi |
|---|---|---|
| SEC-01 + TEST-04 | ✅ | `3104027` — czerwony test → poprawka; zmieniony kontrakt starego testu |
| SEC-03 + TEST-01 | ✅ | `c81f006` — wspólny moduł CSP, test parytetu z `firebase.json`, e2e na buildzie produkcyjnym w CI (mutacja potwierdza, że test wykrywa błąd) |
| SEC-04 | ✅ | `fccc459` — usunięty nieistniejący `server-shell`, przypięty `filesystem@2.3.0` |
| SEC-08 | ✅ | `0e76e0c` — audit 44 → 19 (critical 4 → 0; prod: 0 high/critical). Zostaje łańcuch `firebase` (jedyna „poprawka” to downgrade do v9 — odrzucona) oraz moderate w `electron-builder`/`vite-plugin-pwa` (zmiana major) |
| LEGAL-01 | ✅ | AGPL-3.0-only: plik `LICENSE` (tekst SPDX), pole `license` w `package.json`, sekcja w README. Zależności sprawdzone pod kątem zgodności (brak niezgodnych) |

Uwaga operacyjna: lokalny npm 10.9.9 wywraca się na `npm update` (arborist); repo deklaruje npm 11.17.0 → używać `corepack npm …`.

## S1 — 2026-11-16 → 11-27 (wydanie 1.7.0-beta) — rozpoczęte 2026-11-12

| ID | Zadanie | Nakład | Status |
|---|---|---|---|
| PERF-01 | Dynamiczny import Firestore | S | ✅ `dynamic import` — start 424 → **243 kB gzip** (zmierzone) |
| A11Y-01 (+A11Y-02) | Kontrast tokenów | S | ✅ success/warning/faint ≥ 4,5:1 w obu motywach (policzone) |
| SEC-09 | Bramki w CI | S | ✅ `npm audit --omit=dev --audit-level=high`, Dependabot, CodeQL (tagi akcji, nie SHA) |
| SEC-05 | `lockSession()` | M | ✅ blokada szyfruje profil, kasuje klucz, podmienia stan; reset danych nietknięty |
| DOC-01 | Dokumentacja zgodna z kodem | S | ✅ usunięty martwy `secureStorageStrategy.ts`, sekcja „Znane ograniczenia” |
| AI-08 | Modele Anthropic | S | ✅ `18f64b2` — **potwierdzony błąd**: domyślny model był wycofany; testy z mockiem, brak żywego wywołania API |
| SEC-06 | Webowy vault | M | 🟡 uczciwy opis w UI i komentarzach. **Decyzja:** czy na web trzymać klucz tylko w sessionStorage (bezpieczniej, ale użytkownicy web tracą zapisane klucze)? |
| SEC-10 / PRIV-02 | Zgłoszenia i prywatność | M/S | 🟡 nota o danych w formularzu. **Decyzja:** zastąpić Firestore linkiem do GitHub Issues (zero infrastruktury i PII, ale bez zrzutów ekranu i zgłoszeń bez konta GitHub)? Pełny ekran „Dane i prywatność” czeka na tę decyzję |
| UX-01 | Automatyczna kopia lokalna | M | ⬜ wymaga IPC w `electron/main.cjs` — do zrobienia z testem w prawdziwym Electronie |
| SEC-02 | Projekt + spike KDF v2 | — | ⬜ wymaga decyzji projektowej (passphrase vs PIN; klucz odzyskiwania) |
| AI-11 | Lista modeli Gemini (nowe) | S | ⬜ |

## S2 — 2026-11-30 → 12-11
SEC-02 faza 1 (KDF v2 + DEK) · SEC-07 · ARCH-01 spike · AI-02/03/04 · SEC-12/13/14/15/18 · A11Y-02/03/04 · PERF-02/03 · TEST-02 · DATA-01 · UX-02/03 · PRIV-03

## S3–S5 — 12-14 → 2027-01-22 (przerwa świąteczna)
SEC-02 faza 2 · PRIV-01 · ~~AI-01 · AI-05/06/07~~ (AI usunięte) · ARCH-01 (protocol handler) · DEVOPS-01/02 · ~~SEC-11~~ (usunięte)/SEC-16 · PERF-05 · PRIV-04

## S4+ / backlog
ARCH-02 · ARCH-03 · pozostałe P3

**Kamienie milowe:** M0 koniec S0 · M1 „uczciwe bezpieczeństwo” koniec S2 · M2 „realne zero-knowledge” koniec S5 · M3 „zrównoważona architektura”.
