# Bezpieczeństwo i prywatność (Saldo)

Dokument opisuje, jak Saldo chroni dane na urządzeniu, i czego ta ochrona nie gwarantuje.

---

## 1. Model danych

- **Bez konta i bez chmury.** Saldo nie ma logowania ani synchronizacji. Logowanie Google/e-mail (Firebase), kopia na Dysku Google i Kalendarz Google zostały usunięte. Dane leżą tylko na urządzeniu (IndexedDB z kopią w `localStorage`); na inne urządzenie przenosi się je eksportem pliku albo wymianą telefonu z komputerem.
- **Połączenia z internetem:** tabela kursów NBP (tylko przy walutach obcych) i, w aplikacji desktopowej, sprawdzanie aktualizacji na GitHubie (przy starcie; wyłącznik w Ustawieniach → Wygląd). GitHub widzi wtedy adres IP. Sprawdzanie pisowni jest wyłączone, bo na Windows i Linuksie Chromium pobierał słownik z serwera Google. CSP (`src/server/csp.ts`; nagłówek serwera i znacznik `<meta>` w zbudowanym `index.html`, także na Androidzie) blokuje każdy inny host, także dawne hosty Google/Firebase; testy `e2e-prod/csp.spec.ts` i `e2e-prod/local-only.spec.ts` to sprawdzają.
- **Sprzątanie po starszych wersjach:** przy starcie aplikacja usuwa sesję logowania Firebase (`firebase:*` w `localStorage`/`sessionStorage`, bazy IndexedDB `firebaseLocalStorageDb` i `firebase-heartbeat-database`) oraz znaczniki synchronizacji (`src/services/legacyCloudCleanup.ts`). Kopia danych w Firestore i plik na Dysku Google, jeśli kiedyś powstały, zostają na koncie Google: aplikacja nie ma już do nich dostępu, usuwa się je w ustawieniach konta Google.
- **Szyfrowanie profili z PIN-em:** `AES-GCM` (256 bit), klucz z PIN-u przez `PBKDF2-SHA256` (100 000 iteracji, sól na profil). Klucze odszyfrowanych profili są tylko w pamięci (`activeKeys`), nigdy w `localStorage`.
- **Wymiana telefonu z komputerem (od 1.10.0):** użytkownik sam przesyła pliki, Saldo niczego nie wysyła w tle. Szyfruje je losowy klucz pary (`AES-GCM`, 256 bit), zapisany w skarbcu obu urządzeń. Pierwszy plik zawiera ten klucz i wszystkie profile; otwiera go jednorazowy kod (128 bitów, `HKDF-SHA256`), więc kodu nie wolno przesyłać razem z plikiem.
- **Eksport zaszyfrowany:** cała baza jednym hasłem eksportu (min. 12 znaków, `PBKDF2-SHA256` 600 000 iteracji, `AES-GCM`), niezależnie od PIN-ów.

---

## 2. Ochrona sesji

- **Ogranicznik prób PIN** (`useProfileSecurity.ts`): po 5 nieudanych próbach blokada 30 s, potem czas podwaja się z każdą kolejną próbą (maks. ok. 32 min). Licznik żyje w pamięci aplikacji i zeruje się po przeładowaniu — chroni przed osobą przy odblokowanym komputerze, **nie** przed atakiem na same zaszyfrowane dane (patrz „Znane ograniczenia”).
- **Blokada sesji (`lockSession`)**: przy bezczynności (`useIdleLock`, 1/5/15/30 min) oraz przy uśpieniu/zablokowaniu ekranu (`powerMonitor`, tylko aplikacja desktopowa) profil jest szyfrowany bieżącym kluczem, klucz znika z `activeKeys`, a w stanie aplikacji zostaje wyłącznie wersja zaszyfrowana. Zapis lokalny profilu z PIN nigdy nie trafia na dysk jawnym tekstem (zablokowany profil zachowuje ostatnią zaszyfrowaną wersję).
- **Blokada po zminimalizowaniu** (Android, `useLockOnLeave`, `AppPresencePlugin.java`): od razu, po 1 minucie (domyślnie) albo po 5 minutach od zejścia Saldo z ekranu, także po jego zgaszeniu. Czas nieobecności liczy zegar systemu, więc działa też po uśpieniu. Ekran otwarty przez samo Saldo (wybór pliku lub folderu, wysyłanie) ma limit co najmniej 5 minut. Gdy system wstrzyma aplikację w tle, blokada następuje dopiero przy powrocie, a klucz zostaje do tego czasu w pamięci.
- **Blokada skarbca urządzenia** (Android oraz desktop ze skarbcem z PIN-em; te same wyzwalacze oraz przycisk „Zablokuj teraz”): `DeviceVaultGate` odmontowuje aplikację z odszyfrowanym stanem, czeka na trwające zapisy, kasuje klucz danych z pamięci i wraca do ekranu odblokowania. Niezapisany formularz i historia „Cofnij” przepadają. PIN do Saldo można ustawić, zmienić i zdjąć w Ustawieniach (obecny PIN podlega limitowi prób). **Skarbiec na komputerze bez PIN-u się nie blokuje**: klucz i tak wydałby sejf systemu, więc otwartą aplikację chroni tylko blokada systemu.
- **Jeden PIN na komputerze:** `DeviceVaultGate` przy starcie zdejmuje PIN-y profili ze starszych wersji. Pyta o każdy raz (z tym samym limitem prób co okno profilu), szyfruje profil kluczem skarbca i sprawdza wynik odczytem z dysku. Gdy skarbiec nie ma PIN-u, stary PIN (co najmniej 6 cyfr) staje się PIN-em do Saldo, a po krótszym aplikacja prosi o nowy; ten krok można pominąć. Profil z zapomnianym PIN-em zostaje zaszyfrowany po staremu.
- **Reset urządzenia** (Ustawienia → Bezpieczeństwo): czyści IndexedDB i `localStorage` (`clearState()`), klucze z pamięci, zapisane PIN-y biometrii i sekret urządzenia w sejfie systemu. Automatyczne kopie usuwa tylko po zaznaczeniu tej opcji. Bez wcześniejszego eksportu dane przepadają.
- **Aplikacja desktopowa:** okno nie otwiera żadnych okien pop-up (`setWindowOpenHandler` odrzuca wszystko, a linki zewnętrzne przekazuje przeglądarce systemowej), nawigacja poza aplikację jest blokowana. Kanały IPC przyjmują wywołania tylko z okna głównego. Narzędzia deweloperskie są tylko w wersji deweloperskiej.
- **Android:** podgląd na ekranie ostatnich aplikacji jest ukryty; zrzuty ekranu robione przez użytkownika są dozwolone. Na Androidzie 12L i starszych `FLAG_SECURE` w `onPause()` na części nakładek systemowych może zadziałać dopiero po zapisaniu miniatury Recents (Android 13+ używa `setRecentsScreenshotEnabled(false)`).

---

## 3. Znane ograniczenia (audyt 2026-11, `audit-2026-11/RAPORT-AUDYTU.md`)

Dokument opisuje to, co działa; poniżej to, czego **nie** gwarantuje:

- **Profile bez PIN nie są szyfrowane** w przeglądarce otwartej po HTTP spoza `localhost`, gdzie nie ma Web Crypto (PRIV-01). Profil z PIN-em jest tam tak silny jak PIN: klucz wynika z PBKDF2-SHA256 ×100 000, a PIN można odgadnąć offline w minuty (4 cyfry) do godzin (6 cyfr). Wszędzie indziej szyfrowane są wszystkie profile, kluczem losowym.
- **Android:** klucz skarbca leży w Keystore i system użyje go dopiero po odcisku palca albo blokadzie ekranu. Kto zna blokadę ekranu, otworzy Saldo. Na Androidzie 7–10 klucz działa przez 15 s po potwierdzeniu, od Androida 11 każde użycie wymaga osobnego potwierdzenia. Klucz odzyskiwania pomaga, gdy sejf straci klucz; nie zastępuje kopii, bo odinstalowanie aplikacji kasuje dane.
- **Skarbiec z hasłem (przeglądarka, Linux bez keyringa) jest tak silny jak hasło.** Klucz danych jest losowy, ale opakowuje go klucz z hasła (`PBKDF2-SHA256`, 600 000 iteracji). Kto skopiuje pliki, może zgadywać hasło offline. Wymóg to 12 znaków; aplikacja nie ocenia, czy hasło jest łatwe do odgadnięcia.
- **Wersja w przeglądarce zależy od hostingu i od przeglądarki.** Kod strony przychodzi z serwera, więc kto przejmie konto hostingu albo repozytorium, może podmienić Saldo i przechwycić hasło. Dostawca hostingu widzi adres IP. Zainstalowane rozszerzenia przeglądarki mogą czytać otwartą stronę. Saldo prosi o trwały zapis (`navigator.storage.persist`), ale przeglądarka może odmówić; Safari kasuje dane strony po 7 dniach używania przeglądarki bez wejścia na tę stronę, chyba że Saldo dodano do ekranu głównego. Wyczyszczenie danych przeglądarki kasuje wszystko, dlatego Start przypomina o kopii. Wybór hostingu: `docs/WEB_RELEASE.md`.
- **Biometria:** na desktopie działa tylko Touch ID (macOS). Android otwiera cały skarbiec oknem systemu.
- **Resztki danych sprzed szyfrowania.** Pliki LevelDB przeglądarki tylko dopisują, więc jawne dane zostawały w nich po włączeniu skarbca. Aplikacja desktopowa i Android po zaszyfrowaniu danych uruchamiają się raz ponownie i kasują stare pliki bazy (`electron/storageScrub.cjs`, `StorageScrub.java`). Nie obejmuje to:
  - wersji przeglądarkowej: strona nie może skasować plików przeglądarki, więc resztki znikają dopiero, gdy przeglądarka sama uporządkuje bazę;
  - bloków dysku: usunięcie pliku ich nie nadpisuje, zwłaszcza na SSD;
  - baz z innych portów (Saldo uruchomione kiedyś na innym porcie) i jawnej kopii sprzed szyfrowania, która zostaje co najmniej 3 dni.

  Pewną ochronę daje szyfrowanie całego dysku (FileVault, BitLocker, LUKS).
- **Automatyczna kopia lokalna** (desktop) leży w folderze danych aplikacji w takiej postaci jak baza: w trybie skarbca dane profili są zaszyfrowane, a kopia zawiera klucz danych opakowany kluczem odzyskiwania (`vaultBackup.ts`), więc otworzy ją klucz odzyskiwania także na innym komputerze. Nazwa profilu, imię partnera i awatar też są zaszyfrowane; jawne zostają waluta, rodzaj profilu i daty zapisu. Jawne kopie sprzed włączenia skarbca są usuwane po 3 dniach (gdy istnieje kopia zaszyfrowana); usunięcie pliku nie nadpisuje bloków na SSD.
- **Przypomnienia na Androidzie** (`paymentReminders.ts`) planuje system, który trzyma ich treść poza zaszyfrowaną bazą i pokazuje na zablokowanym ekranie. Dlatego zawierają tylko liczbę rachunków i termin, bez nazw i kwot.
- **Plik z „Udostępnij”** (`LaunchRequestPlugin.java`) Saldo czyta dopiero po odblokowaniu i pokazuje w oknie importu. Adresy prowadzące do własnych plików Saldo są odrzucane, limit to 20 MB.
- **Kopie na Androidzie** (`phoneBackup.ts`, `BackupFolderPlugin.java`) mają tę samą zaszyfrowaną treść. Trafiają do folderu wskazanego w oknie systemu; Saldo widzi tylko ten folder i nie ma uprawnienia do całej pamięci. „Wyślij kopię” oddaje plik aplikacji wybranej przez użytkownika. Kopia w pamięci telefonu lub na karcie ginie razem z telefonem, a bez klucza odzyskiwania nikt jej nie otworzy na innym urządzeniu. Reset urządzenia odłącza folder, ale plików nie usuwa.
- **Brak podpisu kodu** na Windows i notaryzacji na macOS: integralność aktualizacji opiera się na koncie GitHub projektu.
- Passkeys/WebAuthn jako metoda odblokowania **nie są zaimplementowane** (wykrywana jest tylko dostępność autentykatora).
