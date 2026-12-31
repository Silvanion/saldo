/**
 * @vitest-environment jsdom
 *
 * Skarbiec na telefonie: zamiast PIN-u okno systemu (odcisk palca albo blokada ekranu).
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { act, render, screen, fireEvent, cleanup } from "@testing-library/react";
import React from "react";
import { DeviceVaultGate } from "./DeviceVaultGate";
import { useVaultLock } from "./VaultLockContext";
import { createAndroidDeviceKeyStore, type AndroidVaultApi } from "../../services/deviceKey";
import type { PresenceHandlers } from "../../services/appPresence";
import * as localDb from "../../services/localDb";
import { createDeviceVault, lockVault } from "../../services/vaultV2";
import { hasMasterKey, isVaultMode, setVaultMode } from "../../services/masterKey";

const { backup } = vi.hoisted(() => ({
  backup: {
    writePreVaultBackup: vi.fn(async (_json: string): Promise<{ ok: boolean; error?: string }> => ({ ok: true })),
    keepPreVaultBackup: vi.fn(),
    purgePreVaultBackups: vi.fn(async () => {}),
    hasPreVaultBackup: vi.fn(async () => true),
    exportPreVaultBackup: vi.fn(async () => ({ shared: false, savedTo: "Documents/Saldo/kopia.json" }))
  }
}));
vi.mock("../../services/preVaultBackup", () => backup);

const presence = vi.hoisted(() => ({ handlers: {} as PresenceHandlers }));
vi.mock("../../services/appPresence", () => ({
  watchPresence: (handlers: PresenceHandlers) => { presence.handlers = handlers; return () => {}; }
}));

function phone() {
  let secret: string | null = null;
  const state = { screenLock: true, failWith: null as string | null, prompts: 0, statusReady: Promise.resolve() };
  const prompt = () => {
    state.prompts++;
    if (state.failWith) throw Object.assign(new Error("x"), { code: state.failWith });
  };
  const api: AndroidVaultApi = {
    async status() { await state.statusReady; return { screenLock: state.screenLock, enrolled: secret !== null }; },
    async store(o) { prompt(); secret = o.secret; },
    async unlock() { prompt(); return { secret: secret! }; },
    async remove() { secret = null; }
  };
  return { state, store: createAndroidDeviceKeyStore(api) };
}

function App() {
  const { canLock, lock, changePin } = useVaultLock();
  return <div><p>APLIKACJA</p><p>{canLock ? "BLOKADA" : "BEZ BLOKADY"}</p>{changePin && <p>PIN</p>}<button onClick={() => void lock()}>zablokuj</button></div>;
}
const seed = () => localDb.saveState({
  profiles: [{ id: "p1", name: "Rodzina", kind: "personal", pinHash: "", transactions: [{ id: "t1", name: "TAJNE", amount: 1, type: "expense", category: "Inne", isoDate: "2026-12-01" }],
    payments: [], goals: [], investments: [], budgets: {} }],
  activeProfileId: "p1", schemaVersion: 1, updatedAt: "2026-12-01T00:00:00.000Z"
} as any);
const mount = (store: ReturnType<typeof phone>["store"]) => render(<DeviceVaultGate enabledOverride storeOverride={store}><App /></DeviceVaultGate>);
const restart = () => { cleanup(); lockVault(); setVaultMode(false); };

const confirmKey = async () => {
  fireEvent.click(await screen.findByText("Dalej"));
  const key = (await screen.findByTestId("recovery-key")).textContent!;
  fireEvent.click(screen.getByLabelText(/Zapisałem klucz/));
  fireEvent.change(screen.getByLabelText(/drugą grupę/), { target: { value: key.split("-")[1] } });
  fireEvent.click(screen.getByText("Zaszyfruj dane"));
  return key;
};

describe("DeviceVaultGate na Androidzie", () => {
  beforeEach(async () => { vi.clearAllMocks(); lockVault(); setVaultMode(false); await localDb.clearState(); localStorage.clear(); });
  afterEach(restart);

  it("pierwsze uruchomienie szyfruje dane, bez pytania o PIN; następne otwiera system i sprząta kopię", async () => {
    await seed();
    const { store } = phone();
    mount(store);
    await screen.findByText("Zaszyfruj dane na tym telefonie");
    expect(screen.queryByLabelText(/PIN/)).toBeNull();
    await confirmKey();
    await screen.findByText("APLIKACJA");
    expect(screen.getByText("BLOKADA")).toBeTruthy();
    expect(screen.queryByText("PIN")).toBeNull();
    expect(backup.writePreVaultBackup.mock.calls[0][0]).toContain("TAJNE");
    expect(backup.purgePreVaultBackups).not.toHaveBeenCalled();
    expect(JSON.stringify(await localDb.loadState())).not.toContain("TAJNE");
    restart();

    mount(store);
    await screen.findByText("APLIKACJA");
    expect(backup.purgePreVaultBackups).toHaveBeenCalledTimes(1);
  });

  it("bez blokady ekranu nie wpuszcza do jawnych danych i przechodzi dalej po jej włączeniu", async () => {
    await seed();
    const { store, state } = phone();
    state.screenLock = false;
    mount(store);
    await screen.findByText("Włącz blokadę ekranu");
    expect(screen.queryByText("APLIKACJA")).toBeNull();
    state.screenLock = true;
    fireEvent.click(screen.getByText("Sprawdź ponownie"));
    await screen.findByText("Zaszyfruj dane na tym telefonie");
  });

  it("anulowanie okna systemu zostawia ekran odblokowania, a nie klucz odzyskiwania", async () => {
    const { store, state } = phone();
    await createDeviceVault(store);
    lockVault();
    state.failWith = "CANCELLED";
    mount(store);
    await screen.findByText(/Nie potwierdzono tożsamości/);
    expect(screen.getByText("Odblokuj Saldo")).toBeTruthy();
    state.failWith = null;
    fireEvent.click(screen.getByText("Odblokuj"));
    await screen.findByText("APLIKACJA");
  });

  it("utracony klucz prowadzi do klucza odzyskiwania, który wiąże skarbiec z telefonem od nowa", async () => {
    const { store, state } = phone();
    const { recoveryKey } = await createDeviceVault(store);
    lockVault();
    state.failWith = "UNREADABLE";
    mount(store);
    await screen.findByText("Odzyskaj dostęp");
    state.failWith = null;
    fireEvent.change(screen.getByLabelText("Klucz odzyskiwania"), { target: { value: recoveryKey } });
    fireEvent.click(screen.getByText("Odblokuj"));
    await screen.findByText("BLOKADA");
    restart();
    mount(store);
    await screen.findByText("APLIKACJA");
  });

  it("po wyłączeniu blokady ekranu klucz odzyskiwania otwiera tylko tę sesję", async () => {
    const { store, state } = phone();
    const { recoveryKey } = await createDeviceVault(store);
    lockVault();
    state.screenLock = false;
    mount(store);
    await screen.findByText(/tylko na tę sesję/);
    fireEvent.change(screen.getByLabelText("Klucz odzyskiwania"), { target: { value: recoveryKey } });
    fireEvent.click(screen.getByText("Odblokuj"));
    await screen.findByText("BEZ BLOKADY");
  });

  it("blokada chowa aplikację, kasuje klucz i nie otwiera okna systemu sama", async () => {
    const { store, state } = phone();
    await createDeviceVault(store);
    lockVault();
    mount(store);
    fireEvent.click(await screen.findByText("zablokuj"));
    await screen.findByText("Odblokuj Saldo");
    await act(async () => {});
    expect(screen.queryByText("APLIKACJA")).toBeNull();
    expect(hasMasterKey()).toBe(false);
    const prompts = state.prompts;
    fireEvent.click(screen.getByText("Odblokuj"));
    await screen.findByText("APLIKACJA");
    expect(state.prompts).toBe(prompts + 1);
  });

  it("po powrocie do zablokowanego Saldo okno systemu otwiera się samo, a anulowane nie wraca", async () => {
    const { store, state } = phone();
    await createDeviceVault(store);
    lockVault();
    mount(store);
    fireEvent.click(await screen.findByText("zablokuj"));
    await screen.findByText("Odblokuj Saldo");
    state.failWith = "CANCELLED";
    const prompts = state.prompts;
    act(() => { presence.handlers.left!({ ownScreen: false }); presence.handlers.resumed!({ ownScreen: false }); });
    await screen.findByText(/Nie potwierdzono tożsamości/);
    // Starsze telefony potwierdzają blokadę ekranu na osobnym ekranie; powrót z niego nie może pytać w kółko.
    act(() => { presence.handlers.resumed!({ ownScreen: true }); });
    await act(async () => {});
    expect(state.prompts).toBe(prompts + 1);
    state.failWith = null;
    act(() => { presence.handlers.resumed!({ ownScreen: false }); });
    await screen.findByText("APLIKACJA");
  });

  it("blokada w chwili powrotu od razu pyta o odcisk; powrót do otwartego Saldo o nic nie pyta", async () => {
    const { store, state } = phone();
    await createDeviceVault(store);
    lockVault();
    mount(store);
    const lockButton = await screen.findByText("zablokuj");
    const prompts = state.prompts;
    act(() => { presence.handlers.resumed!({ ownScreen: false }); });
    await act(async () => {});
    expect(state.prompts).toBe(prompts);
    act(() => { fireEvent.click(lockButton); presence.handlers.resumed!({ ownScreen: false }); });
    await screen.findByText("APLIKACJA");
    expect(state.prompts).toBe(prompts + 1);
  });

  it("powrót, gdy blokowanie czeka jeszcze na odpowiedź sejfu, też otwiera okno systemu", async () => {
    const { store, state } = phone();
    await createDeviceVault(store);
    lockVault();
    mount(store);
    const lockButton = await screen.findByText("zablokuj");
    const prompts = state.prompts;
    let answer = () => {};
    state.statusReady = new Promise<void>((resolve) => { answer = resolve; });
    fireEvent.click(lockButton);
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    act(() => { presence.handlers.resumed!({ ownScreen: false }); });
    answer();
    await screen.findByText("APLIKACJA");
    expect(state.prompts).toBe(prompts + 1);
  });

  it("nieudana kopia zatrzymuje szyfrowanie, a istniejącą można zapisać do pliku", async () => {
    await seed();
    backup.writePreVaultBackup.mockResolvedValueOnce({ ok: false, error: "brak miejsca" });
    mount(phone().store);
    await confirmKey();
    await screen.findByText(/brak miejsca/);
    expect(isVaultMode()).toBe(false);
    expect(await localDb.loadKeyringLocal()).toBeNull();
    fireEvent.click(await screen.findByText("Zapisz kopię do pliku"));
    await screen.findByText("Zapisano: Documents/Saldo/kopia.json");
  });

  it("nieudana migracja zachowuje kopię sprzed szyfrowania", async () => {
    await seed();
    const { store } = phone();
    await createDeviceVault(store);
    lockVault();
    backup.writePreVaultBackup.mockResolvedValueOnce({ ok: false, error: "brak miejsca" });
    mount(store);
    await screen.findByText("Nie udało się otworzyć skarbca");
    expect(backup.keepPreVaultBackup).toHaveBeenLastCalledWith(true);
    expect(backup.purgePreVaultBackups).not.toHaveBeenCalled();
  });
});
