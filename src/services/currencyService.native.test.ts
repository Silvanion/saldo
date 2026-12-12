import { describe, it, expect, vi, beforeEach } from "vitest";

const httpGet = vi.fn();
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true },
  CapacitorHttp: { get: (...args: unknown[]) => httpGet(...args) },
}));

import { fetchNbpRates, NBP_API_URL } from "./currencyService";

const table = [{ table: "A", no: "240/A/NBP/2026", effectiveDate: "2026-12-11", rates: [{ currency: "euro", code: "EUR", mid: 4.2134 }] }];

describe("fetchNbpRates na Androidzie (Capacitor)", () => {
  beforeEach(() => {
    httpGet.mockReset();
    const store: Record<string, string> = {};
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; },
    });
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("fetch nie powinien być użyty na Androidzie"); }));
  });

  it("pobiera tabelę natywnym HTTP, bez zależności od CORS", async () => {
    httpGet.mockResolvedValue({ status: 200, data: table, headers: {}, url: NBP_API_URL });
    const result = await fetchNbpRates();
    expect(httpGet).toHaveBeenCalledWith({ url: NBP_API_URL, headers: { Accept: "application/json" } });
    expect(result.rates.EUR).toBe(4.2134);
    expect(result.effectiveDate).toBe("2026-12-11");
  });

  it("parsuje odpowiedź zwróconą jako tekst", async () => {
    httpGet.mockResolvedValue({ status: 200, data: JSON.stringify(table), headers: {}, url: NBP_API_URL });
    expect((await fetchNbpRates()).tableNo).toBe("240/A/NBP/2026");
  });

  it("zgłasza błąd przy statusie innym niż 2xx", async () => {
    httpGet.mockResolvedValue({ status: 503, data: "", headers: {}, url: NBP_API_URL });
    await expect(fetchNbpRates()).rejects.toThrow("NBP API error: HTTP 503");
  });
});
