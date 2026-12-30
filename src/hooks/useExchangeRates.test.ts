/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useExchangeRates, useRatesKey } from "./useExchangeRates";
import { RATES_CACHE_KEY } from "../services/currencyService";

describe("useExchangeRates", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.removeItem(RATES_CACHE_KEY);
  });

  it("nie łączy się z NBP, gdy profil nie potrzebuje kursów", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useExchangeRates(false));
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.source).toBe("fallback");
  });

  it("pobiera tabelę NBP, gdy profil ma waluty obce, i zwraca jej datę", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ table: "A", no: "240/A/NBP/2026", effectiveDate: "2026-12-11", rates: [{ currency: "euro", code: "EUR", mid: 4.21 }] }]
    });
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useExchangeRates(true));
    await waitFor(() => expect(result.current.source).toBe("nbp"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.effectiveDate).toBe("2026-12-11");
  });

  it("offline zostaje przy kursach przybliżonych bez błędu", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const { result } = renderHook(() => useExchangeRates(true));
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.source).toBe("fallback");
  });
});

describe("useRatesKey", () => {
  it("nie montuje widoków od nowa, dopóki otwarte jest okno", () => {
    vi.useFakeTimers();
    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    const { result, rerender, unmount } = renderHook(({ tableNo }: { tableNo: string | null }) => useRatesKey({ source: "nbp", effectiveDate: null, tableNo }), {
      initialProps: { tableNo: null as string | null }
    });
    rerender({ tableNo: "1/A" });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(result.current).toBe("fallback");
    dialog.remove();
    act(() => { vi.advanceTimersByTime(500); });
    expect(result.current).toBe("1/A");
    unmount();
    vi.useRealTimers();
  });
});
