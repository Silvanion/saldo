// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { forgetBrowserBackup, getBrowserBackupReminder, markBrowserBackup, requestPersistentStorage } from "../../services/browserStorage";
import { BrowserBackupReminder } from "./BrowserBackupReminder";

const DAY = 24 * 60 * 60 * 1000;
const stubStorage = (persisted: boolean) => {
  const persist = vi.fn(async () => true);
  Object.defineProperty(navigator, "storage", { configurable: true, value: { persisted: async () => persisted, persist } });
  return persist;
};

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  delete window.electronAPI;
});

describe("przypomnienie o kopii w przeglądarce", () => {
  it("pokazuje się bez kopii, prowadzi do kopii i daje się odłożyć na tydzień", () => {
    const onOpenBackup = vi.fn();
    render(<BrowserBackupReminder onOpenBackup={onOpenBackup} />);
    fireEvent.click(screen.getByRole("button", { name: "Zapisz kopię" }));
    expect(onOpenBackup).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Przypomnij za tydzień" }));
    expect(screen.queryByText(/tylko w tej przeglądarce/)).toBeNull();
    expect(getBrowserBackupReminder(Date.now() + 6 * DAY)).toBeNull();
    expect(getBrowserBackupReminder(Date.now() + 8 * DAY)).toBe("never");
  });

  it("po zapisaniu kopii milczy 30 dni, a po wyczyszczeniu urządzenia zaczyna od nowa", () => {
    markBrowserBackup();
    expect(getBrowserBackupReminder()).toBeNull();
    expect(getBrowserBackupReminder(Date.now() + 31 * DAY)).toBe("old");
    forgetBrowserBackup();
    expect(getBrowserBackupReminder()).toBe("never");
  });

  it("nie dotyczy aplikacji na komputer", async () => {
    window.electronAPI = {} as typeof window.electronAPI;
    const persist = stubStorage(false);
    await requestPersistentStorage();
    expect(persist).not.toHaveBeenCalled();
    expect(getBrowserBackupReminder()).toBeNull();
  });
});

describe("trwały zapis", () => {
  it("prosi przeglądarkę tylko wtedy, gdy zapis nie jest jeszcze trwały", async () => {
    const persist = stubStorage(false);
    await requestPersistentStorage();
    expect(persist).toHaveBeenCalledOnce();
    const again = stubStorage(true);
    await requestPersistentStorage();
    expect(again).not.toHaveBeenCalled();
  });
});
