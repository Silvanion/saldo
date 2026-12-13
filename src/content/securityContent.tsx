import React from "react";
import { Lock, FileKey, Database } from "lucide-react";

export interface SecurityFeature {
  icon: React.ReactNode;
  title: string;
  description: React.ReactNode;
}

export const securityFeatures: SecurityFeature[] = [
  {
    icon: <Lock className="w-5 h-5 text-brand shrink-0 mt-0.5" />,
    title: "Szyfrowanie na urządzeniu",
    description: (
      <>
        Saldo nie ma konta ani chmury: dane nie opuszczają urządzenia, chyba że sam wyeksportujesz kopię.
        Profile zabezpieczone PIN-em są szyfrowane (AES-GCM) w lokalnej bazie.{" "}
        <strong>Profile bez PIN-u nie są szyfrowane</strong> — kto ma dostęp do plików aplikacji, może je odczytać.
      </>
    )
  },
  {
    icon: <FileKey className="w-5 h-5 text-brand shrink-0 mt-0.5" />,
    title: "Klucze Kryptograficzne",
    description: (
      <>
        Klucz do odszyfrowania danych powstaje na bazie Twojego numeru PIN oraz lokalnego <code>saltu</code>. 
        Utrata PIN-u oznacza brak możliwości odszyfrowania profili zabezpieczonych hasłem.
      </>
    )
  },
  {
    icon: <Database className="w-5 h-5 text-brand shrink-0 mt-0.5" />,
    title: "Autozapis i Baza Danych",
    description: (
      <>
        Zmiany są zapisywane wyłącznie na tym urządzeniu (IndexedDB z kopią w pamięci lokalnej).
        Saldo nie wysyła ich do żadnej chmury; kopię przeniesiesz na inne urządzenie eksportem pliku.
      </>
    )
  }
];
