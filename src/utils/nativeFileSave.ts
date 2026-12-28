import { Capacitor } from "@capacitor/core";

/**
 * Zapis pliku w aplikacji natywnej (Android, Capacitor).
 *
 * WebView Capacitora nie obsługuje `<a download>` z adresem blob: (nie ma DownloadListenera),
 * a Android System WebView nie ma Web Share API. Bez tej ścieżki eksport kopii, CSV i PDF
 * na Androidzie kończył się bez pliku i bez komunikatu.
 *
 * Kolejność:
 *  1. Documents/Saldo w pamięci współdzielonej (Android 11+ bez uprawnień). Plik przeżywa
 *     odinstalowanie aplikacji i widać go w menedżerze plików, więc nadaje się do migracji.
 *  2. Gdy zapis się nie uda (Android 7–10 bez uprawnienia do pamięci, kolizja nazwy z plikiem
 *     innej instalacji): kopia w cache i systemowe okno „Udostępnij” (Dysk, e-mail, Pliki).
 */

export interface SaveFileResult {
  /** Plik przekazany przez okno „Udostępnij”. */
  shared: boolean;
  /** Ścieżka czytelna dla użytkownika, gdy plik zapisano w pamięci urządzenia. */
  savedTo?: string;
  /** Użytkownik zamknął okno „Udostępnij”: plik nigdzie nie trafił. */
  cancelled?: boolean;
}

export const NATIVE_EXPORT_FOLDER = "Saldo";

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** Nazwa pliku bez znaków, które w ścieżce zrobiłyby podkatalog albo błąd zapisu. */
export function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim();
  return cleaned || "saldo-plik";
}

function withTimestamp(filename: string, now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const dot = filename.lastIndexOf(".");
  return dot > 0 ? `${filename.slice(0, dot)}-${stamp}${filename.slice(dot)}` : `${filename}-${stamp}`;
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function isShareCancel(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message ?? err ?? "").toLowerCase();
  return msg.includes("cancel") || (err as { name?: string })?.name === "AbortError";
}

export async function saveBlobNative(blob: Blob, filename: string, title: string): Promise<SaveFileResult> {
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const data = await blobToBase64(blob);
  const safeName = sanitizeFileName(filename);

  for (const name of [safeName, withTimestamp(safeName, new Date())]) {
    try {
      await Filesystem.writeFile({
        path: `${NATIVE_EXPORT_FOLDER}/${name}`,
        data,
        directory: Directory.Documents,
        recursive: true
      });
      return { shared: false, savedTo: `Documents/${NATIVE_EXPORT_FOLDER}/${name}` };
    } catch (err) {
      console.warn("Zapis w Documents nie powiódł się:", err);
    }
  }

  const { Share } = await import("@capacitor/share");
  const { uri } = await Filesystem.writeFile({ path: safeName, data, directory: Directory.Cache });
  try {
    await Share.share({ title, dialogTitle: title, files: [uri] });
    return { shared: true };
  } catch (err) {
    if (isShareCancel(err)) return { shared: false, cancelled: true };
    throw err;
  }
}

/** Przekazuje plik JSON aplikacji wybranej w oknie „Udostępnij”. `false`, gdy użytkownik nic nie wybrał. */
export async function shareJsonNative(json: string, filename: string, title: string): Promise<boolean> {
  const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
  const { Share } = await import("@capacitor/share");
  const { uri } = await Filesystem.writeFile({ path: sanitizeFileName(filename), data: json, directory: Directory.Cache, encoding: Encoding.UTF8 });
  try {
    const { activityType } = await Share.share({ title, dialogTitle: title, files: [uri] });
    return Boolean(activityType);
  } catch (err) {
    if (isShareCancel(err)) return false;
    throw err;
  }
}

/**
 * Filtr `accept` dla wyboru pliku kopii. Na Androidzie Capacitor zamienia „.json” na typ MIME,
 * a pliki zapisane przez Dysk, e-mail lub inne aplikacje często mają typ application/octet-stream
 * albo text/plain i w selektorze są wyszarzone. Tam filtr jest pusty; rozszerzenie i treść
 * sprawdza kod importu.
 */
export function backupFileAccept(webAccept: string): string | undefined {
  return isNativeApp() ? undefined : webAccept;
}
