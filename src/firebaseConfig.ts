// Konfiguracja klienta Firebase (logowanie Google, kopia w chmurze, Kalendarz).
//
// Firebase jest w Saldo dodatkiem: aplikacja działa w pełni lokalnie bez niego. Konfiguracja klienta
// Firebase nie jest tajna (trafia do paczki przeglądarkowej i jest widoczna dla każdego), dlatego wydania
// mają domyślny projekt wpisany poniżej, żeby obecni użytkownicy zachowali synchronizację.
//
// - VITE_FIREBASE_* nadpisują domyślny projekt (np. własna instancja).
// - VITE_DISABLE_FIREBASE=true buduje wersję bez Firebase: zero połączeń z Google, a funkcje
//   chmury i Kalendarza są w UI oznaczone jako niedostępne.

const DEFAULT_FIREBASE_CONFIG = {
  apiKey: "AIzaSyBBsBsPAJ0vt_s8hsUVf2b6DBy0Vl56nCA",
  authDomain: "saldoapp-70f93.firebaseapp.com",
  projectId: "saldoapp-70f93",
  storageBucket: "saldoapp-70f93.firebasestorage.app",
  messagingSenderId: "773510198391",
  appId: "1:773510198391:web:aa9a3f31fb0497aefec272"
};

export const isFirebaseDisabled = import.meta.env.VITE_DISABLE_FIREBASE === "true";

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || DEFAULT_FIREBASE_CONFIG.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || DEFAULT_FIREBASE_CONFIG.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_CONFIG.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || DEFAULT_FIREBASE_CONFIG.storageBucket,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || DEFAULT_FIREBASE_CONFIG.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || DEFAULT_FIREBASE_CONFIG.appId
};

export function isValidFirebaseApiKey(apiKey: string | undefined): boolean {
  return Boolean(
    apiKey &&
    apiKey !== "your-public-firebase-api-key" &&
    apiKey !== "your_firebase_api_key_here" &&
    apiKey !== "your_firebase_api_key" &&
    !apiKey.startsWith("your-") &&
    apiKey.length > 10
  );
}

/** Czy funkcje Google (logowanie, chmura, Kalendarz) są w tej wersji dostępne. */
export const isFirebaseConfigured = !isFirebaseDisabled && isValidFirebaseApiKey(firebaseConfig.apiKey);
