/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { files, saveBlobNative } = vi.hoisted(() => ({
  files: new Map<string, string>(),
  saveBlobNative: vi.fn(async (_blob: Blob, name: string) => ({ shared: false, savedTo: `Documents/Saldo/${name}` }))
}));
vi.mock("../utils/nativeFileSave", () => ({ saveBlobNative }));
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Data: "DATA" },
  Encoding: { UTF8: "utf8" },
  Filesystem: {
    async writeFile(o: { path: string; data: string; directory: string }) {
      expect(o.directory).toBe("DATA"); // nigdy pamięć współdzielona
      files.set(o.path, o.data);
    },
    async readFile(o: { path: string }) { return { data: files.get(o.path) }; },
    async readdir(o: { path: string }) {
      const names = [...files.keys()].filter((k) => k.startsWith(`${o.path}/`)).map((k) => ({ name: k.slice(o.path.length + 1) }));
      if (names.length === 0) throw new Error("Directory does not exist");
      return { files: names };
    },
    async deleteFile(o: { path: string }) { files.delete(o.path); }
  }
}));

import { deletePreVaultBackups, exportPreVaultBackup, hasPreVaultBackup, keepPreVaultBackup, purgePreVaultBackups, writePreVaultBackup } from "./preVaultBackup";

describe("kopia sprzed szyfrowania na Androidzie", () => {
  beforeEach(() => { files.clear(); localStorage.clear(); saveBlobNative.mockClear(); });

  it("zapisuje się w prywatnym katalogu i znika przy sprzątaniu", async () => {
    expect(await hasPreVaultBackup()).toBe(false);
    expect(await writePreVaultBackup("{}")).toEqual({ ok: true });
    expect(await hasPreVaultBackup()).toBe(true);
    await purgePreVaultBackups();
    expect(await hasPreVaultBackup()).toBe(false);
  });

  it("po nieudanej migracji sprzątanie jej nie rusza, a reset urządzenia tak", async () => {
    await writePreVaultBackup("{}");
    keepPreVaultBackup(true);
    await purgePreVaultBackups();
    expect(await hasPreVaultBackup()).toBe(true);
    await deletePreVaultBackups();
    expect(await hasPreVaultBackup()).toBe(false);
  });

  it("eksport oddaje najstarszą kopię", async () => {
    files.set("pre-vault/saldo-przed-szyfrowaniem-2.json", "nowsza");
    files.set("pre-vault/saldo-przed-szyfrowaniem-1.json", "pierwsza");
    await exportPreVaultBackup();
    expect(saveBlobNative.mock.calls[0][1]).toBe("saldo-przed-szyfrowaniem-1.json");
  });
});
