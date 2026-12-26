/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

// Injected by vite.config.ts (package.json version).
declare const __APP_VERSION__: string | undefined;

interface ExtraBackupStatus {
  folder: string;
  lastDate: string | null;
  error: string | null;
}

interface Window {
  electronAPI?: {
    exportData: (defaultPath: string, data: string) => Promise<string | null>;
    importData: () => Promise<string | null>;
    showNotification: (title: string, body: string) => Promise<void>;
    updateBadge: (count: string) => Promise<void>;
    onSystemLock: (callback: () => void) => () => void;
    onOpenAddExpense?: (callback: () => void) => () => void;
    onOpenPreferences?: (callback: () => void) => () => void;
    onImportFileDropped?: (callback: (payload: { name: string; bytes: Uint8Array | number[] }) => void) => () => void;
    getImportWatchFolder?: () => Promise<string | null>;
    chooseImportWatchFolder?: () => Promise<string | null>;
    clearImportWatchFolder?: () => Promise<null>;
    getLoginItem?: () => Promise<boolean>;
    setLoginItem?: (openAtLogin: boolean) => Promise<boolean>;
    setProgressBar?: (progress: number) => Promise<void>;
    /** Automatyczna kopia lokalna (UX-01) — tylko aplikacja desktopowa. */
    writeAutoBackup?: (json: string) => Promise<{ ok: boolean; skipped?: string | null; error?: string }>;
    listAutoBackups?: () => Promise<Array<{ name: string; date: string; size: number; modifiedAt: string }>>;
    readAutoBackup?: (name: string) => Promise<{ ok: boolean; json?: string; error?: string }>;
    /** Folder na drugą kopię wybrany przez użytkownika; null = nie wybrano. */
    getBackupFolder?: () => Promise<ExtraBackupStatus | null>;
    chooseBackupFolder?: () => Promise<ExtraBackupStatus | null>;
    clearBackupFolder?: () => Promise<null>;
    openBackupsFolder?: () => Promise<void>;
    checkBiometricsStatus?: (profileId?: string) => Promise<{ available: boolean; isEnrolledForProfile: boolean; platform?: string }>;
    saveBiometricsPin?: (profileId: string, pin: string) => Promise<{ success: boolean; error?: string }>;
    promptBiometricsUnlock?: (profileId: string, promptReason?: string) => Promise<{ success: boolean; pin?: string; error?: string }>;
    removeBiometricsPin?: (profileId: string) => Promise<{ success: boolean; error?: string }>;
    /** Kopia stanu sprzed włączenia szyfrowania (SEC-02), bez rotacji i bez nadpisywania. */
    writePreMigrationBackup?: (json: string) => Promise<{ ok: boolean; skipped?: string | null; error?: string }>;
    /** Usuwa jawne kopie (sprzed szyfrowania i dawne dzienne) po włączeniu skarbca: starsze niż 3 dni, gdy jest kopia zaszyfrowana. */
    purgePlaintextBackups?: () => Promise<{ ok: boolean; removed?: string[]; kept?: string[]; reason?: string | null; error?: string }>;
    /** Kasuje wszystkie automatyczne kopie tego komputera (reset urządzenia). */
    deleteAllBackups?: () => Promise<{ ok: boolean; error?: string }>;
    /** Sekret urządzenia w sejfie systemu (SEC-02). Zwracany sekret to base64 z 32 bajtów. */
    deviceKeyStatus?: () => Promise<{ available: boolean; reason?: string; backend?: string; enrolled: boolean; unreadable?: boolean; pinSet: boolean; lockoutUntil: number | null }>;
    deviceKeyEnroll?: (opts?: { pin?: string }) => Promise<{ ok: boolean; secret?: string; error?: string }>;
    deviceKeyUnlock?: (opts?: { pin?: string }) => Promise<{ ok: boolean; secret?: string; error?: string; failed?: number; lockoutUntil?: number | null }>;
    /** Ustawia, zmienia lub zdejmuje (newPin: null) PIN skarbca. */
    deviceKeySetPin?: (opts: { pin?: string; newPin: string | null }) => Promise<{ ok: boolean; error?: string; failed?: number; lockoutUntil?: number | null }>;
    storageScrubNeeded?: () => Promise<boolean>;
    storageScrubRestart?: (json: string) => Promise<{ ok: boolean; error?: string }>;
    storageScrubRead?: () => Promise<string | null>;
    storageScrubFinish?: () => Promise<void>;
    deviceKeyRemove?: () => Promise<{ ok: boolean; error?: string }>;
    platform?: string;
    getWindowState?: () => Promise<{ isMaximized: boolean; isFullScreen: boolean }>;
    onWindowStateChange?: (callback: (state: { isMaximized: boolean; isFullScreen: boolean }) => void) => () => void;
    checkForUpdates?: (manual?: boolean) => Promise<void>;
    /** Czy aplikacja sama pyta GitHuba o nową wersję przy starcie. */
    getAutoUpdateCheck?: () => Promise<boolean>;
    setAutoUpdateCheck?: (enabled: boolean) => Promise<boolean>;
    startDownloadUpdate?: () => Promise<{ manual: boolean } | unknown>;
    installUpdate?: () => Promise<void>;
    onUpdateProgress?: (callback: (progress: { percent: number; bytesPerSecond: number; transferred: number; total: number }) => void) => () => void;
    onUpdateAvailable?: (callback: (info: { version: string; releaseNotes?: string }) => void) => () => void;
    onUpdateDownloaded?: (callback: (info: { version: string }) => void) => () => void;
    onUpdateError?: (callback: (message: string) => void) => () => void;
  };
}
