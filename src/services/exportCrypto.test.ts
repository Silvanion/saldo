// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { encryptExport, decryptExport, isEncryptedExport, plaintextStateForExport, ExportCryptoError } from "./exportCrypto";
import { activeKeys, deriveKeyFromPin, encryptProfile } from "./crypto";
import { MIN_KDF_ITERATIONS, DEFAULT_KDF_ITERATIONS } from "./cryptoV2";
import type { AppState, Profile } from "../types";

const PW = "bardzo dlugie haslo eksportu";
const FAST = { iterations: MIN_KDF_ITERATIONS };
const profile = (id: string, extra: Partial<Profile> = {}): Profile => ({
  id, name: `Profil ${id}`, kind: "personal",
  transactions: [{ id: `t-${id}`, name: `TAJNE-${id}`, amount: 5, type: "expense", category: "Inne", isoDate: "2026-12-01" }],
  payments: [], goals: [], investments: [], budgets: {}, recurringRules: [], transactionRules: [], settlements: [], accounts: [],
  smartRules: [], debts: [], debtPayoffScenarios: [], ...extra
} as unknown as Profile);
const st = (profiles: Profile[]): AppState => ({ profiles, activeProfileId: profiles[0].id, schemaVersion: 1, updatedAt: "x", lastModifiedBy: "t", driveFileId: null, recurringRules: [], transactionRules: [] } as unknown as AppState);

describe("eksport zaszyfrowany hasłem", () => {
  beforeEach(() => { for (const k of Object.keys(activeKeys)) delete activeKeys[k]; });

  it("szyfruje cały stan, w pliku nie ma jawnych danych, a hasło odtwarza dane", async () => {
    const json = await encryptExport(st([profile("a"), profile("b")]), PW, FAST);
    expect(json).not.toContain("TAJNE");
    expect(json).not.toContain("Profil a");
    const parsed = JSON.parse(json);
    expect(isEncryptedExport(parsed)).toBe(true);
    const back = await decryptExport(parsed, PW);
    expect(back.profiles.map((p) => p.transactions[0].name)).toEqual(["TAJNE-a", "TAJNE-b"]);
  });

  it("domyślnie 600 000 iteracji PBKDF2", async () => {
    const parsed = JSON.parse(await encryptExport(st([profile("a")]), PW));
    expect(parsed.kdf.iter).toBe(DEFAULT_KDF_ITERATIONS);
  });

  it("złe hasło i zmieniony plik są odrzucane", async () => {
    const parsed = JSON.parse(await encryptExport(st([profile("a")]), PW, FAST));
    await expect(decryptExport(parsed, PW + "x")).rejects.toMatchObject({ code: "WRONG_PASSWORD" });
    const tampered = { ...parsed, data: parsed.data.slice(0, -4) + "AAAA" };
    await expect(decryptExport(tampered, PW)).rejects.toMatchObject({ code: "WRONG_PASSWORD" });
    await expect(decryptExport({ ...parsed, kdf: { ...parsed.kdf, iter: 10 } }, PW)).rejects.toMatchObject({ code: "INVALID_FILE" });
  });

  it("za krótkie hasło jest odrzucane", async () => {
    await expect(encryptExport(st([profile("a")]), "1234")).rejects.toMatchObject({ code: "WEAK_PASSWORD" });
  });

  it("zablokowany profil z PIN-em blokuje eksport (inaczej trafiłby do pliku pusty)", async () => {
    const key = await deriveKeyFromPin("4821", "s");
    const locked = { ...(await encryptProfile(profile("p", { pinHash: "h", salt: "s" }), key)) };
    expect(() => plaintextStateForExport(st([profile("a"), locked]))).toThrow(ExportCryptoError);
    activeKeys["p"] = key; // odblokowany: dane są w pamięci
    const unlocked = { ...profile("p", { pinHash: "h", salt: "s", encryptedPayload: locked.encryptedPayload }) };
    const out = plaintextStateForExport(st([profile("a"), unlocked]));
    expect(out.profiles[1].pinHash).toBe("");
    expect(out.profiles[1].encryptedPayload).toBeUndefined();
    expect(out.profiles[1].transactions[0].name).toBe("TAJNE-p");
  });

  it("nieotwarta koperta v2 blokuje eksport", () => {
    const envelope = profile("v", { cryptoVersion: 2, encryptedPayload: JSON.stringify({ v: 2, iv: "a", data: "b" }), transactions: [] } as any);
    expect(() => plaintextStateForExport(st([envelope]))).toThrow(/Odblokuj/);
  });
});
