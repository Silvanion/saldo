// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { trackSave, hasPendingSaves, waitForPendingSaves, installUnloadGuard } from "./pendingSaves";

function deferred() {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function fireBeforeUnload(): BeforeUnloadEvent {
  const event = new Event("beforeunload", { cancelable: true }) as BeforeUnloadEvent;
  window.dispatchEvent(event);
  return event;
}

describe("pendingSaves", () => {
  let uninstall: () => void = () => undefined;
  afterEach(() => {
    uninstall();
    delete (window as any).electronAPI;
  });

  it("liczy trwające zapisy, także zakończone błędem", async () => {
    const a = deferred();
    const b = deferred();
    const ta = trackSave(a.promise);
    const tb = trackSave(b.promise).catch(() => undefined);
    expect(hasPendingSaves()).toBe(true);
    a.resolve();
    await ta;
    expect(hasPendingSaves()).toBe(true);
    b.reject(new Error("x"));
    await tb;
    expect(hasPendingSaves()).toBe(false);
  });

  it("waitForPendingSaves czeka także na zapis rozpoczęty w trakcie czekania", async () => {
    const a = deferred();
    const b = deferred();
    void trackSave(a.promise);
    let done = false;
    const waiting = waitForPendingSaves().then(() => { done = true; });
    void trackSave(b.promise);
    a.resolve();
    await a.promise; await Promise.resolve();
    expect(done).toBe(false);
    b.resolve();
    await waiting;
    expect(done).toBe(true);
  });

  it("web: beforeunload jest wstrzymywany tylko w trakcie zapisu", async () => {
    uninstall = installUnloadGuard();
    expect(fireBeforeUnload().defaultPrevented).toBe(false);
    const a = deferred();
    const t = trackSave(a.promise);
    expect(fireBeforeUnload().defaultPrevented).toBe(true);
    a.resolve();
    await t;
    expect(fireBeforeUnload().defaultPrevented).toBe(false);
  });

  it("Electron: brak beforeunload (zamknięcie obsługuje proces główny), ale jest funkcja flush", async () => {
    (window as any).electronAPI = {};
    uninstall = installUnloadGuard();
    const a = deferred();
    const t = trackSave(a.promise);
    expect(fireBeforeUnload().defaultPrevented).toBe(false);
    let flushed = false;
    const flush = (window as any).__saldoFlushPendingSaves().then(() => { flushed = true; });
    await Promise.resolve();
    expect(flushed).toBe(false);
    a.resolve();
    await t; await flush;
    expect(flushed).toBe(true);
  });
});
