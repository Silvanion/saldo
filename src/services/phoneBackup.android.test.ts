// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({ status: vi.fn(), choose: vi.fn(), clear: vi.fn(), write: vi.fn(), read: vi.fn() }));
const share = vi.hoisted(() => vi.fn());
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => "android", isNativePlatform: () => true }, registerPlugin: () => native }));
vi.mock("../utils/nativeFileSave", () => ({ shareJsonNative: share }));
const buildAutoBackupJson = vi.hoisted(() => vi.fn());
vi.mock("./vaultBackup", () => ({ buildAutoBackupJson }));

import { choosePhoneBackupFolder, forgetPhoneBackups, getBackupReminder, getLastSentAt, getPhoneBackupStatus, sendBackupOutsidePhone, snoozeBackupReminder, writePhoneBackup } from "./phoneBackup";

const encrypted = JSON.stringify({ profiles: [{ id: "a", encryptedPayload: "x" }], vaultRecovery: { v: 2 } });
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  native.status.mockResolvedValue({ folder: "Pamięć telefonu/Kopie" });
  buildAutoBackupJson.mockResolvedValue(encrypted);
});

describe("kopie na telefonie", () => {
  it("nic nie zapisuje, dopóki nie wybrano folderu", async () => {
    native.status.mockResolvedValue({});
    await writePhoneBackup();
    expect(native.write).not.toHaveBeenCalled();
  });

  it("od razu po wyborze folderu zapisuje pierwszą kopię", async () => {
    await choosePhoneBackupFolder();
    expect(native.write).toHaveBeenCalledWith({ json: encrypted });
  });

  it("nie wypuszcza poza aplikację jawnych danych", async () => {
    buildAutoBackupJson.mockResolvedValue(JSON.stringify({ profiles: [{ id: "a", encryptedPayload: "x" }, { id: "b", name: "jawny" }] }));
    await expect(writePhoneBackup()).rejects.toThrow(/tylko zaszyfrowane/);
    await expect(sendBackupOutsidePhone()).rejects.toThrow(/tylko zaszyfrowane/);
    expect(native.write).not.toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();
  });

  it("pamięta nieudany zapis do następnego udanego", async () => {
    native.write.mockRejectedValueOnce(new Error("Brak miejsca."));
    await expect(writePhoneBackup()).rejects.toThrow("Brak miejsca.");
    expect(getBackupReminder(await getPhoneBackupStatus())).toBe("failed");
    await writePhoneBackup();
    expect((await getPhoneBackupStatus()).error).toBeUndefined();
  });

  it("liczy kopię jako wysłaną tylko wtedy, gdy wybrano aplikację", async () => {
    share.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect(await sendBackupOutsidePhone()).toBe(false);
    expect(getLastSentAt()).toBeNull();
    const now = new Date(2026, 11, 28, 10);
    await sendBackupOutsidePhone(now);
    expect(getLastSentAt()).toEqual(now);
    expect(share).toHaveBeenLastCalledWith(encrypted, "saldo-kopia-2026-12-28.json", expect.any(String));
  });

  it("przypomina o folderze, potem co 30 dni o kopii poza telefonem", async () => {
    const now = new Date(2026, 11, 28, 10);
    expect(getBackupReminder({}, now.getTime())).toBe("noFolder");
    expect(getBackupReminder({ folder: "x" }, now.getTime())).toBe("notSent");
    expect(getBackupReminder({ folder: "x", outsidePhone: true }, now.getTime())).toBeNull();
    share.mockResolvedValue(true);
    await sendBackupOutsidePhone(now);
    expect(getBackupReminder({ folder: "x" }, now.getTime() + 29 * DAY)).toBeNull();
    expect(getBackupReminder({ folder: "x" }, now.getTime() + 31 * DAY)).toBe("notSent");
  });

  it("odkłada przypomnienie na tydzień, ale błędu zapisu nie ukrywa", () => {
    const now = Date.now();
    snoozeBackupReminder(now);
    expect(getBackupReminder({}, now + 6 * DAY)).toBeNull();
    expect(getBackupReminder({ folder: "x", error: "Folder jest niedostępny." }, now)).toBe("failed");
    expect(getBackupReminder({}, now + 8 * DAY)).toBe("noFolder");
  });

  it("czyszczenie urządzenia odłącza folder i zapomina daty", async () => {
    share.mockResolvedValue(true);
    await sendBackupOutsidePhone();
    await forgetPhoneBackups();
    expect(native.clear).toHaveBeenCalled();
    expect(getLastSentAt()).toBeNull();
  });
});
