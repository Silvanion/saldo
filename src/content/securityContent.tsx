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
        W aplikacji na komputer i w przeglądarce wszystkie profile są szyfrowane (AES-GCM). Na Androidzie szyfrowane
        są tylko profile z PIN-em:{" "}
        <strong>profile bez PIN-u może tam odczytać każdy, kto ma dostęp do plików aplikacji.</strong>
      </>
    )
  },
  {
    icon: <FileKey className="w-5 h-5 text-brand shrink-0 mt-0.5" />,
    title: "Klucze Kryptograficzne",
    description: (
      <>
        Na komputerze klucz jest losowy i leży w sejfie systemu. PIN tylko odblokowuje aplikację, a dane na nowym
        komputerze otworzy klucz odzyskiwania. W przeglądarce i na Linuksie bez systemowego magazynu haseł klucz
        chroni Twoje hasło, a gdy je zapomnisz, klucz odzyskiwania. Na Androidzie klucz powstaje z PIN-u profilu,
        więc utrata PIN-u oznacza utratę dostępu do tego profilu.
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
