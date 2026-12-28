import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {MotionConfig} from 'motion/react';
import {Capacitor} from '@capacitor/core';
import App from './App.tsx';
// Czcionka serwowana lokalnie (PRIV-03): bez żądań do Google Fonts, działa offline. latin-ext zawiera polskie znaki.
import '@fontsource/ibm-plex-sans/latin-300.css';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-700.css';
import '@fontsource/ibm-plex-sans/latin-ext-300.css';
import '@fontsource/ibm-plex-sans/latin-ext-400.css';
import '@fontsource/ibm-plex-sans/latin-ext-500.css';
import '@fontsource/ibm-plex-sans/latin-ext-600.css';
import '@fontsource/ibm-plex-sans/latin-ext-700.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import '@fontsource/jetbrains-mono/latin-ext-400.css';
import '@fontsource/jetbrains-mono/latin-ext-500.css';
import '@fontsource/jetbrains-mono/latin-ext-700.css';
import './index.css';
import { installUnloadGuard } from './services/pendingSaves';
import { cleanupLegacyCloudData } from './services/legacyCloudCleanup';
import { installDecimalComma } from './utils/decimalComma';

// Zamknięcie strony/okna w trakcie zapisu: web pyta „Opuścić stronę?”, Electron czeka na zapis.
installUnloadGuard();

installDecimalComma();

// Usunięta integracja z Google: sesja Firebase i znaczniki synchronizacji ze starszych wersji nie zostają na dysku.
cleanupLegacyCloudData();

// Style tylko dla WebView w aplikacji na Androida (index.css).
if (Capacitor.getPlatform() === 'android') document.documentElement.classList.add('android');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* reducedMotion="user": animacje wyłączają się przy ustawieniu systemowym "ogranicz ruch" (WCAG 2.3.3) */}
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
);
