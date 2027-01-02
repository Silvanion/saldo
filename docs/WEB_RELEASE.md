# Wersja w przeglądarce: hosting i publikacja

Wersja w przeglądarce to zestaw plików statycznych (`npm run build:web` → `dist-web/`). Serwer niczego nie
przechowuje: dane są zaszyfrowane hasłem i leżą w przeglądarce użytkownika.

## Dlaczego nie GitHub Pages pod `silvanion.github.io/saldo/`

- **Wspólna pamięć.** Przeglądarka rozdziela IndexedDB i `localStorage` według domeny, nie ścieżki. Skrypt każdej
  innej strony pod `silvanion.github.io` mógłby odczytać lub skasować bazę Saldo (zaszyfrowaną, ale można by
  zgadywać hasło), a nawet podmienić Saldo na ekran wyłudzający hasło.
- **Brak własnych nagłówków HTTP.** Zakazu osadzania w cudzej ramce (`frame-ancestors`) nie da się ustawić w `<meta>`.

Cloudflare Pages w darmowym planie daje osobną domenę `<projekt>.pages.dev` i plik `_headers`.

**Adres wybiera się raz.** Dane są przypisane do domeny: po zmianie adresu użytkownik zobaczy puste Saldo i musi
przenieść dane plikiem kopii ze starego adresu. Starego adresu nie wolno więc wyłączyć bez uprzedzenia.

## Przygotowanie (raz)

1. Załóż darmowe konto Cloudflare i włącz na nim weryfikację dwuetapową. Kto przejmie to konto albo konto GitHub,
   może podmienić stronę i przechwycić hasła użytkowników.
2. Utwórz projekt: `npx wrangler login`, potem `npx wrangler pages project create`, z gałęzią produkcyjną `main`.
   Gdy nazwa jest zajęta, Cloudflare dopisuje do adresu losowe znaki: sprawdź adres, zanim go podasz.
3. Utwórz token API z jednym uprawnieniem: Account → Cloudflare Pages → Edit.
4. W ustawieniach repozytorium (Secrets and variables → Actions) dodaj sekrety `CLOUDFLARE_API_TOKEN`
   i `CLOUDFLARE_ACCOUNT_ID` oraz zmienną `CLOUDFLARE_PAGES_PROJECT` z nazwą projektu.
5. Na końcu dodaj zmienną `WEB_ENABLED=true`. Bez niej workflow niczego nie publikuje.

## Publikacja

`.github/workflows/web-pages.yml` publikuje stronę po opublikowaniu wydania albo ręcznie (Actions → Publish web app
→ Run workflow). Użytkownik z otwartym Saldo dostaje pytanie o odświeżenie do nowej wersji.

Po pierwszej publikacji sprawdź pod prawdziwym adresem nagłówki (`curl -I`), założenie hasła, zapis wpisu,
przeładowanie, pracę offline, „Dodaj do ekranu głównego” na iPhonie i Androidzie oraz pobranie kursów NBP.
Lokalnie ten sam hosting uruchomi `npx wrangler pages dev dist-web`.
