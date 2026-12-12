/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import React from "react";

vi.mock("../../firebaseConfig", () => ({ isFirebaseConfigured: false, isFirebaseDisabled: true }));

import { SettingsGoogleHubSection } from "./SettingsGoogleHubSection";

describe("SettingsGoogleHubSection w wersji bez Firebase", () => {
  afterEach(() => cleanup());

  it("pokazuje informację o wersji lokalnej zamiast przycisków logowania Google", () => {
    render(
      <SettingsGoogleHubSection
        googleUser={null}
        isGoogleLoading={false}
        isDriveActionLoading={false}
        gdriveFileId={null}
        gdriveLastSynced={null}
        isDriveAutoSyncEnabled={false}
        onConnectGoogle={vi.fn()}
        onDisconnectGoogle={vi.fn()}
        onConnectCalendar={vi.fn()}
        onSyncToDrive={vi.fn()}
        onLoadFromDrive={vi.fn()}
        onToggleDriveAutoSync={vi.fn()}
        showToast={vi.fn()}
      />
    );
    expect(screen.getByText("Wersja w pełni lokalna")).toBeTruthy();
    expect(document.getElementById("btn-google-drive-connect")).toBeNull();
    expect(document.getElementById("btn-connect-google-calendar")).toBeNull();
  });
});
