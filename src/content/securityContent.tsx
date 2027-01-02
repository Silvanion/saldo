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
        Wszystkie profile są szyfrowane (AES-GCM) na komputerze, telefonie i w przeglądarce.
      </>
    )
  },
  {
    icon: <FileKey className="w-5 h-5 text-brand shrink-0 mt-0.5" />,
    title: "Klucze Kryptograficzne",
    description: (
      <>
        Na komputerze i telefonie klucz jest losowy i leży w sejfie systemu. Na komputerze całe Saldo otwiera jeden
        opcjonalny PIN, telefon odciskiem palca albo blokadą ekranu. W przeglądarce i na Linuksie bez systemowego magazynu haseł
        klucz chroni Twoje hasło. Gdy sejf straci klucz albo zapomnisz hasła, dane otworzy klucz odzyskiwania.
      </>
    )
  },
  {
    icon: <Database className="w-5 h-5 text-brand shrink-0 mt-0.5" />,
    title: "Autozapis i Baza Danych",
    description: (
      <>
        Zmiany są zapisywane wyłącznie na tym urządzeniu (IndexedDB z kopią w pamięci lokalnej).
        Saldo nie wysyła ich do żadnej chmury; na inne urządzenie przeniesiesz je kopią albo zaszyfrowaną wymianą telefonu z komputerem.
      </>
    )
  }
];
