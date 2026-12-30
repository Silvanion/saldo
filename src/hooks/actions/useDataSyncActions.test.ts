/**
 * @vitest-environment jsdom
 */
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { useDataSyncActions } from "./useDataSyncActions";
import { ConfirmPayload } from "../../uiTypes";

describe("useDataSyncActions with ConfirmModal and showToast", () => {
  let mockShowToast: any;
  let mockOpenModal: any;
  let mockSaveState: any;
  let mockMakeUndoBackup: any;
  let mockLockProfile: any;
  let mockSetActiveView: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockShowToast = vi.fn();
    mockOpenModal = vi.fn();
    mockSaveState = vi.fn();
    mockMakeUndoBackup = vi.fn();
    mockLockProfile = vi.fn();
    mockSetActiveView = vi.fn();
    vi.spyOn(window, "alert").mockImplementation(() => {});
    vi.spyOn(window, "confirm").mockImplementation(() => {
      throw new Error("window.confirm should not be called!");
    });
  });

  const getHook = (stateOverrides = {}) =>
    renderHook(() =>
      useDataSyncActions({
        state: { profiles: [{ id: "p1", name: "Osobisty", kind: "personal", payments: [], transactions: [], goals: [], investments: [], currency: "PLN", budgets: {} }] } as any,
        saveState: mockSaveState,
        makeUndoBackup: mockMakeUndoBackup,
        lockProfile: mockLockProfile,
        setActiveView: mockSetActiveView,
        showToast: mockShowToast,
        openModal: mockOpenModal,
        ...stateOverrides
      })
    );

  describe("handleResetData with ConfirmModal", () => {
    it("opens confirm modal and does not reset if user cancels", async () => {
      const { result } = getHook();
      await act(async () => {
        await result.current.handleResetData();
      });

      expect(mockOpenModal).toHaveBeenCalledWith("confirm", expect.objectContaining({
        title: "Reset bazy danych",
        tone: "danger"
      }));
      expect(mockMakeUndoBackup).not.toHaveBeenCalled();
      expect(mockSaveState).not.toHaveBeenCalled();
    });

    it("performs reset locally on confirmation, without any network call", async () => {
      const globalFetch = vi.fn().mockRejectedValue(new Error("offline"));
      vi.stubGlobal("fetch", globalFetch);

      const { result } = getHook();
      await act(async () => {
        await result.current.handleResetData();
      });

      const confirmCall = mockOpenModal.mock.calls.find((c: any[]) => c[0] === "confirm");
      const payload: ConfirmPayload = confirmCall[1];

      await act(async () => {
        await payload.onConfirm();
      });

      expect(globalFetch).not.toHaveBeenCalled();
      expect(mockMakeUndoBackup).toHaveBeenCalledTimes(1);

      const savedState = mockSaveState.mock.calls[0][0];
      expect(savedState.profiles).toEqual([]);
      expect(savedState.activeProfileId).toBeNull();

      expect(mockLockProfile).toHaveBeenCalledTimes(1);
      expect(mockSetActiveView).toHaveBeenCalledWith("dashboard");
      expect(mockShowToast).toHaveBeenCalledWith("Baza danych została zresetowana do ustawień początkowych.", "success");
      expect(window.alert).not.toHaveBeenCalled();

      vi.unstubAllGlobals();
      expect(window.alert).not.toHaveBeenCalled();

      vi.unstubAllGlobals();
    });

    it("shows error toast when the local save fails after confirmation", async () => {
      mockSaveState.mockRejectedValueOnce(new Error("IndexedDB failure"));

      const { result } = getHook();
      await act(async () => {
        await result.current.handleResetData();
      });

      const confirmCall = mockOpenModal.mock.calls.find((c: any[]) => c[0] === "confirm");
      const payload: ConfirmPayload = confirmCall[1];

      await act(async () => {
        await payload.onConfirm();
      });

      expect(mockShowToast).toHaveBeenCalledWith("Nie udało się zresetować bazy danych.", "error");
      expect(window.alert).not.toHaveBeenCalled();
    });

    it("shows error toast when saving reset state fails", async () => {
      mockSaveState.mockRejectedValue(new Error("Storage failure"));

      const { result } = getHook();
      await act(async () => {
        await result.current.handleResetData();
      });

      const confirmCall = mockOpenModal.mock.calls.find((c: any[]) => c[0] === "confirm");
      const payload: ConfirmPayload = confirmCall[1];

      await act(async () => {
        await payload.onConfirm();
      });

      expect(mockShowToast).toHaveBeenCalledWith("Nie udało się zresetować bazy danych.", "error");
      expect(mockLockProfile).not.toHaveBeenCalled();
      expect(mockSetActiveView).not.toHaveBeenCalled();

      vi.unstubAllGlobals();
    });
  });

  describe("handleImportLocalData with ConfirmModal", () => {
    it("shows error toast when JSON structure is invalid without opening confirm modal", () => {
      const { result } = getHook();
      act(() => {
        result.current.handleImportLocalData({} as any);
      });

      expect(mockShowToast).toHaveBeenCalledWith("Błędna struktura pliku JSON. Import przerwany.", "error");
      expect(mockOpenModal).not.toHaveBeenCalled();
      expect(mockMakeUndoBackup).not.toHaveBeenCalled();
      expect(mockSaveState).not.toHaveBeenCalled();
      expect(window.alert).not.toHaveBeenCalled();
    });

    it("opens confirm modal for valid state and does not save if not confirmed", () => {
      const { result } = getHook();
      const validState = {
        profiles: [{ id: "p2", name: "Import", kind: "personal", payments: [], transactions: [], goals: [], investments: [], currency: "PLN", budgets: {} }]
      };

      act(() => {
        result.current.handleImportLocalData(validState as any);
      });

      expect(mockOpenModal).toHaveBeenCalledWith("confirm", expect.objectContaining({
        title: "Wczytanie kopii zapasowej",
        tone: "warning"
      }));
      expect(mockSaveState).not.toHaveBeenCalled();
    });

    it("saves state and triggers toast on confirm", async () => {
      const { result } = getHook();
      const validState = {
        profiles: [{ id: "p2", name: "Import", kind: "personal", payments: [], transactions: [], goals: [], investments: [], currency: "PLN", budgets: {} }]
      };

      act(() => {
        result.current.handleImportLocalData(validState as any);
      });

      const confirmCall = mockOpenModal.mock.calls.find((c: any[]) => c[0] === "confirm");
      const payload: ConfirmPayload = confirmCall[1];

      await act(async () => {
        await payload.onConfirm();
      });

      expect(mockMakeUndoBackup).toHaveBeenCalledTimes(1);
      expect(mockSaveState).toHaveBeenCalled();
      expect(mockShowToast).toHaveBeenCalledWith("Kopia lokalna została pomyślnie wczytana!", "success", expect.objectContaining({ label: "Cofnij" }));
      expect(window.alert).not.toHaveBeenCalled();
    });

    it("shows error toast when saving imported state fails", async () => {
      mockSaveState.mockRejectedValue(new Error("Storage failure"));
      const { result } = getHook();
      const validState = {
        profiles: [{ id: "p2", name: "Import", kind: "personal", payments: [], transactions: [], goals: [], investments: [], currency: "PLN", budgets: {} }]
      };

      act(() => {
        result.current.handleImportLocalData(validState as any);
      });

      const confirmCall = mockOpenModal.mock.calls.find((c: any[]) => c[0] === "confirm");
      const payload: ConfirmPayload = confirmCall[1];

      await act(async () => {
        await payload.onConfirm();
      });

      expect(mockShowToast).toHaveBeenCalledWith("Nie udało się wczytać kopii lokalnej.", "error");
      expect(mockShowToast).not.toHaveBeenCalledWith("Kopia lokalna została pomyślnie wczytana!", "success", expect.anything());
    });
  });

  describe("cofnięcie wczytania kopii", () => {
    const backup = { profiles: [{ id: "p2", name: "Import", kind: "personal", payments: [], transactions: [], goals: [], investments: [], currency: "PLN", budgets: {} }] };
    const restore = async (result: any) => {
      act(() => result.current.handleImportLocalData(backup));
      await act(async () => { await mockOpenModal.mock.calls.at(-1)[1].onConfirm(); });
    };

    it("„Cofnij” z komunikatu i z Ustawień przywraca poprzednie dane, ale tylko raz", async () => {
      const undo = vi.fn().mockResolvedValue(true);
      const { result } = getHook({ undo });
      expect(result.current.canUndoRestore).toBe(false);
      await restore(result);
      expect(result.current.canUndoRestore).toBe(true);

      const action = mockShowToast.mock.calls.at(-1)[2];
      await act(async () => { action.onClick(); });
      expect(undo).toHaveBeenCalledTimes(1);
      expect(result.current.canUndoRestore).toBe(false);
      expect(mockShowToast).toHaveBeenLastCalledWith("Przywrócono dane sprzed wczytania kopii.", "success");

      await act(async () => { await result.current.handleUndoRestore(); });
      expect(undo).toHaveBeenCalledTimes(1);
    });

    it("znika, gdy kopię stanu do cofania zastąpi inna operacja", async () => {
      const undo = vi.fn().mockResolvedValue(true);
      const { result } = getHook({ undo });
      await restore(result);
      act(() => result.current.makeUndoBackup());
      expect(result.current.canUndoRestore).toBe(false);
      await act(async () => { mockShowToast.mock.calls.at(-1)[2].onClick(); });
      expect(undo).not.toHaveBeenCalled();
    });
  });

  describe("handleExportData", () => {
    it("wykonuje eksport stanu bez błędów", async () => {
      const { result } = getHook();
      await expect(
        act(async () => {
          await result.current.handleExportData();
        })
      ).resolves.not.toThrow();
    });
  });
});
