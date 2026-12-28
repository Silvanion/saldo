# Wydanie Androida: klucz podpisu, sekrety i build

APK Saldo jest podpisywany **własnym kluczem wydania**. Android instaluje aktualizację tylko wtedy,
gdy jest podpisana tym samym kluczem co wersja zainstalowana. Utrata klucza oznacza, że żadnej
kolejnej wersji nie da się zainstalować jako aktualizacji: użytkownicy musieliby odinstalować
aplikację, a odinstalowanie usuwa jej dane. Dlatego klucz trzeba mieć w co najmniej dwóch
bezpiecznych miejscach, zanim powstanie pierwsze wydanie nim podpisane.

Ani keystore, ani hasła nie trafiają do repozytorium (`.gitignore` blokuje `*.jks`, `*.keystore`,
`keystore.properties`). Build release bez skonfigurowanego klucza się zatrzymuje; klucz debug
nie jest już używany do wydań.

## 1. Wygeneruj klucz (raz, na swoim komputerze)

Potrzebny jest JDK 21 (`keytool`). Na Macu z Homebrew: `/opt/homebrew/opt/openjdk@21/bin/keytool`.

```bash
mkdir -p ~/saldo-signing && chmod 700 ~/saldo-signing
keytool -genkeypair -v \
  -keystore ~/saldo-signing/saldo-release.jks \
  -alias saldo \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=Silvanion, O=Saldo"
```

`keytool` zapyta o hasło keystore. Użyj długiego, losowego hasła z menedżera haseł. Format PKCS12
(domyślny) ma jedno hasło dla keystore i klucza, więc `ANDROID_KEYSTORE_PASSWORD`
i `ANDROID_KEY_PASSWORD` będą takie same.

Odcisk certyfikatu (przyda się w kroku 4):

```bash
keytool -list -v -keystore ~/saldo-signing/saldo-release.jks -alias saldo | grep SHA256
```

## 2. Kopia zapasowa klucza

Zanim cokolwiek nim podpiszesz:

- plik `saldo-release.jks` i hasło zapisz w menedżerze haseł (załącznik + wpis),
- drugą kopię pliku trzymaj offline (zaszyfrowany pendrive albo zaszyfrowany obraz dysku),
  hasło osobno od pliku,
- sprawdź kopię: odtwórz plik z kopii i uruchom na nim `keytool -list` z hasłem.

Sekret w GitHubie **nie jest kopią**: GitHub nie pozwala odczytać wartości sekretu.

## 3. Dodaj sekrety do GitHuba

Settings → Secrets and variables → Actions → **New repository secret**:

| Sekret | Wartość |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | plik keystore w base64: `base64 -i ~/saldo-signing/saldo-release.jks \| pbcopy` (Mac) |
| `ANDROID_KEYSTORE_PASSWORD` | hasło keystore |
| `ANDROID_KEY_ALIAS` | `saldo` (alias z kroku 1) |
| `ANDROID_KEY_PASSWORD` | hasło klucza (przy PKCS12 to samo co keystore) |

## 4. Dodaj odcisk certyfikatu jako zmienną (zalecane)

Ta sama strona, zakładka **Variables** → New repository variable:
`ANDROID_CERT_SHA256` = odcisk SHA256 z kroku 1 (z dwukropkami albo bez). To nie jest sekret:
odcisk jest publiczny. CI porównuje z nim certyfikat każdego APK i zatrzymuje wydanie, gdyby
ktoś podmienił sekret na inny klucz. Bez tej zmiennej CI sprawdza tylko, że to nie klucz debug.

## 5. Próba przed pierwszym tagiem

Actions → **Android APK** → Run workflow (gałąź `main`). Job zbuduje APK prawdziwym kluczem
i zostawi go jako artefakt joba na 7 dni, bez publikowania w Releases. W logu kroku
„Verify APK signature” powinien być Twój odcisk SHA-256.

## 6. Wydanie

Przy tagu `v*` workflow `Release Desktop` po jobie macOS buduje APK i dołącza
`Saldo-<wersja>.apk` do szkicu wydania. Job zatrzyma się, gdy:

- brakuje któregoś sekretu,
- `versionName` w `android/app/build.gradle` różni się od `package.json` albo od tagu,
- `versionCode` nie odpowiada wersji (schemat `MAJOR*10000 + MINOR*100 + PATCH`, np. 1.7.0 → `10700`),
- APK jest podpisany kluczem debug albo innym niż `ANDROID_CERT_SHA256`.

Przy podbijaniu wersji zmień więc razem `package.json`, `versionName` i `versionCode`.

## Lokalny build (Mac)

`npm run build:android` czyta te same dane ze zmiennych środowiskowych
`SALDO_ANDROID_KEYSTORE`, `SALDO_ANDROID_KEYSTORE_PASSWORD`, `SALDO_ANDROID_KEY_ALIAS`,
`SALDO_ANDROID_KEY_PASSWORD` albo z `~/.gradle/gradle.properties` (poza repozytorium):

```properties
saldoAndroidKeystore=/Users/<ty>/saldo-signing/saldo-release.jks
saldoAndroidKeystorePassword=...
saldoAndroidKeyAlias=saldo
saldoAndroidKeyPassword=...
```

Ścieżka musi być bezwzględna. Ustaw `chmod 600 ~/.gradle/gradle.properties`. Wydania zalecam
budować w CI, żeby APK w Releases zawsze powstawał z kodu tagu.

## Wydanie samego Androida

Tag nie może zaczynać się od `v`, bo uruchomiłby `Release Desktop`. Używamy `android-v<wersja>` (np. `android-v1.9.1`).
APK pochodzi z ręcznego uruchomienia **Android APK** na commicie, na który wskazuje tag. Wydanie musi być oznaczone jako
*pre-release* i nie może być „Latest”: komputerowe Saldo szuka aktualizacji w `releases/latest`.

## Przejście z wersji 1.6.7 (klucz debug)

APK 1.6.7 był podpisany kluczem debug z komputera, na którym go zbudowano. Wydania od 1.9.1
są podpisane nowym kluczem, więc **nie zainstaluje się na 1.6.7 jako aktualizacja**
(Android pokaże błąd instalacji lub konflikt pakietu, Obtainium błąd podpisu). Trzeba
odinstalować 1.6.7, a to usuwa dane aplikacji. Kopia Google ich nie odtworzy: nowa wersja ma
wyłączoną kopię systemu (#40), a przywracanie i tak wymaga tego samego podpisu.

Przed odinstalowaniem wyeksportuj dane w 1.6.7 (paleta poleceń → „Eksportuj kopię zapasową
JSON”) i po instalacji nowej wersji zaimportuj je w Ustawieniach. Uwagi:

- 1.6.7 nie ma jeszcze eksportu z osobnym hasłem; kopia JSON z 1.6.7 jest **jawna**.
  Usuń ją z telefonu po imporcie albo od razu zrób w nowej wersji zaszyfrowany eksport.
- Eksport w 1.6.7 korzysta z mechanizmu pobierania przeglądarki. W aplikacji Capacitor
  (WebView) takie pobieranie może nie zapisać pliku. **Nie zostało to sprawdzone na telefonie.**
  Jeśli plik się nie pojawi, nie odinstalowuj 1.6.7, dopóki nie będzie sprawdzonej drogi
  przeniesienia danych.
