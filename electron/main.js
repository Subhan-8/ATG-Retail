const { app, BrowserWindow, ipcMain, shell, Menu, dialog } = require('electron');
console.log('--- MAIN PROCESS STARTED ---');
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');
const Store = require('electron-store');
const fetch = require('node-fetch');
const WebSocket = require('ws');
if (typeof global.fetch === 'undefined') global.fetch = fetch;
if (typeof global.Headers === 'undefined') global.Headers = fetch.Headers;
if (typeof global.Request === 'undefined') global.Request = fetch.Request;
if (typeof global.Response === 'undefined') global.Response = fetch.Response;
if (typeof global.WebSocket === 'undefined') global.WebSocket = WebSocket;
const { initWhatsApp } = require('./whatsapp-bridge');
const { resolveMediaRequest } = require('./media-files');
const { exec } = require('child_process');
const { 
  syncSingleProduct, 
  syncStockInstant, 
  syncAllProductsToCloud, 
  startRealtimeOrderListener, 
  processWebOrderToSale, 
  syncPendingWebOrders,
  getCloudConfig,
  DEFAULT_CLOUD_SETTINGS,
  testCloudConnection,
  reloadCloudSettings,
  fetchWebOrderReceipt,
  handleStockReservation,
  handleStockReservationExpiry,
  checkExpiredReservations,
  runCloudCatchUp,
  getCloudStatus,
  setCloudQueueSaver,
  registerCloudQueueHandler,
  queueCloudWork
} = require('./cloud-sync');

// ── Session-aware UserData & Single Instance Lock ────────────────────────────
// In Remote Desktop environments, allow the SAME Windows user to run the app
// on both the physical PC (Console) and via Remote Desktop (RDP) simultaneously.
// By giving each RDP session its own userData subfolder, both sessions get their
// own lock and can run side-by-side, while still preventing duplicates within each session.
const rawSession = (process.env.SESSIONNAME || '').toLowerCase().replace(/[^a-z0-9]/g, '_');
if (rawSession && rawSession !== 'console') {
  try {
    const baseUserData = app.getPath('userData');
    app.setPath('userData', path.join(baseUserData, `session_${rawSession}`));
    console.log(`[SESSION] RDP session detected (${rawSession}) — isolated userData path configured`);
  } catch (err) {
    console.warn('[SESSION] Could not set session userData:', err);
  }
}

// Enforce Single Instance (per session)
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (event, commandLine, workingDirectory) => {
    console.log('[INSTANCE] Second instance launched — bringing main window to front');
    if (mainWindow && !mainWindow.isDestroyed()) {
      // If the renderer crashed while RDP was reconnecting, recreate window
      if (mainWindow.webContents && mainWindow.webContents.isCrashed()) {
        console.warn('[INSTANCE] webContents was crashed — recreating window');
        mainWindow.destroy();
        createWindow();
        return;
      }

      // Restore if minimized
      if (mainWindow.isMinimized()) mainWindow.restore();

      // Ensure window is shown
      mainWindow.show();

      // On Windows, force the window to the foreground over RDP
      mainWindow.setAlwaysOnTop(true);
      mainWindow.focus();
      mainWindow.setAlwaysOnTop(false);

      // Check if window coordinates are off-screen due to RDP resolution change
      try {
        const { screen } = require('electron');
        const bounds = mainWindow.getBounds();
        const display = screen.getDisplayMatching(bounds);
        const area = display.workArea;
        if (
          bounds.x < area.x - 50 ||
          bounds.y < area.y - 50 ||
          bounds.x >= area.x + area.width ||
          bounds.y >= area.y + area.height
        ) {
          console.log('[INSTANCE] Window was offscreen after RDP connect — centering');
          mainWindow.center();
        }
      } catch (err) {
        console.warn('[INSTANCE] Could not verify screen bounds:', err.message);
      }

      // Request a repaint for the RDP display driver
      if (mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
        mainWindow.webContents.invalidate();
      }
    } else {
      // Window was destroyed or never created — create it
      console.log('[INSTANCE] No active window — creating new window');
      createWindow();
    }
  });
}


// Points to C:\ProgramData\al-touheed-garments on Windows
const sharedDataDir = path.join(process.env.ALLUSERSPROFILE || 'C:\\ProgramData', 'al-touheed-garments');

// atg-media://local/<file> serves gallery photos/videos from <photos>/media to the window (it
// can't load file:// from the dev server). Must be declared privileged before 'ready'; `stream`
// lets <video> seek.
const { protocol } = require('electron');
protocol.registerSchemesAsPrivileged([
  { scheme: 'atg-media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

// Define userDataDir as a function to avoid calling app.getPath before ready
const getUserDataDir = () => app.getPath('userData');

// Ensure shared directory exists
if (!fs.existsSync(sharedDataDir)) {
  try {
    fs.mkdirSync(sharedDataDir, { recursive: true });
  } catch (err) {
    console.error('Could not create shared directory:', err);
  }
}

// MIGRATION LOGIC: If a user has existing local data in AppData, 
// move it to ProgramData so it becomes shared across all Windows users.
function migrateToSharedStorage() {
  const filesToMigrate = ['altouheed.db', 'config.json'];
  const userDataPath = getUserDataDir();

  filesToMigrate.forEach(fileName => {
    const oldPath = path.join(userDataPath, fileName);
    const newPath = path.join(sharedDataDir, fileName);

    if (fs.existsSync(oldPath) && !fs.existsSync(newPath)) {
      try {
        fs.copyFileSync(oldPath, newPath);
        console.log(`[MIGRATION] Migrated ${fileName} to shared storage`);
      } catch (err) {
        console.error(`[MIGRATION] Failed to migrate ${fileName}:`, err);
      }
    }
  });

  // Migrate existing photos folder
  const oldPhotosDir = path.join(userDataPath, 'photos');
  const newPhotosDir = path.join(sharedDataDir, 'photos');
  if (fs.existsSync(oldPhotosDir)) {
    if (!fs.existsSync(newPhotosDir)) {
      fs.mkdirSync(newPhotosDir, { recursive: true });
    }
    try {
      const pFiles = fs.readdirSync(oldPhotosDir);
      pFiles.forEach(f => {
        const src = path.join(oldPhotosDir, f);
        const dst = path.join(newPhotosDir, f);
        if (!fs.existsSync(dst)) {
          fs.copyFileSync(src, dst);
          console.log(`[MIGRATION] Migrated photo ${f} to shared storage`);
        }
      });
    } catch (e) {
      console.error('[MIGRATION] Failed to migrate photos:', e);
    }
  }
}

// Initialization will happen in app.whenReady()
function initializeSharedEnvironment() {
  if (process.platform === 'win32') {
    migrateToSharedStorage();
    grantSharedPermissions(sharedDataDir);
  }
}

// Ensure "Users" group has full Modify access to the shared folder on Windows
function grantSharedPermissions(dirPath) {
  if (process.platform !== 'win32') return;
  // (OI)(CI)M = Object Inherit, Container Inherit, Modify access
  const cmd = `icacls "${dirPath}" /grant Users:(OI)(CI)M /T /C`;
  exec(cmd, (err, stdout, stderr) => {
    if (err) console.error(`[PERMISSIONS] Failed to grant access to ${dirPath}:`, err);
    else console.log(`[PERMISSIONS] Successfully granted shared access to ${dirPath}`);
  });
}

// Initialize electron-store in the shared directory
const store = new Store({ cwd: sharedDataDir });

// ── Network mode ─────────────────────────────────────────────────────────────
// 'server' (default): this PC owns the SQLite DB and runs an Express API server
// 'client': all data IPC calls are forwarded to the server PC over HTTP
const networkMode = store.get('networkMode', 'server');
const isClientMode = networkMode === 'client';
const isServerMode = networkMode === 'server';

// IPC channels that must always execute locally regardless of network mode.
// These depend on local hardware (printers, USB), the BrowserWindow context,
// or manage this PC's own configuration.
const LOCAL_CHANNELS = new Set([
  'show-confirm-dialog',      // needs BrowserWindow.fromWebContents(event.sender)
  'show-alert-dialog',        // same (OK-only message box, e.g. the sale-page web-hold alert)
  'select-backup-dir',        // needs dialog.showOpenDialog(mainWindow, ...)
  'get-printers',             // needs event.sender.getPrintersAsync()
  'print-raw',                // local printer hardware
  'print-receipt',            // local printer window
  'print-barcodes-pdf',       // needs mainWindow.webContents.printToPDF
  'get-backup-settings',      // local electron-store
  'set-backup-path',          // local electron-store
  'test-backup',              // local USB operation
  'restore-from-backup',      // local file restoration
  'generate-qr-code',         // local QR code generation
  // NOTE: email and whatsapp settings are intentionally NOT local — they live on the
  // server's electron-store so both PCs see the same SMTP/WhatsApp config and the
  // server is what actually sends mail / runs the WhatsApp engine.
  'get-network-settings',     // network config in electron-store
  'save-network-settings',    // network config
  'generate-network-token',   // generates/saves token in electron-store
  'test-network-connection',  // outbound connectivity test (runs on this PC)
  'relaunch-app',             // restarts THIS PC to apply a network-mode change
]);
// ─────────────────────────────────────────────────────────────────────────────

// Enable Chromium print preview instead of system dialog
app.commandLine.appendSwitch('enable-print-preview');

// ── RDP / Virtual-display compatibility ───────────────────────────────────────
// Only disable GPU when running inside a Remote Desktop session or on Windows 7.
// On Windows 10/11 with a local display, full GPU acceleration is kept for
// smooth scrolling, animations, and overall performance.
const os = require('os');
const isRDP = (process.env.SESSIONNAME || '').toLowerCase().startsWith('rdp');
const isWin7 = os.release().startsWith('6.1');           // Windows 7 = NT 6.1

if (isRDP || isWin7) {
  console.log(`[GPU] Software rendering enabled (RDP=${isRDP}, Win7=${isWin7})`);
  app.commandLine.appendSwitch('disable-gpu');                // no hardware GPU — use CPU software rasterizer
  app.commandLine.appendSwitch('disable-d3d11');              // force D3D9/SW path on Windows 7
  app.commandLine.appendSwitch('no-sandbox');                 // RDP sessions on Win7 can fail sandbox checks
  // NOTE: Do NOT use 'disable-software-rasterizer' here — when GPU is disabled,
  // the software rasterizer is the ONLY rendering path left. Disabling both = blank window.
}
// ─────────────────────────────────────────────────────────────────────────────

let mainWindow;
let SQL;
let db;
let dbWasJustCreated = false; // Flag to prevent overwriting USB backup with a blank DB
let isRestoring = false;      // Flag to completely pause auto-backup during restoration flow
let lastDbLoadTime = 0;

// ── Global crash safety net ──────────────────────────────────────────────────
// Without these, any uncaught error shows the ugly system "A JavaScript error
// occurred in the main process" dialog and kills the app.  Instead, log the
// error and keep running so the user doesn't lose work.
process.on('uncaughtException', (err) => {
  console.error('[CRASH] Uncaught exception in main process:', err);
  // If the mainWindow was destroyed by a GPU/render crash, recreate it
  if (!mainWindow || mainWindow.isDestroyed()) {
    try { createWindow(); } catch (e) { console.error('[CRASH] Failed to recreate window:', e); }
  }
});
process.on('unhandledRejection', (reason) => {
  console.error('[CRASH] Unhandled promise rejection:', reason);
});
// ─────────────────────────────────────────────────────────────────────────────




// Initialize Database
// Schema migrations are in ./database/schema.js (extracted for maintainability)
const { runMigrations } = require('./database/schema');

async function initDatabase() {
  await loadDatabaseFromFile();
  runMigrations(db);
}

async function loadDatabaseFromFile() {
  if (!SQL) {
    SQL = await initSqlJs();
  }
  const dbPath = path.join(sharedDataDir, 'altouheed.db');

  if (fs.existsSync(dbPath)) {
    const buffer = fs.readFileSync(dbPath);
    db = new SQL.Database(buffer);
    dbWasJustCreated = false;
    const stats = fs.statSync(dbPath);
    lastDbLoadTime = stats.mtimeMs;
    console.log(`Database successfully loaded into memory: ${dbPath} (${(buffer.length / 1024).toFixed(1)} KB)`);
  } else {
    db = new SQL.Database();
    dbWasJustCreated = true;
    lastDbLoadTime = Date.now();
    console.log('No database file found on disk; initialized new blank in-memory database.');
  }
}

// -- HOT RELOAD FOR CONCURRENT RDC USERS --
function syncDatabaseFromDisk() {
  const dbPath = path.join(sharedDataDir, 'altouheed.db');
  if (!fs.existsSync(dbPath) || !SQL || isRestoring) return;

  try {
    const stats = fs.statSync(dbPath);
    // Add a tiny buffer (10ms) to avoid self-reloads due to filesystem precision
    if (stats.mtimeMs > lastDbLoadTime + 10) {
      console.log(`[SYNC] External database change detected (File: ${stats.mtimeMs}, Mem: ${lastDbLoadTime}). Reloading...`);
      const buffer = fs.readFileSync(dbPath);
      const newDb = new SQL.Database(buffer);
      if (db) db.close(); // Clean up old memory
      db = newDb;
      lastDbLoadTime = stats.mtimeMs;
    }
  } catch (err) {
    console.warn('[SYNC] Failed to hot-reload database from disk:', err.message);
  }
}

// Map of channel → handler fn; populated by the patched ipcMain.handle below.
// Used by startApiServer to dispatch incoming HTTP requests to the right handler.
const ipcHandlerFunctions = {};

// Channels that mutate data, mapped to the event type(s) they affect.
// broadcastChange uses this to tell all connected renderers what to re-fetch.
const WRITE_EVENTS = {
  'save-sale': ['sales', 'stock'],
  'update-sale': ['sales'],
  'delete-sale': ['sales', 'stock'],
  'confirm-web-order': ['sales'],
  'cancel-web-order': ['sales', 'stock'],
  'save-purchase': ['purchases', 'stock'],
  'save-purchase-return': ['purchases', 'stock'],
  'delete-purchase-return': ['purchases', 'stock'],
  'save-sales-return': ['sales', 'stock'],
  'adjust-stock': ['stock'],
  'save-product': ['products'],
  'update-item': ['products'],
  'save-product-media': ['products'],
  'post-purchases': ['purchases', 'stock'],
  'post-sales-returns': ['sales'],
  'post-purchase-returns': ['purchases'],
  'register': ['users'],
  'update-user': ['users'],
  'delete-user': ['users'],
};

// All renderer windows connected to /api/events (one per open PC).
const sseClients = new Set();

function broadcastChange(type) {
  const data = `data: ${JSON.stringify({ type })}\n\n`;
  for (const client of sseClients) {
    try { client.write(data); } catch { }
  }
}

const { startApiServer } = require('./server/api-server');
const { proxyToServer } = require('./server/client-proxy');

// Intercept ALL IPC handlers to ensure we are always reading/writing the latest data.
// In client mode, non-LOCAL_CHANNELS are forwarded to the server PC instead.
const originalIpcHandle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = function (channel, listener) {
  ipcHandlerFunctions[channel] = listener;
  if (isClientMode && !LOCAL_CHANNELS.has(channel)) {
    originalIpcHandle(channel, async (event, ...args) => {
      return proxyToServer(channel, args, store);
    });
  } else {
    originalIpcHandle(channel, async (event, ...args) => {
      syncDatabaseFromDisk();
      const result = await listener(event, ...args);
      const evTypes = WRITE_EVENTS[channel];
      if (evTypes) evTypes.forEach(broadcastChange);
      return result;
    });
  }
};

// Show a native OS confirm dialog from the main process so Electron correctly
// restores focus to the BrowserWindow when it closes. renderer-side window.confirm
// breaks Chromium's input routing on dismissal and causes a global input freeze.
ipcMain.handle('show-confirm-dialog', async (event, options) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const result = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: [options.cancelLabel || 'Cancel', options.confirmLabel || 'Exit Without Saving'],
    defaultId: 0,
    cancelId: 0,
    title: options.title || 'Unsaved Changes',
    message: options.message || 'You have unsaved changes. Are you sure you want to exit without saving?'
  });
  return result.response === 1;
});

// OK-only native message box (same focus reasons as above). Resolves when the user presses OK.
ipcMain.handle('show-alert-dialog', async (event, options = {}) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  await dialog.showMessageBox(win, {
    type: options.type || 'warning',
    buttons: ['OK'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    title: options.title || 'Al-Touheed Garments',
    message: options.message || '',
    detail: options.detail || undefined,
  });
  return true;
});

// Network settings and backup handlers are registered after app.whenReady()
// (they need saveDatabase and loadDatabaseFromFile which depend on app state)

function isDatabaseBlank() {
  try {
    const sales = db.exec("SELECT COUNT(*) FROM sales");
    if (sales && sales[0].values[0][0] > 0) return false;
    const purchases = db.exec("SELECT COUNT(*) FROM purchases");
    if (purchases && purchases[0].values[0][0] > 0) return false;
    const products = db.exec("SELECT COUNT(*) FROM products WHERE item_no != 'N'");
    if (products && products[0].values[0][0] > 0) return false;
    return true;
  } catch (e) {
    return true;
  }
}

// ── Backup helpers (used by saveDatabase below) ──────────────────────────────
let _backupHelpers = null; // initialized after app.whenReady

function findBackupDrive() {
  return _backupHelpers ? _backupHelpers.findBackupDrive() : null;
}

function saveDatabase() {
  const dbPath = path.join(sharedDataDir, 'altouheed.db');
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(dbPath, buffer);

  const stats = fs.statSync(dbPath);
  lastDbLoadTime = stats.mtimeMs;

  if (isRestoring || dbWasJustCreated || isDatabaseBlank()) {
    console.log(`Skipping USB backup: ${isRestoring ? 'Restore In Progress' : 'DB Blank/Fresh'}`);
    return;
  }

  const backupRoot = findBackupDrive();
  if (!backupRoot) {
    if (store.get('backupDrivePath')) {
      store.set('lastBackupStatus', 'Drive not found (unplugged or missing)');
    }
    return;
  }
  try {
    const atgDir = path.join(backupRoot, 'ATG_Backup');
    fs.mkdirSync(atgDir, { recursive: true });
    const liveFile = path.join(atgDir, 'altouheed.db');
    fs.copyFileSync(dbPath, liveFile);
    if (_backupHelpers) _backupHelpers.saveDailySnapshot(dbPath, atgDir);
    store.set('lastBackupTime', new Date().toISOString());
    store.set('lastBackupStatus', 'OK');
  } catch (err) {
    console.error('Auto-backup failed:', err.message);
    store.set('lastBackupStatus', 'Error: ' + err.message);
  }
}

// Backup and network IPC handlers are registered in app.whenReady() below


function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1100,
    minHeight: 600,
    backgroundColor: '#ffffff',
    show: false, // don't show until ready-to-show fires (prevents blank RDP flash)
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      backgroundThrottling: false, // prevent renderer suspension over RDP / virtual displays
      // enablePreferredSizeMode removed: caused continuous resize reflow storm over RDP
    },
  });

  // Show the window only after the renderer has painted its first frame.
  // Over Remote Desktop this is critical — without it the window can appear
  // blank because the GPU/compositor hasn't finished before RDP captures it.
  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  // Safety fallback for slow RDP / legacy hardware: ensure window appears
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      mainWindow.show();
    }
  }, 3000);

  // ── Crash recovery for RDP / GPU failures ──────────────────────────────────
  // When the renderer or GPU process dies (common over RDP on Windows 7),
  // automatically recreate the window instead of leaving the user stuck.
  mainWindow.webContents.on('render-process-gone', (event, details) => {
    console.error('[CRASH] Renderer process gone:', details.reason, details.exitCode);
    if (!mainWindow.isDestroyed()) mainWindow.destroy();
    setTimeout(() => createWindow(), 500);
  });

  mainWindow.webContents.on('crashed', (event, killed) => {
    console.error('[CRASH] WebContents crashed, killed:', killed);
    if (!mainWindow.isDestroyed()) mainWindow.destroy();
    setTimeout(() => createWindow(), 500);
  });

  mainWindow.on('unresponsive', () => {
    console.warn('[CRASH] Window became unresponsive — waiting for recovery...');
  });
  // ───────────────────────────────────────────────────────────────────────────

  // Load the app
  const isDev = !app.isPackaged || process.env.NODE_ENV === 'development';

  if (isDev) {
    // Try to load from localhost, with retry
    const loadURL = () => {
      mainWindow.loadURL('http://localhost:5174/').catch(err => {
        console.error('Failed to load dev server:', err);
        setTimeout(loadURL, 1000);
      });
    };
    loadURL();
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Disable Electron's print dialog interception to avoid crashes
  mainWindow.webContents.on('before-input-event', (event, input) => {
    // Explicitly prevent native print and save dialogs from Chromium
    if (input.type === 'keyDown' && input.control && (input.key.toLowerCase() === 'p' || input.key.toLowerCase() === 's' || input.key.toLowerCase() === 'b' || input.key.toLowerCase() === 'r' || input.key.toLowerCase() === 'w')) {
      // Guard against 'Object has been destroyed' if webContents was destroyed
      // (e.g. GPU process crash over Remote Desktop)
      if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;
      // Send IPC message to renderer to handle the shortcut
      mainWindow.webContents.send('global-keyboard-shortcut', {
        key: input.key.toLowerCase(),
        ctrlKey: input.control,
        shiftKey: input.shift,
        altKey: input.alt,
        metaKey: input.meta
      });
      event.preventDefault();
    }
  });
}
function rebuildMenu(windowStack = []) {
  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'New Sale', accelerator: 'CmdOrCtrl+B', click: () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('global-keyboard-shortcut', { key: 'b', ctrlKey: true }); } },
        { type: 'separator' },
        { role: 'quit' }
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
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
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
        ...windowStack.map((win) => ({
          label: win.title,
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('switch-to-window', win.id);
          }
        })),
        ...(windowStack.length > 0 ? [{ type: 'separator' }] : []),
        { role: 'close' }
      ]
    },
    {
      role: 'help',
      submenu: [
        {
          label: 'About ATG',
          click: async () => {
            const { dialog } = require('electron');
            dialog.showMessageBox(mainWindow, {
              title: 'About Al-Touheed Garments',
              message: `ATG Management System v${app.getVersion()}\nDeveloped for Al-Touheed Garments.`,
              buttons: ['OK']
            });
          }
        }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

ipcMain.on('update-window-menu', (event, windowStack) => {
  rebuildMenu(windowStack);
});

app.whenReady().then(async () => {
  initializeSharedEnvironment();
  // Gallery previews (see registerSchemesAsPrivileged above); only files inside <photos>/media
  protocol.registerFileProtocol('atg-media', (request, callback) => {
    const filePath = resolveMediaRequest(request.url, sharedDataDir);
    callback(filePath && fs.existsSync(filePath) ? { path: filePath } : { error: -6 /* FILE_NOT_FOUND */ });
  });
  await initDatabase();
  if (isServerMode) {
    initWhatsApp(ipcMain, store); // WhatsApp engine only runs on the server PC
  } else {
    // Client mode: register stub handlers so the proxy picks them up.
    // The real engine runs on PC1; PC2 forwards calls there automatically.
    ['whatsapp-web-get-status', 'whatsapp-web-logout', 'whatsapp-web-restart',
      'whatsapp-web-send-message', 'whatsapp-web-send-pdf-direct'].forEach(ch => {
        ipcMain.handle(ch, async () => null);
      });
  }
  // Ensure existing backup drive is paired for dynamic discovery
  findBackupDrive();
  // Reset the fresh-DB flag so real user saves DO get backed up
  dbWasJustCreated = false;

  if (isServerMode) {
    // Auto-generate a network token on first run so the server is ready to pair immediately
    if (!store.get('networkToken')) {
      const crypto = require('crypto');
      store.set('networkToken', crypto.randomBytes(16).toString('hex'));
      console.log('[NETWORK] Generated initial network token');
    }
    startApiServer(store, ipcHandlerFunctions, LOCAL_CHANNELS, syncDatabaseFromDisk, WRITE_EVENTS, broadcastChange, sseClients);
  }

  createWindow();
  rebuildMenu();

  // ── Cloud Sync: Realtime listener & catchup for incoming web orders ────────
  let webOrderHandler = null; // reused by save-cloud-settings to restart the listener
  // Emails the shop the full details of a newly arrived order (awaiting confirmation on the Web
  // Orders page); assigned once the handlers are registered below (always before any import
  // promise resolves). The customer gets their code only when the shop confirms.
  let notifyNewWebOrder = () => {};
  // Orders/holds picked up by syncPendingWebOrders: save, refresh every PC, alert, push stock
  const handleImportedWebOrders = (imported) => {
    if (!imported || imported.length === 0) return;
    saveDatabase();
    broadcastChange('sales');
    broadcastChange('stock');
    broadcastChange('products');
    imported.forEach(res => {
      if (res.saleId) notifyNewWebOrder(res);
      if (res.affectedProductIds && res.affectedProductIds.length) {
        syncStockInstant(db, { productIds: res.affectedProductIds }).catch(() => { });
      }
    });
    console.log(`[MAIN] ✅ Synced ${imported.length} web orders/holds and updated live stock.`);
  };
  if (isServerMode) {
    // 1. Initial catch-up: process any pending web orders placed while app was offline
    syncPendingWebOrders(db).then(handleImportedWebOrders)
      .catch(e => console.warn('[MAIN] Error in syncPendingWebOrders:', e.message));

    // 2. Realtime listener: process incoming web orders instantaneously as they are placed
    function handleIncomingWebOrder(newOrder) {
      console.log('[MAIN] 🔔 Incoming web order:', newOrder.order_number, newOrder.order_status);

      // Handle 20-min temporary stock reservation
      if (newOrder.order_status === 'reserved' || newOrder.payment_status === 'checkout_initiated') {
        const res = handleStockReservation(db, newOrder);
        if (res) {
          saveDatabase();
          broadcastChange('stock');
          broadcastChange('products');

          // Show OS desktop notification
          try {
            const { Notification } = require('electron');
            if (Notification.isSupported()) {
              new Notification({
                title: `⏳ Stock Reserved: #${newOrder.order_number}`,
                body: `${newOrder.customer_name || 'Customer'} has entered 20-min checkout (PKR ${Math.round(newOrder.total_amount || 0).toLocaleString()})`
              }).show();
            }
          } catch { }
        }
        return;
      }

      // Handle reservation expiration
      if (newOrder.order_status === 'expired' || newOrder.order_status === 'cancelled') {
        handleStockReservationExpiry(db, newOrder);
        saveDatabase();
        broadcastChange('stock');
        broadcastChange('products');
        return;
      }

      const result = processWebOrderToSale(db, newOrder);
      if (result) {
        notifyNewWebOrder(result);
        saveDatabase();
        broadcastChange('sales');
        broadcastChange('stock');
        broadcastChange('products');

        // Sync reduced stock count back to Supabase cloud instantly
        if (result.affectedProductIds && result.affectedProductIds.length) {
          syncStockInstant(db, { productIds: result.affectedProductIds }).catch(() => { });
        }

        // Notify frontend renderer
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('new-web-order', {
            ...newOrder,
            invoiceNo: result.invoiceNo,
            createdByName: result.createdByName
          });
        }

        // Show OS desktop notification
        try {
          const { Notification } = require('electron');
          if (Notification.isSupported()) {
            new Notification({
              title: `New web order ${newOrder.order_number} — please confirm`,
              body: `${result.customerName} - PKR ${result.totalAmount.toLocaleString()} (${newOrder.payment_method || 'Online'}). Open Web Orders to confirm or cancel.`
            }).show();
          }
        } catch { }
      }
    }

    try {
      webOrderHandler = handleIncomingWebOrder;
      startRealtimeOrderListener(db, handleIncomingWebOrder);
    } catch (err) {
      console.warn('[MAIN] Could not initialize cloud realtime order listener:', err.message);
    }

    // 3. Periodic safety check: auto-expire reservations older than 20m & sync pending web orders
    setInterval(() => {
      checkExpiredReservations(db).then((expired) => {
        if (expired && expired.length > 0) {
          saveDatabase();
          broadcastChange('stock');
          broadcastChange('products');
          console.log(`[MAIN] ⏰ Released ${expired.length} expired reservations back to inventory.`);
        }
      }).catch(() => {});

      syncPendingWebOrders(db).then(handleImportedWebOrders).catch(() => { });
    }, 30000);
  }

  // IPC handler to manually trigger cloud sync from UI
  ipcMain.handle('sync-all-to-cloud', async () => {
    try {
      const result = await syncAllProductsToCloud(db);
      return { success: true, ...result };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  // IPC handler to instantly sync specific items or products to cloud
  ipcMain.handle('sync-stock-instant', async (event, payload) => {
    return await syncStockInstant(db, payload || {});
  });

  // Website connection + catch-up queue, for the sidebar indicator (client PCs ask the server)
  ipcMain.handle('get-cloud-status', async () => getCloudStatus(db));

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });

  const dbProxy = new Proxy({}, {
    get: (target, prop) => {
      if (!db) return undefined;
      const value = db[prop];
      if (typeof value === 'function') return value.bind(db);
      return value;
    }
  });

  require('./ipc/handlers/products')(ipcMain, dbProxy, saveDatabase, sharedDataDir, syncSingleProduct);
  require('./ipc/handlers/purchases')(ipcMain, dbProxy, saveDatabase, syncStockInstant);
  require('./ipc/handlers/users')(ipcMain, dbProxy, saveDatabase, store);
  require('./ipc/handlers/printers')(ipcMain);
  require('./ipc/handlers/stock')(ipcMain, dbProxy, saveDatabase, syncStockInstant);
  const invoiceSenders = require('./ipc/handlers/settings')(ipcMain, store, reloadCloudSettings, dbProxy, saveDatabase, () => webOrderHandler);
  require('./ipc/handlers/sales')(ipcMain, dbProxy, saveDatabase, syncStockInstant, invoiceSenders);
  const webOrders = require('./ipc/handlers/web-orders')(ipcMain, dbProxy, saveDatabase, syncStockInstant, invoiceSenders);
  notifyNewWebOrder = (imported) => {
    try {
      const order = imported && imported.saleId ? webOrders.loadWebOrder(imported.saleId) : null;
      if (order) invoiceSenders.notifyShopOrder(order, 'new', { skip: imported.webAlerts || [] }).catch(() => {});
    } catch (err) {
      console.error('[WEB-ORDERS] New order email failed:', err.message);
    }
  };
  // Keep the website's copy of the alert settings current (it alerts the shop while this PC is off)
  if (isServerMode) invoiceSenders.pushShopNotifySettings().catch(() => {});

  // ── Website catch-up queue (server PC only) ───────────────────────────────
  // Website updates that failed while offline are kept in cloud_outbox and retried every
  // minute. On reconnect, website orders/holds placed meanwhile are imported FIRST, then the
  // stock of every live product is re-sent (see runCloudCatchUp in cloud-sync.js).
  if (isServerMode) {
    setCloudQueueSaver(saveDatabase);
<<<<<<< HEAD
    // Customer's confirmation code (email only; WhatsApp is handled directly by external Supabase WhatsApp agent)
    registerCloudQueueHandler('customer_code', async (saleId, payload) => {
      const order = webOrders.loadWebOrder(parseInt(saleId, 10));
      if (!order || order.status !== 'confirmed' || !order.orderCode) return true; // nothing to send any more
      const channels = (Array.isArray(payload.only) && payload.only.length ? payload.only : ['email']).filter(ch => ch === 'email');
      if (channels.length === 0) {
        // WhatsApp was in the queued payload; clear it since Supabase agent handles WhatsApp texts
        return true;
      }
=======
    // Customer's confirmation code (email / WhatsApp) that couldn't be sent when the order was confirmed
    registerCloudQueueHandler('customer_code', async (saleId, payload) => {
      const order = webOrders.loadWebOrder(parseInt(saleId, 10));
      if (!order || order.status !== 'confirmed' || !order.orderCode) return true; // nothing to send any more
      const channels = Array.isArray(payload.only) && payload.only.length ? payload.only : ['email', 'whatsapp'];
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
      const status = await invoiceSenders.sendOrderConfirmation({
        orderCode: order.orderCode,
        orderNumber: order.orderNumber,
        invoiceNo: order.invoiceNo,
        invoiceDateTime: order.placedAt,
        customerName: order.customerName,
        customerEmail: order.email,
        customerPhone: order.customerPhone,
        totalAmount: order.total,
      }, { only: channels });
      const failed = channels.filter((ch) => String(status[ch] || '').startsWith('failed'));
      if (!failed.length) {
        console.log(`[WEB-ORDERS] 📨 Confirmation code for ${order.orderNumber} sent after reconnect`);
        return true;
      }
      // Only resend what still failed next time
<<<<<<< HEAD
      queueCloudWork(dbProxy, 'customer_code', saleId, { only: failed }, failed.map((ch) => status[ch]).join('; '));
=======
      if (failed.length < channels.length) queueCloudWork(dbProxy, 'customer_code', saleId, { only: failed }, failed.map((ch) => status[ch]).join('; '));
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
      return false;
    });

    let catchUpRunning = false;
    const cloudCatchUp = () => {
      if (catchUpRunning || isRestoring) return;
      catchUpRunning = true;
      runCloudCatchUp(dbProxy, {
        onReconnect: () => syncPendingWebOrders(db).then(handleImportedWebOrders),
      })
        .then((res) => {
          if (res && res.done) broadcastChange('products');
        })
        .catch((err) => console.warn('[CLOUD-SYNC] Catch-up pass failed:', err.message))
        .finally(() => { catchUpRunning = false; });
    };
    setTimeout(cloudCatchUp, 15000);
    setInterval(cloudCatchUp, 60000);
  }
  require('./ipc/handlers/reports')(ipcMain, dbProxy);

  // Backup handlers — need loadDatabaseFromFile and state accessors
  _backupHelpers = require('./ipc/handlers/backup')(
    ipcMain, store, sharedDataDir,
    dbProxy,
    () => isRestoring,
    loadDatabaseFromFile,
    (v) => { isRestoring = v; },
    (v) => { db = v; }
  );

  // Network settings handlers
  require('./ipc/handlers/network')(ipcMain, store, networkMode, saveDatabase, app);
});

app.on('before-quit', () => {
  try {
    saveDatabase();
  } catch (_) {}
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    saveDatabase();
    db.close();
    app.quit();
  }
});
