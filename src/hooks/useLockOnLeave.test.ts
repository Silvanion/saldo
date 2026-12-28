// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PresenceHandlers } from "../services/appPresence";

const presence = vi.hoisted(() => ({ handlers: null as PresenceHandlers | null }));
vi.mock("../services/appPresence", () => ({
  watchPresence: (handlers: PresenceHandlers) => {
    presence.handlers = handlers;
    return () => { presence.handlers = null; };
  }
}));

import { useLockOnLeave } from "./useLockOnLeave";

const MINUTE = 60_000;

describe("useLockOnLeave", () => {
  const onLock = vi.fn();
  const watch = (limitMs: number, isEnabled = true) => renderHook(() => useLockOnLeave({ isEnabled, limitMs, onLock }));
  const leave = (ownScreen = false) => presence.handlers!.left!({ ownScreen });
  const comeBack = (awayMs: number, ownScreen = false) => presence.handlers!.returned!({ ownScreen, awayMs });

  beforeEach(() => { vi.useFakeTimers(); onLock.mockReset(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("„Od razu” blokuje już przy zejściu z ekranu", () => {
    watch(0);
    leave();
    expect(onLock).toHaveBeenCalledOnce();
  });

  it("blokuje w tle po upływie limitu", () => {
    watch(MINUTE);
    leave();
    vi.advanceTimersByTime(MINUTE - 1);
    expect(onLock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onLock).toHaveBeenCalledOnce();
  });

  it("blokuje przy powrocie, gdy system zatrzymał odliczanie", () => {
    watch(MINUTE);
    leave();
    comeBack(MINUTE);
    expect(onLock).toHaveBeenCalledOnce();
  });

  it("szybki powrót nie blokuje, także później", () => {
    watch(MINUTE);
    leave();
    comeBack(MINUTE - 1);
    vi.advanceTimersByTime(10 * MINUTE);
    expect(onLock).not.toHaveBeenCalled();
  });

  it("wybór pliku nie blokuje od razu, ale po 5 minutach już tak", () => {
    watch(0);
    leave(true);
    comeBack(4 * MINUTE, true);
    expect(onLock).not.toHaveBeenCalled();
    leave(true);
    comeBack(5 * MINUTE, true);
    expect(onLock).toHaveBeenCalledOnce();
  });

  it("bez skarbca nic nie obserwuje, a po odmontowaniu nie blokuje", () => {
    watch(0, false);
    expect(presence.handlers).toBeNull();
    const { unmount } = watch(MINUTE);
    leave();
    unmount();
    vi.advanceTimersByTime(10 * MINUTE);
    expect(onLock).not.toHaveBeenCalled();
  });
});
