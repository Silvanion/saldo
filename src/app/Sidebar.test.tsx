/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import React from "react";

const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value.toString();
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
  };
})();

if (typeof globalThis.localStorage === "undefined" || typeof globalThis.localStorage.clear !== "function") {
  Object.defineProperty(globalThis, "localStorage", {
    value: localStorageMock,
    writable: true,
  });
}
if (typeof window !== "undefined" && (typeof window.localStorage === "undefined" || typeof window.localStorage.clear !== "function")) {
  Object.defineProperty(window, "localStorage", {
    value: localStorageMock,
    writable: true,
  });
}

const setActiveView = vi.fn();
const openModal = vi.fn();
let activeView = "dashboard";
const isoInDays = (days: number) => getLocalDateIso(new Date(Date.now() + days * 86_400_000));

vi.mock("./providers/AppContext", () => ({
  useApp: () => ({
    activeView,
    setActiveView,
    activeProfile: {
      payments: [
        { status: "Do opłacenia", dueDate: isoInDays(-1) },
        { status: "Opłacono", dueDate: isoInDays(-1) },
        { status: "Do opłacenia", dueDate: isoInDays(30) }
      ]
    },
    openModal
  })
}));

import { getLocalDateIso } from "../utils";
import { BottomNav, SectionTabs, Sidebar } from "./Sidebar";

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  activeView = "dashboard";
});
afterEach(cleanup);

describe("Sidebar", () => {
  it("ma pięć działów oraz Dane i ustawienia, a bieżący jest oznaczony", () => {
    render(<Sidebar isElectron={false} />);
    const labels = [...document.querySelectorAll("nav button")].map((b) => b.textContent!.replace(/\d/g, ""));
    expect(labels).toEqual(["Start", "Transakcje", "Plan", "Majątek", "Analizy", "Dane i ustawienia"]);
    expect(document.getElementById("nav-start")!.getAttribute("aria-current")).toBe("page");
  });

  it("dział z kilkoma widokami otwiera pierwszy z nich i zostaje zaznaczony w pozostałych", () => {
    activeView = "goals";
    render(<Sidebar isElectron={false} />);
    expect(document.getElementById("nav-plan")!.getAttribute("aria-current")).toBe("page");
    fireEvent.click(document.getElementById("nav-plan")!);
    expect(setActiveView).toHaveBeenCalledWith("budget");
    fireEvent.click(document.getElementById("nav-wealth")!);
    expect(setActiveView).toHaveBeenLastCalledWith("netWorth");
  });

  it("przy Planie liczy tylko pilne rachunki, nie wszystkie nieopłacone", () => {
    render(<Sidebar isElectron={false} />);
    expect(screen.getByRole("button", { name: "Plan, pilne rachunki: 1" })).toBeTruthy();
  });

  it("zwija menu do ikon i zapamiętuje stan", () => {
    const { unmount } = render(<Sidebar isElectron={false} />);
    const aside = document.getElementById("sidebar-panel")!;
    expect(aside.getAttribute("data-collapsed")).toBe("false");

    fireEvent.click(screen.getByLabelText("Zwiń menu boczne"));
    expect(aside.getAttribute("data-collapsed")).toBe("true");
    expect(localStorage.getItem("saldo.sidebarCollapsed")).toBe("1");
    expect(document.getElementById("nav-plan")!.getAttribute("title")).toBe("Plan");

    unmount();
    render(<Sidebar isElectron={false} />);
    expect(document.getElementById("sidebar-panel")!.getAttribute("data-collapsed")).toBe("true");
  });

  it("w Electronie zostawia miejsce na przyciski okna także po zwinięciu menu", () => {
    localStorage.setItem("saldo.sidebarCollapsed", "1");
    render(<Sidebar isElectron={true} />);
    expect(document.getElementById("sidebar-panel")!.className).toContain("pt-12");
  });
});

describe("BottomNav", () => {
  it("ma na telefonie tych samych pięć działów", () => {
    activeView = "debts";
    render(<BottomNav />);
    expect(document.querySelectorAll("#bottom-nav button")).toHaveLength(5);
    expect(document.getElementById("bottom-nav-wealth")!.getAttribute("aria-current")).toBe("page");
    fireEvent.click(document.getElementById("bottom-nav-transactions")!);
    expect(setActiveView).toHaveBeenCalledWith("transactions");
  });
});

describe("SectionTabs", () => {
  it("pokazuje zakładki tylko w dziale z kilkoma widokami", () => {
    const { unmount } = render(<SectionTabs />);
    expect(document.querySelector("nav")).toBeNull();
    unmount();

    activeView = "budget";
    render(<SectionTabs />);
    expect(document.getElementById("tab-budget")!.getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "Płatności" }));
    expect(setActiveView).toHaveBeenCalledWith("payments");
  });

  it("w Ustawieniach daje dostęp do listy zmian i zgłoszenia błędu", () => {
    activeView = "help";
    render(<SectionTabs />);
    fireEvent.click(screen.getByRole("button", { name: "Co nowego" }));
    fireEvent.click(screen.getByRole("button", { name: "Zgłoś błąd" }));
    expect(openModal.mock.calls).toEqual([["changelog"], ["bugReport"]]);
  });
});
