# Bezpieczeństwo i prywatność (Saldo)

Dokument opisuje, jak Saldo chroni dane na urządzeniu, i czego ta ochrona nie gwarantuje.

---

## 1. Model danych

- **Bez konta i bez chmury.** Saldo nie ma logowania ani synchronizacji. Logowanie Google/e-mail (Firebase), kopia na Dysku Google i Kalendarz Google zostały usunięte. Dane leżą tylko na urządzeniu (IndexedDB z kopią w `localStorage`); na inne urządzenie przenosi się je eksportem pliku.
- **Połączenia z internetem:** tabela kursów NBP (tylko przy walutach obcych) i, w aplikacji desktopowej, sprawdzanie aktualizacji na GitHubie. CSP (`src/server/csp.ts`, `server.ts`) blokuje każdy inny host, także dawne hosty Google/Firebase; testy `e2e-prod/csp.spec.ts` i `e2e-prod/local-only.spec.ts` to sprawdzają.
- **Sprzątanie po starszych wersjach:** przy starcie aplikacja usuwa sesję logowania Firebase (`firebase:*` w `localStorage`/`sessionStorage`, bazy IndexedDB `firebaseLocalStorageDb` i `firebase-heartbeat-database`) oraz znaczniki synchronizacji (`src/services/legacyCloudCleanup.ts`). Kopia danych w Firestore i plik na Dysku Google, jeśli kiedyś powstały, zostają na koncie Google: aplikacja nie ma już do nich dostępu, usuwa się je w ustawieniach konta Google.
- **Szyfrowanie profili z PIN-em:** `AES-GCM` (256 bit), klucz z PIN-u przez `PBKDF2-SHA256` (100 000 iteracji, sól na profil). Klucze odszyfrowanych profili są tylko w pamięci (`activeKeys`), nigdy w `localStorage`.
- **Eksport zaszyfrowany:** cała baza jednym hasłem eksportu (min. 12 znaków, `PBKDF2-SHA256` 600 000 iteracji, `AES-GCM`), niezależnie od PIN-ów.

---

## 2. Ochrona sesji

- **Ogranicznik prób PIN** (`useProfileSecurity.ts`): po 5 nieudanych próbach blokada 30 s, potem czas podwaja się z każdą kolejną próbą (maks. ok. 32 min). Licznik żyje w pamięci aplikacji i zeruje się po przeładowaniu — chroni przed osobą przy odblokowanym komputerze, **nie** przed atakiem na same zaszyfrowane dane (patrz „Znane ograniczenia”).
- **Blokada sesji (`lockSession`)**: przy bezczynności (`useIdleLock`, 1/5/15/30 min) oraz przy uśpieniu/zablokowaniu ekranu (`powerMonitor`, tylko aplikacja desktopowa) profil jest szyfrowany bieżącym kluczem, klucz znika z `activeKeys`, a w stanie aplikacji zostaje wyłącznie wersja zaszyfrowana. Zapis lokalny profilu z PIN nigdy nie trafia na dysk jawnym tekstem (zablokowany profil zachowuje ostatnią zaszyfrowaną wersję).
- **Blokada skarbca urządzenia** (desktop, skarbiec z PIN-em; te same wyzwalacze oraz przycisk „Zablokuj teraz”): `DeviceVaultGate` odmontowuje aplikację z odszyfrowanym stanem, czeka na trwające zapisy, kasuje klucz danych z pamięci i wraca do ekranu PIN-u. Niezapisany formularz i historia „Cofnij” przepadają. **Skarbiec bez PIN-u się nie blokuje**: klucz i tak wydałby sejf systemu, więc otwartą aplikację chroni tylko blokada systemu.
- **Reset urządzenia** (Ustawienia → Bezpieczeństwo): czyści IndexedDB i `localStorage` (`clearState()`), klucze z pamięci i przeładowuje aplikację. Bez wcześniejszego eksportu dane przepadają.
- **Aplikacja desktopowa:** okno nie otwiera żadnych okien pop-up (`setWindowOpenHandler` odrzuca wszystko poza linkami zewnętrznymi, które idą do przeglądarki systemowej), nawigacja poza aplikację jest blokowana.

---

## 3. Znane ograniczenia (audyt 2026-11, `audit-2026-11/RAPORT-AUDYTU.md`)

Dokument opisuje to, co działa; poniżej to, czego **nie** gwarantuje:

- **Siła klucza = siła PIN-u (tryb bez skarbca: Android, przeglądarka, Linux bez keyringa).** Klucz AES wynika z PBKDF2-SHA256 ×100 000 nad PIN-em. Przy dostępie do zaszyfrowanych danych (pliki aplikacji, kopia) PIN można odgadnąć offline: zmierzone ok. 21 ms na próbę na jednym rdzeniu, czyli minuty (4 cyfry) do godzin (6 cyfr). Nowe PIN-y mają co najmniej 6 cyfr, stare 4-cyfrowe nadal działają. Na desktopie ze skarbcem klucz danych jest losowy i trzymany w sejfie systemu, więc PIN nie jest kluczem, tylko bramką (limit prób w procesie głównym).
- **Profile bez PIN nie są szyfrowane** na Androidzie, w przeglądarce i na Linuksie bez keyringa (PRIV-01). Na desktopie ze skarbcem szyfrowane są wszystkie profile.
- **Windows:** odblokowanie biometryczne nie wyświetla monitu Windows Hello — PIN jest odszyfrowywany przez DPAPI po zalogowaniu na konto systemowe (SEC-07).
- **Automatyczna kopia lokalna** (desktop) leży w folderze danych aplikacji w takiej postaci jak baza: w trybie skarbca dane profili są zaszyfrowane, a kopia zawiera klucz danych opakowany kluczem odzyskiwania (`vaultBackup.ts`), więc otworzy ją klucz odzyskiwania także na innym komputerze. Nazwa profilu, imię partnera i awatar nie są szyfrowane. Jawne kopie sprzed włączenia skarbca są usuwane po 3 dniach (gdy istnieje kopia zaszyfrowana); usunięcie pliku nie nadpisuje bloków na SSD.
- **Brak podpisu kodu** na Windows i notaryzacji na macOS: integralność aktualizacji opiera się na koncie GitHub projektu.
- Passkeys/WebAuthn jako metoda odblokowania **nie są zaimplementowane** (wykrywana jest tylko dostępność autentykatora).
