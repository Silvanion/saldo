/**
 * Jedno źródło prawdy dla listy hostów w CSP `connect-src`.
 * Używane przez server.ts (helmet) i pilnowane testem (src/server/csp.test.ts).
 * Saldo nie łączy się z żadną chmurą: jedyne hosty zewnętrzne to tabela kursów NBP
 * i (tylko desktop) sprawdzanie aktualizacji na GitHubie.
 */
export function getConnectSrc(isElectron: boolean): string[] {
  return [
    "'self'",
    // Kursy walut (src/services/currencyService.ts)
    "https://api.nbp.pl",
    // Sprawdzanie/pobieranie aktualizacji (UpdateManager/UpdateToast) — tylko aplikacja desktopowa.
    ...(isElectron ? ["https://api.github.com", "https://github.com", "https://objects.githubusercontent.com"] : [])
  ];
}
