/** Prośba, z którą otwarto Saldo na Androidzie: szybki wydatek albo plik z „Udostępnij” (LaunchRequestPlugin.java). */
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { statementFileName } from "../utils/statementFile";

interface LaunchRequestApi {
  take(): Promise<{ kind?: "expense" | "file"; data?: string; name?: string | null; mimeType?: string | null }>;
  addListener(event: "request", listener: () => void): Promise<PluginListenerHandle>;
}

export type LaunchRequest = { kind: "expense" } | { kind: "file"; file: File } | { kind: "exchange"; content: string };

const plugin = registerPlugin<LaunchRequestApi>("LaunchRequest");

export async function takeLaunchRequest(): Promise<LaunchRequest | null> {
  const request = await plugin.take();
  if (request.kind === "expense") return { kind: "expense" };
  if (request.kind !== "file") return null;
  if (/\.json$/i.test(request.name ?? "") || request.mimeType === "application/json") {
    return { kind: "exchange", content: new TextDecoder().decode(Uint8Array.from(atob(request.data ?? ""), (char) => char.charCodeAt(0))) };
  }
  const name = statementFileName(request.name, request.mimeType);
  if (!name) throw new Error("Saldo wczytuje wyciągi CSV, PDF, MT940, CAMT.053 i OFX. Ten plik ma inny format.");
  const bytes = Uint8Array.from(atob(request.data ?? ""), (char) => char.charCodeAt(0));
  return { kind: "file", file: new File([bytes], name) };
}

/** Wywołuje `onRequest` na starcie i za każdym razem, gdy prośba przyjdzie do już otwartej aplikacji. */
export function watchLaunchRequests(onRequest: (request: LaunchRequest) => void, onError: (message: string) => void): () => void {
  if (Capacitor.getPlatform() !== "android") return () => {};
  const check = () => {
    takeLaunchRequest()
      .then((request) => { if (request) onRequest(request); })
      .catch((err) => onError(err instanceof Error ? err.message : "Nie udało się otworzyć pliku."));
  };
  const handle = plugin.addListener("request", check);
  check();
  return () => { void handle.then((h) => h.remove()); };
}
