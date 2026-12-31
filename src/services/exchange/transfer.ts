/** Plik wymiany na granicy aplikacji: zapis, wysłanie i odczyt. Treść jest już zaszyfrowana. */
import { shareJsonNative } from "../../utils/nativeFileSave";

/** Na komputerze okno zapisu, na telefonie „Udostępnij”. `false` = użytkownik zrezygnował. */
export async function sendExchangeFile(name: string, content: string): Promise<boolean> {
  if (window.electronAPI) return (await window.electronAPI.exportData(name, content)) !== null;
  return shareJsonNative(content, name, "Plik wymiany Saldo");
}

/** Nazwa z godziną: w folderze pobranych widać, który plik jest najnowszy. */
export function exchangeFileName(kind: "polaczenie" | "zmiany" | "plan" | "stan", now: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `saldo-${kind}-${day}-${pad(now.getHours())}${pad(now.getMinutes())}.json`;
}

export const formatExchangeTime = (iso: string): string =>
  new Date(iso).toLocaleString("pl-PL", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
