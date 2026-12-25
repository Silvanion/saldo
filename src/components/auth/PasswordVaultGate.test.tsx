/**
 * @vitest-environment jsdom
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import React from "react";
import { Capacitor } from "@capacitor/core";
import { PasswordVaultGate } from "./PasswordVaultGate";
import { useVaultLock } from "./VaultLockContext";
import { VaultPasswordForm } from "../settings/VaultPasswordForm";
import * as localDb from "../../services/localDb";
import { createVault, isVaultUnlocked, lockVault } from "../../services/vaultV2";
import { isVaultMode, setVaultMode } from "../../services/masterKey";

const PASSWORD = "dlugie haslo testowe";
const NEW_PASSWORD = "zupelnie inne haslo";
const SLOW = { timeout: 5_000 };

const showToast = vi.fn();
const App = () => {
  const { lock } = useVaultLock();
  return <><p>APLIKACJA</p><button onClick={() => void lock()}>ZABLOKUJ</button><VaultPasswordForm showToast={showToast} /></>;
};
const open = (enabled = true) => render(<PasswordVaultGate enabled={enabled}><App /></PasswordVaultGate>);
const restart = () => { cleanup(); lockVault(); setVaultMode(false); open(); };
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (text: string) => fireEvent.click(screen.getByText(text));

const seed = () => localDb.saveState({
  profiles: [{ id: "p1", name: "Rodzina", kind: "personal", transactions: [{ id: "t1", name: "TAJNE", amount: 1, type: "expense", category: "Inne", isoDate: "2026-12-01" }],
    payments: [], goals: [], investments: [], budgets: {} }],
  activeProfileId: "p1", schemaVersion: 1, updatedAt: "2026-12-01T00:00:00.000Z"
} as any);
const stored = async () => JSON.stringify(await localDb.loadState()) + localStorage.getItem(localDb.LOCAL_STORAGE_KEY_V2);

async function choosePassword() {
  await screen.findByText("Ustaw hasło do danych");
  type(/Nowe hasło/, PASSWORD);
  type("Powtórz hasło", PASSWORD);
  click("Dalej");
  const key = (await screen.findByTestId("recovery-key", {}, SLOW)).textContent!;
  fireEvent.click(screen.getByLabelText(/Zapisałem klucz/));
  type(/drugą grupę/, key.split("-")[1]);
  click("Zaszyfruj dane");
  return key;
}

async function unlockWith(password: string) {
  await screen.findByText("Odblokuj Saldo");
  type("Hasło", password);
  click("Odblokuj");
}

describe("PasswordVaultGate", () => {
  beforeEach(async () => { lockVault(); setVaultMode(false); await localDb.clearState(); localStorage.clear(); showToast.mockClear(); });
  afterEach(() => { cleanup(); lockVault(); setVaultMode(false); vi.restoreAllMocks(); vi.unstubAllGlobals(); delete (window as any).electronAPI; });

  it("wyłączona flaga, Android i strona bez Web Crypto zostają w dotychczasowym trybie", () => {
    open(false);
    expect(screen.getByText("APLIKACJA")).toBeTruthy();
    cleanup();
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    open();
    expect(screen.getByText("APLIKACJA")).toBeTruthy();
    cleanup();
    vi.restoreAllMocks();
    vi.stubGlobal("crypto", {});
    open();
    expect(screen.getByText("APLIKACJA")).toBeTruthy();
  });

  it("odrzuca hasło za krótkie i różne powtórzenie", async () => {
    open();
    await screen.findByText("Ustaw hasło do danych");
    type(/Nowe hasło/, "krotkie");
    type("Powtórz hasło", "krotkie");
    click("Dalej");
    await screen.findByRole("alert");
    type(/Nowe hasło/, PASSWORD);
    type("Powtórz hasło", PASSWORD + "x");
    click("Dalej");
    await screen.findByText("Hasła się różnią.");
    expect(screen.queryByTestId("recovery-key")).toBeNull();
  });

  it("zamknięcie przed potwierdzeniem klucza nie zostawia skarbca ani nie rusza danych", async () => {
    await seed();
    open();
    await screen.findByText("Ustaw hasło do danych");
    type(/Nowe hasło/, PASSWORD);
    type("Powtórz hasło", PASSWORD);
    click("Dalej");
    await screen.findByTestId("recovery-key", {}, SLOW);
    cleanup();
    expect(await localDb.loadKeyringLocal()).toBeNull();
    expect(await stored()).toContain("TAJNE");
  });

  it("szyfruje istniejące dane, a po ponownym otwarciu wymaga hasła", async () => {
    await seed();
    open();
    await choosePassword();
    await screen.findByText("APLIKACJA", {}, SLOW);
    expect(await stored()).not.toContain("TAJNE");
    expect(await stored()).not.toContain("Rodzina");

    restart();
    await unlockWith("niepoprawne haslo");
    await screen.findByRole("alert", {}, SLOW);
    expect(screen.queryByText("APLIKACJA")).toBeNull();
    await unlockWith(PASSWORD);
    await screen.findByText("APLIKACJA", {}, SLOW);
    expect(isVaultMode()).toBe(true);
  });

  it("nieudane szyfrowanie przywraca dane sprzed zmiany", async () => {
    await seed();
    open();
    // Odczyt kontrolny po zapisie zaszyfrowanych danych nic nie zwraca.
    vi.spyOn(localDb, "loadState")
      .mockImplementationOnce(async () => localDb.loadStateFromIDBOnly())
      .mockImplementationOnce(async () => null);
    await choosePassword();
    await screen.findByText("Nie udało się otworzyć skarbca", {}, SLOW);
    vi.restoreAllMocks();
    expect(isVaultMode()).toBe(false);
    expect(await stored()).toContain("TAJNE");
  });

  it("klucz odzyskiwania ustawia nowe hasło, stare przestaje działać", async () => {
    const { recoveryKey } = await createVault(PASSWORD);
    restart();
    await screen.findByText("Odblokuj Saldo");
    click("Nie pamiętam hasła, użyj klucza odzyskiwania");
    type(/Nowe hasło/, NEW_PASSWORD);
    type("Powtórz hasło", NEW_PASSWORD);
    type("Klucz odzyskiwania", "0000-0000-0000-0000-0000-0000-00");
    click("Ustaw hasło i odblokuj");
    await screen.findByRole("alert", {}, SLOW);
    type("Klucz odzyskiwania", recoveryKey);
    click("Ustaw hasło i odblokuj");
    await screen.findByText("APLIKACJA", {}, SLOW);

    restart();
    await unlockWith(PASSWORD);
    await screen.findByRole("alert", {}, SLOW);
    await unlockWith(NEW_PASSWORD);
    await screen.findByText("APLIKACJA", {}, SLOW);
  });

  it("blokada chowa aplikację i usuwa klucz z pamięci, a tryb skarbca zostaje", async () => {
    await createVault(PASSWORD);
    restart();
    await unlockWith(PASSWORD);
    await screen.findByText("APLIKACJA", {}, SLOW);
    click("ZABLOKUJ");
    await screen.findByText("Odblokuj Saldo");
    expect(screen.queryByText("APLIKACJA")).toBeNull();
    expect(isVaultUnlocked()).toBe(false);
    expect(isVaultMode()).toBe(true);
  });

  it("zmiana hasła w ustawieniach wymaga obecnego hasła", async () => {
    await createVault(PASSWORD);
    restart();
    await unlockWith(PASSWORD);
    await screen.findByText("APLIKACJA", {}, SLOW);
    click("Zmień hasło");
    type("Obecne hasło", "niepoprawne haslo");
    type(/^Nowe hasło/, NEW_PASSWORD);
    type("Powtórz nowe hasło", NEW_PASSWORD);
    click("Zapisz hasło");
    await screen.findByRole("alert", {}, SLOW);
    type("Obecne hasło", PASSWORD);
    click("Zapisz hasło");
    await waitFor(() => expect(showToast).toHaveBeenCalledWith("Hasło zostało zmienione.", "success"), SLOW);

    restart();
    await unlockWith(NEW_PASSWORD);
    await screen.findByText("APLIKACJA", {}, SLOW);
  });

  it("na komputerze jawną kopię sprząta dopiero otwarcie, które niczego nie szyfrowało", async () => {
    await seed();
    const purgePlaintextBackups = vi.fn(async () => ({ ok: true }));
    const writePreMigrationBackup = vi.fn(async () => ({ ok: true }));
    (window as any).electronAPI = { purgePlaintextBackups, writePreMigrationBackup };
    open();
    await choosePassword();
    await screen.findByText("APLIKACJA", {}, SLOW);
    expect(writePreMigrationBackup).toHaveBeenCalledTimes(1);
    expect(purgePlaintextBackups).not.toHaveBeenCalled();
    restart();
    await unlockWith(PASSWORD);
    await screen.findByText("APLIKACJA", {}, SLOW);
    expect(purgePlaintextBackups).toHaveBeenCalledTimes(1);
  });
});
