const { app, BrowserWindow, shell, Menu, dialog, ipcMain, Notification, powerMonitor, Tray, globalShortcut, nativeImage, nativeTheme, systemPreferences, safeStorage, session } = require("electron");
const path = require("path");
const net = require("net");
const { execFile } = require("child_process");
const { autoUpdater } = require("electron-updater");
const { createStatementWatcher } = require("./statementWatcher.cjs");
const storageScrub = require("./storageScrub.cjs");
const windowStateKeeper = require("electron-window-state");
const log = require("electron-log");
const fs = require("fs");
const os = require("os");
// Route electron-updater's internal logging to a file (~/Library/Logs/Saldo
// on macOS, %USERPROFILE%\AppData\Roaming\Saldo\logs on Windows) so update
// failures in the field are actually diagnosable, e.g. via the bug-report form.
log.transports.file.level = "info";
log.transports.console.level = process.env.NODE_ENV === "production" ? false : "info";
autoUpdater.logger = log;

process.on('unhandledRejection', (reason) => {
  log.error('[Main] Nieobsłużone odrzucenie obietnicy:', reason instanceof Error ? reason.stack : reason);
});
// The renderer (UpdateToast) asks before downloading — auto-downloading on
// every startup check wasted bandwidth and produced a second, native
// "restart and install" prompt on top of the in-app one.
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;

const RELEASES_URL = "https://github.com/Silvanion/saldo/releases/latest";

// Set environment flags so our server knows it's running inside Electron
process.env.IS_ELECTRON = "true";
// Also default to production unless overridden
if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = "production";
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  // Ensure we exit cleanly and quickly
  process.exit(0);
}

// Musi się wykonać, zanim Chromium otworzy pliki bazy. Błąd zostawia dane na miejscu.
try {
  if (storageScrub.removeOldStorage(app.getPath("userData"))) log.info("[Skarbiec] Usunięto pliki bazy sprzed szyfrowania.");
} catch (err) {
  log.error("[Skarbiec] Usunięcie plików bazy sprzed szyfrowania nie powiodło się:", err.message);
}

let mainWindow;
let localServer;
let tray = null;
let cachedBadgeOverlayIcon; // undefined = not attempted yet, null = attempted and failed
let pendingImportFilePath; // set when a statement file is opened before the renderer can take it
// Import odbiera dopiero otwarty profil. Na ekranie odblokowania (albo przed załadowaniem okna) nikt by pliku nie dostał.
let importListenerReady = false;

// Statement file opened via Finder/Explorer "Open with", a Dock/taskbar-icon
// drop, or a double-click while the app is already running — distinct from
// the in-app dropzone (ImportTransactionsModal), which only reacts to drops
// made while that modal is already open.
const IMPORT_FILE_EXTENSIONS = ['.csv', '.pdf', '.sta', '.mt940', '.940', '.xml', '.ofx', '.qfx'];
const MAX_IMPORT_FILE_BYTES = 50 * 1024 * 1024; // 50 MB, tyle samo co PDF wybrany w oknie importu (parsePdf.ts)

function isImportableFile(filePath) {
  return typeof filePath === 'string' && IMPORT_FILE_EXTENSIONS.includes(path.extname(filePath).toLowerCase());
}

async function openImportFile(filePath) {
  if (!isImportableFile(filePath)) return;
  if (!mainWindow || mainWindow.isDestroyed()) {
    pendingImportFilePath = filePath;
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
  if (!importListenerReady) {
    pendingImportFilePath = filePath;
    return;
  }
  try {
    const stat = await fs.promises.stat(filePath);
    if (stat.size > MAX_IMPORT_FILE_BYTES) {
      log.warn(`[OpenFile] Odrzucono plik przekraczający limit rozmiaru (${stat.size} B): ${path.basename(filePath)}`);
      dialog.showErrorBox('Plik jest za duży', 'Maksymalny rozmiar pliku wyciągu do importu to 50 MB.');
      return;
    }
    const bytes = await fs.promises.readFile(filePath);
    mainWindow.webContents.send('import-file-dropped', { name: path.basename(filePath), bytes });
  } catch (err) {
    log.error("[OpenFile] Błąd odczytu pliku do zaimportowania:", err);
  }
}

// Optional: watch one user-chosen folder (e.g. where the browser saves bank
// exports) and offer new statements via a system notification. Nothing is
// imported automatically — clicking the notification opens the normal import
// preview, so the user still confirms every import.
const importWatchConfigPath = () => path.join(app.getPath('userData'), 'import-watch.json');
const activeNotifications = new Set();

function readImportWatchFolder() {
  try {
    const { folder } = JSON.parse(fs.readFileSync(importWatchConfigPath(), 'utf8'));
    return typeof folder === 'string' && folder ? folder : null;
  } catch {
    return null;
  }
}

function notifyNewStatement(filePath) {
  if (!Notification.isSupported()) return;
  const notification = new Notification({
    title: 'Nowy wyciąg bankowy',
    body: `${path.basename(filePath)} — kliknij, aby przejrzeć i zaimportować`
  });
  activeNotifications.add(notification); // held so it isn't GC'd before the click
  notification.on('click', () => openImportFile(filePath));
  notification.on('close', () => activeNotifications.delete(notification));
  notification.show();
}

const statementWatcher = createStatementWatcher({ onNewFile: notifyNewStatement });

function applyImportWatchFolder(folder) {
  statementWatcher.stop();
  if (!folder) return;
  try {
    statementWatcher.start(folder);
  } catch (err) {
    log.error("[ImportWatch] Nie udało się obserwować folderu:", err);
  }
}

function saveImportWatchFolder(folder) {
  fs.writeFileSync(importWatchConfigPath(), JSON.stringify({ folder }));
  applyImportWatchFolder(folder);
}

// Registered before app.whenReady() — required on macOS to catch a file
// opened at cold start (double-click / Dock drop before the app was running).
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (app.isReady()) {
    openImportFile(filePath);
  } else {
    pendingImportFilePath = filePath;
  }
});

app.on('second-instance', (event, commandLine, workingDirectory) => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
  // Windows/Linux: a file dropped on the .exe/shortcut, or "Open with Saldo",
  // relaunches with the file path as the last CLI argument.
  const filePath = commandLine[commandLine.length - 1];
  if (isImportableFile(filePath)) {
    openImportFile(filePath);
  }
});

function isAppUrl(url, port) {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1') && u.port === String(port);
  } catch {
    return false;
  }
}

function triggerAddExpense() {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send('open-add-expense-modal');
  }
}

function createTray() {
  const isMac = process.platform === 'darwin';
  const iconPath = isMac
    ? path.join(__dirname, '../build/trayTemplate.png')
    : path.join(__dirname, '../build/icon.png');

  let trayIcon;
  try {
    trayIcon = nativeImage.createFromPath(iconPath);
    if (isMac) {
      trayIcon.setTemplateImage(true);
    } else {
      trayIcon = trayIcon.resize({ width: 16, height: 16 });
    }
  } catch (err) {
    log.error("[Tray] Błąd wczytywania ikony zasobnika:", err);
    return;
  }

  tray = new Tray(trayIcon);
  tray.setToolTip('Saldo');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Pokaż Saldo',
      click: () => {
        if (mainWindow) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          if (!mainWindow.isVisible()) mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    {
      label: 'Dodaj wydatek...',
      accelerator: 'CmdOrControl+Shift+E',
      click: () => {
        triggerAddExpense();
      }
    },
    { type: 'separator' },
    {
      label: 'Sprawdź aktualizacje...',
      click: () => checkForUpdates(true)
    },
    { type: 'separator' },
    {
      label: 'Zakończ Saldo',
      click: () => {
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);

  tray.on('click', () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.focus();
      } else {
        mainWindow.show();
      }
    }
  });
}

// Utility to find a free port
function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.listen(port, "127.0.0.1", () => srv.close(() => resolve(true)));
  });
}

// The renderer keeps all data in IndexedDB/localStorage, which Chromium scopes
// per origin — and the origin includes the port. A new random port on every
// launch therefore meant a fresh, empty database each time (the old data was
// still on disk, just orphaned under http_localhost_<oldPort>). The port is
// now chosen once and persisted, so the origin stays stable across launches.
const DEFAULT_SERVER_PORT = 47819;

function serverPortFilePath() {
  return path.join(app.getPath("userData"), "server-port.json");
}

function readSavedServerPort() {
  try {
    const { port } = JSON.parse(fs.readFileSync(serverPortFilePath(), "utf8"));
    return Number.isInteger(port) && port > 0 && port < 65536 ? port : null;
  } catch {
    return null;
  }
}

function saveServerPort(port) {
  try {
    fs.writeFileSync(serverPortFilePath(), JSON.stringify({ port }), "utf8");
  } catch (err) {
    log.error("[Port] Błąd zapisu portu serwera:", err);
  }
}

function dirSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? dirSize(full) : fs.statSync(full).size;
  }
  return total;
}

// One-time recovery for installs from before the port was persisted: reuse
// the port of the largest existing IndexedDB origin (the one most likely to
// hold the user's real data rather than an abandoned fresh onboarding).
function findLegacyDataPort() {
  try {
    const idbDir = path.join(app.getPath("userData"), "IndexedDB");
    let best = null;
    for (const name of fs.readdirSync(idbDir)) {
      const match = /^http_localhost_(\d+)\.indexeddb\.leveldb$/.exec(name);
      if (!match) continue;
      const size = dirSize(path.join(idbDir, name));
      if (!best || size > best.size) best = { port: Number(match[1]), size };
    }
    return best ? best.port : null;
  } catch {
    return null;
  }
}

async function resolveServerPort() {
  const saved = readSavedServerPort();
  if (saved) {
    while (!(await isPortFree(saved))) {
      // Dane lokalne (IndexedDB) są przypisane do originu localhost:<port>. Inny port = inny origin,
      // więc użytkownik nie zobaczyłby swoich danych — dlatego pytamy, zamiast cicho zmieniać port (ARCH-01).
      // Inny port to pusta baza. Ze skarbcem użytkownik założyłby w niej nowy, a ten zastąpiłby klucz
      // w sejfie systemu i do właściwych danych zostałby tylko klucz odzyskiwania.
      const hasVault = fs.existsSync(deviceKeyStore().filePath);
      const choice = dialog.showMessageBoxSync({
        type: 'warning',
        title: 'Saldo — port jest zajęty',
        message: `Port ${saved}, z którym są powiązane Twoje dane lokalne, jest zajęty przez inny program.`,
        detail: hasVault
          ? 'Zamknij program, który go używa, i spróbuj ponownie. Dane są nienaruszone.'
          : 'Zamknij program, który go używa, i spróbuj ponownie. Jeśli uruchomisz Saldo na innym porcie, Twoje dane lokalne nie będą widoczne w tej sesji (nie zostaną usunięte).',
        buttons: ['Spróbuj ponownie', 'Zamknij Saldo', ...(hasVault ? [] : ['Uruchom na innym porcie'])],
        defaultId: 0,
        cancelId: 1,
        noLink: true
      });
      if (choice === 0) continue;
      if (choice === 2) {
        // Don't overwrite the saved port — next launch should return to the origin that holds the user's data.
        log.warn(`[Port] Zapisany port ${saved} jest zajęty — użytkownik wybrał port tymczasowy (dane lokalne mogą być niewidoczne w tej sesji).`);
        return getFreePort();
      }
      app.quit();
      return new Promise(() => {}); // aplikacja się zamyka — nie startujemy serwera
    }
    return saved;
  }
  const candidates = [findLegacyDataPort(), DEFAULT_SERVER_PORT].filter(Boolean);
  for (const candidate of candidates) {
    if (await isPortFree(candidate)) {
      saveServerPort(candidate);
      return candidate;
    }
  }
  const port = await getFreePort();
  saveServerPort(port);
  return port;
}

// Set App User Model ID for Windows (required for native notifications)
app.setAppUserModelId("com.saldo.app");

// Branded native About panel (macOS: App menu > About Saldo; Linux: also supported)
app.setAboutPanelOptions({
  applicationName: "Saldo",
  applicationVersion: app.getVersion(),
  version: app.getVersion(),
  copyright: `© ${new Date().getFullYear()} Silvanion`,
  iconPath: path.join(__dirname, "../build/icon.png")
});

// IPC handlers
// --- Automatyczna kopia lokalna (UX-01) ---
const autoBackup = require("./autoBackup.cjs");
const autoBackupDir = () => path.join(app.getPath('userData'), 'backups');

// Druga kopia w folderze wybranym przez użytkownika. Jej błąd nie psuje kopii głównej, tylko trafia do Ustawień.
const extraBackupConfigPath = () => path.join(app.getPath('userData'), 'backup-folder.json');
let extraBackupError = null;

function readExtraBackupConfig() {
  try {
    const { folder, dir } = JSON.parse(fs.readFileSync(extraBackupConfigPath(), 'utf8'));
    return typeof folder === 'string' && folder && typeof dir === 'string' && dir ? { folder, dir } : null;
  } catch {
    return null;
  }
}

function copyToExtraFolder(json) {
  const config = readExtraBackupConfig();
  if (!config) return;
  try {
    autoBackup.writeExtraBackup(config, json);
    extraBackupError = null;
  } catch (err) {
    extraBackupError = err.message;
    log.warn('[AutoBackup] Kopia w wybranym folderze nie powiodła się:', err.message);
  }
}

function extraBackupStatus() {
  const config = readExtraBackupConfig();
  if (!config) return null;
  const latest = autoBackup.listBackups(config.dir)[0];
  const error = extraBackupError || (fs.existsSync(config.folder) ? null : 'Folder jest niedostępny. Podłącz dysk albo wybierz inny folder.');
  return { folder: config.dir, lastDate: latest ? latest.date : null, error };
}

// Tylko okno główne aplikacji może zapisywać i czytać kopie (okno potomne auth dziedziczy preload).
const isMainWindowSender = (event) => Boolean(mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents);

ipcMain.handle('auto-backup-write', (event, json) => {
  if (!isMainWindowSender(event)) return { ok: false, error: 'Niedozwolony nadawca.' };
  try {
    const result = autoBackup.writeDailyBackup(autoBackupDir(), json);
    copyToExtraFolder(json);
    return { ok: true, skipped: result.skipped };
  } catch (err) {
    log.warn('[AutoBackup] Zapis kopii nie powiódł się:', err.message);
    return { ok: false, error: err.message };
  }
});

// --- Sekret urządzenia w sejfie systemu (SEC-02) — tylko okno główne ---
const { createDeviceKeyStore } = require("./deviceKeyStore.cjs");
let deviceKeyStoreInstance = null;
const deviceKeyStore = () => {
  if (!deviceKeyStoreInstance) {
    deviceKeyStoreInstance = createDeviceKeyStore({ safeStorage, fs, path, dir: app.getPath('userData'), platform: process.platform });
  }
  return deviceKeyStoreInstance;
};
const DENIED = { ok: false, error: 'FORBIDDEN_SENDER' };
ipcMain.handle('device-key-status', (event) => (isMainWindowSender(event) ? deviceKeyStore().status() : { available: false, reason: 'FORBIDDEN_SENDER', enrolled: false, pinSet: false, lockoutUntil: null }));
ipcMain.handle('device-key-enroll', (event, opts) => (isMainWindowSender(event) ? deviceKeyStore().enroll({ pin: opts && opts.pin }) : DENIED));
ipcMain.handle('device-key-unlock', (event, opts) => (isMainWindowSender(event) ? deviceKeyStore().unlock({ pin: opts && opts.pin }) : DENIED));
ipcMain.handle('device-key-set-pin', (event, opts) => (isMainWindowSender(event) ? deviceKeyStore().setPin({ pin: opts && opts.pin, newPin: opts && opts.newPin }) : DENIED));
ipcMain.handle('device-key-remove', (event) => (isMainWindowSender(event) ? deviceKeyStore().remove() : DENIED));

ipcMain.handle('auto-backup-write-premigration', (event, json) => {
  if (!isMainWindowSender(event)) return { ok: false, error: 'Niedozwolony nadawca.' };
  try {
    const result = autoBackup.writePreMigrationBackup(autoBackupDir(), json);
    return { ok: true, skipped: result.skipped };
  } catch (err) {
    log.warn('[AutoBackup] Kopia przed migracją nie powiodła się:', err.message);
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('auto-backup-purge-plaintext', (event) => {
  if (!isMainWindowSender(event)) return { ok: false, error: 'Niedozwolony nadawca.' };
  try {
    const result = autoBackup.purgePlaintextBackups(autoBackupDir());
    if (result.removed.length > 0) log.info('[AutoBackup] Usunięto jawne kopie:', result.removed.join(', '));
    return { ok: true, ...result };
  } catch (err) {
    log.warn('[AutoBackup] Sprzątanie jawnych kopii nie powiodło się:', err.message);
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('auto-backup-delete-all', (event) => {
  if (!isMainWindowSender(event)) return { ok: false, error: 'Niedozwolony nadawca.' };
  try {
    autoBackup.deleteAllBackups(autoBackupDir());
    return { ok: true };
  } catch (err) {
    log.warn('[AutoBackup] Usunięcie kopii nie powiodło się:', err.message);
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('auto-backup-list', (event) => (isMainWindowSender(event) ? autoBackup.listBackups(autoBackupDir()) : []));

ipcMain.handle('auto-backup-read', (event, name) => {
  if (!isMainWindowSender(event)) return { ok: false, error: 'Niedozwolony nadawca.' };
  try {
    return { ok: true, json: autoBackup.readBackup(autoBackupDir(), name) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('auto-backup-open-folder', async (event) => {
  if (!isMainWindowSender(event)) return;
  fs.mkdirSync(autoBackupDir(), { recursive: true });
  await shell.openPath(autoBackupDir());
});

ipcMain.on('import-listener-ready', (event, ready) => {
  if (!isMainWindowSender(event)) return;
  importListenerReady = Boolean(ready);
  if (!importListenerReady || !pendingImportFilePath) return;
  const filePath = pendingImportFilePath;
  pendingImportFilePath = undefined;
  openImportFile(filePath);
});

// Pozostałe kanały: ta sama zasada, obcy nadawca dostaje `denied` i nic się nie wykonuje.
const handleFromMain = (channel, denied, handler) => {
  ipcMain.handle(channel, (event, ...args) => (isMainWindowSender(event) ? handler(event, ...args) : denied));
};

// Usunięcie jawnych resztek po włączeniu szyfrowania (electron/storageScrub.cjs).
handleFromMain('storage-scrub-needed', false, () => storageScrub.isNeeded(app.getPath('userData')));
handleFromMain('storage-scrub-read', null, () => storageScrub.readRestoring(app.getPath('userData')));
handleFromMain('storage-scrub-finish', undefined, () => storageScrub.finish(app.getPath('userData')));
handleFromMain('storage-scrub-restart', DENIED, (event, json) => {
  try {
    storageScrub.prepare(app.getPath('userData'), Number(new URL(event.sender.getURL()).port), json);
  } catch (err) {
    log.warn('[Skarbiec] Usunięcie plików bazy sprzed szyfrowania odłożone:', err.message);
    return { ok: false, error: err.message };
  }
  // AppImage i wersja przenośna na Windows działają z tymczasowego katalogu, który znika z zamknięciem programu.
  // `portable.unpackDirName: true` w package.json daje każdemu uruchomieniu własny katalog. Przy wspólnym drugie
  // uruchomienie (np. przeciągnięcie wyciągu na plik .exe) kasowało pliki już działającego Saldo.
  const original = process.env.APPIMAGE || process.env.PORTABLE_EXECUTABLE_FILE;
  // Sam `execPath` gubi parametry uruchomienia, np. własny katalog danych, i Saldo otworzyłoby pustą bazę.
  app.relaunch(original ? { execPath: original, args: process.argv.slice(1) } : undefined);
  app.exit(0);
  return { ok: true };
});

handleFromMain('export-data', null, async (event, defaultPath, data) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath,
    filters: [{ name: 'JSON Files', extensions: ['json'] }]
  });
  if (canceled || !filePath) return null;
  await fs.promises.writeFile(filePath, data, 'utf-8');
  return filePath;
});

handleFromMain('import-data', null, async (event) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [{ name: 'JSON Files', extensions: ['json'] }]
  });
  if (canceled || filePaths.length === 0) return null;
  const stat = await fs.promises.stat(filePaths[0]);
  if (stat.size > autoBackup.MAX_BACKUP_BYTES) {
    throw new Error('Plik kopii jest za duży (maksymalnie 100 MB).');
  }
  const data = await fs.promises.readFile(filePaths[0], 'utf-8');
  return data;
});

handleFromMain('show-notification', undefined, (event, title, body) => {
  if (Notification.isSupported()) {
    new Notification({ title, body }).show();
  }
});

handleFromMain('update-badge', undefined, (event, count) => {
  if (app.dock) {
    // macOS: dock potrafi wyświetlić sam tekst/liczbę na ikonie
    app.dock.setBadge(count || '');
    return;
  }
  // Windows: brak odpowiednika dock-badge — nakładka na ikonę paska zadań
  // (bez konkretnej liczby, bo BrowserWindow.setOverlayIcon przyjmuje tylko
  // statyczny obrazek, nie tekst)
  if (mainWindow && typeof mainWindow.setOverlayIcon === 'function') {
    if (count) {
      if (cachedBadgeOverlayIcon === undefined) {
        try {
          const overlay = nativeImage.createFromPath(path.join(__dirname, "../build/badgeOverlay.png"));
          cachedBadgeOverlayIcon = overlay.isEmpty() ? null : overlay;
        } catch (err) {
          log.error("[Badge] Błąd wczytywania ikony nakładki:", err);
          cachedBadgeOverlayIcon = null;
        }
      }
      mainWindow.setOverlayIcon(cachedBadgeOverlayIcon, `${count} zaległych płatności`);
    } else {
      mainWindow.setOverlayIcon(null, "");
    }
  }
});

handleFromMain('get-import-watch-folder', null, () => readImportWatchFolder());

handleFromMain('choose-import-watch-folder', null, async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Wybierz folder z wyciągami bankowymi',
    properties: ['openDirectory']
  });
  if (canceled || !filePaths[0]) return readImportWatchFolder();
  saveImportWatchFolder(filePaths[0]);
  return filePaths[0];
});

handleFromMain('clear-import-watch-folder', null, () => {
  saveImportWatchFolder(null);
  return null;
});

handleFromMain('get-backup-folder', null, () => extraBackupStatus());

handleFromMain('choose-backup-folder', null, async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Wybierz folder na drugą kopię',
    properties: ['openDirectory', 'createDirectory']
  });
  if (canceled || !filePaths[0]) return extraBackupStatus();
  const folder = filePaths[0];
  // Nazwa podfolderu zostaje w ustawieniach, bo macOS potrafi zmienić nazwę komputera po zmianie sieci.
  const config = { folder, dir: autoBackup.extraBackupDir(folder, os.hostname()) };
  fs.writeFileSync(extraBackupConfigPath(), JSON.stringify(config));
  extraBackupError = null;
  // Od razu kopiujemy najnowszą kopię, żeby było widać, że folder działa.
  const latest = autoBackup.listBackups(autoBackupDir())[0];
  if (latest) copyToExtraFolder(autoBackup.readBackup(autoBackupDir(), latest.name));
  return extraBackupStatus();
});

handleFromMain('clear-backup-folder', null, () => {
  fs.rmSync(extraBackupConfigPath(), { force: true });
  extraBackupError = null;
  return null;
});

handleFromMain('get-login-item', false, () => {
  try {
    const settings = app.getLoginItemSettings();
    return Boolean(settings.openAtLogin);
  } catch (err) {
    log.error("[LoginItem] Błąd odczytu autostartu:", err);
    return false;
  }
});

handleFromMain('set-login-item', false, (event, openAtLogin) => {
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(openAtLogin),
      openAsHidden: false
    });
    const settings = app.getLoginItemSettings();
    return Boolean(settings.openAtLogin);
  } catch (err) {
    log.error("[LoginItem] Błąd zapisu autostartu:", err);
    return false;
  }
});

// --- Pasek postępu (Windows & macOS) ---
handleFromMain('set-progress-bar', undefined, (event, progress) => {
  if (mainWindow) {
    mainWindow.setProgressBar(progress);
  }
});

// --- Biometria / Touch ID & Bezpieczny Magazyn ---
const biometricsPolicy = require("./biometricsPolicy.cjs");
// `mode` przy zapisie działa tylko dla nowych plików, a starsze wersje tworzyły ten plik z prawami domyślnymi.
function restrictBiometricsFile() {
  const biometricsFilePath = path.join(app.getPath('userData'), 'biometrics.json');
  if (fs.existsSync(biometricsFilePath)) fs.chmodSync(biometricsFilePath, 0o600);
}
function loadBiometricsData() {
  try {
    const biometricsFilePath = path.join(app.getPath('userData'), 'biometrics.json');
    if (fs.existsSync(biometricsFilePath)) {
      return JSON.parse(fs.readFileSync(biometricsFilePath, 'utf8'));
    }
  } catch (err) {
    log.error("[Biometrics] Błąd odczytu danych biometrii:", err);
  }
  return {};
}

function saveBiometricsData(data) {
  try {
    const biometricsFilePath = path.join(app.getPath('userData'), 'biometrics.json');
    fs.writeFileSync(biometricsFilePath, JSON.stringify(data), { encoding: 'utf8', mode: 0o600 });
  } catch (err) {
    log.error("[Biometrics] Błąd zapisu danych biometrii:", err);
  }
}

handleFromMain('biometrics-status', { available: false, isEnrolledForProfile: false, platform: process.platform }, (event, profileId) => {
  const isMac = process.platform === 'darwin';
  const hasTouchID = isMac && typeof systemPreferences.canPromptTouchID === 'function' && systemPreferences.canPromptTouchID();
  const encryptionAvailable = typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable();

  // Tylko macOS (Touch ID). Windows: brak realnego monitu Windows Hello — patrz biometricsPolicy.cjs.
  const available = biometricsPolicy.isBiometricsAvailable({ platform: process.platform, canPromptTouchID: hasTouchID, encryptionAvailable });

  let isEnrolledForProfile = false;
  if (profileId && available) {
    const data = loadBiometricsData();
    isEnrolledForProfile = Boolean(data[profileId]);
  }

  return {
    available,
    isEnrolledForProfile,
    platform: process.platform
  };
});

handleFromMain('get-window-state', { isMaximized: false, isFullScreen: false }, () => {
  if (!mainWindow || mainWindow.isDestroyed()) return { isMaximized: false, isFullScreen: false };
  return {
    isMaximized: mainWindow.isMaximized(),
    isFullScreen: mainWindow.isFullScreen()
  };
});

handleFromMain('check-for-updates', undefined, async (event, manual = true) => {
  checkForUpdates(manual !== false);
});

// Automatyczne sprawdzanie przy starcie można wyłączyć: zapytanie ujawnia GitHubowi adres IP i wersję aplikacji.
const updateSettingsPath = () => path.join(app.getPath('userData'), 'update-settings.json');

function readAutoUpdateCheck() {
  try {
    return JSON.parse(fs.readFileSync(updateSettingsPath(), 'utf8')).autoCheck !== false;
  } catch {
    return true;
  }
}

handleFromMain('get-auto-update-check', true, () => readAutoUpdateCheck());

handleFromMain('set-auto-update-check', true, (event, enabled) => {
  try {
    fs.writeFileSync(updateSettingsPath(), JSON.stringify({ autoCheck: Boolean(enabled) }), 'utf8');
  } catch (err) {
    log.error("[AutoUpdater] Błąd zapisu ustawienia:", err);
  }
  return readAutoUpdateCheck();
});

handleFromMain('start-download-update', undefined, async () => {
  // Squirrel.Mac only installs an update whose code signature satisfies the
  // running app's designated requirement — impossible for ad-hoc/unsigned
  // builds. Send those users to the release page instead of letting them
  // download ~100 MB only to have "restart and install" silently do nothing.
  if (process.platform === 'darwin' && !(await isDeveloperIdSigned())) {
    await shell.openExternal(RELEASES_URL);
    return { manual: true };
  }
  // Wersja przenośna Windows nie ma własnego mechanizmu aktualizacji: latest.yml
  // wskazuje instalator, więc autoUpdater zainstalowałby obok osobną kopię
  // w AppData\Local\Programs, a plik .exe, z którego użytkownik startuje,
  // zostałby stary. Zamiast tego otwieramy stronę wydania z nowym plikiem .exe.
  if (isPortableWindowsBuild()) {
    await shell.openExternal(RELEASES_URL);
    return { manual: true };
  }
  isUserInitiatedUpdate = true;
  await autoUpdater.downloadUpdate();
  return { manual: false };
});

handleFromMain('install-update', undefined, () => {
  isUserInitiatedUpdate = true;
  autoUpdater.quitAndInstall(false, true);
});

handleFromMain('biometrics-save-pin', { success: false, error: 'FORBIDDEN_SENDER' }, async (event, profileId, pin) => {
  if (!biometricsPolicy.canStoreProfilePin(process.platform)) {
    return { success: false, error: 'Odblokowanie biometryczne nie jest obsługiwane na tej platformie.' };
  }
  if (typeof safeStorage.isEncryptionAvailable !== 'function' || !safeStorage.isEncryptionAvailable()) {
    return { success: false, error: 'Szyfrowany magazyn systemowy nie jest dostępny.' };
  }
  try {
    const encryptedBuffer = safeStorage.encryptString(pin);
    const data = loadBiometricsData();
    data[profileId] = encryptedBuffer.toString('base64');
    saveBiometricsData(data);
    return { success: true };
  } catch (err) {
    log.error("[Biometrics] Błąd szyfrowania PIN-u:", err);
    return { success: false, error: err.message };
  }
});

handleFromMain('biometrics-prompt-unlock', { success: false, error: 'FORBIDDEN_SENDER' }, async (event, profileId, promptReason) => {
  if (!biometricsPolicy.canStoreProfilePin(process.platform)) {
    return { success: false, error: 'Odblokowanie biometryczne nie jest obsługiwane na tej platformie.' };
  }
  const data = loadBiometricsData();
  const encryptedBase64 = data[profileId];
  if (!encryptedBase64) {
    return { success: false, error: 'Brak zarejestrowanych danych Touch ID dla tego profilu.' };
  }

  if (process.platform === 'darwin' && typeof systemPreferences.promptTouchID === 'function') {
    try {
      await systemPreferences.promptTouchID(promptReason || 'Odblokuj profil Saldo');
    } catch (err) {
      log.warn("[Biometrics] Weryfikacja Touch ID anulowana lub nieudana:", err);
      return { success: false, error: err.message || 'Weryfikacja anulowana.' };
    }
  }

  try {
    const encryptedBuffer = Buffer.from(encryptedBase64, 'base64');
    const decryptedPin = safeStorage.decryptString(encryptedBuffer);
    return { success: true, pin: decryptedPin };
  } catch (err) {
    log.error("[Biometrics] Błąd odszyfrowania PIN-u:", err);
    return { success: false, error: 'Nie udało się odszyfrować PIN-u magazynem systemowym.' };
  }
});

handleFromMain('biometrics-remove-pin', { success: false, error: 'FORBIDDEN_SENDER' }, async (event, profileId) => {
  try {
    const data = loadBiometricsData();
    if (data[profileId]) {
      delete data[profileId];
      saveBiometricsData(data);
    }
    return { success: true };
  } catch (err) {
    log.error("[Biometrics] Błąd usuwania danych biometrii:", err);
    return { success: false, error: err.message };
  }
});

// --- Auto-update (electron-updater) ---
// Set to true only for the duration of a user-triggered "Sprawdź aktualizacje..."
// check, so the event handlers below know whether to speak up when there's
// nothing to report (silent on the automatic startup check, explicit on a manual one).
let isManualUpdateCheck = false;
// True once the user clicked download/install, so a later failure is reported
// to the renderer instead of leaving the toast stuck on "Pobieranie...".
let isUserInitiatedUpdate = false;

// electron-builder ustawia PORTABLE_EXECUTABLE_FILE tylko w wersji przenośnej (target „portable”).
function isPortableWindowsBuild() {
  return process.platform === 'win32' && Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
}

let developerIdSignedPromise;
function isDeveloperIdSigned() {
  if (!developerIdSignedPromise) {
    developerIdSignedPromise = new Promise((resolve) => {
      if (process.platform !== 'darwin' || !app.isPackaged) return resolve(false);
      // .../Saldo.app/Contents/MacOS/Saldo -> .../Saldo.app
      const bundlePath = path.resolve(path.dirname(process.execPath), '..', '..');
      execFile('/usr/bin/codesign', ['-dv', '--verbose=2', bundlePath], (err, stdout, stderr) => {
        resolve(!err && /Authority=Developer ID Application/.test(String(stderr)));
      });
    });
  }
  return developerIdSignedPromise;
}

autoUpdater.on("checking-for-update", () => {
  log.info("[AutoUpdater] Sprawdzanie dostępności aktualizacji...");
});

autoUpdater.on("update-available", (info) => {
  log.info(`[AutoUpdater] Dostępna aktualizacja: ${info.version}`);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("update-available", {
      version: info.version,
      releaseNotes: typeof info.releaseNotes === "string" ? info.releaseNotes : undefined
    });
  }
});

autoUpdater.on("download-progress", (progressObj) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("update-progress", {
      percent: progressObj.percent,
      bytesPerSecond: progressObj.bytesPerSecond,
      transferred: progressObj.transferred,
      total: progressObj.total
    });
  }
});

autoUpdater.on("update-not-available", () => {
  log.info("[AutoUpdater] Brak nowszej wersji.");
  if (isManualUpdateCheck) {
    dialog.showMessageBox(mainWindow, {
      type: "info",
      title: "Brak aktualizacji",
      message: "Masz zainstalowaną najnowszą wersję aplikacji Saldo."
    });
  }
  isManualUpdateCheck = false;
});

autoUpdater.on("error", (err) => {
  log.error("[AutoUpdater] Błąd:", err instanceof Error ? err.stack : err);
  if (isManualUpdateCheck) {
    dialog.showErrorBox(
      "Nie udało się sprawdzić aktualizacji",
      "Sprawdź połączenie z internetem i spróbuj ponownie później."
    );
  }
  if ((isManualUpdateCheck || isUserInitiatedUpdate) && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("update-error", err instanceof Error ? err.message : String(err));
  }
  isManualUpdateCheck = false;
  isUserInitiatedUpdate = false;
});

autoUpdater.on("update-downloaded", (info) => {
  log.info(`[AutoUpdater] Pobrano aktualizację: ${info.version}`);
  isManualUpdateCheck = false;
  if (mainWindow && !mainWindow.isDestroyed()) {
    // UpdateToast shows its own "restart and install" button.
    mainWindow.webContents.send("update-downloaded", { version: info.version });
    return;
  }
  // No window to show the in-app prompt in (e.g. closed to tray on macOS).
  dialog.showMessageBox({
    type: "info",
    title: "Dostępna nowa wersja",
    message: `Wersja ${info.version} aplikacji Saldo została pobrana. Czy chcesz zainstalować ją teraz?`,
    buttons: ["Restartuj i zainstaluj", "Później"],
    defaultId: 0,
    cancelId: 1
  }).then((result) => {
    if (result.response === 0) {
      autoUpdater.quitAndInstall(false, true); // forceRun = true
    }
  });
});

function checkForUpdates(manual = false) {
  if (!app.isPackaged) {
    log.info("[AutoUpdater] Pominięto sprawdzanie aktualizacji — aplikacja uruchomiona w trybie deweloperskim.");
    if (manual) {
      dialog.showMessageBox(mainWindow, {
        type: "info",
        title: "Sprawdzanie aktualizacji",
        message: "Sprawdzanie aktualizacji jest dostępne tylko w zbudowanej wersji aplikacji (poza trybem deweloperskim)."
      });
    }
    return;
  }
  isManualUpdateCheck = manual;
  // Na automacich checkach (manual=false) nie pokazujemy żadnych dialogów - 
  // electron-updater wywoła eventy update-available / update-not-available / error
  // a te eventy same decydują czy pokazać dialog (tylko gdy manual=true)
  autoUpdater.checkForUpdates().catch((err) => {
    log.error("[AutoUpdater] checkForUpdates() odrzucone:", err);
    if (manual) {
      dialog.showErrorBox(
        "Nie udało się sprawdzić aktualizacji",
        "Sprawdź połączenie z internetem i spróbuj ponownie później."
      );
    }
  });
}

const SAVE_FLUSH_TIMEOUT_MS = 5000;
let quitRequested = false;
let flushInProgress = false;

async function createWindow(port) {
  const mainWindowState = windowStateKeeper({
    defaultWidth: 1280,
    defaultHeight: 800
  });

  // Electron paints a blank window before the SPA finishes loading; without
  // an explicit backgroundColor that default is white, which is a jarring
  // flash in dark mode. Match the OS theme via nativeTheme (same default as
  // the app's "auto" mode in src/hooks/useTheme.ts).
  const backgroundColor = nativeTheme.shouldUseDarkColors ? "#101614" : "#f6f8f7";

  mainWindow = new BrowserWindow({
    x: mainWindowState.x,
    y: mainWindowState.y,
    width: mainWindowState.width,
    height: mainWindowState.height,
    minWidth: 800,
    minHeight: 600,
    title: "Saldo",
    backgroundColor,
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 20, y: 20 },
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      // Słownik pisowni na Windows i Linuksie Chromium pobiera z serwera Google, a Saldo ma nie łączyć się z nim wcale.
      spellcheck: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
    icon: path.join(__dirname, "../build/icon.png")
  });

  mainWindowState.manage(mainWindow);

  const notifyWindowState = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window-state-changed', {
        isMaximized: mainWindow.isMaximized(),
        isFullScreen: mainWindow.isFullScreen()
      });
    }
  };

  // Native right-click menu on text fields (Cut/Copy/Paste) — without this, right-clicking any input shows nothing.
  mainWindow.webContents.on('context-menu', (event, params) => {
    const menuTemplate = [];

    if (params.isEditable) {
      menuTemplate.push(
        { role: 'undo', enabled: params.editFlags.canUndo },
        { role: 'redo', enabled: params.editFlags.canRedo },
        { type: 'separator' },
        { role: 'cut', enabled: params.editFlags.canCut },
        { role: 'copy', enabled: params.editFlags.canCopy },
        { role: 'paste', enabled: params.editFlags.canPaste },
        { role: 'selectAll', enabled: params.editFlags.canSelectAll }
      );
    } else if (params.selectionText) {
      menuTemplate.push({ role: 'copy' });
    }

    if (menuTemplate.length === 0) return;

    Menu.buildFromTemplate(menuTemplate).popup({ window: mainWindow });
  });

  mainWindow.on('maximize', notifyWindowState);
  mainWindow.on('unmaximize', notifyWindowState);
  mainWindow.on('enter-full-screen', notifyWindowState);
  mainWindow.on('leave-full-screen', notifyWindowState);

  // Handle external links securely
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if ((url.startsWith('http:') || url.startsWith('https:')) && !isAppUrl(url, port)) shell.openExternal(url);
    // Saldo nie otwiera własnych okien: każde takie okno miałoby dostęp do preloadu.
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isAppUrl(url, port)) return;
    event.preventDefault();
    // mailto: — BugReportModal opens the mail client via location.href.
    if (url.startsWith('http:') || url.startsWith('https:') || url.startsWith('mailto:')) {
      shell.openExternal(url);
    }
  });

  // Setup basic application menu to enable Copy/Paste on Mac
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        {
          label: 'Preferences...',
          accelerator: 'CmdOrCtrl+,',
          click: () => {
            if (mainWindow) mainWindow.webContents.send('open-preferences');
          }
        },
        {
          label: 'Sprawdź aktualizacje...',
          click: () => checkForUpdates(true)
        },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    }] : []),
    {
      label: 'File',
      submenu: [
        ...(!isMac ? [{
          label: 'Preferences...',
          accelerator: 'CmdOrCtrl+,',
          click: () => {
            if (mainWindow) mainWindow.webContents.send('open-preferences');
          }
        }, {
          label: 'Sprawdź aktualizacje...',
          click: () => checkForUpdates(true)
        }, { type: 'separator' }] : []),
        isMac ? { role: 'close' } : { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'pasteAndMatchStyle' },
        { role: 'delete' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }]),
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        ...(isMac ? [{ role: 'front' }, { role: 'window' }] : [{ role: 'close' }])
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));

  // Without these handlers a crashed renderer leaves a blank, dead window with
  // nothing in the logs. Reload it, but give up after repeated crashes so a
  // deterministic crash can't loop forever.
  const rendererCrashTimes = [];
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    log.error(`[Renderer] Proces renderera zakończył się: ${details.reason} (kod ${details.exitCode})`);
    if (details.reason === 'clean-exit' || details.reason === 'killed') return;
    const now = Date.now();
    rendererCrashTimes.push(now);
    while (rendererCrashTimes.length && now - rendererCrashTimes[0] > 60000) rendererCrashTimes.shift();
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (rendererCrashTimes.length <= 3) {
        mainWindow.webContents.reload();
      } else {
        dialog.showErrorBox(
          'Saldo przestało odpowiadać',
          'Aplikacja wielokrotnie uległa awarii. Zamknij ją i uruchom ponownie. Szczegóły zapisano w dzienniku aplikacji.'
        );
      }
    }
  });
  mainWindow.webContents.on('unresponsive', () => {
    log.warn('[Renderer] Okno przestało odpowiadać.');
  });
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (isMainFrame) log.error(`[Renderer] Błąd ładowania ${validatedURL}: ${errorDescription} (${errorCode})`);
  });

  // Nowe okno albo przeładowanie strony: poprzedni odbiorca plików już nie istnieje.
  // Nie `did-start-loading`, bo to zdarzenie wywołuje też zwykły eksport pliku.
  importListenerReady = false;
  mainWindow.webContents.on('did-navigate', () => { importListenerReady = false; });

  // Load the web app served by our embedded Express server
  mainWindow.loadURL(`http://localhost:${port}`);

  // Zamknięcie okna w trakcie zapisu lokalnego (szyfrowanie + IndexedDB) mogłoby zgubić ostatnią zmianę.
  // Wstrzymujemy zamknięcie, aż renderer potwierdzi koniec zapisów (window.__saldoFlushPendingSaves),
  // najdłużej SAVE_FLUSH_TIMEOUT_MS, żeby zawieszony zapis nie blokował wyjścia z aplikacji.
  const win = mainWindow;
  let closeAfterFlush = false;
  win.on("close", (event) => {
    if (closeAfterFlush || win.webContents.isDestroyed() || win.webContents.isCrashed()) return;
    event.preventDefault();
    if (flushInProgress) return;
    flushInProgress = true;
    const flush = win.webContents
      .executeJavaScript("typeof window.__saldoFlushPendingSaves === 'function' ? window.__saldoFlushPendingSaves().then(() => true) : true", true)
      .catch((err) => {
        log.warn("[Close] Nie udało się poczekać na zapis przed zamknięciem:", err);
        return false;
      });
    const timeout = new Promise((resolve) => setTimeout(() => resolve("timeout"), SAVE_FLUSH_TIMEOUT_MS));
    Promise.race([flush, timeout]).then((result) => {
      if (result === "timeout") log.warn("[Close] Zapis nie zakończył się w limicie czasu — zamykam mimo to.");
      flushInProgress = false;
      closeAfterFlush = true;
      if (!win.isDestroyed()) win.close();
      if (quitRequested) app.quit();
    });
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  // Samo `spellcheck: false` okna nie wystarcza: sesja i tak pobierała słownik z serwera Google.
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.setSpellCheckerLanguages([]);
  // Domyślnie odrzucamy wszystkie uprawnienia przeglądarkowe (kamera, mikrofon, geolokalizacja itd.);
  // zostawiamy oknu głównemu powiadomienia (przypomnienia o płatnościach) i zapis do schowka („Kopiuj”), bez odczytu.
  const ALLOWED_PERMISSIONS = new Set(["notifications", "clipboard-sanitized-write"]);
  const isMainWindowContent = (wc) => Boolean(mainWindow && !mainWindow.isDestroyed() && wc === mainWindow.webContents);
  session.defaultSession.setPermissionCheckHandler((webContents, permission) =>
    ALLOWED_PERMISSIONS.has(permission) && (!webContents || isMainWindowContent(webContents))
  );
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(ALLOWED_PERMISSIONS.has(permission) && isMainWindowContent(webContents));
  });
  try {
    restrictBiometricsFile();
  } catch (err) {
    log.warn("[Biometrics] Nie udało się ograniczyć praw pliku:", err);
  }
  try {
    // Usuń PIN-y profili zapisane przez wcześniejsze wersje tam, gdzie biometria nie jest już obsługiwana (SEC-07).
    const stored = loadBiometricsData();
    const kept = biometricsPolicy.purgeUnsupportedProfilePins(process.platform, stored);
    if (Object.keys(kept).length !== Object.keys(stored).length) {
      saveBiometricsData(kept);
      log.info("[Biometrics] Usunięto zapisane PIN-y profili (platforma bez obsługi biometrii).");
    }
  } catch (err) {
    log.warn("[Biometrics] Nie udało się wyczyścić zapisanych PIN-ów:", err);
  }
  try {
    const freePort = await resolveServerPort();

    // Older builds registered the PWA service worker (PWABadge now skips it in
    // Electron). With a stable origin, a leftover worker would keep serving
    // the previous version's precached UI after an app update. Only service
    // workers and Cache Storage are cleared — IndexedDB/localStorage (the
    // user's data) are untouched.
    try {
      await session.defaultSession.clearStorageData({ storages: ['serviceworkers', 'cachestorage'] });
    } catch (swErr) {
      log.warn("[Startup] Nie udało się wyczyścić service workerów:", swErr);
    }
    
    // Import the compiled server
    // Note: We expect the app to be built (npm run build) before running Electron in prod
    const serverModulePath = path.join(__dirname, "../dist/server.cjs");
    const { startServer } = require(serverModulePath);
    
    // Start the Express API/Static server
    localServer = await startServer(freePort);
    
    // Open the browser window
    createWindow(freePort);

    // Windows/Linux: a file dropped on the .exe/shortcut, or "Open with
    // Saldo", launches the app with the file path as the last CLI argument
    // (macOS instead fires the 'open-file' event registered above).
    if (process.platform !== 'darwin') {
      const argvFilePath = process.argv[process.argv.length - 1];
      if (isImportableFile(argvFilePath)) {
        openImportFile(argvFilePath);
      }
    }

    // Initialize System Tray
    createTray();

    applyImportWatchFolder(readImportWatchFolder());

    // Register global shortcut for quick expense
    try {
      const registered = globalShortcut.register('CommandOrControl+Shift+E', () => {
        triggerAddExpense();
      });
      if (!registered) {
        log.warn('[GlobalShortcut] Rejestracja skrótu CommandOrControl+Shift+E nie powiodła się.');
      } else {
        log.info('[GlobalShortcut] Zarejestrowano skrót CommandOrControl+Shift+E.');
      }
    } catch (scErr) {
      log.error('[GlobalShortcut] Błąd rejestracji skrótu:', scErr);
    }

    // Silent startup check — event handlers registered above only speak up
    // (via dialogs) when an update is actually found or successfully downloaded.
    // Give the window a moment to finish loading first.
    if (readAutoUpdateCheck()) setTimeout(() => checkForUpdates(false), 3000);

    powerMonitor.on('suspend', () => {
      if (mainWindow) {
        mainWindow.webContents.send('system-lock');
      }
    });

    powerMonitor.on('lock-screen', () => {
      if (mainWindow) {
        mainWindow.webContents.send('system-lock');
      }
    });

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow(freePort);
    });
  } catch (err) {
    console.error("Failed to start embedded server:", err);
    log.error("[Startup] Failed to start embedded server:", err);
    dialog.showErrorBox(
      "Błąd uruchamiania Saldo",
      `Wystąpił błąd podczas uruchamiania aplikacji:\n\n${err && err.stack ? err.stack : err}`
    );
    app.quit();
  }
});

app.on("before-quit", () => {
  quitRequested = true;
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

app.on("quit", () => {
  // Gracefully shutdown the server when Electron quits
  if (localServer) {
    localServer.close();
  }
});
