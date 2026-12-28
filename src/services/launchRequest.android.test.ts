// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ take: vi.fn(), addListener: vi.fn() }));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => "android" }, registerPlugin: () => native }));

import { takeLaunchRequest, watchLaunchRequests } from "./launchRequest";

beforeEach(() => vi.resetAllMocks());

describe("prośba, z którą otwarto Saldo", () => {
  it("zwykłe otwarcie nic nie uruchamia", async () => {
    native.take.mockResolvedValue({});
    expect(await takeLaunchRequest()).toBeNull();
  });

  it("odtwarza plik bajt w bajt, także z polskimi znakami w starym kodowaniu", async () => {
    const bytes = [0xb9, 0xe6, 0x3b, 0x31, 0x00, 0xff];
    native.take.mockResolvedValue({ kind: "file", name: "historia", mimeType: "text/csv", data: btoa(String.fromCharCode(...bytes)) });
    const request = await takeLaunchRequest();
    if (request?.kind !== "file") throw new Error("oczekiwano pliku");
    expect(request.file.name).toBe("historia.csv");
    expect(request.file.size).toBe(bytes.length);
    const read = await new Promise<ArrayBuffer>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.readAsArrayBuffer(request.file);
    });
    expect([...new Uint8Array(read)]).toEqual(bytes);
  });

  it("obsługuje prośbę ze startu i tę, która przyszła później", async () => {
    let notify = () => {};
    native.addListener.mockImplementation(async (_event: string, listener: () => void) => { notify = listener; return { remove: vi.fn() }; });
    native.take.mockResolvedValue({ kind: "expense" });
    const onRequest = vi.fn();
    watchLaunchRequests(onRequest, vi.fn());
    await vi.waitFor(() => expect(onRequest).toHaveBeenCalledTimes(1));
    notify();
    await vi.waitFor(() => expect(onRequest).toHaveBeenCalledTimes(2));
  });

  it("mówi, czemu plik nie pasuje", async () => {
    native.addListener.mockResolvedValue({ remove: vi.fn() });
    native.take.mockResolvedValue({ kind: "file", name: "zdjecie.jpg", mimeType: "image/jpeg", data: "" });
    const onRequest = vi.fn();
    const onError = vi.fn();
    watchLaunchRequests(onRequest, onError);
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(expect.stringContaining("inny format")));
    expect(onRequest).not.toHaveBeenCalled();
  });
});
