# TODO i Backlog Saldo (stan po v1.9.1)

> **Zasada:** Aplikacja jest **local-first, bez konta, bez chmury i w pełni deterministyczna**. Moduły AI/LLM (Ollama, Gemini, OpenAI, Anthropic, BYOK) oraz integracje Google (Auth, Firestore, Drive, Calendar) zostały usunięte. Jedyne połączenia zewnętrzne to:
> - **Kursy NBP** (`api.nbp.pl`): pobierane tylko gdy profil ma pozycje w obcej walucie lub walutę bazową inną niż PLN, cache 24 h. Na Androidzie przez natywny HTTP Capacitora.
> - **Sprawdzanie aktualizacji na GitHubie** (tylko desktop, wyłącznik w Ustawieniach → Wygląd).

---

## Zrobione (v1.8.0 – v1.9.1 + audyt Faza 1/2)

- [x] Nowy układ aplikacji: Start, Transakcje, Plan, Majątek, Analizy, Ustawienia w 6 działach, nowa pomoc i samouczek
- [x] Salda kont, przelewy własne, własne kategorie, zmiana nazwy konta, podział wpisu na kategorie
- [x] Import MT940, CAMT.053, OFX oraz ulepszony odczyt CSV/PDF polskich banków z kontrolą salda
- [x] Kryptografia v2 (SEC-02): losowy DEK, klucz odzyskiwania, sejf systemu (Keychain / DPAPI / Android Keystore) oraz hasło główne w przeglądarce i na Linuksie bez keyringa
- [x] Czyszczenie jawnych resztek LevelDB (`StorageScrub`) na desktopie i Androidzie
- [x] Zaszyfrowane kopie automatyczne (desktop: 7 dni + drugi folder; Android: SAF + „Wyślij kopię”)
- [x] Android v1.9.1 (wydanie próbne): wyciąg przez „Udostępnij”, szybki wydatek, blokada po zminimalizowaniu, przypomnienia o rachunkach bez nazw i kwot
- [x] Usunięcie AI/LLM oraz logowania i synchronizacji Google/Firebase; czyszczenie starych pozostałości przy starcie (`legacyCloudCleanup.ts`)
- [x] CSP bez `unsafe-inline` (`helmet` + `<meta>`), e2e na buildzie produkcyjnym (`e2e-prod`), Electron fuses, testy natywne macOS/Windows w CI
- [x] Dostępność: kontrast tokenów WCAG AA, `prefers-reduced-motion`, audyt `axe-core` w e2e
- [x] Audyt Faza 1 (GitHub): porządek w gałęziach/PR-ach, konfiguracja Dependabota, ochrona `main` (ruleset), Secret Scanning + Push Protection, Dependabot alerts
- [x] Audyt Faza 2 (kod/bezpieczeństwo): trwały zapis keyringu (`tx.oncomplete`), usunięcie wyjątku `saldo_vault_sec_`, limity rozmiaru plików IPC, `setPermissionRequestHandler` i `nativeTheme` w Electronie, ścisły CORS i `404` dla `/api/*`, walidacja JSON w Android `StorageScrubPlugin`, zastrzeżenie podatkowe B2B, manifest Winget `1.9.0`
- [x] Audyt Faza 3A (jakość, CI i porządki): Biome (`lint` bez wymuszania formatowania, w `ci.yml` zamiast podwójnego `tsc`), naprawione naruszenia Rules of Hooks w `SettlementWidget` i `PWABadge`, rozszerzony `typecheck` (`server.ts`, `e2e*`, `scripts/`), natywne testy Androida na wszystkich wyzwalaczach `android-build.yml`, podniesione progi coverage (`75/67/68/77`), usunięte `packages/core`, `@simplewebauthn/browser`, `@capgo/capacitor-native-biometric` i martwy kod Passkeys/WebAuthn z `authService.ts` / `BiometricService.ts`, usunięta stała `ANDROID_SERVER`, `@types/compression` w `devDependencies`, usunięte relikty z `vite.config.ts` / `vitest.config.ts`, rozbite wszystkie 3 cykle importów w `src/`
- [x] Audyt Faza 3B (strict TypeScript): włączone 7 flag strict w całym repo (`strictNullChecks`, `strictFunctionTypes`, `strictBindCallApply`, `strictPropertyInitialization`, `noImplicitThis`, `alwaysStrict`, `useUnknownInCatchVariables`), osłona na brakujący `profile` w `DebtsView.tsx` i poprawione typowania w pozostałych 8 plikach
- [x] Audyt Faza 3C (typy React 19): dodane `@types/react` i `@types/react-dom`, naprawione 62 błędy typów React/JSX (w tym 5 ukrytych błędów runtime/danych: brak `document.body` w `createPortal` w `SmartRulesManagerModal`, mapowanie odrzuconych wierszy PDF i `truncated: 0` w `ImportTransactionsModal`, `customCategories` + `iconByCategory` w `ModalManager`, usunięte nieistniejące `state.currencyPreference` w `AppContent`, ochrona przed `formatNumber(null)` w `DebtDetailsModal`)

---

## Do zrobienia ręcznie (właściciel repo)

- [ ] Zweryfikować odcisk certyfikatu APK (`keytool -list -v -keystore ~/saldo-signing/saldo-release.jks -alias saldo | grep SHA256`) i ustawić zmienną repozytorium `ANDROID_CERT_SHA256`
- [ ] Ręcznie zweryfikować pobieranie kursów NBP (`api.nbp.pl`) na Androidzie, w webie i w Electronie (CORS poza mockiem)
- [ ] Przetestować Android APK na większej liczbie urządzeń i wersji Androida (wydanie próbne sprawdzone na 1 telefonie z Androidem 13)
- [ ] Podpisywanie kodu i notaryzacja na macOS / Windows (wymaga płatnego certyfikatu Apple Developer lub spełnienia progów SignPath)
- [ ] Aktywacja automatycznej publikacji Winget (`WINGET_ENABLED` + `WINGET_TOKEN`) po przyjęciu pakietu w `microsoft/winget-pkgs`

---

## Backlog techniczny (kolejne etapy Fazy 3)

### Jakość kodu i CI
- [ ] Włączyć `noImplicitAny` (`strict: true`) w `tsconfig.json` — po dodaniu `@types/react` zostały już tylko 3 błędy (`2 × TS7053`, `1 × TS7016`)
- [ ] Stopniowo czyścić ostrzeżenia Biome (m.in. `useExhaustiveDependencies` — 48 miejsc, nieużywane importy, `noExplicitAny`)
- [ ] Zweryfikować włączanie `minifyEnabled true` (R8/ProGuard) dla wydania release na Androidzie
- [ ] Monitorować alerty Dependabota (m.in. pośredni `minimatch` blokowany przez `electron-builder` i `vite-plugin-pwa`) oraz planować migrację do Vite 8 i Capacitor 9 jako osobne zadania

### Architektura i wydania
- [ ] Stopniowo dzielić największe moduły (`DebtDetailsModal.tsx`, `debtCalculations.ts`, `pdfGenerator.ts`, `ImportTransactionsModal.tsx`, `electron/main.cjs`, `DebtsView.tsx`, `parseCsv.ts`)
- [ ] Zaplanować kolejną wersję release (`1.9.2` lub `1.10.0`, aby nie dublować `versionCode 10901` z próbnego APK `android-v1.9.1`)
