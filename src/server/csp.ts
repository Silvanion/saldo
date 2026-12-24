/**
 * Jedno źródło prawdy dla CSP: nagłówek z server.ts (helmet) i znacznik <meta> w zbudowanym index.html
 * (vite.config.ts), który chroni wersje bez naszego serwera: Android i hosting statyczny.
 * Listy pilnowane testem (src/server/csp.test.ts).
 * Saldo nie łączy się z żadną chmurą: jedyne hosty zewnętrzne to tabela kursów NBP
 * i (tylko desktop) sprawdzanie aktualizacji na GitHubie.
 */
export function getConnectSrc(isElectron: boolean): string[] {
  return [
    "'self'",
    // Kursy walut (src/services/currencyService.ts)
    "https://api.nbp.pl",
    // Sprawdzanie/pobieranie aktualizacji (UpdateManager/UpdateToast) — nie dla web z naszego serwera.
    ...(isElectron ? ["https://api.github.com", "https://github.com", "https://objects.githubusercontent.com", "https://release-assets.githubusercontent.com"] : [])
  ];
}

export function getCspDirectives(allowUpdateHosts: boolean) {
  return {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    fontSrc: ["'self'"],
    connectSrc: getConnectSrc(allowUpdateHosts),
    frameSrc: ["'none'"],
    imgSrc: ["'self'", "data:", "blob:"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    formAction: ["'self'"]
  };
}

/**
 * Treść <meta http-equiv="Content-Security-Policy">. Hosty aktualizacji są tu zawsze, bo ten sam build trafia
 * na Androida; gdy stronę podaje nasz serwer, jego nagłówek i tak zawęża listę (obowiązują obie polityki naraz).
 */
export function getCspMetaContent(): string {
  return Object.entries(getCspDirectives(true))
    .map(([name, values]) => `${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)} ${values.join(" ")}`)
    .join("; ");
}
