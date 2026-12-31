import type { LucideIcon } from "lucide-react";
import { exchangeDevice } from "../../services/exchange/restore";
import { HardDriveDownload, Landmark, Palette, Repeat2, ShieldCheck, Smartphone, MonitorSmartphone, Tags, Users } from "lucide-react";

export type SettingsTab = "profiles" | "accounts" | "categories" | "automation" | "exchange" | "backup" | "security" | "appearance";

interface SettingsTabItem { id: SettingsTab; label: string; hint: string; icon: LucideIcon; keywords: string[] }

const TABS: SettingsTabItem[] = [
  { id: "profiles", label: "Profile", hint: "Osobne budżety: własny, domowy", icon: Users, keywords: ["profil", "partner", "waluta", "awatar"] },
  { id: "accounts", label: "Konta", hint: "Stan kont, waluty, limity", icon: Landmark, keywords: ["konto", "saldo", "bank", "gotówka", "karta", "debet"] },
  { id: "categories", label: "Kategorie", hint: "Własne kategorie wydatków i przychodów", icon: Tags, keywords: ["kategoria", "restauracje", "ikona", "własne"] },
  { id: "automation", label: "Automatyzacja", hint: "Wpisy cykliczne, reguły, folder z wyciągami", icon: Repeat2, keywords: ["cykliczne", "abonament", "pensja", "reguła", "kategoria", "folder"] },
  { id: "backup", label: "Kopie i raporty", hint: "Zapis, przywracanie, PDF i arkusze", icon: HardDriveDownload, keywords: ["kopia", "backup", "eksport", "import", "przywróć", "json", "excel", "csv", "pdf"] },
  { id: "security", label: "Bezpieczeństwo", hint: "PIN, hasło, blokada, usuwanie danych", icon: ShieldCheck, keywords: ["pin", "hasło", "blokada", "szyfrowanie", "biometria", "touch id", "reset", "usuń dane"] },
  { id: "appearance", label: "Wygląd i aplikacja", hint: "Motyw, start z systemem, aktualizacje", icon: Palette, keywords: ["motyw", "ciemny", "jasny", "autostart", "aktualizacja", "skrót"] }
];

const EXCHANGE_KEYWORDS = ["wymiana", "synchronizacja", "telefon", "komputer", "android", "połącz", "para"];

/** Działy ustawień, wspólne dla spisu ustawień i wyszukiwarki poleceń. Wymiana jest tylko w aplikacji na komputer i telefon. */
export function getSettingsTabs(): SettingsTabItem[] {
  const device = exchangeDevice();
  if (!device) return TABS;
  const exchange: SettingsTabItem = device === "computer"
    ? { id: "exchange", label: "Telefon", hint: "Zmiany z telefonu i stan dla niego", icon: Smartphone, keywords: EXCHANGE_KEYWORDS }
    : { id: "exchange", label: "Komputer", hint: "Wysyłanie zmian, stan z komputera", icon: MonitorSmartphone, keywords: EXCHANGE_KEYWORDS };
  return TABS.flatMap((tab) => (tab.id === "backup" ? [exchange, tab] : [tab]));
}
