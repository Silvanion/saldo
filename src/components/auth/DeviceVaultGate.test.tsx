/**
 * @vitest-environment jsdom
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import React from "react";
import { DeviceVaultGate } from "./DeviceVaultGate";
import type { DeviceKeyStore, DeviceKeyResult } from "../../services/deviceKey";
import * as localDb from "../../services/localDb";
import { lockVault, createDeviceVault, createVault, decryptProfileV2 } from "../../services/vaultV2";
import { deriveKeyFromPin, encryptProfile } from "../../services/crypto";
import { hashPin } from "../../utils/security";
import { isVaultMode, setVaultMode } from "../../services/masterKey";

function fakeStore(opts: { available?: boolean } = {}) {
  let secret: Uint8Array | null = null;
  let pin: string | undefined;
  const store: DeviceKeyStore & { wipe(): void } = {
    kind: "electron",
    async status() { return { available: opts.available ?? true, enrolled: !!secret, pinSet: !!pin, lockoutUntil: null }; },
    async enroll(o) { secret = crypto.getRandomValues(new Uint8Array(32)); pin = o?.pin; return { ok: true, secret: new Uint8Array(secret) }; },
    async unlock(o): Promise<DeviceKeyResult> {
      if (!secret) return { ok: false, error: "NOT_ENROLLED" };
      if (pin && o?.pin !== pin) return { ok: false, error: "INVALID_PIN", lockoutUntil: null };
      return { ok: true, secret: new Uint8Array(secret) };
    },
    async setPin(o) {
      if (pin && o.pin !== pin) return { ok: false, error: "INVALID_PIN" };
      pin = o.newPin ?? undefined;
      return { ok: true };
    },
    async remove() { secret = null; },
    wipe() { secret = null; }
  };
  return store;
}

const App = () => <p>APLIKACJA</p>;
const seed = () => localDb.saveState({
  profiles: [{ id: "p1", name: "Rodzina", kind: "personal", transactions: [{ id: "t1", name: "TAJNE", amount: 1, type: "expense", category: "Inne", isoDate: "2026-12-01" }],
    payments: [], goals: [], investments: [], budgets: {}, recurringRules: [], transactionRules: [], settlements: [], accounts: [], smartRules: [], debts: [], debtPayoffScenarios: [] }],
  activeProfileId: "p1", schemaVersion: 1, updatedAt: "2026-12-01T00:00:00.000Z", lastModifiedBy: "t", driveFileId: null, recurringRules: [], transactionRules: []
} as any);

async function setupVault(store: DeviceKeyStore, backups: string[], pin?: string) {
  render(<DeviceVaultGate enabledOverride storeOverride={store} writeBackupOverride={async (j) => { backups.push(j); return { ok: true }; }}><App /></DeviceVaultGate>);
  await screen.findByText("Zaszyfruj dane na tym komputerze");
  if (pin) {
    fireEvent.change(screen.getByLabelText(/PIN do Saldo/), { target: { value: pin } });
    fireEvent.change(screen.getByLabelText("Powtórz PIN"), { target: { value: pin } });
  }
  fireEvent.click(screen.getByText("Dalej"));
  const key = (await screen.findByTestId("recovery-key")).textContent!;
  const button = screen.getByText("Zaszyfruj dane");
  expect((button as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(/Zapisałem klucz/));
  fireEvent.change(screen.getByLabelText(/drugą grupę/), { target: { value: "ZZZZ" } });
  fireEvent.click(button);
  await screen.findByText("Wpisany fragment nie zgadza się z kluczem.");
  fireEvent.change(screen.getByLabelText(/drugą grupę/), { target: { value: key.split("-")[1] } });
  fireEvent.click(screen.getByText("Zaszyfruj dane"));
  await screen.findByText("APLIKACJA");
  return key;
}

describe("DeviceVaultGate", () => {
  beforeEach(async () => { lockVault(); setVaultMode(false); await localDb.clearState(); localStorage.clear(); sessionStorage.clear(); });
  afterEach(() => { cleanup(); lockVault(); setVaultMode(false); });

  it("bez flagi przepuszcza aplikację bez zmian", () => {
    render(<DeviceVaultGate enabledOverride={false} storeOverride={fakeStore()}><App /></DeviceVaultGate>);
    expect(screen.getByText("APLIKACJA")).toBeTruthy();
    expect(isVaultMode()).toBe(false);
  });

  it.each([
    ["przeglądarka", null],
    ["Linux bez magazynu haseł", fakeStore({ available: false })]
  ])("bez sejfu systemu (%s) dane chroni hasło, aplikacja się nie otwiera", async (_name, store) => {
    render(<DeviceVaultGate enabledOverride storeOverride={store}><App /></DeviceVaultGate>);
    await screen.findByText("Ustaw hasło do danych");
    expect(screen.queryByText("APLIKACJA")).toBeNull();
  });

  it("skarbiec z hasłem otwiera hasło także wtedy, gdy sejf systemu pojawił się później", async () => {
    await createVault("dlugie haslo testowe");
    lockVault();
    render(<DeviceVaultGate enabledOverride storeOverride={fakeStore()}><App /></DeviceVaultGate>);
    await screen.findByText("Odblokuj Saldo");
    expect(screen.getByLabelText("Hasło")).toBeTruthy();
  });

  it("konfiguracja: klucz odzyskiwania z potwierdzeniem, kopia, migracja, aplikacja w trybie skarbca", async () => {
    await seed();
    const backups: string[] = [];
    await setupVault(fakeStore(), backups);
    expect(isVaultMode()).toBe(true);
    expect(backups.length).toBeGreaterThanOrEqual(1);
    expect(backups[0]).toContain("TAJNE");
    expect(JSON.stringify(await localDb.loadState())).not.toContain("TAJNE");
    expect(localStorage.getItem(localDb.LOCAL_STORAGE_KEY_V2)).not.toContain("TAJNE");
  });

  it("zamknięcie przed potwierdzeniem klucza nie zostawia skarbca", async () => {
    await seed();
    const store = fakeStore();
    render(<DeviceVaultGate enabledOverride storeOverride={store}><App /></DeviceVaultGate>);
    await screen.findByText("Zaszyfruj dane na tym komputerze");
    fireEvent.click(screen.getByText("Dalej"));
    await screen.findByTestId("recovery-key");
    cleanup(); // „zamknięcie aplikacji”
    expect(await localDb.loadKeyringLocal()).toBeNull();
    expect(JSON.stringify(await localDb.loadState())).toContain("TAJNE");
  });

  it("kolejne uruchomienie z PIN-em, potem nowy komputer i odzyskanie kluczem", async () => {
    await seed();
    const store = fakeStore();
    const key = await setupVault(store, [], "482193");
    cleanup(); lockVault(); setVaultMode(false);

    render(<DeviceVaultGate enabledOverride storeOverride={store}><App /></DeviceVaultGate>);
    await screen.findByText("Odblokuj Saldo");
    fireEvent.change(screen.getByLabelText("PIN"), { target: { value: "000000" } });
    fireEvent.click(screen.getByText("Odblokuj"));
    await screen.findByText("Nieprawidłowy PIN.");
    fireEvent.change(screen.getByLabelText("PIN"), { target: { value: "482193" } });
    fireEvent.click(screen.getByText("Odblokuj"));
    await screen.findByText("APLIKACJA");
    cleanup(); lockVault(); setVaultMode(false);

    store.wipe();
    render(<DeviceVaultGate enabledOverride storeOverride={store}><App /></DeviceVaultGate>);
    await screen.findByText("Odzyskaj dostęp");
    fireEvent.change(screen.getByLabelText("Klucz odzyskiwania"), { target: { value: "0000-0000-0000-0000-0000-0000-00" } });
    fireEvent.click(screen.getByText("Odblokuj"));
    await screen.findByText("Nieprawidłowy klucz odzyskiwania.");
    fireEvent.change(screen.getByLabelText("Klucz odzyskiwania"), { target: { value: key } });
    fireEvent.click(screen.getByText("Odblokuj"));
    await screen.findByText("APLIKACJA");
    expect(isVaultMode()).toBe(true);
    await waitFor(async () => expect((await store.status()).enrolled).toBe(true));
  });

  it("nieudana kopia: komunikat błędu, dane bez zmian, brak trybu skarbca", async () => {
    await seed();
    render(<DeviceVaultGate enabledOverride storeOverride={fakeStore()} writeBackupOverride={async () => ({ ok: false, error: "brak miejsca" })}><App /></DeviceVaultGate>);
    await screen.findByText("Zaszyfruj dane na tym komputerze");
    fireEvent.click(screen.getByText("Dalej"));
    const key = (await screen.findByTestId("recovery-key")).textContent!;
    fireEvent.click(screen.getByLabelText(/Zapisałem klucz/));
    fireEvent.change(screen.getByLabelText(/drugą grupę/), { target: { value: key.split("-")[1] } });
    fireEvent.click(screen.getByText("Zaszyfruj dane"));
    await screen.findByText(/brak miejsca/);
    expect(isVaultMode()).toBe(false);
    expect(await localDb.loadKeyringLocal()).toBeNull(); // skarbiec nie powstał
    expect(JSON.stringify(await localDb.loadState())).toContain("TAJNE");
  });

  it("szyfrowania nie da się pominąć, a nowy PIN skarbca ma co najmniej 6 cyfr", async () => {
    await seed();
    render(<DeviceVaultGate enabledOverride storeOverride={fakeStore()}><App /></DeviceVaultGate>);
    await screen.findByText("Zaszyfruj dane na tym komputerze");
    expect(screen.queryByText("Nie teraz")).toBeNull();
    fireEvent.change(screen.getByLabelText(/PIN do Saldo/), { target: { value: "4821" } });
    fireEvent.change(screen.getByLabelText("Powtórz PIN"), { target: { value: "4821" } });
    fireEvent.click(screen.getByText("Dalej"));
    await screen.findByText("PIN to 6–12 cyfr.");
    expect(screen.queryByTestId("recovery-key")).toBeNull();
  });

  it("jawne kopie sprząta dopiero kolejne otwarcie skarbca, nie to, które szyfruje dane", async () => {
    await seed();
    const store = fakeStore();
    const purge = vi.fn(async () => ({ ok: true }));
    render(<DeviceVaultGate enabledOverride storeOverride={store} writeBackupOverride={async () => ({ ok: true })} purgePlaintextBackupsOverride={purge}><App /></DeviceVaultGate>);
    await screen.findByText("Zaszyfruj dane na tym komputerze");
    fireEvent.click(screen.getByText("Dalej"));
    const key = (await screen.findByTestId("recovery-key")).textContent!;
    fireEvent.click(screen.getByLabelText(/Zapisałem klucz/));
    fireEvent.change(screen.getByLabelText(/drugą grupę/), { target: { value: key.split("-")[1] } });
    fireEvent.click(screen.getByText("Zaszyfruj dane"));
    await screen.findByText("APLIKACJA");
    expect(purge).not.toHaveBeenCalled();
    cleanup(); lockVault(); setVaultMode(false);

    render(<DeviceVaultGate enabledOverride storeOverride={store} purgePlaintextBackupsOverride={purge}><App /></DeviceVaultGate>);
    await screen.findByText("APLIKACJA");
    expect(purge).toHaveBeenCalledTimes(1);
  });

  it("przerwana migracja dokańcza się przy następnym odblokowaniu", async () => {
    await seed();
    const store = fakeStore();
    await createDeviceVault(store); // skarbiec jest, dane jeszcze jawne (np. awaria w trakcie)
    lockVault();
    const backups: string[] = [];
    const purge = vi.fn(async () => ({ ok: true }));
    render(<DeviceVaultGate enabledOverride storeOverride={store} writeBackupOverride={async (j) => { backups.push(j); return { ok: true }; }} purgePlaintextBackupsOverride={purge}><App /></DeviceVaultGate>);
    await screen.findByText("APLIKACJA");
    expect(backups).toHaveLength(1);
    expect(purge).not.toHaveBeenCalled(); // w tej sesji powstała świeża jawna kopia — nie sprzątamy
    expect(JSON.stringify(await localDb.loadState())).not.toContain("TAJNE");
  });

  describe("stare PIN-y profili", () => {
    async function seedWithPin(...profiles: [id: string, name: string, pin: string][]) {
      await seed();
      const state = (await localDb.loadState())!;
      const locked = await Promise.all(profiles.map(async ([id, name, pin]) => {
        const plain = { ...state.profiles[0], id, name, salt: `sol-${id}`, pinHash: await hashPin(pin, `sol-${id}`) };
        return encryptProfile(plain, await deriveKeyFromPin(pin, `sol-${id}`));
      }));
      await localDb.saveState({ ...state, profiles: [...state.profiles, ...locked] });
    }
    const gate = (store: DeviceKeyStore) =>
      render(<DeviceVaultGate enabledOverride storeOverride={store} writeBackupOverride={async () => ({ ok: true })}><App /></DeviceVaultGate>);
    const stored = async (id: string) => (await localDb.loadState())!.profiles.find((p) => p.id === id)!;
    const submitOldPin = (pin: string) => {
      fireEvent.change(screen.getByLabelText("Stary PIN profilu"), { target: { value: pin } });
      fireEvent.click(screen.getByText("Dalej"));
    };
    /** Skarbiec założony, aplikacja zamknięta, w bazie czekają profile z PIN-em. */
    async function vaultWith(pin: string | undefined, ...profiles: [string, string, string][]) {
      const store = fakeStore();
      await createDeviceVault(store, { pin });
      lockVault();
      await seedWithPin(...profiles);
      return store;
    }

    it("PIN profilu taki sam jak PIN do Saldo znika bez pytania, a dane zostają", async () => {
      gate(await vaultWith("482913", ["p2", "Firma", "482913"]));
      fireEvent.change(await screen.findByLabelText("PIN"), { target: { value: "482913" } });
      fireEvent.click(screen.getByText("Odblokuj"));
      await screen.findByText("APLIKACJA");
      const profile = await stored("p2");
      expect(profile.pinHash).toBeFalsy();
      expect((await decryptProfileV2(profile)).transactions[0].name).toBe("TAJNE");
    });

    it("inny PIN: pyta raz, zły niczego nie zmienia, a po dobrym otwiera już sam PIN do Saldo", async () => {
      const store = await vaultWith("482913", ["p2", "Firma", "1357"]);
      gate(store);
      fireEvent.change(await screen.findByLabelText("PIN"), { target: { value: "482913" } });
      fireEvent.click(screen.getByText("Odblokuj"));
      await screen.findByText("Podaj stary PIN profilu „Firma”");
      const before = await stored("p2");
      submitOldPin("9999");
      await screen.findByText("Nieprawidłowy PIN.");
      expect(await stored("p2")).toEqual(before);
      submitOldPin("1357");
      await screen.findByText("APLIKACJA");
      expect((await decryptProfileV2(await stored("p2"))).transactions[0].name).toBe("TAJNE");

      cleanup(); lockVault();
      gate(store);
      fireEvent.change(await screen.findByLabelText("PIN"), { target: { value: "482913" } });
      fireEvent.click(screen.getByText("Odblokuj"));
      await screen.findByText("APLIKACJA");
    });

    it("bez PIN-u do Saldo: długi PIN profilu staje się PIN-em do Saldo", async () => {
      const store = await vaultWith(undefined, ["p2", "Firma", "246813"]);
      gate(store);
      await screen.findByText("Podaj stary PIN profilu „Firma”");
      submitOldPin("246813");
      await screen.findByText("APLIKACJA");
      expect((await store.unlock({ pin: "246813" })).ok).toBe(true);
      expect((await store.unlock()).ok).toBe(false);
    });

    it("bez PIN-u do Saldo: po krótkim PIN-ie prosi o nowy, żeby dane nie zostały bez blokady", async () => {
      const store = await vaultWith(undefined, ["p2", "Firma", "1357"]);
      gate(store);
      await screen.findByText("Podaj stary PIN profilu „Firma”");
      submitOldPin("1357");
      await screen.findByText("Ustaw PIN do Saldo");
      expect(screen.queryByText("APLIKACJA")).toBeNull();
      fireEvent.change(screen.getByLabelText(/^Nowy PIN/), { target: { value: "864209" } });
      fireEvent.change(screen.getByLabelText("Powtórz PIN"), { target: { value: "864209" } });
      fireEvent.click(screen.getByText("Zapisz PIN"));
      await screen.findByText("APLIKACJA");
      expect((await store.unlock({ pin: "864209" })).ok).toBe(true);
    });

    it("zapomniany PIN: profil zostaje zaszyfrowany, a następny start o niego nie pyta", async () => {
      const store = await vaultWith(undefined, ["p2", "Firma", "1357"]);
      const before = await stored("p2");
      gate(store);
      fireEvent.click(await screen.findByText(/Nie pamiętam, zostaw/));
      await screen.findByText("APLIKACJA");
      expect(await stored("p2")).toEqual(before);
      cleanup(); lockVault();
      gate(store);
      await screen.findByText("APLIKACJA");
    });

    it("po pięciu błędnych próbach trzeba poczekać", async () => {
      gate(await vaultWith(undefined, ["p2", "Firma", "1357"]));
      await screen.findByText("Podaj stary PIN profilu „Firma”");
      for (let i = 0; i < 5; i++) {
        submitOldPin("9999");
        await waitFor(() => expect((screen.getByLabelText("Stary PIN profilu") as HTMLInputElement).value).toBe(""));
        await screen.findByText("Nieprawidłowy PIN.");
      }
      await screen.findByText(/Za dużo błędnych prób/);
      submitOldPin("1357");
      await new Promise((r) => setTimeout(r, 300));
      expect((await stored("p2")).pinHash).toBeTruthy();
    });
  });
});
