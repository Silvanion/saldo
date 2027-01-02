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

const serializeCsp = (directives: Record<string, string[]>): string =>
  Object.entries(directives)
    .map(([name, values]) => `${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)} ${values.join(" ")}`)
    .join("; ");

/**
 * Treść <meta http-equiv="Content-Security-Policy">. Hosty aktualizacji są tu zawsze, bo ten sam build trafia
 * na Androida; gdy stronę podaje nasz serwer, jego nagłówek i tak zawęża listę (obowiązują obie polityki naraz).
 */
export function getCspMetaContent(): string {
  return serializeCsp(getCspDirectives(true));
}

/**
 * Plik `_headers` dla hostingu statycznego (Cloudflare Pages, `npm run build:web`). Zakazu osadzania w ramce
 * (`frame-ancestors`) nie da się zapisać w znaczniku <meta>, więc wymaga hostingu z własnymi nagłówkami.
 */
export function getStaticHostHeaders(): string {
  const headers = {
    "Content-Security-Policy": serializeCsp({ ...getCspDirectives(false), frameAncestors: ["'none'"] }),
    "Cross-Origin-Opener-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  };
  return ["/*", ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`), ""].join("\n");
}
