/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, fireEvent, cleanup, waitFor } from "@testing-library/react";
import React from "react";
import { SettingsBackupSection } from "./SettingsBackupSection";

describe("SettingsBackupSection: wybór pliku kopii na komputerze", () => {
  afterEach(() => { cleanup(); delete (window as any).electronAPI; });

  it.each([
    ["Error invoking remote method 'import-data': Error: Plik kopii jest za duży (maksymalnie 100 MB).", "Plik kopii jest za duży (maksymalnie 100 MB)."],
    ["Error invoking remote method 'import-data': Error: EACCES", "Nie udało się odczytać pliku kopii."]
  ])("pokazuje błąd odczytu zamiast milczeć: %s", async (raw, shown) => {
    (window as any).electronAPI = { importData: vi.fn().mockRejectedValue(new Error(raw)) };
    const showToast = vi.fn();
    const { container } = render(
      <SettingsBackupSection state={{ profiles: [] } as any} activeProfileId={null} onImportLocalData={vi.fn()} onExportData={vi.fn()} onOpenPinModal={vi.fn()} showToast={showToast} />
    );
    fireEvent.click(container.querySelector("#btn-restore-backup")!);
    await waitFor(() => expect(showToast).toHaveBeenCalledWith(shown, "error"));
  });
});
