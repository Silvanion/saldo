# TODO Lista Rozwoju Saldo v1.7+

> **Zasada:** Aplikacja jest **local-first i w pełni deterministyczna**. Moduły AI/LLM (Ollama, Gemini, OpenAI, Anthropic, BYOK) zostały usunięte 17.11.2026 (`4c46122`, `5a7206c`). Dane zostają na urządzeniu; jedyne opcjonalne połączenia zewnętrzne to:
> - **Google (Firebase)**: synchronizacja i kalendarz, tylko po świadomym połączeniu konta. Build z `VITE_DISABLE_FIREBASE=true` całkowicie je wyłącza („Wersja w pełni lokalna”, PR #33).
> - **Kursy NBP** (`api.nbp.pl`): pobierane tylko gdy profil ma pozycje w obcej walucie lub walutę bazową inną niż PLN, cache 24 h (PR #32). Na Androidzie przez natywny HTTP Capacitora (bez zależności od CORS).

---

## ✅ ZAKOŃCZONE (v1.6.1)
- [x] Refaktoryzacja typów (usunięcie duplikatów z AppState)
- [x] Centralne generowanie ID (`src/utils/id.ts`)
- [x] Centralna normalizacja tekstu (`src/utils/text.ts`)
- [x] Optymalizacja detekcji duplikatów (O(n²) → O(n))
- [x] Naprawa auto-updatera (duplikowanie, restart, startup check)
- [x] MCP serwery (filesystem + shell)
- [x] Release v1.6.1 z artefaktami macOS

## ✅ ZAKOŃCZONE (11–12.2026)
- [x] Usunięcie modułów AI/LLM, deterministyczne zamienniki (17.11)
- [x] Hook `useExchangeRates` faktycznie podpięty w `AppContent` (wcześniej istniał, ale nie był używany), data tabeli NBP w formularzu transakcji, „Kurs przybliżony” offline (PR #32)
- [x] Testy e2e trybu w pełni lokalnego `e2e-prod/local-only.spec.ts`: zero żądań poza localhost (PR #32)
- [x] Firebase opcjonalny: usunięty `firebase-admin`, martwy token lokalnego API (SEC-11) i middleware (PR #33)
- [x] Audyt dostępności axe-core w e2e (A11Y-04)

---

## 🎯 NOWE ZADANIA (v1.7.0) - Onboarding, Google Sync, UI Polish

### Onboarding Wizard v2.0 (Profesjonalny First-Run Experience)
- [ ] Nowy styl wizualny: gradientowe tło, animowane karty, micro-interactions
- [ ] Krok 1: Welcome z ilustracją Lottie/SVG, tagline, CTA
- [ ] Krok 2: Profil (nazwa, awatar, waluta, typ profilu) - lepszy UX
- [ ] Krok 3: Bezpieczeństwo - PIN (dziś 4 cyfry) LUB hasło główne (SEC-02, `audit-2026-11/DESIGN-HASLO-GLOWNE.md`)
- [ ] Krok 4: Biometria (opcjonalna) - upsell z wyjaśnieniem
- [ ] **Nowość:** Krok 5: Backup lokalny - eksport zaszyfrowany na dysk (AES-GCM, plik .saldo)
- [ ] **Nowość:** Krok 6: Google Sync - opcjonalne łączenie z Google Drive + Calendar (pomijany w buildzie bez Firebase)
- [ ] **Nowość:** Krok 6b: Google Calendar - uprawnienia do wydarzeń/płatności
- [ ] Progress bar / stepper z animacją
- [ ] Dark/Light mode awareness w onboardingu
- [ ] Testy E2E dla nowego flow

### Google Integration v2.0 (Optymalizacja & Naprawa) — opcjonalna
- [ ] **Google Auth:** Lepsze obsługa popup blocking / redirect fallback
- [ ] **Token Management:** Automatyczne odświeżanie tokenów (refresh token rotation)
- [ ] **Google Drive:** Retry logic (exponential backoff), lepsze error handling
- [ ] **Google Calendar:** Pełna integracja - sync płatności jako wydarzeń, remindery
- [ ] **Conflict Resolution:** Lepszy UI konfliktów (diff viewer, merge options)
- [ ] **Offline Queue:** Kolejka operacji do Google Drive/Calendar przy braku sieci
- [ ] **Token Storage:** Bezpieczne przechowywanie refresh tokenów w SecurityVault
- [ ] **Multi-account:** Wsparcie dla wielu kont Google (osobiste/służbowe)

### Tryb lokalny — znane problemy
- [x] Nagłówek pokazywał „Zsynchronizowano”, choć nic nie jest synchronizowane (teraz „Zapisano lokalnie”)
- [x] UI aktualizował się przed zapisem (natychmiastowe przeładowanie gubiło ostatnią zmianę); kopia w localStorage jest teraz zapisywana synchronicznie, IDB czeka na commit, starszy zapis nie nadpisuje nowszego; web pyta przed zamknięciem karty w trakcie zapisu, Electron czeka z zamknięciem okna (≤5 s), błędy zapisu widoczne dla użytkownika. Nie do zagwarantowania: zabicie procesu przez system
- [ ] Build z `VITE_DISABLE_FIREBASE=true` nadal emituje (nieładowane) pliki `vendor-firebase`
- [ ] Ręcznie sprawdzić pobieranie kursów NBP na Androidzie, w webie i w Electronie (CORS `api.nbp.pl` niezweryfikowany poza testami z mockiem)

### UI/UX Polish (Ogólne Poprawki)
- [ ] Design System: spójne spacing, typografia, kolory, cienie
- [ ] Micro-interactions: hover/tap states, loading skeletons, transitions
- [ ] Dark mode: poprawne kontrasty, wsparcie system preferences
- [ ] Accessibility: focus management, keyboard navigation (ARIA i kontrast: A11Y-01..04 zrobione)
- [ ] Mobile-first: touch-friendly targets, swipe gestures, responsive breakpoints
- [ ] Performance: lazy loading, code splitting, memoization
- [ ] Error Boundaries: ładne error UI z retry
- [ ] Loading states: skeleton loaders, progress indicators
- [ ] Toast/Notification system: spójne, animowane, dostępne

### Testy i Jakość
- [ ] E2E Playwright: google sync, conflict resolution
- [ ] Visual regression tests (Chromatic/Percy)
- [ ] Performance budgets (Lighthouse CI)

---

## 📋 BACKLOG PRIORYTETOWY

### P0 — KRYTYCZNE (Fundamenty)

#### 1. Hasło główne / zero-knowledge (SEC-02) 🔐
- [x] Faza 1: moduł kryptograficzny `cryptoV2.ts`
- [x] Faza 2a/2b: rozpoznawanie v2, warstwa danych (niepodpięta)
- [ ] Faza 2c: podpięcie + UI (czeka na decyzje właściciela)
- [ ] Faza 3–5: migracja, szybkie odblokowanie, chmura

#### 2. End-to-End Encryption (E2EE) dla Sync 🔐🔄
- [ ] Klucz szyfrowania z hasła głównego (SEC-02), AES-GCM
- [ ] Szyfrowanie przed wyjściem z urządzenia
- [ ] Migracja istniejących danych przy pierwszej synchronizacji
- [ ] Testy penetracyjne / audyt krypto

#### 3. Passkeys / WebAuthn (FIDO2) 🔐
- [ ] Rejestracja poświadczenia (Touch ID, Windows Hello, Face ID)
- [ ] Logowanie bez PIN-u
- [ ] Fallback na PIN
- [ ] Integracja z `SecurityVault` i `BiometricService`

#### 4. CRDT / Automerge dla Sync (Conflict-Free) 🔄
- [ ] Integracja Yjs lub Automerge
- [ ] Automatyczne scalanie konfliktów
- [ ] Historia zmian + undo/redo
- [ ] Offline queue z retry

---

### P1 — WAŻNE (Wartość Dodana)

#### 5. Budget Insights (deterministyczne, lokalne)
- [ ] Automatyczne kategoryzowanie 50/30/20 (reguły, `autoCategorizer.ts`)
- [ ] Prognoza cashflow 30/60/90 dni (`cashflowForecast.ts` — sprawdzić, co już pokrywa)
- [ ] Alerty: "Za 3 dni kończy się budżet na Transport"

#### 6. Open Banking / PSD2 (Polska) 🏦
- [ ] Integracja KIR / BlueMedia / Enable Banking (wymaga decyzji: to łamie zasadę „dane na urządzeniu”)
- [ ] OAuth2 z PKCE
- [ ] Automatyczny import co 24h / na żądanie
- [ ] Kategoryzacja regułami użytkownika

#### 7. PWA + Background Sync + Push Notifications 🔔
- [x] Service Worker z precache (PERF-03)
- [ ] Background Sync API
- [ ] Web Push (VAPID) + natywne w Electron
- [ ] Powiadomienia: terminy, cele, wydatki partnera

---

### P2 — ROZSZERZENIA

#### 8. Multi-user / Household Sharing 👥
- [ ] Zaproszenia e-mail / link do profilu `kind: "shared"`
- [ ] Role: Owner / Editor / Viewer
- [ ] Podział wydatków: ja / partner / wspólne (%)
- [ ] Rozliczenia + historia spłat

#### 9. Eksport do Excel / PDF z Szablonami 📊
- [ ] Szablony: PIT-36/37, VAT, KPiR, raport miesięczny
- [ ] Własne szablony (Handlebars)
- [ ] Podpis cyfrowy / kod QR

#### 10. E2E Tests + CI/CD Hardening 🧪
- [ ] Playwright scenariusze: onboarding → PIN → biometria → wydatki → sync → import
- [ ] Testy macOS (ARM/Intel) + Windows w GitHub Actions
- [ ] Contract testing (Zod schemas)
- [ ] SBOM dla release'ów

---

## 🏷️ LEGENDA OZNACZEŃ

| Symbol | Znaczenie |
|--------|-----------|
| 🔐 | **SECURITY** — funkcja bezpieczeństwa/kryptografia |
| 🔄 | **SYNC** — dotyczy synchronizacji danych (opcjonalnej, przez Google) |
| 🧪 | **TESTING** — testy / jakość kodu |

---

## 🚀 ROZPOCZĘCIE PRACY

**Następny krok:** SEC-02 faza 2c (po decyzjach właściciela) oraz poprawki z sekcji „Tryb lokalny — znane problemy”. Szczegółowy plan i statusy: `audit-2026-11/HARMONOGRAM.md`.
