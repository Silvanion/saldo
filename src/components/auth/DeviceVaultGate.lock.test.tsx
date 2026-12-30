/**
 * @vitest-environment jsdom
 *
 * Blokada otwartego skarbca na prawdziwych hookach stanu i bezpieczeństwa. Wcześniej lockSession kasował klucz,
 * ale aplikacja zostawała na ekranie z jawnymi danymi, a każdy następny zapis przepadał.
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, render, screen, fireEvent, cleanup } from "@testing-library/react";
import React from "react";
import { DeviceVaultGate } from "./DeviceVaultGate";
import { useVaultLock } from "./VaultLockContext";
import { VaultPinForm } from "../settings/VaultPinForm";
import type { DeviceKeyStore, DeviceKeyResult } from "../../services/deviceKey";
import * as localDb from "../../services/localDb";
import { createDeviceVault, lockVault, openVaultState, unlockVaultWithDevice } from "../../services/vaultV2";
import { hasMasterKey, isVaultMode, setVaultMode } from "../../services/masterKey";
import { useBudgetState } from "../../hooks/useBudgetState";
import { useProfileSecurity } from "../../hooks/useProfileSecurity";

const PIN = "482193";

function fakeStore(): DeviceKeyStore {
  let secret: Uint8Array | null = null;
  let pin: string | undefined;
  return {
    kind: "electron",
    async status() { return { available: true, enrolled: !!secret, pinSet: !!pin, lockoutUntil: null }; },
    async enroll(o) { secret = crypto.getRandomValues(new Uint8Array(32)); pin = o?.pin; return { ok: true, secret: new Uint8Array(secret) }; },
    async unlock(o): Promise<DeviceKeyResult> {
      if (!secret) return { ok: false, error: "NOT_ENROLLED" };
      if (pin && o?.pin !== pin) return { ok: false, error: "INVALID_PIN", lockoutUntil: null };
      return { ok: true, secret: new Uint8Array(secret) };
    },
    async setPin(o): Promise<DeviceKeyResult> {
      if (pin && o.pin !== pin) return { ok: false, error: "INVALID_PIN", lockoutUntil: null };
      pin = o.newPin ?? undefined;
      return { ok: true };
    },
    async remove() { secret = null; }
  };
}

let addTransaction: (name: string) => Promise<void>;

function MiniApp() {
  const { state, saveState } = useBudgetState();
  const activeProfile = state.profiles[0] ?? null;
  const { lockSession } = useProfileSecurity({ state, activeProfile, saveState });
  const { canLock } = useVaultLock();
  addTransaction = (name) => saveState({
    ...state,
    profiles: state.profiles.map((p) => ({ ...p, transactions: [...p.transactions, { ...p.transactions[0], id: name, name }] }))
  });
  return (
    <div>
      <p>{canLock ? "MOŻNA ZABLOKOWAĆ" : "BEZ BLOKADY"}</p>
      <ul>{activeProfile?.transactions.map((t) => <li key={t.id}>{t.name}</li>)}</ul>
      <button onClick={() => void lockSession()}>zablokuj</button>
      <VaultPinForm showToast={() => {}} />
    </div>
  );
}

const seed = () => localDb.saveState({
  profiles: [{ id: "p1", name: "Rodzina", kind: "personal", pinHash: "", transactions: [{ id: "t1", name: "TAJNE", amount: 1, type: "expense", category: "Inne", isoDate: "2026-12-01" }],
    payments: [], goals: [], investments: [], budgets: {} }],
  activeProfileId: "p1", schemaVersion: 1, updatedAt: "2026-12-01T00:00:00.000Z"
} as any);

const mountGate = (store: DeviceKeyStore) =>
  render(<DeviceVaultGate enabledOverride storeOverride={store} writeBackupOverride={async () => ({ ok: true })}><MiniApp /></DeviceVaultGate>);

const unlock = async () => {
  await screen.findByText("Odblokuj Saldo");
  fireEvent.change(screen.getByLabelText("PIN"), { target: { value: PIN } });
  fireEvent.click(screen.getByText("Odblokuj"));
  await screen.findByText("TAJNE");
};

const namesOnDisk = async () => (await openVaultState((await localDb.loadState())!)).state.profiles[0].transactions.map((t) => t.name);

describe("blokada otwartego skarbca", () => {
  beforeEach(async () => { lockVault(); setVaultMode(false); await localDb.clearState(); localStorage.clear(); await seed(); });
  afterEach(() => { cleanup(); lockVault(); setVaultMode(false); delete (window as any).electronAPI; });

  it("blokada systemu chowa dane, kasuje klucz i wraca do PIN-u, a po odblokowaniu zapis działa", async () => {
    let systemLock: () => void = () => {};
    (window as any).electronAPI = { onSystemLock: (cb: () => void) => { systemLock = cb; return () => {}; } };
    const store = fakeStore();
    await createDeviceVault(store, { pin: PIN });
    lockVault();
    mountGate(store);
    await unlock();
    expect(screen.getByText("MOŻNA ZABLOKOWAĆ")).toBeTruthy();

    act(() => systemLock());
    expect(screen.queryByText("TAJNE")).toBeNull(); // znika od razu, zanim skończą się zapisy
    await screen.findByText("Odblokuj Saldo");
    expect(hasMasterKey()).toBe(false);
    expect(isVaultMode()).toBe(true); // spóźniony zapis nie może trafić na dysk jawnie

    await unlock();
    await act(async () => { await addTransaction("PO ODBLOKOWANIU"); });
    expect(screen.getByText("PO ODBLOKOWANIU")).toBeTruthy();
    expect(await namesOnDisk()).toEqual(["TAJNE", "PO ODBLOKOWANIU"]);
  });

  it("zapis rozpoczęty tuż przed blokadą nie przepada", async () => {
    const store = fakeStore();
    await createDeviceVault(store, { pin: PIN });
    lockVault();
    mountGate(store);
    await unlock();

    let saving!: Promise<void>;
    act(() => {
      saving = addTransaction("W OSTATNIEJ CHWILI");
      fireEvent.click(screen.getByText("zablokuj"));
    });
    await act(async () => { await saving; });
    await screen.findByText("Odblokuj Saldo");
    expect(hasMasterKey()).toBe(false);

    await unlock();
    expect(await screen.findByText("W OSTATNIEJ CHWILI")).toBeTruthy();
  });

  it("skarbiec bez PIN-u: blokada niczego nie zmienia i zapis dalej działa", async () => {
    const store = fakeStore();
    await createDeviceVault(store);
    lockVault();
    mountGate(store);
    await screen.findByText("TAJNE");
    expect(screen.getByText("BEZ BLOKADY")).toBeTruthy();

    await act(async () => { fireEvent.click(screen.getByText("zablokuj")); });
    await act(async () => { await addTransaction("PO BLOKADZIE"); });
    lockVault();
    await unlockVaultWithDevice(store);
    expect(await namesOnDisk()).toEqual(["TAJNE", "PO BLOKADZIE"]);
  });

  it("PIN ustawiony później włącza blokadę, a zdjęcie wymaga obecnego PIN-u", async () => {
    const store = fakeStore();
    await createDeviceVault(store);
    lockVault();
    mountGate(store);
    await screen.findByText("TAJNE");

    fireEvent.click(screen.getByText("Ustaw PIN do Saldo"));
    fireEvent.change(screen.getByLabelText(/^Nowy PIN/), { target: { value: PIN } });
    fireEvent.change(screen.getByLabelText("Powtórz nowy PIN"), { target: { value: PIN } });
    fireEvent.click(screen.getByText("Zapisz PIN"));
    await screen.findByText("MOŻNA ZABLOKOWAĆ");
    fireEvent.click(screen.getByText("zablokuj"));
    await unlock();

    fireEvent.click(screen.getByText("Zdejmij PIN"));
    fireEvent.change(screen.getByLabelText("Obecny PIN"), { target: { value: "000000" } });
    fireEvent.click(screen.getByText("Zdejmij PIN"));
    expect((await screen.findByRole("alert")).textContent).toBe("Nieprawidłowy PIN.");
    fireEvent.change(screen.getByLabelText("Obecny PIN"), { target: { value: PIN } });
    fireEvent.click(screen.getByText("Zdejmij PIN"));
    await screen.findByText("BEZ BLOKADY");
  });
});
