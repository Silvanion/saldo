/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const native = vi.hoisted(() => ({ status: vi.fn(), choose: vi.fn(), clear: vi.fn(), write: vi.fn(), read: vi.fn() }));
const platform = vi.hoisted(() => ({ name: "android" }));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => platform.name, isNativePlatform: () => true }, registerPlugin: () => native }));
vi.mock("../../services/vaultBackup", () => ({ buildAutoBackupJson: async () => JSON.stringify({ profiles: [{ encryptedPayload: "x" }] }) }));

import { PhoneBackupReminder } from "../dashboard/PhoneBackupReminder";
import { PhoneBackupCard } from "./PhoneBackupCard";

const backup = { name: "saldo-auto-2026-12-28-100000000.json", date: "2026-12-28", size: 2048 };

afterEach(() => { cleanup(); localStorage.clear(); vi.resetAllMocks(); platform.name = "android"; });

describe("kopie na telefonie: ekran", () => {
  it("poza Androidem nic nie pokazuje", async () => {
    platform.name = "web";
    const { container } = render(<><PhoneBackupCard onRestore={vi.fn()} /><PhoneBackupReminder /></>);
    await Promise.resolve();
    expect(container.innerHTML).toBe("");
    expect(native.status).not.toHaveBeenCalled();
  });

  it("wybór folderu na Starcie od razu zmienia przypomnienie na wysłanie kopii", async () => {
    native.status.mockResolvedValue({});
    native.choose.mockImplementation(async () => { native.status.mockResolvedValue({ folder: "Pamięć telefonu/Kopie", backups: [backup] }); return {}; });
    render(<PhoneBackupReminder />);
    fireEvent.click(await screen.findByRole("button", { name: "Wybierz folder" }));
    expect(await screen.findByText("Wyślij kopię poza telefon")).toBeTruthy();
    expect(native.write).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Przypomnij za tydzień" }));
    await waitFor(() => expect(screen.queryByText("Wyślij kopię poza telefon")).toBeNull());
  });

  it("przekazuje wybraną kopię do podglądu importu", async () => {
    native.status.mockResolvedValue({ folder: "Pamięć telefonu/Kopie", backups: [backup] });
    native.read.mockResolvedValue({ json: "{}" });
    const onRestore = vi.fn();
    render(<PhoneBackupCard onRestore={onRestore} />);
    fireEvent.click(await screen.findByRole("button", { name: "Przywróć kopię z 2026-12-28" }));
    await waitFor(() => expect(onRestore).toHaveBeenCalledWith("{}"));
    expect(native.read).toHaveBeenCalledWith({ name: backup.name });
  });

  it("pokazuje powód, gdy folder zniknął", async () => {
    native.status.mockResolvedValue({ folder: "Karta pamięci/Kopie", error: "Folder jest niedostępny." });
    render(<PhoneBackupCard onRestore={vi.fn()} />);
    expect((await screen.findByRole("alert")).textContent).toContain("Folder jest niedostępny.");
  });
});
