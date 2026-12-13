// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";

const native = vi.hoisted(() => ({ isNative: true }));
const writeFile = vi.hoisted(() => vi.fn());
const share = vi.hoisted(() => vi.fn());

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => native.isNative }
}));
vi.mock("@capacitor/filesystem", () => ({
  Filesystem: { writeFile },
  Directory: { Documents: "DOCUMENTS", Cache: "CACHE" }
}));
vi.mock("@capacitor/share", () => ({ Share: { share } }));

import { shareOrDownloadBlob, downloadFile } from "./utils/csv";
import { blobToBase64, sanitizeFileName, backupFileAccept } from "./utils/nativeFileSave";

describe("zapis plików w aplikacji Android (Capacitor)", () => {
  beforeEach(() => {
    native.isNative = true;
    writeFile.mockReset();
    share.mockReset();
  });

  it("zapisuje kopię w Documents/Saldo i nie klika <a download>", async () => {
    writeFile.mockResolvedValue({ uri: "file:///storage/emulated/0/Documents/Saldo/kopia.json" });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click");

    const result = await shareOrDownloadBlob(new Blob(['{"a":"ż"}'], { type: "application/json" }), "kopia.json", "Kopia");

    expect(result).toEqual({ shared: false, savedTo: "Documents/Saldo/kopia.json" });
    expect(writeFile).toHaveBeenCalledTimes(1);
    const arg = writeFile.mock.calls[0][0];
    expect(arg).toMatchObject({ path: "Saldo/kopia.json", directory: "DOCUMENTS", recursive: true });
    expect(new TextDecoder().decode(Uint8Array.from(atob(arg.data), (c) => c.charCodeAt(0)))).toBe('{"a":"ż"}');
    expect(share).not.toHaveBeenCalled();
    expect(click).not.toHaveBeenCalled();
    click.mockRestore();
  });

  it("przy kolizji nazwy zapisuje plik z godziną w nazwie", async () => {
    writeFile.mockRejectedValueOnce(new Error("EACCES")).mockResolvedValueOnce({ uri: "x" });

    const result = await shareOrDownloadBlob(new Blob(["{}"]), "saldo-kopia-zaszyfrowana.json", "Kopia");

    expect(result.savedTo).toMatch(/^Documents\/Saldo\/saldo-kopia-zaszyfrowana-\d{6}\.json$/);
    expect(share).not.toHaveBeenCalled();
  });

  it("gdy Documents jest niedostępne, otwiera okno Udostępnij z kopią w cache", async () => {
    writeFile
      .mockRejectedValueOnce(new Error("permission"))
      .mockRejectedValueOnce(new Error("permission"))
      .mockResolvedValueOnce({ uri: "file:///data/cache/kopia.json" });
    share.mockResolvedValue({});

    const result = await shareOrDownloadBlob(new Blob(["{}"]), "kopia.json", "Kopia");

    expect(writeFile.mock.calls[2][0]).toMatchObject({ path: "kopia.json", directory: "CACHE" });
    expect(share).toHaveBeenCalledWith({ title: "Kopia", dialogTitle: "Kopia", files: ["file:///data/cache/kopia.json"] });
    expect(result).toEqual({ shared: true });
  });

  it("anulowanie okna Udostępnij zwraca cancelled zamiast błędu", async () => {
    writeFile.mockRejectedValueOnce(new Error("x")).mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce({ uri: "u" });
    share.mockRejectedValue(new Error("Share canceled"));

    await expect(shareOrDownloadBlob(new Blob(["{}"]), "k.json", "K")).resolves.toEqual({ shared: false, cancelled: true });
  });

  it("downloadFile (CSV) na Androidzie też idzie przez zapis natywny", async () => {
    writeFile.mockResolvedValue({ uri: "u" });
    downloadFile("a,b", "raport.csv", "text/csv");
    await vi.waitFor(() => expect(writeFile).toHaveBeenCalled());
    expect(writeFile.mock.calls[0][0].path).toBe("Saldo/raport.csv");
  });

  it("nazwa pliku z nazwą profilu nie tworzy podkatalogu", () => {
    expect(sanitizeFileName("saldo-Dom/Firma-transakcje.csv")).toBe("saldo-Dom_Firma-transakcje.csv");
  });

  it("selektor pliku kopii nie filtruje typu na Androidzie, a w przeglądarce tak", () => {
    expect(backupFileAccept(".json")).toBeUndefined();
    native.isNative = false;
    expect(backupFileAccept(".json")).toBe(".json");
  });

  it("w przeglądarce nie używa wtyczek Capacitora", async () => {
    native.isNative = false;
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await shareOrDownloadBlob(new Blob(["x"]), "a.json", "A");
    expect(writeFile).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });

  it("base64 dla dużego pliku binarnego jest bezstratne", async () => {
    const bytes = new Uint8Array(100_000).map((_, i) => i % 256);
    const b64 = await blobToBase64(new Blob([bytes]));
    expect(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))).toEqual(bytes);
  });
});
