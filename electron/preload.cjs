const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  writeAutoBackup: (json) => ipcRenderer.invoke('auto-backup-write', json),
  listAutoBackups: () => ipcRenderer.invoke('auto-backup-list'),
  readAutoBackup: (name) => ipcRenderer.invoke('auto-backup-read', name),
  getBackupFolder: () => ipcRenderer.invoke('get-backup-folder'),
  chooseBackupFolder: () => ipcRenderer.invoke('choose-backup-folder'),
  clearBackupFolder: () => ipcRenderer.invoke('clear-backup-folder'),
  openBackupsFolder: () => ipcRenderer.invoke('auto-backup-open-folder'),
  exportData: (defaultPath, data) => ipcRenderer.invoke('export-data', defaultPath, data),
  importData: () => ipcRenderer.invoke('import-data'),
  showNotification: (title, body) => ipcRenderer.invoke('show-notification', title, body),
  updateBadge: (count) => ipcRenderer.invoke('update-badge', count),
  onSystemLock: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('system-lock', handler);
    return () => ipcRenderer.removeListener('system-lock', handler);
  },
  onOpenAddExpense: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('open-add-expense-modal', handler);
    return () => ipcRenderer.removeListener('open-add-expense-modal', handler);
  },
  onOpenPreferences: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('open-preferences', handler);
    return () => ipcRenderer.removeListener('open-preferences', handler);
  },
  onImportFileDropped: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('import-file-dropped', handler);
    ipcRenderer.send('import-listener-ready', true);
    return () => {
      ipcRenderer.removeListener('import-file-dropped', handler);
      ipcRenderer.send('import-listener-ready', false);
    };
  },
  getImportWatchFolder: () => ipcRenderer.invoke('get-import-watch-folder'),
  chooseImportWatchFolder: () => ipcRenderer.invoke('choose-import-watch-folder'),
  clearImportWatchFolder: () => ipcRenderer.invoke('clear-import-watch-folder'),
  getLoginItem: () => ipcRenderer.invoke('get-login-item'),
  setLoginItem: (openAtLogin) => ipcRenderer.invoke('set-login-item', openAtLogin),
  setProgressBar: (progress) => ipcRenderer.invoke('set-progress-bar', progress),
  checkBiometricsStatus: (profileId) => ipcRenderer.invoke('biometrics-status', profileId),
  saveBiometricsPin: (profileId, pin) => ipcRenderer.invoke('biometrics-save-pin', profileId, pin),
  promptBiometricsUnlock: (profileId, promptReason) => ipcRenderer.invoke('biometrics-prompt-unlock', profileId, promptReason),
  removeBiometricsPin: (profileId) => ipcRenderer.invoke('biometrics-remove-pin', profileId),
  writePreMigrationBackup: (json) => ipcRenderer.invoke('auto-backup-write-premigration', json),
  purgePlaintextBackups: () => ipcRenderer.invoke('auto-backup-purge-plaintext'),
  deleteAllBackups: () => ipcRenderer.invoke('auto-backup-delete-all'),
  deviceKeyStatus: () => ipcRenderer.invoke('device-key-status'),
  deviceKeyEnroll: (opts) => ipcRenderer.invoke('device-key-enroll', opts),
  deviceKeyUnlock: (opts) => ipcRenderer.invoke('device-key-unlock', opts),
  deviceKeySetPin: (opts) => ipcRenderer.invoke('device-key-set-pin', opts),
  storageScrubNeeded: () => ipcRenderer.invoke('storage-scrub-needed'),
  storageScrubRestart: (json) => ipcRenderer.invoke('storage-scrub-restart', json),
  storageScrubRead: () => ipcRenderer.invoke('storage-scrub-read'),
  storageScrubFinish: () => ipcRenderer.invoke('storage-scrub-finish'),
  deviceKeyRemove: () => ipcRenderer.invoke('device-key-remove'),
  platform: process.platform,
  getWindowState: () => ipcRenderer.invoke('get-window-state'),
  onWindowStateChange: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('window-state-changed', handler);
    return () => ipcRenderer.removeListener('window-state-changed', handler);
  },
  checkForUpdates: (manual = true) => ipcRenderer.invoke('check-for-updates', manual !== false),
  getAutoUpdateCheck: () => ipcRenderer.invoke('get-auto-update-check'),
  setAutoUpdateCheck: (enabled) => ipcRenderer.invoke('set-auto-update-check', enabled),
  startDownloadUpdate: () => ipcRenderer.invoke('start-download-update'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  onUpdateProgress: (callback) => {
    const handler = (_event, progress) => callback(progress);
    ipcRenderer.on('update-progress', handler);
    return () => ipcRenderer.removeListener('update-progress', handler);
  },
  onUpdateAvailable: (callback) => {
    const handler = (_event, info) => callback(info);
    ipcRenderer.on('update-available', handler);
    return () => ipcRenderer.removeListener('update-available', handler);
  },
  onUpdateDownloaded: (callback) => {
    const handler = (_event, info) => callback(info);
    ipcRenderer.on('update-downloaded', handler);
    return () => ipcRenderer.removeListener('update-downloaded', handler);
  },
  onUpdateError: (callback) => {
    const handler = (_event, err) => callback(err);
    ipcRenderer.on('update-error', handler);
    return () => ipcRenderer.removeListener('update-error', handler);
  }
});
