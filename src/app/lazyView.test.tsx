// @vitest-environment jsdom
import React, { Suspense } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { lazyView, preloadViewsWhenIdle } from "./lazyView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("lazyView", () => {
  it("po wczytaniu w tle rysuje widok od razu, bez ekranu ładowania", async () => {
    vi.stubGlobal("requestIdleCallback", (run: () => void) => { run(); return 1; });
    vi.stubGlobal("cancelIdleCallback", () => undefined);
    const load = vi.fn(async () => ({ name }: { name: string }) => <p>Widok {name}</p>);
    const View = lazyView(load);
    const stop = preloadViewsWhenIdle();
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    await Promise.resolve();
    await Promise.resolve();

    render(<Suspense fallback={<p>Ładowanie</p>}><View name="Plan" /></Suspense>);
    expect(screen.queryByText("Ładowanie")).toBeNull();
    expect(screen.getByText("Widok Plan")).toBeTruthy();
    stop();
  });

  it("bez wczytania w tle pokazuje ekran ładowania, a potem widok", async () => {
    const View = lazyView(async () => () => <p>Widok</p>);
    render(<Suspense fallback={<p>Ładowanie</p>}><View /></Suspense>);
    expect(screen.getByText("Ładowanie")).toBeTruthy();
    expect(await screen.findByText("Widok")).toBeTruthy();
  });
});
