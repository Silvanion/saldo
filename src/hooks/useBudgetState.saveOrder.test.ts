// @vitest-environment jsdom
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
import "fake-indexeddb/auto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { useBudgetState } from "./useBudgetState";
import * as localDb from "../services/localDb";

vi.mock("firebase/firestore", async (importOriginal) => {
  const actual = await importOriginal<any>();
  return { ...actual, doc: vi.fn(), getDoc: vi.fn(), setDoc: vi.fn(), onSnapshot: vi.fn(() => vi.fn()) };
});
vi.mock("../firebase", () => ({ isFirebaseConfigured: false, db: null, auth: null }));

// Pierwszy zapis „szyfruje się” dłużej niż drugi (np. profil z PIN-em). Kontrolujemy to ręcznie.
const gates: Array<() => void> = [];
vi.mock("../services/crypto", async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    prepareStateForRemoteSave: vi.fn(async (state: any) => {
      if (state.activeProfileId === "starszy") await new Promise<void>((resolve) => gates.push(resolve));
      return state;
    })
  };
});

const makeState = (activeProfileId: string): any => ({
  schemaVersion: 1,
  updatedAt: new Date().toISOString(),
  activeProfileId,
  profiles: []
});

function mount() {
  const result: { current: ReturnType<typeof useBudgetState> | null } = { current: null };
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  function T() { result.current = useBudgetState(null); return null; }
  act(() => { root.render(createElement(T)); });
  return result as { current: ReturnType<typeof useBudgetState> };
}

describe("kolejność zapisów lokalnych", () => {
  beforeEach(async () => {
    localStorage.clear();
    gates.length = 0;
    await localDb.clearState();
  });

  it("starszy zapis, który skończy przygotowanie później, nie nadpisuje nowszego (UI ani dysku)", async () => {
    const hook = mount();
    let older!: Promise<void>;
    await act(async () => {
      older = hook.current.saveState(makeState("starszy"));
      await hook.current.saveState(makeState("nowszy"));
    });
    expect(hook.current.state.activeProfileId).toBe("nowszy");

    await act(async () => {
      gates.forEach((release) => release());
      await older;
    });

    expect(hook.current.state.activeProfileId).toBe("nowszy");
    expect(JSON.parse(localStorage.getItem(localDb.LOCAL_STORAGE_KEY_V2)!).activeProfileId).toBe("nowszy");
    expect((await localDb.loadStateFromIDBOnly())?.activeProfileId).toBe("nowszy");
  });
});
