const { app, BrowserWindow, ipcMain, shell, Menu, dialog } = require('electron');
console.log('--- MAIN PROCESS STARTED ---');
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const PDFDocument = require('pdfkit');
const Store = require('electron-store');
const FormData = require('form-data');
const fetch = require('node-fetch');
const WebSocket = require('ws');
if (typeof global.fetch === 'undefined') global.fetch = fetch;
if (typeof global.Headers === 'undefined') global.Headers = fetch.Headers;
if (typeof global.Request === 'undefined') global.Request = fetch.Request;
if (typeof global.Response === 'undefined') global.Response = fetch.Response;
if (typeof global.WebSocket === 'undefined') global.WebSocket = WebSocket;
const { initWhatsApp, sendMessageDirect, sendPDFDirect } = require('./whatsapp-bridge');
const { exec } = require('child_process');
const QRCode = require('qrcode');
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
  checkExpiredReservations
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


/**
 * Unique ID for this computer to prevent cross-system backup overwrites.
 * Stored in electron-store.
 */
function getSystemId() {
  let id = store.get('system_id');
  if (!id) {
    id = `atg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    store.set('system_id', id);
  }
  return id;
}

/**
 * Checks if the backup drive belongs to another system.
 * Returns true if there is a mismatch (safety hazard).
 */
function checkSystemMismatch(backupPath) {
  if (!backupPath) return false;
  const idFile = path.join(backupPath, 'ATG_Backup', '.atg_system_id');
  if (fs.existsSync(idFile)) {
    const usbId = fs.readFileSync(idFile, 'utf8').trim();
    if (usbId !== getSystemId()) {
      return true;
    }
  }
  return false;
}

// Initialize Database
async function initDatabase() {
  await loadDatabaseFromFile();

  // Create tables
  db.run(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_no TEXT UNIQUE NOT NULL,
      sku TEXT,
      description TEXT NOT NULL,
      purchase_rate REAL NOT NULL,
      sale_rate REAL NOT NULL,
      sizing TEXT NOT NULL,
      packing_quantity INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Add SKU column for existing databases if missing
  const columns = db.exec("PRAGMA table_info(products);");
  const hasSku = Array.isArray(columns) && columns.length > 0 && columns[0].values.some((row) => row[1] === 'sku');
  if (!hasSku) {
    db.run('ALTER TABLE products ADD COLUMN sku TEXT;');
  }

  // Add category column
  const hasCategory = Array.isArray(columns) && columns.length > 0 && columns[0].values.some((row) => row[1] === 'category');
  if (!hasCategory) {
    db.run('ALTER TABLE products ADD COLUMN category TEXT;');
  }

  // Add size_range column
  const hasSizeRange = Array.isArray(columns) && columns.length > 0 && columns[0].values.some((row) => row[1] === 'size_range');
  if (!hasSizeRange) {
    db.run('ALTER TABLE products ADD COLUMN size_range TEXT;');
  }

  const hasPhotoPath = Array.isArray(columns) && columns.length > 0 && columns[0].values.some((row) => row[1] === 'photo_path');
  if (!hasPhotoPath) {
    db.run('ALTER TABLE products ADD COLUMN photo_path TEXT;');
  }

  // Add item_name column for custom website product name
  const hasItemName = Array.isArray(columns) && columns.length > 0 && columns[0].values.some((row) => row[1] === 'item_name');
  if (!hasItemName) {
    db.run('ALTER TABLE products ADD COLUMN item_name TEXT;');
  }

  // Add is_live column to control whether item is published on website
  const hasIsLive = Array.isArray(columns) && columns.length > 0 && columns[0].values.some((row) => row[1] === 'is_live');
  if (!hasIsLive) {
    db.run('ALTER TABLE products ADD COLUMN is_live INTEGER DEFAULT 0;');
  }

  // Add updated_at column
  const hasUpdatedAt = Array.isArray(columns) && columns.length > 0 && columns[0].values.some((row) => row[1] === 'updated_at');
  if (!hasUpdatedAt) {
    db.run('ALTER TABLE products ADD COLUMN updated_at DATETIME;');
  }

  // Add web_price column to products (Online store price override)
  const hasWebPrice = Array.isArray(columns) && columns.length > 0 && columns[0].values.some((row) => row[1] === 'web_price');
  if (!hasWebPrice) {
    try { db.run('ALTER TABLE products ADD COLUMN web_price REAL;'); } catch (e) {}
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS product_variants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      size TEXT NOT NULL,
      label TEXT NOT NULL,
      value TEXT,
      sale_rate REAL,
      position INTEGER NOT NULL,
      FOREIGN KEY (product_id) REFERENCES products(id)
    );
  `);

  // Add sale_rate column to variants if missing
  const variantColumns = db.exec("PRAGMA table_info(product_variants);");
  const variantHasSaleRate = Array.isArray(variantColumns) && variantColumns.length > 0 && variantColumns[0].values.some((row) => row[1] === 'sale_rate');
  if (!variantHasSaleRate) {
    db.run('ALTER TABLE product_variants ADD COLUMN sale_rate REAL;');
  }

  // Add photo_path column to variants for variant-specific images (A, B, C, D...)
  const variantHasPhotoPath = Array.isArray(variantColumns) && variantColumns.length > 0 && variantColumns[0].values.some((row) => row[1] === 'photo_path');
  if (!variantHasPhotoPath) {
    db.run('ALTER TABLE product_variants ADD COLUMN photo_path TEXT;');
  }

  // Add item_code column to variants if missing (Legacy Alphanumeric Support)
  const variantHasItemCode = Array.isArray(variantColumns) && variantColumns.length > 0 && variantColumns[0].values.some((row) => row[1] === 'item_code');
  if (!variantHasItemCode) {
    db.run('ALTER TABLE product_variants ADD COLUMN item_code TEXT;');
    // Migration: Populate item_code for existing variants (ItemNo + Label)
    db.run(`
      UPDATE product_variants 
      SET item_code = (SELECT item_no FROM products WHERE products.id = product_variants.product_id) || label
    `);
    console.log('[MIGRATION] Populated item_code in product_variants');
  }

  // Add web_price column to variants if missing
  const variantHasWebPrice = Array.isArray(variantColumns) && variantColumns.length > 0 && variantColumns[0].values.some((row) => row[1] === 'web_price');
  if (!variantHasWebPrice) {
    try { db.run('ALTER TABLE product_variants ADD COLUMN web_price REAL;'); } catch (e) {}
  }

  // Create users table
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Check if users table has 'role' and 'permissions' columns
  const userColumns = db.exec("PRAGMA table_info(users);");
  const hasRole = Array.isArray(userColumns) && userColumns.length > 0 && userColumns[0].values.some((row) => row[1] === 'role');
  if (!hasRole) {
    db.run("ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'user';");
    db.run("ALTER TABLE users ADD COLUMN permissions TEXT DEFAULT '[]';"); // JSON string

    // Set first user as admin if exists
    // Force update to fix potential double-escaped JSON - Use simple string
    db.run(`UPDATE users SET role = 'admin', permissions = '["all"]' WHERE id = 1`);
  }

  // Two-Factor Authentication columns (additive, idempotent)
  const has2fa = Array.isArray(userColumns) && userColumns.length > 0 && userColumns[0].values.some((row) => row[1] === 'two_factor_enabled');
  if (!has2fa) {
    console.log('[MIGRATION] Adding two-factor authentication columns to users table');
    db.run("ALTER TABLE users ADD COLUMN two_factor_enabled INTEGER DEFAULT 0;");
    db.run("ALTER TABLE users ADD COLUMN two_factor_method TEXT DEFAULT '';");   // legacy single-channel (kept for back-compat)
    db.run("ALTER TABLE users ADD COLUMN two_factor_contact TEXT DEFAULT '';");  // legacy single destination
  }

  // 2FA now supports BOTH channels at once: separate email + phone columns.
  const has2faEmail = Array.isArray(userColumns) && userColumns.length > 0 && userColumns[0].values.some((row) => row[1] === 'two_factor_email');
  if (!has2faEmail) {
    console.log('[MIGRATION] Adding two_factor_email / two_factor_phone columns to users table');
    db.run("ALTER TABLE users ADD COLUMN two_factor_email TEXT DEFAULT '';");
    db.run("ALTER TABLE users ADD COLUMN two_factor_phone TEXT DEFAULT '';");
    // Backfill from the legacy single method/contact so existing 2FA users keep working
    db.run("UPDATE users SET two_factor_email = two_factor_contact WHERE two_factor_method = 'email' AND IFNULL(two_factor_contact,'') <> '';");
    db.run("UPDATE users SET two_factor_phone = two_factor_contact WHERE two_factor_method = 'whatsapp' AND IFNULL(two_factor_contact,'') <> '';");
  }

  // Create purchases table
  db.run(`
    CREATE TABLE IF NOT EXISTS purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      purchase_date DATE NOT NULL,
      invoice_no TEXT,
      supplier_name TEXT NOT NULL,
      total_amount REAL NOT NULL,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Add invoice_no column for existing databases if missing
  const purchaseColumns = db.exec("PRAGMA table_info(purchases);");
  const hasInvoiceNo = Array.isArray(purchaseColumns) && purchaseColumns.length > 0 && purchaseColumns[0].values.some((row) => row[1] === 'invoice_no');
  if (!hasInvoiceNo) {
    db.run('ALTER TABLE purchases ADD COLUMN invoice_no TEXT;');
  }

  // Add is_posted column to purchases if missing
  const hasIsPosted = Array.isArray(purchaseColumns) && purchaseColumns.length > 0 && purchaseColumns[0].values.some((row) => row[1] === 'is_posted');
  if (!hasIsPosted) {
    db.run('ALTER TABLE purchases ADD COLUMN is_posted INTEGER DEFAULT 0;');
  }

  // Add discount and misc_charges columns to purchases if missing
  const purchaseHasDiscount = Array.isArray(purchaseColumns) && purchaseColumns.length > 0 && purchaseColumns[0].values.some((row) => row[1] === 'discount');
  if (!purchaseHasDiscount) {
    db.run('ALTER TABLE purchases ADD COLUMN discount REAL DEFAULT 0;');
  }
  const purchaseHasMisc = Array.isArray(purchaseColumns) && purchaseColumns.length > 0 && purchaseColumns[0].values.some((row) => row[1] === 'misc_charges');
  if (!purchaseHasMisc) {
    db.run('ALTER TABLE purchases ADD COLUMN misc_charges REAL DEFAULT 0;');
  }

  // Create purchase_items table
  db.run(`
    CREATE TABLE IF NOT EXISTS purchase_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      purchase_id INTEGER NOT NULL,
      product_id INTEGER,
      item_code TEXT,
      item_description TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      rate REAL NOT NULL,
      amount REAL NOT NULL,
      FOREIGN KEY (purchase_id) REFERENCES purchases(id),
      FOREIGN KEY (product_id) REFERENCES products(id)
    );
  `);

  // Create purchase_returns table
  db.run(`
    CREATE TABLE IF NOT EXISTS purchase_returns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_date DATE NOT NULL,
      invoice_no TEXT,
      supplier_name TEXT NOT NULL,
      total_amount REAL NOT NULL,
      notes TEXT,
      return_no TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Migration for return_no in purchase_returns
  const prCols = db.exec("PRAGMA table_info(purchase_returns);");
  if (!prCols[0].values.some(r => r[1] === 'return_no')) {
    db.run('ALTER TABLE purchase_returns ADD COLUMN return_no TEXT;');
  }

  // Re-numbering logic for purchase_returns if they have big numbers
  const prBig = db.exec("SELECT COUNT(*) FROM purchase_returns WHERE CAST(return_no AS INTEGER) > 1000000 OR return_no IS NULL");
  if (prBig[0].values[0][0] > 0) {
    const allPR = db.exec("SELECT id FROM purchase_returns ORDER BY id ASC");
    if (allPR.length > 0 && allPR[0].values) {
      allPR[0].values.forEach((row, index) => {
        db.run("UPDATE purchase_returns SET return_no = ? WHERE id = ?", [String(index + 1), row[0]]);
      });
      console.log(`[MIGRATION] Re-numbered ${allPR[0].values.length} purchase returns`);
    }
  }

  // Add is_posted column to purchase_returns if missing
  const returnColumns = db.exec("PRAGMA table_info(purchase_returns);");
  const hasReturnIsPosted = Array.isArray(returnColumns) && returnColumns.length > 0 && returnColumns[0].values.some((row) => row[1] === 'is_posted');
  if (!hasReturnIsPosted) {
    db.run('ALTER TABLE purchase_returns ADD COLUMN is_posted INTEGER DEFAULT 0;');
    console.log('Added is_posted column to purchase_returns');
  }

  // Sales Returns Table
  db.run(`
    CREATE TABLE IF NOT EXISTS sales_returns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_date DATE NOT NULL,
      invoice_no TEXT, -- Original Sale Invoice
      customer_name TEXT,
      total_amount REAL,
      notes TEXT,
      return_no TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Migration for return_no and is_posted in sales_returns
  const srCols = db.exec("PRAGMA table_info(sales_returns);");
  const srColValues = srCols[0].values;
  if (!srColValues.some(r => r[1] === 'return_no')) {
    db.run('ALTER TABLE sales_returns ADD COLUMN return_no TEXT;');
  }
  if (!srColValues.some(r => r[1] === 'is_posted')) {
    db.run('ALTER TABLE sales_returns ADD COLUMN is_posted INTEGER DEFAULT 0;');
    console.log('[MIGRATION] Added is_posted column to sales_returns');
  }

  // Re-numbering logic for sales_returns if they have big numbers
  const srBig = db.exec("SELECT COUNT(*) FROM sales_returns WHERE CAST(return_no AS INTEGER) > 1000000 OR return_no IS NULL");
  if (srBig[0].values[0][0] > 0) {
    const allSR = db.exec("SELECT id FROM sales_returns ORDER BY id ASC");
    if (allSR.length > 0 && allSR[0].values) {
      allSR[0].values.forEach((row, index) => {
        db.run("UPDATE sales_returns SET return_no = ? WHERE id = ?", [String(index + 1), row[0]]);
      });
      console.log(`[MIGRATION] Re-numbered ${allSR[0].values.length} sales returns`);
    }
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS sales_return_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_id INTEGER,
      product_id INTEGER,
      item_code TEXT,
      item_description TEXT,
      quantity REAL,
      price REAL, -- Sale Price being returned
      amount REAL,
      discount REAL DEFAULT 0,
      web_price REAL,
      FOREIGN KEY(return_id) REFERENCES sales_returns(id)
    )
  `);

  // Ensure discount and web_price columns exist in sales_return_items
  const sriCols = db.exec("PRAGMA table_info(sales_return_items);");
  const sriHasDiscount = Array.isArray(sriCols) && sriCols.length > 0 && sriCols[0].values.some((row) => row[1] === 'discount');
  if (!sriHasDiscount) {
    try { db.run('ALTER TABLE sales_return_items ADD COLUMN discount REAL DEFAULT 0;'); } catch (e) {}
  }
  const sriHasWebPrice = Array.isArray(sriCols) && sriCols.length > 0 && sriCols[0].values.some((row) => row[1] === 'web_price');
  if (!sriHasWebPrice) {
    try { db.run('ALTER TABLE sales_return_items ADD COLUMN web_price REAL;'); } catch (e) {}
  }


  // Create purchase_return_items table
  db.run(`
    CREATE TABLE IF NOT EXISTS purchase_return_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_id INTEGER NOT NULL,
      product_id INTEGER,
      item_code TEXT,
      item_description TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      rate REAL NOT NULL,
      amount REAL NOT NULL,
      FOREIGN KEY (return_id) REFERENCES purchase_returns(id),
      FOREIGN KEY (product_id) REFERENCES products(id)
    );
  `);

  // Create profit_sheet table for storing persistent profit percentages and fixed RS values
  db.run(`
    CREATE TABLE IF NOT EXISTS profit_sheet (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      size TEXT NOT NULL,
      percent REAL DEFAULT 0,
      rs REAL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Create companies table for storing company names
  db.run(`
    CREATE TABLE IF NOT EXISTS companies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Insert default placeholder item "N" if it doesn't exist, or update if it exists
  const existingN = db.exec("SELECT id, item_no FROM products WHERE item_no = 'N' LIMIT 1;");
  if (existingN && existingN.length > 0 && existingN[0].values && existingN[0].values.length > 0) {
    // N exists, update it to new structure
    const productId = existingN[0].values[0][0];

    // Delete old variants
    db.run('DELETE FROM product_variants WHERE product_id = ?', [productId]);

    // Update product to Zero size
    db.run(`
      UPDATE products 
      SET size_range = 'Zero', sizing = 'Zero', purchase_rate = 0, sale_rate = 0, description = 'Placeholder'
      WHERE id = ?
    `, [productId]);

    // Insert single variant for N (just "N", no size variants)
    db.run(`
      INSERT INTO product_variants (product_id, size, label, value, sale_rate, position, item_code)
      VALUES (?, 'Zero', '', 'Zero+', 0, 0, 'N')
    `, [productId]);

    // Ensure item_code is set to 'N' for any existing variant of product N
    db.run(`
      UPDATE product_variants 
      SET item_code = 'N' 
      WHERE product_id = ? AND (item_code IS NULL OR item_code = '' OR item_code != 'N');
    `, [productId]);

    console.log('Updated existing placeholder item N to new structure');
  } else {
    // Create new placeholder item N with purchase rate 0 and sale rate 0
    db.run(`
      INSERT INTO products (item_no, description, category, size_range, purchase_rate, sale_rate, packing_quantity, sizing, created_at)
      VALUES ('N', 'Placeholder', 'Boy F/S', 'Zero', 0, 0, 6, 'Zero', datetime('now'))
    `);

    const productResult = db.exec("SELECT id FROM products WHERE item_no = 'N' LIMIT 1;");
    if (productResult && productResult.length > 0 && productResult[0].values && productResult[0].values.length > 0) {
      const productId = productResult[0].values[0][0];

      // Insert single variant for N (just "N", no size variants)
      db.run(`
        INSERT INTO product_variants (product_id, size, label, value, sale_rate, position, item_code)
        VALUES (?, 'Zero', '', 'Zero+', 0, 0, 'N')
      `, [productId]);
    }

    console.log('Created default placeholder item N with 0 rates');
  }

  // Add item_code column to purchase_items if missing
  const piColumns = db.exec("PRAGMA table_info(purchase_items);");
  const hasItemCode = Array.isArray(piColumns) && piColumns.length > 0 && piColumns[0].values.some((row) => row[1] === 'item_code');
  if (!hasItemCode) {
    db.run('ALTER TABLE purchase_items ADD COLUMN item_code TEXT;');
  }

  // Create sales table
  db.run(`
    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_date DATE NOT NULL,
      invoice_no TEXT,
      customer_name TEXT,
      total_amount REAL NOT NULL,
      payment_method TEXT DEFAULT 'Cash',
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Add updated_at column to sales if missing
  const salesColumns = db.exec("PRAGMA table_info(sales);");
  const salesHasUpdatedAt = Array.isArray(salesColumns) && salesColumns.length > 0 && salesColumns[0].values.some((row) => row[1] === 'updated_at');
  if (!salesHasUpdatedAt) {
    db.run('ALTER TABLE sales ADD COLUMN updated_at DATETIME;');
  }

  // Add discount column to sales if missing
  const salesHasDiscount = Array.isArray(salesColumns) && salesColumns.length > 0 && salesColumns[0].values.some((row) => row[1] === 'discount');
  if (!salesHasDiscount) {
    db.run('ALTER TABLE sales ADD COLUMN discount REAL DEFAULT 0;');
  }

  // Add misc_charges column to sales if missing
  const salesHasMisc = Array.isArray(salesColumns) && salesColumns.length > 0 && salesColumns[0].values.some((row) => row[1] === 'misc_charges');
  if (!salesHasMisc) {
    db.run('ALTER TABLE sales ADD COLUMN misc_charges REAL DEFAULT 0;');
  }

  // Add customer_phone column to sales if missing
  const salesHasCustomerPhone = Array.isArray(salesColumns) && salesColumns.length > 0 && salesColumns[0].values.some((row) => row[1] === 'customer_phone');
  if (!salesHasCustomerPhone) {
    db.run('ALTER TABLE sales ADD COLUMN customer_phone TEXT;');
  }

  // Add total_quantity column to sales if missing
  const salesHasTotalQty = Array.isArray(salesColumns) && salesColumns.length > 0 && salesColumns[0].values.some((row) => row[1] === 'total_quantity');
  if (!salesHasTotalQty) {
    db.run('ALTER TABLE sales ADD COLUMN total_quantity INTEGER DEFAULT 0;');
    // Backfill existing sales with calculated quantities
    try {
      db.run(`
        UPDATE sales 
        SET total_quantity = (
          SELECT COALESCE(SUM(quantity), 0) 
          FROM sale_items 
          WHERE sale_items.sale_id = sales.id
        )
      `);
    } catch (e) {
      console.error('Error backfilling total_quantity:', e);
    }
  }

  // Add user_id column to sales if missing (for user tracking reports)
  const salesHasUserId = Array.isArray(salesColumns) && salesColumns.length > 0 && salesColumns[0].values.some((row) => row[1] === 'user_id');
  if (!salesHasUserId) {
    db.run('ALTER TABLE sales ADD COLUMN user_id INTEGER;');
  }

  // Add web order columns to sales if missing
  const salesHasCreatedByName = Array.isArray(salesColumns) && salesColumns.length > 0 && salesColumns[0].values.some((row) => row[1] === 'created_by_name');
  if (!salesHasCreatedByName) {
    try { db.run('ALTER TABLE sales ADD COLUMN created_by_name TEXT;'); } catch (_) {}
  }

  const salesHasWebOrder = Array.isArray(salesColumns) && salesColumns.length > 0 && salesColumns[0].values.some((row) => row[1] === 'web_order_number');
  if (!salesHasWebOrder) {
    try { db.run('ALTER TABLE sales ADD COLUMN web_order_number TEXT;'); } catch (_) {}
  }

  const salesHasReceiptUrl = Array.isArray(salesColumns) && salesColumns.length > 0 && salesColumns[0].values.some((row) => row[1] === 'receipt_url');
  if (!salesHasReceiptUrl) {
    try { db.run('ALTER TABLE sales ADD COLUMN receipt_url TEXT;'); } catch (_) {}
  }

  // Add user_id column to sales_returns if missing
  try { db.exec('ALTER TABLE sales_returns ADD COLUMN user_id INTEGER'); } catch (e) { /* Column likely exists */ }

  // Create sale_items table (must exist before the item_code migration below;
  // on a fresh install the ALTER TABLE would otherwise throw "no such table")
  db.run(`
    CREATE TABLE IF NOT EXISTS sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL,
      product_id INTEGER,
      item_code TEXT,
      item_description TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      sale_rate REAL NOT NULL,
      purchase_rate REAL NOT NULL,
      amount REAL NOT NULL,
      profit REAL NOT NULL,
      FOREIGN KEY (sale_id) REFERENCES sales(id),
      FOREIGN KEY (product_id) REFERENCES products(id)
    );
  `);

  // Add item_code and photo_path columns to sale_items if missing
  const siColumns = db.exec("PRAGMA table_info(sale_items);");
  const siHasItemCode = Array.isArray(siColumns) && siColumns.length > 0 && siColumns[0].values.some((row) => row[1] === 'item_code');
  if (!siHasItemCode) {
    db.run('ALTER TABLE sale_items ADD COLUMN item_code TEXT;');
  }
  const siHasPhotoPath = Array.isArray(siColumns) && siColumns.length > 0 && siColumns[0].values.some((row) => row[1] === 'photo_path');
  if (!siHasPhotoPath) {
    try { db.run('ALTER TABLE sale_items ADD COLUMN photo_path TEXT;'); } catch (e) { }
  }

  // Backfill item_code for all transaction tables (one-time migration check)
  const tablesToBackfill = ['purchase_items', 'sale_items', 'purchase_return_items', 'sales_return_items'];
  tablesToBackfill.forEach(table => {
    try {
      db.run(`
        UPDATE ${table} 
        SET item_code = (
          SELECT pv.item_code 
          FROM product_variants pv 
          WHERE pv.product_id = ${table}.product_id 
          ORDER BY pv.position ASC 
          LIMIT 1
        )
        WHERE (item_code IS NULL OR item_code = '') 
        AND product_id IS NOT NULL;
      `);
      console.log(`[MIGRATION] Backfilled item_code in ${table}`);
    } catch (e) {
      console.error(`[MIGRATION] Failed backfill for ${table}:`, e.message);
    }
  });

  // Create stock_adjustments table
  db.run(`
    CREATE TABLE IF NOT EXISTS stock_adjustments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_code TEXT NOT NULL,
      adjustment_qty INTEGER NOT NULL,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Create stock_reservations table for temporary holds (20 mins during online bank transfer checkout)
  db.run(`
    CREATE TABLE IF NOT EXISTS stock_reservations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      web_order_number TEXT NOT NULL,
      customer_name TEXT,
      customer_phone TEXT,
      customer_email TEXT,
      item_code TEXT NOT NULL,
      quantity INTEGER DEFAULT 1,
      size TEXT,
      expires_at TEXT NOT NULL,
      status TEXT DEFAULT 'active',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Create indexes for performance (crucial for quick stock calculation)
  db.run('CREATE INDEX IF NOT EXISTS idx_variant_item_code ON product_variants(item_code);');
  db.run('CREATE INDEX IF NOT EXISTS idx_sale_item_code ON sale_items(item_code);');
  db.run('CREATE INDEX IF NOT EXISTS idx_purchase_item_code ON purchase_items(item_code);');
  db.run('CREATE INDEX IF NOT EXISTS idx_purchase_returns_item_code ON purchase_return_items(item_code);');
  db.run('CREATE INDEX IF NOT EXISTS idx_sales_returns_item_code ON sales_return_items(item_code);');
  db.run('CREATE INDEX IF NOT EXISTS idx_stock_adjustments_item_code ON stock_adjustments(item_code);');
  db.run('CREATE INDEX IF NOT EXISTS idx_stock_res_code ON stock_reservations(item_code, status);');
  db.run('CREATE INDEX IF NOT EXISTS idx_stock_res_order ON stock_reservations(web_order_number);');
  db.run('CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase_id ON purchase_items(purchase_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON sale_items(sale_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_sales_returns_return_id ON sales_return_items(return_id);');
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
  'save-purchase': ['purchases', 'stock'],
  'save-purchase-return': ['purchases', 'stock'],
  'delete-purchase-return': ['purchases', 'stock'],
  'save-sales-return': ['sales', 'stock'],
  'adjust-stock': ['stock'],
  'save-product': ['products'],
  'update-item': ['products'],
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

// Forward an IPC call from this (client) PC to the server PC via HTTP.
// Used in client mode for all non-LOCAL_CHANNELS.
async function proxyToServer(channel, args) {
  const addr = store.get('serverAddress', '');
  const token = store.get('networkToken', '');
  if (!addr) throw new Error('No server address configured. Set it in Network Settings.');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(`${addr}/api/ipc/${channel}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-network-token': token },
      body: JSON.stringify({ args: args || [] }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    if (!response.ok) throw new Error(`Server returned HTTP ${response.status}`);
    const data = await response.json();
    if (data.success === false) throw new Error(data.error || 'Server error');
    return data.result;
  } catch (err) {
    clearTimeout(timeoutId);
    throw err.name === 'AbortError' ? new Error('Could not reach server — check that the server PC is running and the address is correct') : err;
  }
}

// Start an Express HTTP server that mirrors every registered IPC handler as a
// POST /api/ipc/:channel endpoint. Called in app.whenReady() when networkMode='server'.
function startApiServer() {
  const express = require('express');
  const cors = require('cors');
  const expressApp = express();
  expressApp.use(cors());
  expressApp.use(express.json({ limit: '100mb' })); // large limit for product photo base64

  // All routes except /api/ping require the shared network token.
  // /api/events uses a query-param token because EventSource can't set custom headers.
  expressApp.use((req, res, next) => {
    if (req.path === '/api/ping') return next();
    const serverToken = store.get('networkToken', '');
    if (req.path === '/api/events') {
      if (serverToken && req.query.token !== serverToken) return res.status(401).end();
      return next();
    }
    const token = req.headers['x-network-token'];
    if (!serverToken || token !== serverToken) return res.status(401).json({ error: 'Unauthorized' });
    next();
  });

  // Health check — used by the client PC's "Test Connection" button (no auth required)
  expressApp.get('/api/ping', (req, res) => {
    const pkg = require('../package.json');
    res.json({ ok: true, version: pkg.version });
  });

  // SSE push channel — renderers subscribe here for real-time data-change notifications.
  // Token auth via ?token= query param (EventSource doesn't support custom headers).
  expressApp.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write('data: {"type":"connected"}\n\n');
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
  });

  // Universal IPC bridge: every registered IPC handler is callable over HTTP
  expressApp.post('/api/ipc/:channel', async (req, res) => {
    const { channel } = req.params;
    const { args } = req.body;
    // LOCAL_CHANNELS act on this machine's own hardware/config (printers, USB
    // backup, restore, app relaunch). They must only ever run locally and must
    // never be invokable by a remote client — the client proxy never forwards
    // them anyway, so refusing them here closes that remote-exec surface.
    if (LOCAL_CHANNELS.has(channel)) {
      return res.status(403).json({ success: false, error: `Channel '${channel}' is local-only and cannot be called remotely` });
    }
    const handler = ipcHandlerFunctions[channel];
    if (!handler) return res.status(404).json({ success: false, error: `Channel '${channel}' not found` });
    try {
      syncDatabaseFromDisk();
      const result = await handler(null, ...(Array.isArray(args) ? args : []));
      res.json({ success: true, result });
      const evTypes = WRITE_EVENTS[channel];
      if (evTypes) evTypes.forEach(broadcastChange);
    } catch (err) {
      res.json({ success: false, error: err.message });
    }
  });

  const server = expressApp.listen(3001, '0.0.0.0', () => {
    console.log('[NETWORK] API server listening on port 3001');
    // Auto-open Windows Firewall so client PCs can reach port 3001 on the LAN.
    // Uses profile=private,domain so it doesn't open on public Wi-Fi.
    exec('netsh advfirewall firewall show rule name="ATG Network API"', (err, stdout) => {
      if (!stdout || !stdout.includes('ATG Network API')) {
        exec(
          'netsh advfirewall firewall add rule name="ATG Network API" dir=in action=allow protocol=TCP localport=3001 profile=private,domain',
          (err2) => {
            if (!err2) console.log('[NETWORK] Firewall rule added for port 3001');
            else console.warn('[NETWORK] Could not add firewall rule (run as admin):', err2.message);
          }
        );
      } else {
        console.log('[NETWORK] Firewall rule already exists for port 3001');
      }
    });
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log('[NETWORK] Port 3001 already in use by primary instance on this machine — skipping API server in secondary instance.');
    } else {
      console.error('[NETWORK] API server error:', err);
    }
  });
}

// Intercept ALL IPC handlers to ensure we are always reading/writing the latest data.
// In client mode, non-LOCAL_CHANNELS are forwarded to the server PC instead.
const originalIpcHandle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = function (channel, listener) {
  ipcHandlerFunctions[channel] = listener;
  if (isClientMode && !LOCAL_CHANNELS.has(channel)) {
    originalIpcHandle(channel, async (event, ...args) => {
      return proxyToServer(channel, args);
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
    buttons: ['Cancel', 'Exit Without Saving'],
    defaultId: 0,
    cancelId: 0,
    title: options.title || 'Unsaved Changes',
    message: options.message || 'You have unsaved changes. Are you sure you want to exit without saving?'
  });
  return result.response === 1;
});

ipcMain.handle('get-network-settings', async () => {
  const os = require('os');
  const ifaces = os.networkInterfaces();
  const localIPs = [];
  for (const name of Object.keys(ifaces)) {
    for (const iface of ifaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) localIPs.push(iface.address);
    }
  }
  return {
    networkMode: store.get('networkMode', 'server'),
    // The mode this process is ACTUALLY running in (captured at startup). If it
    // differs from the persisted networkMode, a save happened without a restart
    // and the change is not yet live.
    runningMode: networkMode,
    serverAddress: store.get('serverAddress', ''),
    networkToken: store.get('networkToken', ''),
    localIPs,
    port: 3001,
  };
});

ipcMain.handle('save-network-settings', async (event, settings) => {
  try {
    store.set('networkMode', settings.networkMode);
    if (settings.serverAddress !== undefined) store.set('serverAddress', settings.serverAddress);
    if (settings.networkToken !== undefined) store.set('networkToken', settings.networkToken);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('generate-network-token', async () => {
  const crypto = require('crypto');
  const token = crypto.randomBytes(16).toString('hex');
  store.set('networkToken', token);
  return { token };
});

// Relaunch this PC's app so a saved network-mode change actually takes effect.
// networkMode/isClientMode/isServerMode and the IPC proxy wiring are all captured
// at process startup, so a restart is the only way to switch server<->client.
ipcMain.handle('relaunch-app', async () => {
  saveDatabase();
  app.releaseSingleInstanceLock(); // let the new instance acquire the lock before we exit
  app.relaunch();
  app.exit(0);
});

ipcMain.handle('test-network-connection', async (event, { serverAddress, networkToken }) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`${serverAddress}/api/ping`, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (!response.ok) return { success: false, error: `Server returned ${response.status}` };
    const data = await response.json();
    return { success: true, version: data.version };
  } catch (err) {
    clearTimeout(timeoutId);
    return { success: false, error: err.name === 'AbortError' ? 'Connection timed out' : err.message };
  }
});

function isDatabaseBlank() {
  try {
    // Check if there are any sales
    const sales = db.exec("SELECT COUNT(*) FROM sales");
    if (sales && sales[0].values[0][0] > 0) return false;

    // Check if there are any purchases
    const purchases = db.exec("SELECT COUNT(*) FROM purchases");
    if (purchases && purchases[0].values[0][0] > 0) return false;

    // Check if there are any products other than 'N'
    const products = db.exec("SELECT COUNT(*) FROM products WHERE item_no != 'N'");
    if (products && products[0].values[0][0] > 0) return false;

    return true;
  } catch (e) {
    return true; // Assume blank/corrupt if check fails
  }
}

// ── helpers ─────────────────────────────────────────────────────────────────
function getLocalDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function saveDailySnapshot(dbPath, backupRoot) {
  const today = getLocalDateStr();
  const dailyDir = path.join(backupRoot, 'daily');
  fs.mkdirSync(dailyDir, { recursive: true });

  const dailyFile = path.join(dailyDir, `altouheed_${today}.db`);

  // LOGIC: Always overwrite today's snapshot so it stays synced with your latest work.
  // Tomorrow, this file will stop being touched, preserving today's final state forever.
  fs.copyFileSync(dbPath, dailyFile);
  console.log(`Daily snapshot updated for ${today}`);

  // Prune old snapshots — keep last 30
  const files = fs.readdirSync(dailyDir)
    .filter(f => f.startsWith('altouheed_') && f.endsWith('.db'))
    .sort(); // oldest first (lexicographic = date order)
  if (files.length > 30) {
    const toDelete = files.slice(0, files.length - 30);
    toDelete.forEach(f => {
      try { fs.unlinkSync(path.join(dailyDir, f)); } catch (e) { /* ignore */ }
    });
  }
}

/**
 * Dynamically find the backup drive by scanning D: through Z: for the system ID.
 * This handles "Drive Letter Drift" where a USB changes from E: to F: after reboot.
 */
function findBackupDrive() {
  const systemId = getSystemId();
  const currentPath = store.get('backupDrivePath');

  // 1. Check if existing path is still valid
  if (currentPath) {
    try {
      const atgDir = path.join(currentPath, 'ATG_Backup');
      const idFile = path.join(atgDir, '.atg_system_id');
      if (fs.existsSync(idFile)) {
        const usbId = fs.readFileSync(idFile, 'utf8').trim();
        if (usbId === systemId) return currentPath;
      } else if (fs.existsSync(atgDir)) {
        // Auto-pair this drive if it matches the configured path but missing ID file
        fs.writeFileSync(idFile, systemId);
        console.log(`[BACKUP] Auto-paired existing drive at ${currentPath}`);
        return currentPath;
      }
    } catch (e) { /* continue search */ }
  }

  // 2. Disabled D-Z synchronous scanning because it freezes the app upon every sale/transaction
  // when an offline network drive is mapped in Windows (fs.existsSync blocks until network timeout).
  // The system will only rely on currentPath. Drive drifts must be manually reconfigured in Settings.
  return null;
}


function saveDatabase() {
  const dbPath = path.join(sharedDataDir, 'altouheed.db');
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(dbPath, buffer);

  // Update load time immediately to prevent self-reloading our own save
  const stats = fs.statSync(dbPath);
  lastDbLoadTime = stats.mtimeMs;

  // SAFETY: Skip USB backup if Restore is in progress OR database is blank/fresh
  if (isRestoring || dbWasJustCreated || isDatabaseBlank()) {
    console.log(`Skipping USB backup: ${isRestoring ? 'Restore In Progress' : 'DB Blank/Fresh'}`);
    return;
  }

  // Use Dynamic Discovery to handle Windows drive letter changes
  const backupRoot = findBackupDrive();
  if (!backupRoot) {
    // If we have a path but it's not found, log it
    if (store.get('backupDrivePath')) {
      store.set('lastBackupStatus', 'Drive not found (unplugged or missing)');
    }
    return;
  }
  try {
    const atgDir = path.join(backupRoot, 'ATG_Backup');
    fs.mkdirSync(atgDir, { recursive: true });

    // Level 1: always-current live file
    const liveFile = path.join(atgDir, 'altouheed.db');
    fs.copyFileSync(dbPath, liveFile);

    // Level 2: one snapshot per calendar day
    saveDailySnapshot(dbPath, atgDir);

    store.set('lastBackupTime', new Date().toISOString());
    store.set('lastBackupStatus', 'OK');
  } catch (err) {
    console.error('Auto-backup failed:', err.message);
    store.set('lastBackupStatus', 'Error: ' + err.message);
  }
}

// ── Backup IPC Handlers ──────────────────────────────────────────────────────

ipcMain.handle('get-backup-settings', async () => {
  const backupRoot = findBackupDrive(); // Use dynamic discovery
  const configuredPath = store.get('backupDrivePath') || '';

  let dailySnapshots = [];
  if (backupRoot) {
    const dailyDir = path.join(backupRoot, 'ATG_Backup', 'daily');
    try {
      if (fs.existsSync(dailyDir)) {
        dailySnapshots = fs.readdirSync(dailyDir)
          .filter(f => f.startsWith('altouheed_') && f.endsWith('.db'))
          .sort().reverse() // newest first
          .map(f => ({
            filename: f,
            date: f.replace('altouheed_', '').replace('.db', ''),
            path: path.join(dailyDir, f),
            size: fs.statSync(path.join(dailyDir, f)).size,
          }));
      }
    } catch (e) { /* ignore */ }
  }
  return {
    backupPath: backupRoot || configuredPath,
    isDriveConnected: !!backupRoot,
    lastBackupTime: store.get('lastBackupTime') || null,
    lastBackupStatus: store.get('lastBackupStatus') || null,
    dailySnapshots,
  };
});

ipcMain.handle('set-backup-path', async (event, drivePath) => {
  if (!drivePath) {
    store.delete('backupDrivePath');
    return { success: true, message: 'Backup disabled' };
  }
  if (!fs.existsSync(drivePath)) {
    return { success: false, error: 'Path does not exist or drive is not connected' };
  }

  // Update path in store
  store.set('backupDrivePath', drivePath);

  const atgDir = path.join(drivePath, 'ATG_Backup');
  fs.mkdirSync(atgDir, { recursive: true });

  // PAIRING: Create the system ID file on the USB if it doesn't exist
  // This ensures dynamic discovery can find it later even if letter changes
  const idFile = path.join(atgDir, '.atg_system_id');
  if (!fs.existsSync(idFile)) {
    fs.writeFileSync(idFile, getSystemId());
    console.log(`[BACKUP] USB paired with this system: ${getSystemId()}`);
  }

  // Architecture change: selecting a path NO LONGER auto-overwrites anything.
  // The UI will now offer "Restore" or "Start Initial Backup"
  const liveBackupFile = path.join(atgDir, 'altouheed.db');
  const hasExistingBackup = fs.existsSync(liveBackupFile);

  return {
    success: true,
    hasExistingBackup,
    message: 'Backup drive connected.'
  };
});

ipcMain.handle('test-backup', async () => {
  const backupRoot = findBackupDrive(); // Handle drive letter drift
  if (!backupRoot) {
    store.set('lastBackupStatus', 'Drive not found (unplugged or missing)');
    return { success: false, error: 'No backup drive found. Please ensure it is plugged in.' };
  }
  try {
    const dbPath = path.join(sharedDataDir, 'altouheed.db');
    const atgDir = path.join(backupRoot, 'ATG_Backup');
    fs.mkdirSync(atgDir, { recursive: true });

    // Perform the update
    fs.copyFileSync(dbPath, path.join(atgDir, 'altouheed.db'));
    saveDailySnapshot(dbPath, atgDir);

    store.set('lastBackupTime', new Date().toISOString());
    store.set('lastBackupStatus', 'OK');
    return { success: true };
  } catch (err) {
    store.set('lastBackupStatus', 'Error: ' + err.message);
    return { success: false, error: err.message };
  }
});

// restore-from-backup: isolated and safe
ipcMain.handle('restore-from-backup', async (event, specificFile) => {
  if (isRestoring) return { success: false, error: 'A restore operation is already in progress.' };

  const backupRoot = store.get('backupDrivePath');
  if (!backupRoot) return { success: false, error: 'No backup path configured' };

  const fileToRestore = specificFile || path.join(backupRoot, 'ATG_Backup', 'altouheed.db');
  if (!fs.existsSync(fileToRestore)) {
    return { success: false, error: 'Backup file not found: ' + fileToRestore };
  }

  try {
    isRestoring = true; // PAUSE ALL AUTO-BACKUPS
    console.log('--- ENTERING RESTORE MODE ---');

    const userDataPath = sharedDataDir;
    const dbPath = path.join(userDataPath, 'altouheed.db');

    // 1. Create a safety copy of current DB locally
    const safetyPath = dbPath + '.before-restore';
    if (fs.existsSync(dbPath)) fs.copyFileSync(dbPath, safetyPath);

    // 2. Perform restoration
    fs.copyFileSync(fileToRestore, dbPath);

    // CRITICAL: Reload the in-memory DB immediately!
    // Without this, the next saveDatabase() will overwrite the file with the old memory.
    await loadDatabaseFromFile();

    console.log('--- RESTORE MODE COMPLETED ---');
    isRestoring = false;

    return {
      success: true,
      message: 'Database restored successfully! The app is now fully updated.'
    };
  } catch (err) {
    isRestoring = false;
    console.error('RESTORE MODE FAILED:', err.message);
    return { success: false, error: 'Restore failed: ' + err.message };
  }
});

ipcMain.handle('select-backup-dir', async () => {
  const { dialog } = require('electron');
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select USB / External Drive Folder for Backup',
    properties: ['openDirectory'],
    buttonLabel: 'Use this folder',
  });
  if (result.canceled || !result.filePaths.length) return { canceled: true };
  return { path: result.filePaths[0] };
});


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
  await initDatabase();
  if (isServerMode) {
    initWhatsApp(ipcMain); // WhatsApp engine only runs on the server PC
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
    startApiServer();
  }

  createWindow();
  rebuildMenu();

  // ── Cloud Sync: Realtime listener & catchup for incoming web orders ────────
  if (isServerMode) {
    // 1. Initial catch-up: process any pending web orders placed while app was offline
    syncPendingWebOrders(db).then((imported) => {
      if (imported && imported.length > 0) {
        saveDatabase();
        broadcastChange('sales');
        broadcastChange('stock');
        broadcastChange('products');
        imported.forEach(res => {
          if (res.affectedProductIds && res.affectedProductIds.length) {
            syncStockInstant(db, { productIds: res.affectedProductIds }).catch(() => { });
          }
        });
        console.log(`[MAIN] ✅ Synced ${imported.length} web orders into sales and updated live stock.`);
      }
    }).catch(e => console.warn('[MAIN] Error in syncPendingWebOrders:', e.message));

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
              title: `Online Order #${newOrder.order_number}`,
              body: `${result.customerName} - PKR ${result.totalAmount.toLocaleString()} (${newOrder.payment_method || 'Online'})`
            }).show();
          }
        } catch { }
      }
    }

    try {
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

      syncPendingWebOrders(db).then((imported) => {
        if (imported && imported.length > 0) {
          saveDatabase();
          broadcastChange('sales');
          broadcastChange('stock');
          broadcastChange('products');
          imported.forEach(res => {
            if (res.affectedProductIds && res.affectedProductIds.length) {
              syncStockInstant(db, { productIds: res.affectedProductIds }).catch(() => { });
            }
          });
        }
      }).catch(() => { });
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

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    saveDatabase();
    db.close();
    app.quit();
  }
});

// Update item handler
ipcMain.handle('update-item', async (event, itemData) => {
  try {
    // Calculate average sale rate and web price
    const saleRates = itemData.saleRates || {};
    const avgRate = Object.values(saleRates).reduce((acc, val) => acc + (parseFloat(val) || 0), 0) / (Object.keys(saleRates).length || 1);
    const calculatedSaleRate = Math.round(avgRate);

    const webRates = itemData.webRates || itemData.saleRates || {};
    const avgWebRate = Object.values(webRates).reduce((acc, val) => acc + (parseFloat(val) || 0), 0) / (Object.keys(webRates).length || 1);
    const calculatedWebPrice = Math.round(avgWebRate || calculatedSaleRate);

    const photosDir = path.join(sharedDataDir, 'photos');
    if (!fs.existsSync(photosDir)) {
      fs.mkdirSync(photosDir, { recursive: true });
    }

    let mainPhotoPath = itemData.photoPath || null;
    if (itemData.photoPreview && typeof itemData.photoPreview === 'string' && itemData.photoPreview.startsWith('data:')) {
      const fileName = `product_${itemData.id}_${Date.now()}.png`;
      const filePath = path.join(photosDir, fileName);
      const buffer = Buffer.from(itemData.photoPreview.split(',')[1], 'base64');
      fs.writeFileSync(filePath, buffer);
      mainPhotoPath = filePath;
    }

    // 1. Update main product details
    const isLiveVal = itemData.isLive !== undefined ? (itemData.isLive ? 1 : 0) : 0;
    const stmt = db.prepare(`
      UPDATE products 
      SET item_no = @itemNo,
          item_name = @itemName,
          description = @description, 
          purchase_rate = @purchaseRate, 
          sale_rate = @saleRate, 
          web_price = @webPrice,
          sizing = @sizing, 
          packing_quantity = @packingQuantity,
          category = @category,
          size_range = @sizeRange,
          photo_path = @photoPath,
          is_live = @isLive,
          updated_at = datetime('now')
      WHERE id = @id
    `);

    stmt.run({
      '@itemNo': itemData.itemNo, // Allow updating item_no if it changed
      '@itemName': itemData.itemName ? itemData.itemName.trim() : null,
      '@description': itemData.description,
      '@purchaseRate': itemData.purchaseRate,
      '@saleRate': calculatedSaleRate,
      '@webPrice': calculatedWebPrice,
      '@sizing': itemData.sizing,
      '@packingQuantity': itemData.packingQuantity,
      '@category': itemData.category,
      '@sizeRange': itemData.sizeRange,
      '@photoPath': mainPhotoPath,
      '@isLive': isLiveVal,
      '@id': itemData.id
    });

    // 2. Update variants (Strategy: Delete and Re-insert to handle sizing changes)
    // First delete existing variants
    db.run('DELETE FROM product_variants WHERE product_id = ?', [itemData.id]);

    let firstVariantPhotoPath = null;

    // Then insert new ones
    if (itemData.variants && itemData.variants.length > 0) {
      const variantStmt = db.prepare(`
        INSERT INTO product_variants (product_id, size, label, value, sale_rate, web_price, position, item_code, photo_path)
        VALUES (@productId, @size, @label, @value, @saleRate, @webPrice, @position, @itemCode, @photoPath)
      `);

      itemData.variants.forEach((variant, index) => {
        let vPhotoPath = variant.photoPath || null;
        const vPhotoData = variant.photoPreview || (itemData.variantPhotos && itemData.variantPhotos[variant.label]);

        if (vPhotoData && typeof vPhotoData === 'string' && vPhotoData.startsWith('data:')) {
          const vFileName = `variant_${itemData.id}_${variant.label || index}_${Date.now()}.png`;
          const vFilePath = path.join(photosDir, vFileName);
          const buffer = Buffer.from(vPhotoData.split(',')[1], 'base64');
          fs.writeFileSync(vFilePath, buffer);
          vPhotoPath = vFilePath;
        }

        if (!firstVariantPhotoPath && vPhotoPath) {
          firstVariantPhotoPath = vPhotoPath;
        }

        const vWebPrice = Math.round(parseFloat(variant.webPrice) || parseFloat(variant.saleRate) || calculatedWebPrice);

        variantStmt.run({
          '@productId': itemData.id,
          '@size': variant.size,
          '@label': variant.label,
          '@value': variant.value,
          '@saleRate': variant.saleRate,
          '@webPrice': vWebPrice,
          '@position': index,
          '@itemCode': variant.itemCode || (itemData.itemNo + variant.label),
          '@photoPath': vPhotoPath
        });
      });
      variantStmt.free();
    }

    // If product has no main photo, use the first variant photo as cover
    if (!mainPhotoPath && firstVariantPhotoPath) {
      db.run('UPDATE products SET photo_path = ? WHERE id = ?', [firstVariantPhotoPath, itemData.id]);
    }

    saveDatabase();
    // Sync update to Supabase cloud in the background
    syncSingleProduct(db, itemData.id).catch(e => console.error('[CLOUD-SYNC] Failed to sync updated item:', e));

    return { success: true };
  } catch (err) {
    console.error('Error updating item:', err);
    return { success: false, error: err.message };
  }
});

// Get product details (variants + photo + is_live) for editing
ipcMain.handle('get-product-details', async (event, productId) => {
  try {
    // 1. Fetch variants
    const stmt = db.prepare('SELECT * FROM product_variants WHERE product_id = $id ORDER BY position');
    stmt.bind({ $id: productId });
    const variants = [];
    while (stmt.step()) {
      const v = stmt.getAsObject();
      if (v.photo_path && fs.existsSync(v.photo_path)) {
        try {
          const buffer = fs.readFileSync(v.photo_path);
          v.photo = `data:image/png;base64,${buffer.toString('base64')}`;
        } catch (e) {
          console.error('Error reading variant photo:', e);
        }
      }
      variants.push(v);
    }
    stmt.free();

    // 2. Fetch product info & photo path
    const pStmt = db.prepare('SELECT photo_path, item_name, is_live FROM products WHERE id = $id');
    pStmt.bind({ $id: productId });
    let image = null;
    let itemName = null;
    let isLive = false;
    if (pStmt.step()) {
      const row = pStmt.getAsObject();
      itemName = row.item_name || null;
      isLive = Boolean(row.is_live);
      if (row.photo_path && fs.existsSync(row.photo_path)) {
        try {
          const buffer = fs.readFileSync(row.photo_path);
          image = `data:image/png;base64,${buffer.toString('base64')}`;
        } catch (e) {
          console.error('Error reading product photo:', e);
        }
      }
    }
    pStmt.free();

    return { variants, image, itemName, isLive };
  } catch (error) {
    console.error('Error fetching product details:', error);
    return { variants: [], image: null, itemName: null, isLive: false, error: error.message };
  }
});

// Make product live / toggle live on website
ipcMain.handle('make-product-live', async (event, { productId, isLive, itemName, photoPreview, variantPhotos }) => {
  try {
    const isLiveVal = isLive ? 1 : 0;
    const photosDir = path.join(sharedDataDir, 'photos');
    if (!fs.existsSync(photosDir)) {
      fs.mkdirSync(photosDir, { recursive: true });
    }

    let mainPhotoPath = null;
    if (photoPreview && typeof photoPreview === 'string') {
      if (photoPreview.startsWith('data:')) {
        const fileName = `product_${productId}_${Date.now()}.png`;
        mainPhotoPath = path.join(photosDir, fileName);
        const base64Str = photoPreview.includes(',') ? photoPreview.split(',')[1] : photoPreview;
        fs.writeFileSync(mainPhotoPath, Buffer.from(base64Str, 'base64'));
        db.run("UPDATE products SET photo_path = ? WHERE id = ?", [mainPhotoPath, productId]);
      } else if (fs.existsSync(photoPreview) || photoPreview.startsWith('http://') || photoPreview.startsWith('https://')) {
        mainPhotoPath = photoPreview;
        db.run("UPDATE products SET photo_path = ? WHERE id = ?", [mainPhotoPath, productId]);
      }
    }

    if (variantPhotos && typeof variantPhotos === 'object') {
      let firstVPhoto = null;
      for (const [letter, vData] of Object.entries(variantPhotos)) {
        const vBase64 = typeof vData === 'string' ? vData : (vData?.preview || vData?.path);
        if (vBase64 && typeof vBase64 === 'string') {
          if (vBase64.startsWith('data:')) {
            const vFileName = `variant_${productId}_${letter}_${Date.now()}.png`;
            const vFilePath = path.join(photosDir, vFileName);
            const rawBase64 = vBase64.includes(',') ? vBase64.split(',')[1] : vBase64;
            fs.writeFileSync(vFilePath, Buffer.from(rawBase64, 'base64'));
            db.run("UPDATE product_variants SET photo_path = ? WHERE product_id = ? AND label = ?", [vFilePath, productId, letter]);
            if (!firstVPhoto) firstVPhoto = vFilePath;
          } else if (fs.existsSync(vBase64) || vBase64.startsWith('http://') || vBase64.startsWith('https://')) {
            db.run("UPDATE product_variants SET photo_path = ? WHERE product_id = ? AND label = ?", [vBase64, productId, letter]);
            if (!firstVPhoto) firstVPhoto = vBase64;
          }
        }
      }
      if (!mainPhotoPath && firstVPhoto) {
        db.run("UPDATE products SET photo_path = ? WHERE id = ?", [firstVPhoto, productId]);
      }
    }

    if (itemName !== undefined) {
      db.run("UPDATE products SET item_name = ? WHERE id = ?", [itemName ? itemName.trim() : null, productId]);
    }

    db.run("UPDATE products SET is_live = ?, updated_at = datetime('now') WHERE id = ?", [isLiveVal, productId]);
    saveDatabase();
    await syncSingleProduct(db, productId);
    return { success: true, isLive: Boolean(isLiveVal) };
  } catch (err) {
    console.error('Error making product live:', err);
    return { success: false, error: err.message };
  }
});

// Print barcode handler - use PDF to avoid Windows print dialog crash
ipcMain.handle('print-barcodes-pdf', async () => {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      // Generate PDF instead of showing print dialog
      const data = await mainWindow.webContents.printToPDF({
        printBackground: true,
        marginsType: 1, // No margins
        pageSize: 'A4',
        landscape: false
      });

      // Save PDF to temp location
      const tempPath = path.join(app.getPath('temp'), `barcodes_${Date.now()}.pdf`);
      fs.writeFileSync(tempPath, data);

      // Open PDF in Chrome
      const { exec } = require('child_process');
      const chromePaths = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe')
      ];

      let chromeFound = false;
      for (const chromePath of chromePaths) {
        if (fs.existsSync(chromePath)) {
          exec(`"${chromePath}" "${tempPath}"`);
          chromeFound = true;
          break;
        }
      }

      // Fallback to default if Chrome not found
      if (!chromeFound) {
        require('electron').shell.openPath(tempPath);
      }

      return { success: true };
    }
    return { success: false, error: 'No window found' };
  } catch (error) {
    console.error('Print error:', error);
    return { success: false, error: error.message };
  }
});

// IPC Handlers
ipcMain.handle('get-next-item-no', async () => {
  try {
    if (!db) {
      console.error('Database not initialized');
      return '1';
    }
    // Select max item_no treating it as integer for numeric sorting
    const result = db.exec('SELECT MAX(CAST(item_no AS INTEGER)) as max_no FROM products WHERE item_no GLOB \'[0-9]*\'');
    let maxNo = 0;
    if (result.length > 0 && result[0].values.length > 0) {
      maxNo = result[0].values[0][0] || 0;
    }
    const nextNo = maxNo + 1;
    return String(nextNo);
  } catch (error) {
    console.error('Error generating next item no:', error);
    return 'Error';
  }
});

ipcMain.handle('save-product', async (event, productData) => {
  try {
    const {
      description,
      itemName,
      isLive,
      purchaseRate,
      saleRates,
      sizing,
      packingQuantity,
      variants,
      itemNo: providedItemNo,
      category,
      sizeRange,
      variantPhotos,
      photoPreview,
      photoData
    } = productData;

    // Use provided item number or generate new one
    let itemNo = providedItemNo;
    if (!itemNo) {
      const result = db.exec('SELECT MAX(CAST(item_no AS INTEGER)) as max_no FROM products WHERE item_no GLOB \'[0-9]*\'');
      let maxNo = 0;
      if (result.length > 0 && result[0].values.length > 0) {
        maxNo = result[0].values[0][0] || 0;
      }
      const nextNo = maxNo + 1;
      itemNo = String(nextNo);
    } else {
      // In Legacy Mode/Manual, providedItemNo is used. 
      // Ensure it's treated as the primary identifier.
      itemNo = String(providedItemNo).toUpperCase();
    }

    // Insert product
    // SKU is now Item Number + Description as requested
    const sku = `${itemNo}-${description}`.toUpperCase();

    // Aggregate sale_rate as average of provided sale rates (Integer)
    const avgRate = Object.values(saleRates).reduce((acc, val) => acc + (parseFloat(val) || 0), 0) / (Object.keys(saleRates).length || 1);
    const saleRate = Math.round(avgRate);
    const roundedPurchaseRate = Math.round(purchaseRate);
    const isLiveVal = isLive ? 1 : 0;

    const webRates = productData.webRates || productData.saleRates || {};
    const avgWebRate = Object.values(webRates).reduce((acc, val) => acc + (parseFloat(val) || 0), 0) / (Object.keys(webRates).length || 1);
    const calculatedWebPrice = Math.round(avgWebRate || saleRate);

    const photosDir = path.join(sharedDataDir, 'photos');
    if (!fs.existsSync(photosDir)) {
      fs.mkdirSync(photosDir, { recursive: true });
    }

    let mainPhotoPath = null;
    const coverPhoto = photoData || photoPreview;
    if (coverPhoto && typeof coverPhoto === 'string' && coverPhoto.startsWith('data:')) {
      const fileName = `product_temp_${Date.now()}.png`;
      const filePath = path.join(photosDir, fileName);
      const buffer = Buffer.from(coverPhoto.split(',')[1], 'base64');
      fs.writeFileSync(filePath, buffer);
      mainPhotoPath = filePath;
    }

    db.run(`
      INSERT INTO products (item_no, sku, description, item_name, is_live, purchase_rate, sale_rate, web_price, sizing, packing_quantity, category, size_range, photo_path, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `, [itemNo, sku, description, itemName ? itemName.trim() : null, isLiveVal, roundedPurchaseRate, saleRate, calculatedWebPrice, sizing, packingQuantity, category || 'Uncategorized', sizeRange || '', mainPhotoPath]);

    // Get the last inserted ID
    const idResult = db.exec('SELECT last_insert_rowid() as id');
    const productId = idResult[0].values[0][0];

    // If main photo was temporarily named, rename with actual productId
    if (mainPhotoPath && fs.existsSync(mainPhotoPath)) {
      const finalFileName = `product_${productId}_${Date.now()}.png`;
      const finalFilePath = path.join(photosDir, finalFileName);
      try {
        fs.renameSync(mainPhotoPath, finalFilePath);
        mainPhotoPath = finalFilePath;
        db.run('UPDATE products SET photo_path = ? WHERE id = ?', [mainPhotoPath, productId]);
      } catch (err) {
        console.warn('Could not rename photo, keeping existing path:', err);
      }
    }

    let firstVariantPhotoPath = null;

    // Insert variants with per-size sale rates and optional variant photos
    variants.forEach((variant, index) => {
      // Use provided itemCode (Legacy Mode) or generate from ItemNo + Label
      const variantItemCode = variant.itemCode || (itemNo + variant.label);
      let variantPhotoPath = null;
      const vPhotoData = variant.photoPreview || (variantPhotos && variantPhotos[variant.label]);

      if (vPhotoData && typeof vPhotoData === 'string' && vPhotoData.startsWith('data:')) {
        const vFileName = `variant_${productId}_${variant.label || index}_${Date.now()}.png`;
        const vFilePath = path.join(photosDir, vFileName);
        const buffer = Buffer.from(vPhotoData.split(',')[1], 'base64');
        fs.writeFileSync(vFilePath, buffer);
        variantPhotoPath = vFilePath;
      }

      if (!firstVariantPhotoPath && variantPhotoPath) {
        firstVariantPhotoPath = variantPhotoPath;
      }

      const vWebPrice = Math.round(parseFloat(variant.webPrice) || parseFloat(variant.saleRate) || calculatedWebPrice);

      db.run(`
        INSERT INTO product_variants (product_id, size, label, value, sale_rate, web_price, position, item_code, photo_path)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [productId, variant.size, variant.label, variant.value || '', Math.round(parseFloat(variant.saleRate) || 0), vWebPrice, index, variantItemCode, variantPhotoPath]);
    });

    // If no main photo was given, fallback to the first variant photo as cover
    if (!mainPhotoPath && firstVariantPhotoPath) {
      db.run('UPDATE products SET photo_path = ? WHERE id = ?', [firstVariantPhotoPath, productId]);
    }

    saveDatabase();
    // Sync new product to Supabase cloud in the background
    syncSingleProduct(db, productId).catch(e => console.error('[CLOUD-SYNC] Failed to sync new product:', e));

    return { success: true, itemNo, productId };
  } catch (error) {
    console.error('Error saving product:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('get-all-products', async () => {
  try {
    const result = db.exec('SELECT * FROM products ORDER BY id DESC');
    if (result.length === 0) return [];

    const columns = result[0].columns;
    const values = result[0].values;

    const products = values.map(row => {
      const product = {};
      columns.forEach((col, index) => {
        product[col] = row[index];
      });
      return product;
    });

    return products;
  } catch (error) {
    console.error('Error fetching products:', error);
    return [];
  }
});

// For fast initial load
ipcMain.handle('get-all-products-chunked', async (event, { limit, offset }) => {
  try {
    const result = db.exec(`SELECT * FROM products ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`);
    if (result.length === 0) return { products: [], total: 0 };

    const countRes = db.exec('SELECT COUNT(*) FROM products');
    const total = countRes[0].values[0][0];

    const columns = result[0].columns;
    const values = result[0].values;

    const products = values.map(row => {
      const product = {};
      columns.forEach((col, index) => { product[col] = row[index]; });
      return product;
    });

    return { products, total };
  } catch (error) {
    console.error('Error fetching products chunked:', error);
    return { products: [], total: 0 };
  }
});

ipcMain.handle('get-product-variants', async (event, productId) => {
  try {
    const stmt = db.prepare('SELECT * FROM product_variants WHERE product_id = $id ORDER BY position ASC');
    const result = [];
    stmt.bind({ $id: productId });
    while (stmt.step()) {
      result.push(stmt.getAsObject());
    }
    stmt.free();
    return result;
  } catch (error) {
    console.error('Error fetching variants:', error);
    return [];
  }
});

// Save product photo
ipcMain.handle('save-product-photo', async (event, { productId, photoData }) => {
  try {
    const photosDir = path.join(sharedDataDir, 'photos');
    if (!fs.existsSync(photosDir)) {
      fs.mkdirSync(photosDir, { recursive: true });
    }

    const fileName = `product_${productId}_${Date.now()}.png`;
    const filePath = path.join(photosDir, fileName);

    // photoData is base64 string
    const base64Str = photoData.includes(',') ? photoData.split(',')[1] : photoData;
    const buffer = Buffer.from(base64Str, 'base64');
    fs.writeFileSync(filePath, buffer);

    // Update product with photo path
    db.run('UPDATE products SET photo_path = ? WHERE id = ?', [filePath, productId]);
    saveDatabase();

    // Trigger cloud sync to update Supabase immediately
    syncSingleProduct(db, productId).catch(e => console.error('[CLOUD-SYNC] Failed to sync photo update:', e));

    return { success: true, photoPath: filePath };
  } catch (error) {
    console.error('Error saving photo:', error);
    return { success: false, error: error.message };
  }
});

// Get product photo as base64
ipcMain.handle('get-product-photo', async (event, productId) => {
  try {
    const result = db.exec('SELECT photo_path FROM products WHERE id = ?', [productId]);
    if (result.length === 0 || !result[0].values[0]) {
      return null;
    }

    const photoPath = result[0].values[0][0];
    if (!photoPath || !fs.existsSync(photoPath)) {
      return null;
    }

    const buffer = fs.readFileSync(photoPath);
    const base64 = buffer.toString('base64');
    return `data:image/png;base64,${base64}`;
  } catch (error) {
    console.error('Error retrieving photo:', error);
    return null;
  }
});

// Purchase Handlers
ipcMain.handle('save-purchase', async (event, purchaseData) => {
  try {
    const { id, date, invoiceNo, supplier, items, notes, discount, miscCharges } = purchaseData;

    // Calculate total
    const itemsTotal = items.reduce((sum, item) => sum + (item.quantity * item.rate), 0);
    const parsedDiscount = parseFloat(discount) || 0;
    const parsedMisc = parseFloat(miscCharges) || 0;
    const totalAmount = itemsTotal + parsedMisc - parsedDiscount;

    let purchaseId = id;

    if (purchaseId) {
      // Update existing purchase
      db.run(`
        UPDATE purchases 
        SET purchase_date = ?, invoice_no = ?, supplier_name = ?, total_amount = ?, notes = ?, discount = ?, misc_charges = ?
        WHERE id = ?
      `, [date, invoiceNo || '', supplier, totalAmount, notes || '', parsedDiscount, parsedMisc, purchaseId]);

      // Remove old items
      db.run('DELETE FROM purchase_items WHERE purchase_id = ?', [purchaseId]);
    } else {
      // Insert new purchase
      db.run(`
        INSERT INTO purchases (purchase_date, invoice_no, supplier_name, total_amount, notes, created_at, discount, misc_charges)
        VALUES (?, ?, ?, ?, ?, datetime('now'), ?, ?)
      `, [date, invoiceNo || '', supplier, totalAmount, notes || '', parsedDiscount, parsedMisc]);

      // Get the last inserted ID
      const idResult = db.exec('SELECT last_insert_rowid() as id');
      purchaseId = idResult[0].values[0][0];
    }

    // Insert purchase items
    items.forEach(item => {
      const amount = item.quantity * item.rate;
      db.run(`
        INSERT INTO purchase_items (purchase_id, product_id, item_code, item_description, quantity, rate, amount)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [purchaseId, item.productId || null, item.itemNo || '', item.description, item.quantity, item.rate, amount]);
    });

    saveDatabase();

    return { success: true, purchaseId };
  } catch (error) {
    console.error('Error saving purchase:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('save-purchase-return', async (event, returnData) => {
  try {
    const { id, date, invoiceNo, supplier, items, notes, returnNo } = returnData;

    // Calculate total
    const totalAmount = items.reduce((sum, item) => sum + (item.quantity * item.rate), 0);

    let returnId = id;

    if (returnId) {
      // Update existing return (only if not posted)
      const checkResult = db.exec('SELECT is_posted FROM purchase_returns WHERE id = ?', [returnId]);
      if (checkResult.length > 0 && checkResult[0].values.length > 0 && checkResult[0].values[0][0] === 1) {
        return { success: false, error: 'Cannot edit posted return' };
      }

      db.run(`
        UPDATE purchase_returns 
        SET return_date = ?, invoice_no = ?, supplier_name = ?, total_amount = ?, notes = ?, return_no = ?
        WHERE id = ?
      `, [date, invoiceNo || '', supplier, totalAmount, notes || '', returnNo || null, returnId]);

      // Remove old items
      db.run('DELETE FROM purchase_return_items WHERE return_id = ?', [returnId]);
    } else {
      // Insert new return
      db.run(`
        INSERT INTO purchase_returns (return_date, invoice_no, supplier_name, total_amount, notes, is_posted, return_no, created_at)
        VALUES (?, ?, ?, ?, ?, 0, ?, datetime('now'))
      `, [date, invoiceNo || '', supplier, totalAmount, notes || '', returnNo || null]);

      // Get the last inserted ID
      const idResult = db.exec('SELECT last_insert_rowid() as id');
      returnId = idResult[0].values[0][0];
    }

    // Insert return items
    items.forEach(item => {
      const amount = item.quantity * item.rate;
      db.run(`
        INSERT INTO purchase_return_items (return_id, product_id, item_code, item_description, quantity, rate, amount)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `, [returnId, item.productId || null, item.itemNo || '', item.description, item.quantity, item.rate, amount]);
    });

    saveDatabase();

    // Instant cloud stock sync for purchase returned items
    const pretCodes = items.map(it => it.itemCode || it.item_code || it.itemNo).filter(Boolean);
    if (pretCodes.length > 0) {
      syncStockInstant(db, { itemCodes: pretCodes }).catch(err => {
        console.warn('[CLOUD-SYNC] Failed instant stock sync on save-purchase-return:', err.message);
      });
    }

    return { success: true, returnId };
  } catch (error) {
    console.error('Error saving purchase return:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('get-purchase-return-items', async (event, returnId) => {
  try {
    const result = db.exec('SELECT * FROM purchase_return_items WHERE return_id = ?', [returnId]);
    if (result.length === 0) return [];

    const columns = result[0].columns;
    const values = result[0].values;

    return values.map(row => {
      const item = {};
      columns.forEach((col, index) => {
        item[col] = row[index];
      });
      return item;
    });
  } catch (error) {
    console.error('Error fetching purchase return items:', error);
    return [];
  }
});

// Get all purchase returns
ipcMain.handle('get-purchase-returns', async () => {
  try {
    const result = db.exec(`
      SELECT 
        id,
        return_date,
        invoice_no,
        supplier_name,
        total_amount,
        notes,
        is_posted,
        return_no,
        created_at
      FROM purchase_returns 
      ORDER BY return_date DESC, id DESC
    `);

    if (result.length === 0) return [];

    const columns = result[0].columns;
    const values = result[0].values;

    return values.map(row => {
      const obj = {};
      columns.forEach((col, idx) => {
        obj[col] = row[idx];
      });
      return obj;
    });
  } catch (error) {
    console.error('Error fetching purchase returns:', error);
    return [];
  }
});

// Get single purchase return for editing
ipcMain.handle('get-purchase-return', async (event, returnId) => {
  try {
    // Get return header
    const headerResult = db.exec('SELECT * FROM purchase_returns WHERE id = ?', [returnId]);
    if (headerResult.length === 0) return null;

    const header = {};
    headerResult[0].columns.forEach((col, idx) => {
      header[col] = headerResult[0].values[0][idx];
    });

    // Get return items
    const itemsResult = db.exec('SELECT * FROM purchase_return_items WHERE return_id = ?', [returnId]);
    const items = itemsResult.length > 0 ? itemsResult[0].values.map(row => {
      const item = {};
      itemsResult[0].columns.forEach((col, idx) => {
        item[col] = row[idx];
      });
      return item;
    }) : [];

    return { ...header, items };
  } catch (error) {
    console.error('Error fetching purchase return:', error);
    return null;
  }
});

// Post purchase returns (batch)
ipcMain.handle('post-purchase-returns', async (event, { start, end }) => {
  try {
    db.run('UPDATE purchase_returns SET is_posted = 1 WHERE id >= ? AND id <= ?',
      [Math.min(start, end), Math.max(start, end)]);
    saveDatabase();
    return { success: true };
  } catch (error) {
    console.error('Error posting returns:', error);
    return { success: false, error: error.message };
  }
});

// Delete purchase return
ipcMain.handle('delete-purchase-return', async (event, returnId) => {
  try {
    // Check if posted
    const checkResult = db.exec('SELECT is_posted FROM purchase_returns WHERE id = ?', [returnId]);
    if (checkResult.length > 0 && checkResult[0].values.length > 0 && checkResult[0].values[0][0] === 1) {
      return { success: false, error: 'Cannot delete posted return' };
    }

    // Collect item codes before deletion
    const delRetCodes = [];
    const pretStmt = db.prepare('SELECT DISTINCT item_code FROM purchase_return_items WHERE return_id = ?');
    pretStmt.bind([returnId]);
    while (pretStmt.step()) {
      const c = pretStmt.getAsObject().item_code;
      if (c) delRetCodes.push(c);
    }
    pretStmt.free();

    db.run('DELETE FROM purchase_return_items WHERE return_id = ?', [returnId]);
    db.run('DELETE FROM purchase_returns WHERE id = ?', [returnId]);
    saveDatabase();

    // Instant cloud stock sync
    if (delRetCodes.length > 0) {
      syncStockInstant(db, { itemCodes: delRetCodes }).catch(err => {
        console.warn('[CLOUD-SYNC] Failed instant stock sync on delete-purchase-return:', err.message);
      });
    }

    return { success: true };
  } catch (error) {
    console.error('Error deleting return:', error);
    return { success: false, error: error.message };
  }
});

// --- Sales Returns ---

// Get returnable quantity for an item (sold qty - already returned qty)
ipcMain.handle('get-returnable-quantity', async (event, itemCode) => {
  try {
    const cleanCode = String(itemCode).trim().toUpperCase();

    // Get total sold quantity
    const soldStmt = db.prepare(`
      SELECT COALESCE(SUM(quantity), 0) as total_sold 
      FROM sale_items 
      WHERE item_code = $code
    `);
    soldStmt.bind({ $code: cleanCode });
    let totalSold = 0;
    if (soldStmt.step()) {
      totalSold = soldStmt.getAsObject().total_sold;
    }
    soldStmt.free();

    // Get total already returned quantity
    const returnedStmt = db.prepare(`
      SELECT COALESCE(SUM(quantity), 0) as total_returned 
      FROM sales_return_items 
      WHERE item_code = $code
    `);
    returnedStmt.bind({ $code: cleanCode });
    let totalReturned = 0;
    if (returnedStmt.step()) {
      totalReturned = returnedStmt.getAsObject().total_returned;
    }
    returnedStmt.free();

    const returnable = totalSold - totalReturned;
    return {
      totalSold,
      totalReturned,
      returnable: Math.max(0, returnable)
    };
  } catch (error) {
    console.error('Error getting returnable quantity:', error);
    return { totalSold: 0, totalReturned: 0, returnable: 0 };
  }
});

// Check if an item has been sold (exists in sale_items)
ipcMain.handle('check-item-was-sold', async (event, itemCode) => {
  try {
    const stmt = db.prepare(`
      SELECT COUNT(*) as count 
      FROM sale_items 
      WHERE item_code = $code
    `);
    stmt.bind({ $code: String(itemCode).trim().toUpperCase() });
    let wasSold = false;
    if (stmt.step()) {
      const result = stmt.getAsObject();
      wasSold = result.count > 0;
    }
    stmt.free();
    return wasSold;
  } catch (error) {
    console.error('Error checking if item was sold:', error);
    return false;
  }
});

ipcMain.handle('save-sales-return', async (event, returnData) => {
  try {
    // Migration: Add user_id to sales_returns if not exists
    try {
      db.exec("ALTER TABLE sales_returns ADD COLUMN user_id INTEGER");
    } catch (e) { /* Column likely exists */ }

    const { id, date, invoiceNo, customerName, items, notes, userId, returnNo } = returnData;
    let returnId = id;
    const totalAmount = items.reduce((sum, item) => sum + (item.quantity * item.price), 0);

    // Backend deduplication safeguard: if no returnId is provided but a return with returnNo already exists,
    // update that return rather than creating an accidental duplicate row!
    if (!returnId && returnNo) {
      const existingRes = db.exec('SELECT id FROM sales_returns WHERE return_no = ?', [returnNo]);
      if (existingRes.length > 0 && existingRes[0].values.length > 0) {
        returnId = existingRes[0].values[0][0];
        console.warn(`[SALES-RETURN] Duplicate save detected for return_no ${returnNo}. Updating existing return ID ${returnId} instead of inserting duplicate.`);
      }
    }

    if (returnId) {
      db.run('UPDATE sales_returns SET return_date = ?, invoice_no = ?, customer_name = ?, total_amount = ?, notes = ?, user_id = ?, return_no = ? WHERE id = ?',
        [date, invoiceNo, customerName, totalAmount, notes, userId || null, returnNo || null, returnId]);
      db.run('DELETE FROM sales_return_items WHERE return_id = ?', [returnId]);
    } else {
      db.run('INSERT INTO sales_returns (return_date, invoice_no, customer_name, total_amount, notes, user_id, return_no, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, datetime("now", "localtime"))',
        [date, invoiceNo, customerName, totalAmount, notes, userId || null, returnNo || null]);
      const idRes = db.exec('SELECT last_insert_rowid() as id');
      returnId = idRes[0].values[0][0];
    }

    items.forEach(item => {
      const amount = item.quantity * item.price;
      const discount = item.discount || 0;
      const webPrice = item.webPrice || null;
      db.run('INSERT INTO sales_return_items (return_id, product_id, item_code, item_description, quantity, price, amount, discount, web_price) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [returnId, item.productId, item.itemCode, item.description, item.quantity, item.price, amount, discount, webPrice]);
    });

    saveDatabase();

    // Instant cloud stock sync for returned items
    const returnedCodes = items.map(it => it.itemCode || it.item_code).filter(Boolean);
    if (returnedCodes.length > 0) {
      syncStockInstant(db, { itemCodes: returnedCodes }).catch(err => {
        console.warn('[CLOUD-SYNC] Failed instant stock sync on save-sales-return:', err.message);
      });
    }

    return { success: true, returnId };
  } catch (error) {
    console.error('Error saving sales return:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('get-sales-returns', async () => {
  try {
    const result = db.exec(`SELECT * FROM sales_returns ORDER BY return_date DESC, id DESC`);
    if (result.length > 0) {
      return result[0].values.map(row => {
        const obj = {};
        result[0].columns.forEach((col, i) => obj[col] = row[i]);
        return obj;
      });
    }
    return [];
  } catch (e) { console.error(e); return []; }
});

ipcMain.handle('get-sales-return', async (event, id) => {
  try {
    const headerRes = db.exec('SELECT * FROM sales_returns WHERE id = ?', [id]);
    if (headerRes.length === 0) return null;
    const header = {};
    headerRes[0].columns.forEach((col, i) => header[col] = headerRes[0].values[0][i]);

    const itemsRes = db.exec('SELECT * FROM sales_return_items WHERE return_id = ?', [id]);
    const items = itemsRes.length > 0 ? itemsRes[0].values.map(row => {
      const obj = {};
      itemsRes[0].columns.forEach((col, i) => obj[col] = row[i]);
      return obj;
    }) : [];
    return { ...header, items };
  } catch (e) { console.error(e); return null; }
});

ipcMain.handle('post-sales-returns', async (event, { start, end }) => {
  try {
    db.run('UPDATE sales_returns SET is_posted = 1 WHERE id >= ? AND id <= ?',
      [Math.min(start, end), Math.max(start, end)]);
    saveDatabase();
    return { success: true };
  } catch (e) { return { success: false, error: e.message }; }
});

ipcMain.handle('get-all-purchases', async () => {
  try {
    const result = db.exec('SELECT * FROM purchases ORDER BY purchase_date DESC, id DESC');
    if (result.length === 0) return [];

    const columns = result[0].columns;
    const values = result[0].values;

    return values.map(row => {
      const item = {};
      columns.forEach((col, index) => {
        item[col] = row[index];
      });
      return item;
    });
  } catch (error) {
    console.error('Error fetching purchases:', error);
    return [];
  }
});

ipcMain.handle('get-all-purchase-returns', async () => {
  try {
    const result = db.exec('SELECT * FROM purchase_returns ORDER BY return_date DESC, id DESC');
    if (result.length === 0) return [];

    const columns = result[0].columns;
    const values = result[0].values;

    return values.map(row => {
      const item = {};
      columns.forEach((col, index) => {
        item[col] = row[index];
      });
      return item;
    });
  } catch (error) {
    console.error('Error fetching purchase returns:', error);
    return [];
  }
});

ipcMain.handle('get-purchase-items', async (event, purchaseId) => {
  try {
    const stmt = db.prepare(`
      SELECT pi.*, p.item_no 
      FROM purchase_items pi 
      LEFT JOIN products p ON pi.product_id = p.id 
      WHERE pi.purchase_id = $id
    `);
    const result = [];
    stmt.bind({ $id: purchaseId });
    while (stmt.step()) {
      result.push(stmt.getAsObject());
    }
    stmt.free();
    return result;
  } catch (error) {
    console.error('Error fetching purchase items:', error);
    return [];
  }
});

ipcMain.handle('get-purchase-barcode-data', async (event, purchaseId) => {
  try {
    // Fetch purchase items first
    const itemsStmt = db.prepare(`
      SELECT 
        pi.item_code,
        pi.item_description,
        pi.quantity,
        pi.product_id,
        p.item_no
      FROM purchase_items pi
      LEFT JOIN products p ON pi.product_id = p.id
      WHERE pi.purchase_id = $id
      ORDER BY pi.id
    `);

    const items = [];
    itemsStmt.bind({ $id: purchaseId });
    while (itemsStmt.step()) {
      items.push(itemsStmt.getAsObject());
    }
    itemsStmt.free();

    // For each item, find the sale rate from product_variants
    const result = [];
    for (const item of items) {
      let saleRate = 0;
      let itemSize = '';

      if (item.product_id && item.item_code) {
        // Find variant precisely using item_code
        const variantStmt = db.prepare('SELECT sale_rate, size FROM product_variants WHERE product_id = ? AND item_code = ?');
        variantStmt.bind([item.product_id, item.item_code]);
        if (variantStmt.step()) {
          const varObj = variantStmt.getAsObject();
          saleRate = varObj.sale_rate || 0;
          itemSize = varObj.size || '';
        }
        variantStmt.free();
      }

      result.push({
        item_code: item.item_code || '-',
        item_name: item.item_description || 'Unknown',
        quantity: item.quantity || 0,
        sale_rate: saleRate,
        size: itemSize
      });
    }

    return result;
  } catch (error) {
    console.error('Error fetching barcode data:', error);
    return [];
  }
});

ipcMain.handle('post-purchases', async (event, { fromId, toId, password }) => {
  try {
    // 1. Verify password
    // Get all users to check password against (assuming any valid user can post)
    const usersResult = db.exec('SELECT password_hash FROM users');
    let isAuthenticated = false;

    if (usersResult.length > 0 && usersResult[0].values.length > 0) {
      for (const row of usersResult[0].values) {
        const hash = row[0];
        if (await bcrypt.compare(password, hash)) {
          isAuthenticated = true;
          break;
        }
      }
    }

    if (!isAuthenticated) {
      return { success: false, error: 'Invalid password' };
    }

    // 2. Update purchases
    // Ensure IDs are integers
    const start = parseInt(fromId);
    const end = parseInt(toId);

    if (isNaN(start) || isNaN(end)) {
      return { success: false, error: 'Invalid ID range' };
    }

    db.run('UPDATE purchases SET is_posted = 1 WHERE id >= ? AND id <= ?', [Math.min(start, end), Math.max(start, end)]);
    saveDatabase();

    // Instant cloud stock sync for newly posted purchase items
    const minId = Math.min(start, end);
    const maxId = Math.max(start, end);
    const pItemsStmt = db.prepare('SELECT DISTINCT item_code FROM purchase_items WHERE purchase_id >= ? AND purchase_id <= ?');
    pItemsStmt.bind([minId, maxId]);
    const postedCodes = [];
    while (pItemsStmt.step()) {
      const code = pItemsStmt.getAsObject().item_code;
      if (code) postedCodes.push(code);
    }
    pItemsStmt.free();

    if (postedCodes.length > 0) {
      syncStockInstant(db, { itemCodes: postedCodes }).catch(err => {
        console.warn('[CLOUD-SYNC] Failed instant stock sync on post-purchases:', err.message);
      });
    }

    // Get count of updated
    const changes = db.getRowsModified();

    return { success: true, count: changes };
  } catch (error) {
    console.error('Error posting purchases:', error);
    return { success: false, error: error.message };
  }
});

// Authentication Handlers


// Authentication Handlers
// ==================== TWO-FACTOR AUTHENTICATION HELPERS ====================

// One-time login codes live only in main-process memory (never persisted).
const pending2FA = new Map(); // userId -> { code, expiresAt, attempts, payload, method, contact }
const TWOFA_TTL_MS = 5 * 60 * 1000;   // codes expire after 5 minutes
const TWOFA_MAX_ATTEMPTS = 5;

// Parses the (possibly double-encoded) permissions string and assembles the
// login payload. Shared by the non-2FA login path and verify-2fa so the
// historical triple-fallback parser lives in exactly one place.
function buildLoginPayload(userId, dbUsername, role, permissions) {
  const userRole = role || 'user';
  let userPermissions = [];
  if (permissions) {
    try {
      userPermissions = JSON.parse(permissions);
      // Handle double-encoded JSON (if it's a string containing a JSON array)
      if (typeof userPermissions === 'string') {
        userPermissions = JSON.parse(userPermissions);
      }
    } catch (e) {
      console.warn('Permission parse failed, attempting cleanup:', e.message);
      try {
        // Cleanup escaped quotes and surrounding quotes
        let cleaned = permissions.replace(/\\"/g, '"');
        if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
          cleaned = cleaned.substring(1, cleaned.length - 1);
        }
        userPermissions = JSON.parse(cleaned);
      } catch (err2) {
        console.error('Final permission parse failure:', err2.message);
        userPermissions = (userRole === 'admin') ? ['all'] : [];
      }
    }
  } else {
    userPermissions = (userRole === 'admin') ? ['all'] : [];
  }

  // Ensure it's an array
  if (!Array.isArray(userPermissions)) {
    userPermissions = (userRole === 'admin') ? ['all'] : [];
  }

  return {
    success: true,
    userId,
    username: dbUsername,
    role: userRole,
    permissions: userPermissions
  };
}

// Masks a contact for display on the code-entry screen.
function maskEmail(c) {
  c = String(c || '');
  const at = c.indexOf('@');
  if (at <= 0) return c;
  const name = c.substring(0, at);
  const domain = c.substring(at);
  const shown = name.substring(0, Math.min(2, name.length));
  return `${shown}${'*'.repeat(Math.max(2, name.length - shown.length))}${domain}`;
}
function maskPhone(c) {
  const digits = String(c || '').replace(/[^0-9]/g, '');
  if (digits.length <= 4) return digits;
  return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

// Builds the masked "sent to ..." label from whatever channels are configured.
function maskedDestinations(email, phone) {
  const parts = [];
  if (email) parts.push(maskEmail(email));
  if (phone) parts.push(maskPhone(phone));
  return parts.join(' and ');
}

const TWOFA_MESSAGE = (code) => `Al-Touheed Garments login code: ${code}\nThis code expires in 5 minutes. If you did not try to log in, ignore this message.`;

async function sendCodeViaEmail(contact, code) {
  const settings = store.get('emailSettings');
  if (!settings || !settings.smtpUser || !settings.smtpPass) {
    throw new Error('Email is not configured. Set up SMTP in Email Settings first.');
  }
  const transporter = nodemailer.createTransport({
    host: settings.smtpHost,
    port: parseInt(settings.smtpPort),
    secure: settings.smtpSecure,
    auth: { user: settings.smtpUser, pass: settings.smtpPass }
  });
  await transporter.sendMail({
    from: `"${settings.senderName || 'Al-Touheed Garments'}" <${settings.smtpUser}>`,
    to: contact,
    subject: 'Your login verification code',
    text: TWOFA_MESSAGE(code),
    html: `<p>Your Al-Touheed Garments login code is:</p><h2 style="letter-spacing:4px">${code}</h2><p>This code expires in 5 minutes. If you did not try to log in, ignore this message.</p>`
  });
}

async function sendCodeViaWhatsApp(contact, code) {
  const settings = store.get('whatsappSettings');
  if (!settings || !settings.enabled) {
    throw new Error('WhatsApp is not enabled. Configure it in WhatsApp Settings first.');
  }
  const message = TWOFA_MESSAGE(code);

  // --- MODE 1: WhatsApp Web (internal engine) ---
  if (settings.mode === 'web') {
    const result = await sendMessageDirect(contact, message);
    if (!result) throw new Error('Failed to send via internal WhatsApp engine');
    return;
  }

  // --- MODE 2: Meta Cloud API (business-initiated free text needs an open
  // 24h window or an approved template; web mode is more reliable here) ---
  if (!settings.phoneNumberId || !settings.accessToken) {
    throw new Error('WhatsApp API details missing (Phone Number ID / Access Token).');
  }
  let phoneStr = String(contact).replace(/[^0-9]/g, '');
  if (phoneStr.startsWith('0')) phoneStr = '92' + phoneStr.substring(1);
  if (!phoneStr.startsWith('92')) phoneStr = '92' + phoneStr;

  const res = await fetch(`https://graph.facebook.com/v18.0/${settings.phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${settings.accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: phoneStr,
      type: 'text',
      text: { body: message }
    })
  });
  if (!res.ok) {
    const respText = await res.text();
    throw new Error(`WhatsApp send error ${res.status}: ${respText}`);
  }
}

// Sends the one-time code to every configured channel in parallel. Resolves if
// at least one channel succeeds; throws (with the combined reasons) only if all
// configured channels fail.
async function sendTwoFactorCode(email, phone, code) {
  const jobs = [];
  if (email) jobs.push({ label: 'email', run: () => sendCodeViaEmail(email, code) });
  if (phone) jobs.push({ label: 'WhatsApp', run: () => sendCodeViaWhatsApp(phone, code) });
  if (jobs.length === 0) throw new Error('No 2FA destination configured');

  const results = await Promise.allSettled(jobs.map(j => j.run()));
  const errors = [];
  let anySent = false;
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      anySent = true;
    } else {
      const msg = r.reason && r.reason.message ? r.reason.message : String(r.reason);
      console.error(`[LOGIN] 2FA ${jobs[i].label} send failed:`, msg);
      errors.push(`${jobs[i].label}: ${msg}`);
    }
  });

  if (!anySent) {
    throw new Error(errors.join(' | '));
  }
}

ipcMain.handle('register', async (event, { username, password, role, permissions, twoFactorEnabled, twoFactorEmail, twoFactorPhone }) => {
  try {
    if (!username || !password) {
      return { success: false, error: 'Username and password required' };
    }

    const tfEmail = twoFactorEnabled ? String(twoFactorEmail || '').trim() : '';
    const tfPhone = twoFactorEnabled ? String(twoFactorPhone || '').trim() : '';
    if (twoFactorEnabled && !tfEmail && !tfPhone) {
      return { success: false, error: 'Enter an email and/or WhatsApp number to enable 2FA' };
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // Check if this is the first user
    const userCount = db.exec('SELECT COUNT(*) as count FROM users')[0].values[0][0];
    const isFirstUser = userCount === 0;

    const userRole = isFirstUser ? 'admin' : (role || 'user');
    const userPermissions = permissions ? JSON.stringify(permissions) : (isFirstUser ? '["all"]' : '[]');
    const tfEnabled = twoFactorEnabled ? 1 : 0;

    db.run('INSERT INTO users (username, password_hash, role, permissions, two_factor_enabled, two_factor_email, two_factor_phone) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [username, hashedPassword, userRole, userPermissions, tfEnabled, tfEmail, tfPhone]);
    saveDatabase();

    return { success: true, message: 'User created successfully' };
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      return { success: false, error: 'Username already exists' };
    }
    return { success: false, error: error.message };
  }
});

ipcMain.handle('login', async (event, { username, password }) => {
  try {
    if (!username || !password) {
      return { success: false, error: 'Username and password required' };
    }

    const result = db.exec('SELECT id, username, password_hash, role, permissions, two_factor_enabled, two_factor_email, two_factor_phone FROM users WHERE username = ?', [username]);
    if (result.length === 0 || result[0].values.length === 0) {
      return { success: false, error: 'Invalid username or password' };
    }

    const user = result[0].values[0];
    const [userId, dbUsername, passwordHash, role, permissions, twoFactorEnabled, twoFactorEmail, twoFactorPhone] = user;

    const passwordMatch = await bcrypt.compare(password, passwordHash);
    if (!passwordMatch) {
      return { success: false, error: 'Invalid username or password' };
    }

    console.log(`[LOGIN] User: ${dbUsername}, Role: ${role || 'user'}, Raw Permissions:`, permissions);

    const payload = buildLoginPayload(userId, dbUsername, role, permissions);

    const tfEmail = String(twoFactorEmail || '').trim();
    const tfPhone = String(twoFactorPhone || '').trim();

    // No 2FA -> log in directly
    if (!twoFactorEnabled || (!tfEmail && !tfPhone)) {
      return payload;
    }

    // 2FA enabled -> generate, store and send a one-time code to every channel
    const code = String(Math.floor(100000 + Math.random() * 900000));
    pending2FA.set(userId, { code, expiresAt: Date.now() + TWOFA_TTL_MS, attempts: 0, payload, email: tfEmail, phone: tfPhone });

    try {
      await sendTwoFactorCode(tfEmail, tfPhone, code);
    } catch (sendErr) {
      pending2FA.delete(userId);
      console.error('[LOGIN] 2FA code send failed (all channels):', sendErr.message);
      return { success: false, error: 'Could not send verification code: ' + sendErr.message };
    }

    console.log(`[LOGIN] 2FA code sent to user ${dbUsername}`);
    return { success: true, requires2FA: true, userId, maskedContact: maskedDestinations(tfEmail, tfPhone) };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('verify-2fa', async (event, { userId, code }) => {
  try {
    const entry = pending2FA.get(userId);
    if (!entry) {
      return { success: false, error: 'No pending verification. Please log in again.' };
    }
    if (Date.now() > entry.expiresAt) {
      pending2FA.delete(userId);
      return { success: false, error: 'Code expired. Please log in again.' };
    }

    entry.attempts += 1;
    if (entry.attempts > TWOFA_MAX_ATTEMPTS) {
      pending2FA.delete(userId);
      return { success: false, error: 'Too many attempts. Please log in again.' };
    }

    if (String(code || '').trim() !== entry.code) {
      return { success: false, error: 'Invalid code' };
    }

    const payload = entry.payload;
    pending2FA.delete(userId);
    return payload;
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('resend-2fa', async (event, { userId }) => {
  try {
    const entry = pending2FA.get(userId);
    if (!entry) {
      return { success: false, error: 'No pending verification. Please log in again.' };
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    entry.code = code;
    entry.expiresAt = Date.now() + TWOFA_TTL_MS;
    entry.attempts = 0;
    try {
      await sendTwoFactorCode(entry.email, entry.phone, code);
    } catch (sendErr) {
      return { success: false, error: 'Could not resend code: ' + sendErr.message };
    }
    return { success: true, maskedContact: maskedDestinations(entry.email, entry.phone) };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('check-auth', async (event) => {
  try {
    const result = db.exec('SELECT COUNT(*) as count FROM users');
    const hasUsers = result.length > 0 && result[0].values[0][0] > 0;
    return { hasUsers };
  } catch (error) {
    return { hasUsers: false };
  }
});

// User Management Handlers
ipcMain.handle('get-users', async () => {
  try {
    const result = db.exec('SELECT id, username, role, permissions, two_factor_enabled, two_factor_email, two_factor_phone, created_at FROM users ORDER BY id ASC');
    if (result.length === 0) return [];

    const columns = result[0].columns;
    return result[0].values.map(row => {
      const user = {};
      columns.forEach((col, idx) => {
        user[col] = row[idx];
      });
      // Parse permissions if it's a string
      try {
        if (typeof user.permissions === 'string') {
          user.permissions = JSON.parse(user.permissions);
        }
      } catch (e) {
        user.permissions = [];
      }
      return user;
    });
  } catch (error) {
    console.error('Error fetching users:', error);
    return [];
  }
});

ipcMain.handle('update-user', async (event, userData) => {
  try {
    const { id, username, password, role, permissions, twoFactorEnabled, twoFactorEmail, twoFactorPhone } = userData;

    const tfEmail = twoFactorEnabled ? String(twoFactorEmail || '').trim() : '';
    const tfPhone = twoFactorEnabled ? String(twoFactorPhone || '').trim() : '';
    if (twoFactorEnabled && !tfEmail && !tfPhone) {
      return { success: false, error: 'Enter an email and/or WhatsApp number to enable 2FA' };
    }

    const tfEnabled = twoFactorEnabled ? 1 : 0;

    if (password) {
      const hashedPassword = await bcrypt.hash(password, 10);
      db.run('UPDATE users SET username = ?, password_hash = ?, role = ?, permissions = ?, two_factor_enabled = ?, two_factor_email = ?, two_factor_phone = ? WHERE id = ?',
        [username, hashedPassword, role, JSON.stringify(permissions), tfEnabled, tfEmail, tfPhone, id]);
    } else {
      db.run('UPDATE users SET username = ?, role = ?, permissions = ?, two_factor_enabled = ?, two_factor_email = ?, two_factor_phone = ? WHERE id = ?',
        [username, role, JSON.stringify(permissions), tfEnabled, tfEmail, tfPhone, id]);
    }

    saveDatabase();
    return { success: true };
  } catch (error) {
    console.error('Error updating user:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('delete-user', async (event, userId) => {
  try {
    // Prevent deleting the last admin or self (though frontend should handle self)
    // For now just basic delete
    db.run('DELETE FROM users WHERE id = ?', [userId]);
    saveDatabase();
    return { success: true };
  } catch (error) {
    console.error('Error deleting user:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('check-any-users', async () => {
  try {
    const result = db.exec('SELECT COUNT(*) as count FROM users');
    const count = result[0].values[0][0];
    return count > 0;
  } catch (error) {
    console.error('Error checking users:', error);
    return false;
  }
});

// ... existing code ...

// Printer Handlers

ipcMain.handle('get-printers', async (event) => {
  // Try Electron's native API first
  try {
    const printers = await event.sender.getPrintersAsync();
    if (printers && printers.length > 0) return printers;
  } catch (e) {
    console.warn('[GET-PRINTERS] Electron native API failed, trying WMI fallback:', e.message);
  }

  // Fallback: WMI query — works on Windows 7 and all later versions
  const { exec } = require('child_process');
  return new Promise((resolve) => {
    const cmd = `powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "Get-WmiObject Win32_Printer | Select-Object Name,Default | ConvertTo-Json"`;
    exec(cmd, { windowsHide: true }, (err, stdout) => {
      if (err) {
        console.error('[GET-PRINTERS] WMI fallback also failed:', err.message);
        resolve([]);
        return;
      }
      try {
        let parsed = JSON.parse(stdout.trim());
        // PowerShell returns a single object (not array) when there's only one printer
        if (!Array.isArray(parsed)) parsed = [parsed];
        const list = parsed.map(p => ({
          name: p.Name,
          displayName: p.Name,
          isDefault: !!p.Default
        }));
        resolve(list);
      } catch {
        console.error('[GET-PRINTERS] Could not parse WMI output');
        resolve([]);
      }
    });
  });
});

ipcMain.handle('print-raw', async (event, { printerName, data }) => {
  const { exec } = require('child_process');
  try {
    const tempDir = app.getPath('temp');
    const stamp = Date.now();
    const tempPath = path.join(tempDir, `label_${stamp}.prn`);
    const scriptPath = path.join(tempDir, `print_${stamp}.ps1`);

    // Write the raw TSPL bytes to a temp file. TSPL is ASCII so utf8 is fine;
    // the spooler sends these bytes through untouched (RAW datatype).
    fs.writeFileSync(tempPath, data);

    // PowerShell script that uses the winspool.drv RAW API to send bytes to
    // any locally-installed printer by its DISPLAY NAME (exactly as Electron's
    // getPrintersAsync returns it). This works regardless of whether the
    // printer is shared, and handles names with spaces/special chars.
    //
    // If the C# Add-Type compilation fails (e.g. older .NET, restricted env),
    // it falls back to resolving the printer's port via WMI (Win32_Printer),
    // which works on Windows 7 / PowerShell 2.0+ and all later versions.
    const psEsc = (s) => String(s).replace(/'/g, "''"); // escape for PS single-quoted string
    const psScript = `$ErrorActionPreference = 'Stop'
$printerName = '${psEsc(printerName)}'
$filePath = '${psEsc(tempPath)}'

# ---- Attempt 1: winspool.drv RAW API (most reliable) ----
$winspoolOk = $false
if ($PSVersionTable.PSVersion.Major -ge 3) {
  try {
    Add-Type @'
using System;
using System.IO;
using System.Runtime.InteropServices;
public class RawPrinterHelper {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct DOCINFO1 {
        public string pDocName;
        public string pOutputFile;
        public string pDataType;
    }
    [DllImport("winspool.Drv", EntryPoint="OpenPrinterW", SetLastError=true, CharSet=CharSet.Unicode, ExactSpelling=true)]
    public static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);
    [DllImport("winspool.Drv", EntryPoint="ClosePrinter", SetLastError=true, ExactSpelling=true)]
    public static extern bool ClosePrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", EntryPoint="StartDocPrinterW", SetLastError=true, CharSet=CharSet.Unicode, ExactSpelling=true)]
    public static extern bool StartDocPrinter(IntPtr hPrinter, Int32 level, ref DOCINFO1 di);
    [DllImport("winspool.Drv", EntryPoint="EndDocPrinter", SetLastError=true, ExactSpelling=true)]
    public static extern bool EndDocPrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", EntryPoint="StartPagePrinter", SetLastError=true, ExactSpelling=true)]
    public static extern bool StartPagePrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", EntryPoint="EndPagePrinter", SetLastError=true, ExactSpelling=true)]
    public static extern bool EndPagePrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", EntryPoint="WritePrinter", SetLastError=true, ExactSpelling=true)]
    public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, Int32 dwCount, out Int32 dwWritten);

    public static void SendBytesToPrinter(string szPrinterName, byte[] bytes) {
        IntPtr hPrinter;
        DOCINFO1 di = new DOCINFO1();
        di.pDocName = "ATG Label";
        di.pDataType = "RAW";
        if (!OpenPrinter(szPrinterName, out hPrinter, IntPtr.Zero))
            throw new Exception("OpenPrinter failed (Win32 error " + Marshal.GetLastWin32Error() + "). Printer not found: " + szPrinterName);
        try {
            if (!StartDocPrinter(hPrinter, 1, ref di)) throw new Exception("StartDocPrinter failed (" + Marshal.GetLastWin32Error() + ")");
            try {
                if (!StartPagePrinter(hPrinter)) throw new Exception("StartPagePrinter failed (" + Marshal.GetLastWin32Error() + ")");
                IntPtr p = Marshal.AllocCoTaskMem(bytes.Length);
                Marshal.Copy(bytes, 0, p, bytes.Length);
                int written;
                bool ok = WritePrinter(hPrinter, p, bytes.Length, out written);
                Marshal.FreeCoTaskMem(p);
                EndPagePrinter(hPrinter);
                if (!ok) throw new Exception("WritePrinter failed (" + Marshal.GetLastWin32Error() + ")");
            } finally { EndDocPrinter(hPrinter); }
        } finally { ClosePrinter(hPrinter); }
    }
}
'@
    $bytes = [System.IO.File]::ReadAllBytes($filePath)
    [RawPrinterHelper]::SendBytesToPrinter($printerName, $bytes)
    $winspoolOk = $true
    Write-Output 'PRINT_OK'
  } catch {
    Write-Output ('WINSPOOL_ERR: ' + $_.Exception.Message)
  }
}

# ---- Attempt 2: Resolve printer port via WMI (Win7+ compatible) ----
if (-not $winspoolOk) {
  try {
    # Get-WmiObject works on Windows 7 (PowerShell 2.0+), unlike Get-Printer (Win8+)
    $wmiPrinter = Get-WmiObject Win32_Printer -Filter "Name='$($printerName -replace "'","''")'" -ErrorAction Stop
    if (-not $wmiPrinter) {
      # Try case-insensitive partial match as a fallback
      $wmiPrinter = Get-WmiObject Win32_Printer | Where-Object { $_.Name -eq $printerName } | Select-Object -First 1
    }
    if ($wmiPrinter -and $wmiPrinter.PortName) {
      $port = $wmiPrinter.PortName
      # Check if port is a file-system path (e.g., USB001:, LPT1:, COM1:)
      Copy-Item -Path $filePath -Destination $port -Force -ErrorAction Stop
      Write-Output 'PRINT_OK'
    } else {
      Write-Output 'PORT_ERR: Could not resolve printer port via WMI'
    }
  } catch {
    Write-Output ('PORT_ERR: ' + $_.Exception.Message)
  }
}
`;
    fs.writeFileSync(scriptPath, psScript, 'utf8');

    const cleanup = () => {
      setTimeout(() => {
        try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch { }
        try { if (fs.existsSync(scriptPath)) fs.unlinkSync(scriptPath); } catch { }
      }, 5000);
    };

    const command = `powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "${scriptPath}"`;
    console.log(`[PRINT-RAW] Sending raw to "${printerName}" via spooler API`);

    return await new Promise((resolve) => {
      // 15 second timeout to prevent hanging indefinitely
      exec(command, { windowsHide: true, timeout: 15000 }, (error, stdout, stderr) => {
        const out = (stdout || '').trim();
        console.log('[PRINT-RAW] Result:', out, '| Stderr:', stderr, '| Error:', error && error.message);

        if (out.includes('PRINT_OK')) {
          cleanup();
          resolve({ success: true });
          return;
        }

        // Check if it timed out
        let timeoutMsg = '';
        if (error && error.killed) {
          timeoutMsg = ' (Timed out while communicating with the printer)';
          console.error('[PRINT-RAW] Process killed due to timeout (Attempt 1 & 2)');
        }

        // Both winspool and port-based approaches failed — try legacy share path
        // as a last resort (only works if printer is shared).
        const computerName = process.env.COMPUTERNAME || 'localhost';
        let dest = printerName;
        if (!printerName.startsWith('\\\\') && !printerName.includes(':')) {
          dest = `\\\\${computerName}\\${printerName}`;
        }
        const fallbackCmd = `print /d:"${dest}" "${tempPath}"`;
        console.log(`[PRINT-RAW] Primary methods failed${timeoutMsg}, trying share fallback: ${fallbackCmd}`);

        // 10 second timeout for fallback
        exec(fallbackCmd, { windowsHide: true, timeout: 10000 }, (err2, out2) => {
          cleanup();
          if (!err2 && !(out2 && out2.includes('Unable to initialize'))) {
            resolve({ success: true, message: out2 });
          } else {
            if (err2 && err2.killed) {
              timeoutMsg = ' (Timed out on share fallback)';
            }
            // Collect all error details for a helpful message
            const winspoolErr = out.match(/WINSPOOL_ERR:\s*(.*)/)?.[1] || '';
            const portErr = out.match(/PORT_ERR:\s*(.*)/)?.[1] || '';
            const detail = winspoolErr || portErr || (error && error.message) || stderr || 'Unknown error';
            resolve({
              success: false,
              error: `Could not print to "${printerName}".\n\n${detail}${timeoutMsg}\n\nCheck that the printer is powered on, has labels loaded, and is not in an error/paused state in Windows.`
            });
          }
        });
      });
    });
  } catch (err) {
    console.error('Print Raw Error:', err);
    return { success: false, error: err.message };
  }
});


ipcMain.handle('get-stock-levels', async () => {
  try {
    const pvQuery = `
      SELECT 
        p.id as product_id, p.item_no, p.description, p.category, p.size_range, p.purchase_rate as p_purchase_rate,
        pv.id as variant_id, pv.size, pv.label, pv.value as variant_name, pv.sale_rate, pv.item_code, pv.position
      FROM (SELECT * FROM product_variants GROUP BY item_code COLLATE NOCASE) pv
      INNER JOIN products p ON pv.product_id = p.id
      ORDER BY p.item_no, pv.position
    `;
    const pvResult = db.exec(pvQuery);
    if (!pvResult.length) return [];

    const columns = pvResult[0].columns;
    let stockList = pvResult[0].values.map(row => {
      const item = {};
      columns.forEach((col, idx) => item[col] = row[idx]);
      item.total_purchased = 0;
      item.total_returned = 0;
      item.total_sold = 0;
      item.s_returned = 0;
      item.total_adjustment = 0;
      return item;
    });

    const stockMap = {};
    stockList.forEach(item => {
      if (item.item_code) {
        stockMap[String(item.item_code).toUpperCase()] = item;
      }
    });

    const fetchAggregate = (query) => {
      const res = db.exec(query);
      if (!res.length) return [];
      return res[0].values.map(row => ({ itemCode: String(row[0] || '').toUpperCase(), qty: parseInt(row[1]) || 0 }));
    };

    const purchases = fetchAggregate(`SELECT item_code, SUM(quantity) FROM purchase_items pi INNER JOIN purchases pu ON pi.purchase_id = pu.id WHERE pu.is_posted = 1 GROUP BY item_code`);
    const returns = fetchAggregate(`SELECT item_code, SUM(quantity) FROM purchase_return_items GROUP BY item_code`);
    const sReturns = fetchAggregate(`SELECT item_code, SUM(quantity) FROM sales_return_items GROUP BY item_code`);
    const sales = fetchAggregate(`SELECT item_code, SUM(quantity) FROM sale_items GROUP BY item_code`);
    const adjustments = fetchAggregate(`SELECT item_code, SUM(adjustment_qty) FROM stock_adjustments GROUP BY item_code`);

    purchases.forEach(p => { if (stockMap[p.itemCode]) stockMap[p.itemCode].total_purchased += p.qty; });
    returns.forEach(r => { if (stockMap[r.itemCode]) stockMap[r.itemCode].total_returned += r.qty; });
    sReturns.forEach(sr => { if (stockMap[sr.itemCode]) stockMap[sr.itemCode].s_returned += sr.qty; });
    sales.forEach(s => { if (stockMap[s.itemCode]) stockMap[s.itemCode].total_sold += s.qty; });
    adjustments.forEach(a => { if (stockMap[a.itemCode]) stockMap[a.itemCode].total_adjustment += a.qty; });

    stockList.forEach(item => {
      item.available_stock = item.total_purchased - item.total_returned - item.total_sold + item.s_returned + item.total_adjustment;
    });

    return stockList;
  } catch (error) {
    console.error('Error fetching stock levels:', error);
    return [];
  }
});

// Chunked for faster perceived performance
ipcMain.handle('get-stock-levels-chunked', async (event, { limit, offset }) => {
  try {
    const pvQuery = `
      SELECT 
        p.id as product_id, p.item_no, p.description, p.category, p.size_range, p.purchase_rate as p_purchase_rate,
        pv.id as variant_id, pv.size, pv.label, pv.value as variant_name, pv.sale_rate, pv.item_code, pv.position
      FROM (SELECT * FROM product_variants GROUP BY item_code COLLATE NOCASE) pv
      INNER JOIN products p ON pv.product_id = p.id
      ORDER BY p.item_no, pv.position
      LIMIT ${limit} OFFSET ${offset}
    `;
    const pvResult = db.exec(pvQuery);
    if (!pvResult.length) return { items: [], total: 0 };

    const countRes = db.exec('SELECT COUNT(*) FROM (SELECT item_code FROM product_variants GROUP BY item_code)');
    const totalCount = countRes[0].values[0][0];

    const columns = pvResult[0].columns;
    let stockList = pvResult[0].values.map(row => {
      const item = {};
      columns.forEach((col, idx) => item[col] = row[idx]);
      item.total_purchased = 0;
      item.total_returned = 0;
      item.total_sold = 0;
      item.s_returned = 0;
      item.total_adjustment = 0;
      return item;
    });

    const currentItemCodes = stockList.map(i => `'${i.item_code}'`).join(',');
    if (!currentItemCodes) return { items: stockList, total: totalCount };

    const stockMap = {};
    stockList.forEach(item => { if (item.item_code) stockMap[String(item.item_code).toUpperCase()] = item; });

    const fetchFilteredAggregate = (query) => {
      const res = db.exec(query);
      if (!res.length) return [];
      return res[0].values.map(row => ({ itemCode: String(row[0] || '').toUpperCase(), qty: parseInt(row[1]) || 0 }));
    };

    const purchases = fetchFilteredAggregate(`SELECT item_code, SUM(quantity) FROM purchase_items pi INNER JOIN purchases pu ON pi.purchase_id = pu.id WHERE pu.is_posted = 1 AND item_code IN (${currentItemCodes}) GROUP BY item_code`);
    const returns = fetchFilteredAggregate(`SELECT item_code, SUM(quantity) FROM purchase_return_items WHERE item_code IN (${currentItemCodes}) GROUP BY item_code`);
    const sReturns = fetchFilteredAggregate(`SELECT item_code, SUM(quantity) FROM sales_return_items WHERE item_code IN (${currentItemCodes}) GROUP BY item_code`);
    const sales = fetchFilteredAggregate(`SELECT item_code, SUM(quantity) FROM sale_items WHERE item_code IN (${currentItemCodes}) GROUP BY item_code`);
    const adjustments = fetchFilteredAggregate(`SELECT item_code, SUM(adjustment_qty) FROM stock_adjustments WHERE item_code IN (${currentItemCodes}) GROUP BY item_code`);

    purchases.forEach(p => { if (stockMap[p.itemCode]) stockMap[p.itemCode].total_purchased += p.qty; });
    returns.forEach(r => { if (stockMap[r.itemCode]) stockMap[r.itemCode].total_returned += r.qty; });
    sReturns.forEach(sr => { if (stockMap[sr.itemCode]) stockMap[sr.itemCode].s_returned += sr.qty; });
    sales.forEach(s => { if (stockMap[s.itemCode]) stockMap[s.itemCode].total_sold += s.qty; });
    adjustments.forEach(a => { if (stockMap[a.itemCode]) stockMap[a.itemCode].total_adjustment += a.qty; });

    stockList.forEach(item => {
      item.available_stock = item.total_purchased - item.total_returned - item.total_sold + item.s_returned + item.total_adjustment;
    });

    return { items: stockList, total: totalCount };
  } catch (error) {
    console.error('Error fetching stock chunked:', error);
    return { items: [], total: 0 };
  }
});

// Stock Adjustment
ipcMain.handle('adjust-stock', async (event, { item_code, adjustment_qty, notes }) => {
  try {
    db.run(
      'INSERT INTO stock_adjustments (item_code, adjustment_qty, notes, created_at) VALUES (?, ?, ?, datetime("now"))',
      [item_code, adjustment_qty, notes || '']
    );
    saveDatabase();

    // Instant cloud sync for the adjusted item
    if (item_code) {
      syncStockInstant(db, { itemCodes: [item_code] }).catch(err => {
        console.warn('[CLOUD-SYNC] Failed instant stock sync on adjust-stock:', err.message);
      });
    }

    return { success: true };
  } catch (error) {
    console.error('Error adjusting stock:', error);
    return { success: false, error: error.message };
  }
});

// Update Variant Sale Rate
ipcMain.handle('update-variant-sale-rate', async (event, { item_code, new_rate }) => {
  try {
    const saleRate = Math.round(parseFloat(new_rate) || 0);

    db.run(
      'UPDATE product_variants SET sale_rate = ? WHERE item_code = ? COLLATE NOCASE',
      [saleRate, item_code]
    );

    // Re-calculate the average sale rate for the parent product to keep base metadata in sync
    const prodRes = db.exec('SELECT product_id FROM product_variants WHERE item_code = ? COLLATE NOCASE', [item_code]);
    let parentProductId = null;
    if (prodRes.length > 0 && prodRes[0].values.length > 0) {
      parentProductId = prodRes[0].values[0][0];

      const avgRes = db.exec('SELECT AVG(sale_rate) FROM product_variants WHERE product_id = ?', [parentProductId]);
      if (avgRes.length > 0 && avgRes[0].values.length > 0) {
        const avg = avgRes[0].values[0][0];
        db.run('UPDATE products SET sale_rate = ? WHERE id = ?', [Math.round(avg), parentProductId]);
      }
    }

    saveDatabase();

    // Instant cloud sync for variant rate & stock
    if (item_code) {
      syncStockInstant(db, { itemCodes: [item_code] }).catch(err => {
        console.warn('[CLOUD-SYNC] Failed instant stock sync on update-variant-sale-rate:', err.message);
      });
      // Also update sale_rate directly in Supabase
      const { supabase } = require('./cloud-sync');
      supabase.from('product_variants').update({ sale_rate: saleRate, updated_at: new Date().toISOString() }).ilike('item_code', item_code).catch(() => {});
      if (parentProductId) {
        const pAvg = db.exec('SELECT sale_rate FROM products WHERE id = ?', [parentProductId]);
        if (pAvg.length && pAvg[0].values.length) {
          supabase.from('products').update({ sale_rate: pAvg[0].values[0][0], updated_at: new Date().toISOString() }).eq('id', parentProductId).catch(() => {});
        }
      }
    }

    return { success: true };
  } catch (error) {
    console.error('Error updating sale rate:', error);
    return { success: false, error: error.message };
  }
});

// Profit sheet handlers
ipcMain.handle('get-profit-sheet', async () => {
  try {
    const result = db.exec('SELECT category, size, percent, rs FROM profit_sheet');
    if (result.length === 0) return [];
    const rows = result[0].values.map(r => ({ category: r[0], size: r[1], percent: r[2], rs: r[3] }));
    return rows;
  } catch (error) {
    console.error('Error fetching profit sheet:', error);
    return [];
  }
});

ipcMain.handle('save-profit-sheet', async (event, entries) => {
  try {
    // Replace existing profit sheet entries with provided ones
    db.run('DELETE FROM profit_sheet');

    const insertStmt = db.prepare('INSERT INTO profit_sheet (category, size, percent, rs, updated_at) VALUES ($c, $s, $p, $r, datetime(\'now\'))');
    for (const e of entries) {
      insertStmt.run({ $c: e.category, $s: e.size, $p: parseFloat(e.percent) || 0, $r: parseFloat(e.rs) || 0 });
    }
    insertStmt.free();

    saveDatabase();
    return { success: true };
  } catch (error) {
    console.error('Error saving profit sheet:', error);
    return { success: false, error: error.message };
  }
});

// Company handlers
ipcMain.handle('get-companies', async () => {
  try {
    const result = db.exec('SELECT name FROM companies ORDER BY name ASC');
    if (result.length === 0) return [];
    const companies = result[0].values.map(r => r[0]);
    return companies;
  } catch (error) {
    console.error('Error fetching companies:', error);
    return [];
  }
});

ipcMain.handle('save-company', async (event, companyName) => {
  try {
    db.run('INSERT OR IGNORE INTO companies (name) VALUES ($name)', { $name: companyName });
    saveDatabase();
    return { success: true };
  } catch (error) {
    console.error('Error saving company:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('delete-company', async (event, companyName) => {
  try {
    db.run('DELETE FROM companies WHERE name = $name', { $name: companyName });
    saveDatabase();
    return { success: true };
  } catch (error) {
    console.error('Error deleting company:', error);
    return { success: false, error: error.message };
  }
});

// Sales utilities
ipcMain.handle('get-next-sale-invoice', async () => {
  try {
    // Get the maximum invoice number from all sales
    // Try to extract numeric value from invoice_no field
    const result = db.exec(`
      SELECT MAX(CAST(invoice_no AS INTEGER)) as max_invoice 
      FROM sales 
      WHERE invoice_no GLOB '[0-9]*'
    `);

    let maxInvoice = 0;
    if (result.length > 0 && result[0].values.length > 0 && result[0].values[0][0] !== null) {
      maxInvoice = result[0].values[0][0];
    }

    // Return next sequential number
    return String(maxInvoice + 1);
  } catch (error) {
    console.error('Error generating invoice no:', error);
    // Fallback: count all sales and add 1
    try {
      const countResult = db.exec('SELECT COUNT(*) as cnt FROM sales');
      const totalCount = (countResult.length > 0 && countResult[0].values.length > 0) ? (countResult[0].values[0][0] || 0) : 0;
      return String(totalCount + 1);
    } catch (e) {
      return '1';
    }
  }
});

ipcMain.handle('get-next-sales-return-no', async () => {
  try {
    const result = db.exec(`
      SELECT MAX(CAST(return_no AS INTEGER)) as max_no 
      FROM sales_returns 
      WHERE return_no GLOB '[0-9]*' AND CAST(return_no AS INTEGER) < 1000000
    `);

    let maxNo = 0;
    if (result.length > 0 && result[0].values.length > 0 && result[0].values[0][0] !== null) {
      maxNo = result[0].values[0][0];
    }
    return String(maxNo + 1);
  } catch (error) {
    console.error('Error generating sales return no:', error);
    return '1';
  }
});

ipcMain.handle('get-next-purchase-return-no', async () => {
  try {
    const result = db.exec(`
      SELECT MAX(CAST(return_no AS INTEGER)) as max_no 
      FROM purchase_returns 
      WHERE return_no GLOB '[0-9]*' AND CAST(return_no AS INTEGER) < 1000000
    `);

    let maxNo = 0;
    if (result.length > 0 && result[0].values.length > 0 && result[0].values[0][0] !== null) {
      maxNo = result[0].values[0][0];
    }
    return String(maxNo + 1);
  } catch (error) {
    console.error('Error generating purchase return no:', error);
    return '1';
  }
});

// Print receipt directly to thermal printer
// Print receipt - Testing mode: Window with print dialog | Production mode: Silent thermal print
ipcMain.handle('print-receipt', async (event, payload) => {
  try {
    let htmlContent = payload;
    let copies = 2; // Default to 2 for NewSale as requested previously

    // If sent as an object (e.g. from Reports)
    if (payload && typeof payload === 'object' && payload.html) {
      htmlContent = payload.html;
      if (payload.copies) copies = payload.copies;
    }

    // ===== PRODUCTION MODE: Silent print to thermal printer =====
    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true
      }
    });

    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);

    // Print configured copies for thermal printer
    for (let i = 0; i < copies; i++) {
      await new Promise((resolve) => {
        win.webContents.print({
          silent: true,
          printBackground: true,
          margins: { marginType: 'none' }
        }, (success, errorType) => {
          if (!success) console.error(`Silent print ${i + 1} failed:`, errorType);
          resolve(success);
        });
      });
    }

    setTimeout(() => {
      if (!win.isDestroyed()) win.close();
    }, 500);
    return { success: true, mode: 'thermal' };

  } catch (error) {
    console.error('Print error:', error);
    return { success: false, error: error.message };
  }
});

  // Helper to resolve product / variant images (URLs, local photos, web/public assets, or catalog fallbacks)
  const resolveProductPhoto = (pPath, desc = '', cat = '') => {
    if (pPath) {
      if (pPath.startsWith('http://') || pPath.startsWith('https://') || pPath.startsWith('data:')) {
        return pPath;
      }
      if (fs.existsSync(pPath)) {
        try {
          const ext = path.extname(pPath).toLowerCase();
          const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
          const buffer = fs.readFileSync(pPath);
          return `data:${mime};base64,${buffer.toString('base64')}`;
        } catch (e) {
          console.error('Error reading item photo', e);
        }
      }
      const webPublicPath = path.join(__dirname, '../web/public', pPath.replace(/^\//, ''));
      if (fs.existsSync(webPublicPath)) {
        try {
          const ext = path.extname(webPublicPath).toLowerCase();
          const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
          const buffer = fs.readFileSync(webPublicPath);
          return `data:${mime};base64,${buffer.toString('base64')}`;
        } catch (e) { }
      }
    }
    // Category / description based fallback for web catalog garments
    const text = `${desc || ''} ${cat || ''}`.toLowerCase();
    let fallbackFile = null;
    if (text.includes('girl') || text.includes('frock') || text.includes('dress') || text.includes('zainab')) {
      fallbackFile = path.join(__dirname, '../web/public/girl_dress.jpg');
    } else if (text.includes('boy') || text.includes('kurta') || text.includes('ad boy') || text.includes('baba')) {
      fallbackFile = path.join(__dirname, '../web/public/boy_kurta.jpg');
    }
    if (fallbackFile && fs.existsSync(fallbackFile)) {
      try {
        const buffer = fs.readFileSync(fallbackFile);
        return `data:image/jpeg;base64,${buffer.toString('base64')}`;
      } catch (e) { }
    }
    return null;
  };

  // Find item by item code like "10A"
  ipcMain.handle('find-item-by-code', async (event, itemCode) => {
    try {
      if (!itemCode) return null;
      const stmt = db.prepare(`
      SELECT 
        p.id as product_id,
        p.item_no,
        p.description,
        p.purchase_rate,
        COALESCE(p.is_live, 0) as is_live,
        COALESCE(pv.photo_path, p.photo_path) as photo_path,
        pv.size,
        pv.label,
        pv.value as variant_name,
        COALESCE(pv.sale_rate, p.sale_rate) as sale_rate,
        COALESCE(pv.web_price, p.web_price, pv.sale_rate, p.sale_rate) as web_price,
        COALESCE(pur.total_purchased, 0) - COALESCE(sal.total_sold, 0) - COALESCE(ret.total_returned, 0) + COALESCE(s_ret.total_returned, 0) + COALESCE(adj.total_adjustment, 0) - COALESCE(res.total_reserved, 0) AS available_stock,
        COALESCE(res.total_reserved, 0) as reserved_stock
      FROM product_variants pv
      INNER JOIN products p ON pv.product_id = p.id
      LEFT JOIN (
        SELECT item_code, SUM(quantity) as total_purchased
        FROM purchase_items pi
        INNER JOIN purchases pu ON pi.purchase_id = pu.id
        WHERE pu.is_posted = 1
        GROUP BY item_code
      ) pur ON pur.item_code = pv.item_code
      LEFT JOIN (
        SELECT item_code, SUM(quantity) as total_sold
        FROM sale_items
        GROUP BY item_code
      ) sal ON sal.item_code = pv.item_code
      LEFT JOIN (
        SELECT item_code, SUM(quantity) as total_returned
        FROM purchase_return_items
        GROUP BY item_code
      ) ret ON ret.item_code = pv.item_code
      LEFT JOIN (
        SELECT item_code, SUM(quantity) as total_returned
        FROM sales_return_items
        GROUP BY item_code
      ) s_ret ON s_ret.item_code = pv.item_code
      LEFT JOIN (
        SELECT item_code, SUM(adjustment_qty) as total_adjustment
        FROM stock_adjustments
        GROUP BY item_code
      ) adj ON adj.item_code = pv.item_code
      LEFT JOIN (
        SELECT item_code, SUM(quantity) as total_reserved
        FROM stock_reservations
        WHERE status = 'active' AND datetime(expires_at) > datetime('now', 'localtime')
        GROUP BY item_code
      ) res ON res.item_code = pv.item_code
      WHERE pv.item_code = $code
      LIMIT 1
    `);
      const cleanCode = String(itemCode).trim().toUpperCase();
      stmt.bind({ $code: cleanCode });
      let item = null;
      if (stmt.step()) {
        item = stmt.getAsObject();
        item.image = resolveProductPhoto(item.photo_path, item.description || item.variant_name);
      }
      stmt.free();

      if (!item && cleanCode === 'N') {
        let prodRes = db.exec("SELECT id FROM products WHERE item_no = 'N' LIMIT 1;");
        let productId = null;
        if (prodRes && prodRes.length > 0 && prodRes[0].values.length > 0) {
          productId = prodRes[0].values[0][0];
        } else {
          db.run(`
          INSERT INTO products (item_no, description, category, size_range, purchase_rate, sale_rate, packing_quantity, sizing, created_at)
          VALUES ('N', 'Placeholder', 'Boy F/S', 'Zero', 0, 0, 6, 'Zero', datetime('now'))
        `);
          prodRes = db.exec("SELECT id FROM products WHERE item_no = 'N' LIMIT 1;");
          if (prodRes && prodRes.length > 0 && prodRes[0].values.length > 0) {
            productId = prodRes[0].values[0][0];
          }
        }
        if (productId) {
          db.run('DELETE FROM product_variants WHERE product_id = ?', [productId]);
          db.run(`
          INSERT INTO product_variants (product_id, size, label, value, sale_rate, position, item_code)
          VALUES (?, 'Zero', '', 'Zero+', 0, 0, 'N')
        `, [productId]);
          item = {
            product_id: productId,
            item_no: 'N',
            description: 'Placeholder',
            purchase_rate: 0,
            photo_path: null,
            size: 'Zero',
            label: '',
            variant_name: 'Zero+',
            sale_rate: 0,
            available_stock: 0
          };
        }
      }

      if (!item) return null;
      if (item.photo_path && fs.existsSync(item.photo_path)) {
        try {
          const buffer = fs.readFileSync(item.photo_path);
          item.image = `data:image/png;base64,${buffer.toString('base64')}`;
        } catch (e) { /* ignore */ }
      }
      // Normalize response: add shorthand fields for frontend consumers
      return {
        ...item,
        found: true,
        productId: item.product_id,
        purchaseRate: item.purchase_rate,
        description: item.variant_name || item.description,
      };
    } catch (error) {
      console.error('Error finding item by code:', error);
      return null;
    }
  });

  // Query actual sold rate & web order info for an item (for sales returns)
  ipcMain.handle('get-item-sold-info', async (event, { itemCode, invoiceNo }) => {
    try {
      const cleanCode = String(itemCode || '').trim().toUpperCase();
      const cleanInv = String(invoiceNo || '').trim();

      // 1. If invoiceNo is specified, query sale_items for that specific invoice/web order
      if (cleanInv) {
        const invStmt = db.prepare(`
          SELECT si.sale_rate, si.quantity, s.invoice_no, s.web_order_number, s.customer_name, s.notes, s.sale_date
          FROM sale_items si
          JOIN sales s ON si.sale_id = s.id
          WHERE (s.invoice_no = ? OR s.web_order_number = ? OR s.notes LIKE ?)
            AND UPPER(si.item_code) = ?
          ORDER BY s.id DESC LIMIT 1
        `);
        invStmt.bind([cleanInv, cleanInv, `%${cleanInv}%`, cleanCode]);
        if (invStmt.step()) {
          const row = invStmt.getAsObject();
          invStmt.free();
          const isWeb = Boolean(row.web_order_number || (row.notes && row.notes.toLowerCase().includes('online')));
          return {
            found: true,
            soldRate: row.sale_rate,
            quantity: row.quantity,
            isWebSale: isWeb,
            invoiceNo: row.invoice_no,
            webOrderNumber: row.web_order_number,
            customerName: row.customer_name,
            saleDate: row.sale_date
          };
        }
        invStmt.free();
      }

      // 2. If no invoiceNo provided or not found, check if this item was sold via web order
      const webStmt = db.prepare(`
        SELECT si.sale_rate, si.quantity, s.invoice_no, s.web_order_number, s.customer_name, s.notes, s.sale_date
        FROM sale_items si
        JOIN sales s ON si.sale_id = s.id
        WHERE UPPER(si.item_code) = ?
          AND (s.web_order_number IS NOT NULL OR s.notes LIKE '%Online%')
        ORDER BY s.id DESC LIMIT 1
      `);
      webStmt.bind([cleanCode]);
      if (webStmt.step()) {
        const row = webStmt.getAsObject();
        webStmt.free();
        return {
          found: true,
          soldRate: row.sale_rate,
          quantity: row.quantity,
          isWebSale: true,
          invoiceNo: row.invoice_no,
          webOrderNumber: row.web_order_number,
          customerName: row.customer_name,
          saleDate: row.sale_date
        };
      }
      webStmt.free();

      // 3. Fallback: most recent sale of this item
      const recentStmt = db.prepare(`
        SELECT si.sale_rate, si.quantity, s.invoice_no, s.web_order_number, s.customer_name, s.notes, s.sale_date
        FROM sale_items si
        JOIN sales s ON si.sale_id = s.id
        WHERE UPPER(si.item_code) = ?
        ORDER BY s.id DESC LIMIT 1
      `);
      recentStmt.bind([cleanCode]);
      if (recentStmt.step()) {
        const row = recentStmt.getAsObject();
        recentStmt.free();
        const isWeb = Boolean(row.web_order_number || (row.notes && row.notes.toLowerCase().includes('online')));
        return {
          found: true,
          soldRate: row.sale_rate,
          quantity: row.quantity,
          isWebSale: isWeb,
          invoiceNo: row.invoice_no,
          webOrderNumber: row.web_order_number,
          customerName: row.customer_name,
          saleDate: row.sale_date
        };
      }
      recentStmt.free();

      return { found: false, soldRate: null, isWebSale: false };
    } catch (err) {
      console.error('Error getting item sold info:', err);
      return { found: false, error: err.message };
    }
  });

  // Save sale with items
  ipcMain.handle('save-sale', async (event, saleData) => {
    try {
      // Migration: Add user_id to sales if not exists (Idempotent)
      try {
        db.exec("ALTER TABLE sales ADD COLUMN user_id INTEGER");
      } catch (e) { /* Column likely exists */ }

      const { saleDate, invoiceNo, customerName, customerPhone, items, notes, paymentMethod, discount, miscCharges, userId } = saleData;
      if (!Array.isArray(items) || items.length === 0) {
        return { success: false, error: 'No items to save' };
      }

      let normalizedInvoiceNo = String(invoiceNo || '').trim();

      // Atomically resolve invoice_no: if the requested number is already taken
      // (race between two PCs that both pulled the same MAX+1), bump to the next
      // available numeric one. IPC handlers are serialized in Node's event loop,
      // so this loop is race-free as long as we don't await between check and INSERT.
      const isNumeric = /^\d+$/.test(normalizedInvoiceNo);
      const invoiceTakenStmt = db.prepare('SELECT 1 FROM sales WHERE TRIM(invoice_no) = $i LIMIT 1');
      const invoiceIsTaken = (candidate) => {
        invoiceTakenStmt.bind({ $i: candidate });
        const taken = invoiceTakenStmt.step();
        invoiceTakenStmt.reset();
        return taken;
      };

      if (normalizedInvoiceNo && invoiceIsTaken(normalizedInvoiceNo)) {
        if (isNumeric) {
          // Numeric collision — pick the next free number.
          const maxRes = db.exec(
            "SELECT MAX(CAST(invoice_no AS INTEGER)) FROM sales WHERE invoice_no GLOB '[0-9]*'"
          );
          let next = (maxRes.length && maxRes[0].values[0][0]) ? maxRes[0].values[0][0] + 1 : 1;
          while (invoiceIsTaken(String(next))) next++;
          normalizedInvoiceNo = String(next);
        } else {
          // Non-numeric (manual) duplicate — surface to the user.
          invoiceTakenStmt.free();
          return {
            success: false,
            duplicate: true,
            error: `Invoice ${normalizedInvoiceNo} is already saved`
          };
        }
      }
      invoiceTakenStmt.free();

      const totalAmount = items.reduce((sum, i) => sum + (i.quantity * i.sale_rate), 0);
      const totalQuantity = items.reduce((sum, i) => sum + (parseInt(i.quantity) || 0), 0);
      const discountAmount = parseFloat(discount) || 0;
      const miscAmount = parseFloat(miscCharges) || 0;

      db.run(`
      INSERT INTO sales (sale_date, invoice_no, customer_name, customer_phone, total_amount, total_quantity, payment_method, notes, discount, misc_charges, user_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
    `, [saleDate || new Date().toISOString().slice(0, 10), normalizedInvoiceNo || '', customerName || '', customerPhone || '', totalAmount, totalQuantity, paymentMethod || 'Cash', notes || '', discountAmount, miscAmount, userId || null]);

      const idRes = db.exec('SELECT last_insert_rowid() as id');
      const saleId = idRes[0].values[0][0];

      // Insert items
      const insertItem = db.prepare(`
      INSERT INTO sale_items (sale_id, product_id, item_code, item_description, quantity, sale_rate, purchase_rate, amount, profit)
      VALUES ($sale_id, $product_id, $item_code, $desc, $qty, $sale_rate, $purchase_rate, $amount, $profit)
    `);
      for (const it of items) {
        const purchaseRate = Math.round(parseFloat(it.purchase_rate || it.product_purchase_rate || 0));
        const qty = parseInt(it.quantity) || 0;
        const rate = Math.round(parseFloat(it.sale_rate) || 0);
        const amount = qty * rate;
        const profit = qty * (rate - purchaseRate);
        insertItem.run({
          $sale_id: saleId,
          $product_id: it.product_id || null,
          $item_code: it.item_code,
          $desc: it.item_description || it.variant_name || '',
          $qty: qty,
          $sale_rate: rate,
          $purchase_rate: purchaseRate,
          $amount: amount,
          $profit: profit
        });
      }
      insertItem.free();

      saveDatabase();

      // Instant cloud stock sync for all sold items
      const soldItemCodes = items.map(it => it.item_code).filter(Boolean);
      if (soldItemCodes.length > 0) {
        syncStockInstant(db, { itemCodes: soldItemCodes }).catch(err => {
          console.warn('[CLOUD-SYNC] Failed instant stock sync on save-sale:', err.message);
        });
      }

      // Send invoice email if enabled
      // Enrich items with images for PDF
      const enrichedItems = items.map(it => {
        const item = { ...it };
        if (it.product_id) {
          try {
            const productStmt = db.prepare('SELECT photo_path FROM products WHERE id = ?');
            productStmt.bind([it.product_id]);
            if (productStmt.step()) {
              const product = productStmt.getAsObject();
              if (product.photo_path && fs.existsSync(product.photo_path)) {
                const buffer = fs.readFileSync(product.photo_path);
                item.image = `data:image/png;base64,${buffer.toString('base64')}`;
              }
            }
            productStmt.free();
          } catch (e) {
            console.error('Error loading product image for email:', e);
          }
        }
        return item;
      });

      // Send email asynchronously (don't wait for it)
      sendInvoiceEmail(saleId, {
        invoiceNo: normalizedInvoiceNo,
        saleDate: saleDate || new Date().toISOString().slice(0, 10),
        customerName,
        customerPhone,
        paymentMethod,
        discount: discountAmount
      }, enrichedItems).catch(err => {
        console.error('Failed to send invoice email:', err);
      });

      // Send whatsapp asynchronously
      sendInvoiceWhatsapp(saleId, {
        invoiceNo: normalizedInvoiceNo,
        saleDate: saleDate || new Date().toISOString().slice(0, 10),
        customerName,
        customerPhone,
        paymentMethod,
        discount: discountAmount
      }, enrichedItems).catch(err => {
        console.error('Failed to send invoice whatsapp:', err);
      });

      return { success: true, saleId, invoiceNo: normalizedInvoiceNo };
    } catch (error) {
      console.error('Error saving sale:', error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('delete-sale', async (event, payload) => {
    try {
      const saleId = payload?.id;
      if (!saleId) {
        return { success: false, error: 'Missing sale ID' };
      }

      const saleStmt = db.prepare('SELECT id, TRIM(COALESCE(invoice_no, \"\")) AS invoice_no FROM sales WHERE id = ? LIMIT 1');
      saleStmt.bind([saleId]);
      let sale = null;
      if (saleStmt.step()) {
        sale = saleStmt.getAsObject();
      }
      saleStmt.free();

      if (!sale) {
        return { success: false, error: 'Sale not found' };
      }

      const normalizedInvoiceNo = String(sale.invoice_no || '').trim();

      // Safety: if this invoice already has a posted return and this is the only sale row
      // for that invoice number, prevent deletion to avoid stock/report mismatches.
      if (normalizedInvoiceNo) {
        const countSalesStmt = db.prepare('SELECT COUNT(*) AS cnt FROM sales WHERE TRIM(COALESCE(invoice_no, \"\")) = ?');
        countSalesStmt.bind([normalizedInvoiceNo]);
        let sameInvoiceSalesCount = 0;
        if (countSalesStmt.step()) {
          sameInvoiceSalesCount = parseInt(countSalesStmt.getAsObject().cnt || 0);
        }
        countSalesStmt.free();

        const countReturnsStmt = db.prepare('SELECT COUNT(*) AS cnt FROM sales_returns WHERE TRIM(COALESCE(invoice_no, \"\")) = ?');
        countReturnsStmt.bind([normalizedInvoiceNo]);
        let linkedReturnsCount = 0;
        if (countReturnsStmt.step()) {
          linkedReturnsCount = parseInt(countReturnsStmt.getAsObject().cnt || 0);
        }
        countReturnsStmt.free();

        if (linkedReturnsCount > 0 && sameInvoiceSalesCount <= 1) {
          return {
            success: false,
            error: `Cannot delete invoice ${normalizedInvoiceNo} because sales return records exist. Delete linked return entries first.`
          };
        }
      }

      // Collect item codes before deleting from sale_items
      const deletedItemCodes = [];
      const itemCodesStmt = db.prepare('SELECT DISTINCT item_code FROM sale_items WHERE sale_id = ?');
      itemCodesStmt.bind([saleId]);
      while (itemCodesStmt.step()) {
        const c = itemCodesStmt.getAsObject().item_code;
        if (c) deletedItemCodes.push(c);
      }
      itemCodesStmt.free();

      db.run('DELETE FROM sale_items WHERE sale_id = ?', [saleId]);
      db.run('DELETE FROM sales WHERE id = ?', [saleId]);
      saveDatabase();

      // Instant cloud stock sync to restore stock in Supabase
      if (deletedItemCodes.length > 0) {
        syncStockInstant(db, { itemCodes: deletedItemCodes }).catch(err => {
          console.warn('[CLOUD-SYNC] Failed instant stock sync on delete-sale:', err.message);
        });
      }

      return {
        success: true,
        saleId,
        invoiceNo: normalizedInvoiceNo
      };
    } catch (error) {
      console.error('Error deleting sale:', error);
      return { success: false, error: error.message };
    }
  });

  // Sales list handlers
  ipcMain.handle('get-all-sales', async () => {
    try {
      const result = db.exec(`
      SELECT s.*, 
        COALESCE(u.username, s.created_by_name, CASE WHEN s.web_order_number IS NOT NULL OR s.notes LIKE '%Online%' THEN (s.customer_name || ' Online') ELSE NULL END) AS created_by 
      FROM sales s 
      LEFT JOIN users u ON s.user_id = u.id 
      ORDER BY s.sale_date DESC, s.id DESC
    `);
      if (result.length === 0) return [];
      const cols = result[0].columns;
      return result[0].values.map(v => {
        const row = {}; cols.forEach((c, i) => row[c] = v[i]); return row;
      });
    } catch (e) {
      console.error('Error fetching sales:', e);
      return [];
    }
  });

  ipcMain.handle('get-sale-items', async (event, saleId) => {
    try {
      const stmt = db.prepare(`
      SELECT 
        si.*,
        COALESCE(pv.photo_path, p.photo_path, si.photo_path) as photo_path,
        p.category as current_category,
        p.id as current_product_id,
        p.sizing as current_size,
        p.description as current_description,
        p.purchase_rate as current_purchase_rate,
        COALESCE(p.is_live, 0) as is_live,
        p.sale_rate as current_sale_rate,
        pv.value as current_variant_name,
        (
           SELECT 
              COALESCE(purchases.total_purchased, 0) - COALESCE(sales.total_sold, 0) - COALESCE(returns.total_returned, 0) + COALESCE(s_returns.total_returned, 0) + COALESCE(adj.total_adjustment, 0)
           FROM product_variants pv_inner
           JOIN products p_inner ON pv_inner.product_id = p_inner.id
           LEFT JOIN (
             SELECT item_code, SUM(quantity) as total_purchased FROM purchase_items pi JOIN purchases pu ON pi.purchase_id = pu.id WHERE pu.is_posted = 1 GROUP BY item_code
           ) purchases ON purchases.item_code = pv_inner.item_code
           LEFT JOIN (
             SELECT item_code, SUM(quantity) as total_sold FROM sale_items GROUP BY item_code
           ) sales ON sales.item_code = pv_inner.item_code
           LEFT JOIN (
             SELECT item_code, SUM(quantity) as total_returned FROM purchase_return_items GROUP BY item_code
           ) returns ON returns.item_code = pv_inner.item_code
           LEFT JOIN (
             SELECT item_code, SUM(quantity) as total_returned FROM sales_return_items GROUP BY item_code
           ) s_returns ON s_returns.item_code = pv_inner.item_code
           LEFT JOIN (
             SELECT item_code, SUM(adjustment_qty) as total_adjustment FROM stock_adjustments GROUP BY item_code
           ) adj ON adj.item_code = pv_inner.item_code
           WHERE pv_inner.product_id = si.product_id AND pv_inner.item_code = si.item_code
           LIMIT 1
        ) as current_stock
      FROM sale_items si 
      LEFT JOIN products p ON si.product_id = p.id
      LEFT JOIN product_variants pv ON pv.item_code = si.item_code
      WHERE si.sale_id = $id 
      ORDER BY si.id
    `);
      const out = [];
      stmt.bind({ $id: saleId });
      while (stmt.step()) {
        const item = stmt.getAsObject();

        // Handle item image (variant photo prioritized, then product photo, web order image, or catalog fallback)
        item.image = resolveProductPhoto(
          item.photo_path,
          item.item_description || item.current_description,
          item.current_category
        );

        // Check if this is a placeholder N item
        const isPlaceholderN = item.item_code.toUpperCase() === 'N';

        // Merge current product details if available and not placeholder
        if (!isPlaceholderN && item.current_product_id) {
          item.product_id = item.current_product_id;
          item.size = item.current_size;
          item.available_stock = item.current_stock;
          item.product_purchase_rate = item.current_purchase_rate;
          item.current_description_formatted = item.current_variant_name ||
            `${item.current_size} +${item.current_description} ${item.current_label} `;
        }

        item.isPlaceholderN = isPlaceholderN;

        out.push(item);
      }
      stmt.free();
      return out;
    } catch (e) {
      console.error('Error fetching sale items:', e);
      return [];
    }
  });

  ipcMain.handle('update-sale', async (event, saleData) => {
    try {
      const { id, saleDate, invoiceNo, customerName, customerPhone, items, notes, paymentMethod, discount, miscCharges } = saleData;

      if (!id) return { success: false, error: 'Missing sale ID' };
      if (!Array.isArray(items) || items.length === 0) {
        return { success: false, error: 'No items to save' };
      }

      const totalAmount = items.reduce((sum, i) => sum + (i.quantity * i.sale_rate), 0);
      const totalQuantity = items.reduce((sum, i) => sum + (parseInt(i.quantity) || 0), 0);
      const discountAmount = parseFloat(discount) || 0;
      const miscAmount = parseFloat(miscCharges) || 0;

      // Update sale record
      db.run(`
      UPDATE sales 
      SET sale_date = ?, invoice_no = ?, customer_name = ?, customer_phone = ?, total_amount = ?, total_quantity = ?, payment_method = ?, notes = ?, discount = ?, misc_charges = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
      `, [saleDate, invoiceNo, customerName, customerPhone || '', totalAmount, totalQuantity, paymentMethod, notes || '', discountAmount, miscAmount, id]);

      // Delete existing items
      db.run('DELETE FROM sale_items WHERE sale_id = ?', [id]);

      // Re-insert items
      const insertItem = db.prepare(`
      INSERT INTO sale_items(sale_id, product_id, item_code, item_description, quantity, sale_rate, purchase_rate, amount, profit)
    VALUES($sale_id, $product_id, $item_code, $desc, $qty, $sale_rate, $purchase_rate, $amount, $profit)
    `);

      for (const it of items) {
        const purchaseRate = Math.round(parseFloat(it.purchase_rate || it.product_purchase_rate || 0));
        const qty = parseInt(it.quantity) || 0;
        const rate = Math.round(parseFloat(it.sale_rate) || 0);
        const amount = qty * rate;
        const profit = qty * (rate - purchaseRate);
        insertItem.run({
          $sale_id: id,
          $product_id: it.product_id || null,
          $item_code: it.item_code,
          $desc: it.item_description || it.variant_name || '',
          $qty: qty,
          $sale_rate: rate,
          $purchase_rate: purchaseRate,
          $amount: amount,
          $profit: profit
        });
      }
      insertItem.free();

      saveDatabase();

      // Send updated invoice email if enabled
      // Enrich items with images for PDF
      const enrichedItems = items.map(it => {
        const item = { ...it };
        if (it.product_id) {
          try {
            const productStmt = db.prepare('SELECT photo_path FROM products WHERE id = ?');
            productStmt.bind([it.product_id]);
            if (productStmt.step()) {
              const product = productStmt.getAsObject();
              if (product.photo_path && fs.existsSync(product.photo_path)) {
                const buffer = fs.readFileSync(product.photo_path);
                item.image = `data: image / png; base64, ${buffer.toString('base64')} `;
              }
            }
            productStmt.free();
          } catch (e) {
            console.error('Error loading product image for email:', e);
          }
        }
        return item;
      });

      // Send email asynchronously (don't wait for it)
      sendInvoiceEmail(id, {
        invoiceNo,
        saleDate,
        customerName,
        customerPhone,
        paymentMethod,
        discount: discountAmount
      }, enrichedItems).catch(err => {
        console.error('Failed to send updated invoice email:', err);
      });

      // Send updated invoice whatsapp
      sendInvoiceWhatsapp(id, {
        invoiceNo,
        saleDate,
        customerName,
        customerPhone,
        paymentMethod,
        discount: discountAmount
      }, enrichedItems).catch(err => {
        console.error('Failed to send updated invoice whatsapp:', err);
      });

      return { success: true };
    } catch (error) {
      console.error('Error updating sale:', error);
      return { success: false, error: error.message };
    }
  });

  // ==================== PAYMENT ACCOUNTS HANDLERS ====================
  // Stored in the server's electron-store so all PCs share the same saved
  // JazzCash/EasyPaisa account numbers and per-method defaults.

  ipcMain.handle('get-payment-accounts', async () => {
    return store.get('paymentAccounts', { savedAccounts: [], defaultAccounts: {} });
  });

  ipcMain.handle('save-payment-accounts', async (event, { savedAccounts, defaultAccounts }) => {
    store.set('paymentAccounts', { savedAccounts, defaultAccounts });
    return { success: true };
  });

  // ==================== RECEIPT SETTINGS HANDLERS ====================
  // Stored in the server's electron-store so both PCs print receipts with
  // the same business name / address / phone / footer and QR code.

  ipcMain.handle('get-receipt-settings', async () => {
    try {
      const settings = store.get('receiptSettings') || {};
      const cloud = getCloudConfig();
      const websiteUrl = settings.websiteUrl || cloud.websiteUrl || 'https://atg-brown.vercel.app/';
      const showWebsiteQr = settings.showWebsiteQr !== undefined ? settings.showWebsiteQr : true;
      let websiteQrCode = '';
      try {
        websiteQrCode = await QRCode.toDataURL(websiteUrl, { margin: 1, width: 140 });
      } catch (_) {}

      return {
        businessName: settings.businessName || 'AL-TOUHEED GARMENTS',
        address: settings.address || 'Your Address Here',
        phone: settings.phone || 'Contact: 03XX-XXXXXXX',
        footerText: settings.footerText || 'Visit Again!',
        printer: settings.printer || '',
        websiteUrl,
        showWebsiteQr,
        websiteQrCode
      };
    } catch (error) {
      console.error('Error getting receipt settings:', error);
      return null;
    }
  });

  ipcMain.handle('save-receipt-settings', async (event, settings) => {
    try {
      store.set('receiptSettings', settings);
      let websiteQrCode = '';
      if (settings.websiteUrl) {
        try {
          websiteQrCode = await QRCode.toDataURL(settings.websiteUrl, { margin: 1, width: 140 });
        } catch (_) {}
      }
      return { success: true, websiteQrCode };
    } catch (error) {
      console.error('Error saving receipt settings:', error);
      return { success: false, error: error.message };
    }
  });

  // ==================== CLOUD / SUPABASE SETTINGS HANDLERS ====================

  ipcMain.handle('get-cloud-settings', async () => {
    try {
      const config = getCloudConfig();
      let websiteQrCode = '';
      try {
        websiteQrCode = await QRCode.toDataURL(config.websiteUrl || 'https://atg-brown.vercel.app/', { margin: 1, width: 160 });
      } catch (_) {}
      return { ...config, websiteQrCode };
    } catch (error) {
      console.error('Error getting cloud settings:', error);
      return DEFAULT_CLOUD_SETTINGS;
    }
  });

  ipcMain.handle('save-cloud-settings', async (event, settings) => {
    try {
      store.set('cloudSettings', {
        supabaseUrl: (settings.supabaseUrl || '').trim(),
        supabaseAnonKey: (settings.supabaseAnonKey || '').trim(),
        supabaseServiceKey: (settings.supabaseServiceKey || '').trim(),
        websiteUrl: (settings.websiteUrl || '').trim() || 'https://atg-brown.vercel.app/'
      });

      // Also sync websiteUrl to receiptSettings so thermal invoices get the updated URL
      const rSettings = store.get('receiptSettings') || {};
      rSettings.websiteUrl = (settings.websiteUrl || '').trim() || 'https://atg-brown.vercel.app/';
      store.set('receiptSettings', rSettings);

      // Re-initialize cloud sync with new credentials & restart order listener
      if (typeof handleIncomingWebOrder === 'function') {
        reloadCloudSettings(db, handleIncomingWebOrder);
      } else {
        reloadCloudSettings(db);
      }

      let websiteQrCode = '';
      try {
        websiteQrCode = await QRCode.toDataURL(rSettings.websiteUrl, { margin: 1, width: 160 });
      } catch (_) {}

      return { success: true, websiteQrCode };
    } catch (error) {
      console.error('Error saving cloud settings:', error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('test-cloud-settings', async (event, settings) => {
    try {
      return await testCloudConnection(settings);
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('generate-qr-code', async (event, text, options = {}) => {
    try {
      const dataUrl = await QRCode.toDataURL(text || 'https://atg-brown.vercel.app/', {
        margin: options.margin !== undefined ? options.margin : 1,
        width: options.width || 160
      });
      return { success: true, dataUrl };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('get-web-order-receipt', async (event, payload = {}) => {
    try {
      const res = await fetchWebOrderReceipt(db, payload.webOrderNumber, payload.saleId);
      if (res && res.success) {
        saveDatabase();
      }
      return res;
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // ==================== EMAIL SETTINGS HANDLERS ====================

  ipcMain.handle('get-email-settings', async () => {
    try {
      const settings = store.get('emailSettings');
      return settings || {
        enabled: false,
        smtpHost: 'smtp.gmail.com',
        smtpPort: '587',
        smtpSecure: false,
        smtpUser: '',
        smtpPass: '',
        recipientEmail: '',
        senderName: 'Al-Touheed Garments'
      };
    } catch (error) {
      console.error('Error getting email settings:', error);
      return null;
    }
  });

  ipcMain.handle('save-email-settings', async (event, settings) => {
    try {
      store.set('emailSettings', settings);
      return { success: true };
    } catch (error) {
      console.error('Error saving email settings:', error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('test-email', async (event, settings) => {
    try {
      const transporter = nodemailer.createTransport({
        host: settings.smtpHost,
        port: parseInt(settings.smtpPort),
        secure: settings.smtpSecure,
        auth: {
          user: settings.smtpUser,
          pass: settings.smtpPass
        }
      });

      await transporter.sendMail({
        from: `"${settings.senderName}" < ${settings.smtpUser}> `,
        to: settings.recipientEmail || settings.smtpUser,
        subject: 'Test Email - Al-Touheed Garments',
        text: 'This is a test email from Al-Touheed Garments billing system.',
        html: '<p>This is a <b>test email</b> from Al-Touheed Garments billing system.</p><p>Your email settings are working correctly!</p>'
      });

      return { success: true };
    } catch (error) {
      console.error('Error sending test email:', error);
      return { success: false, error: error.message };
    }
  });

  // ==================== WHATSAPP SETTINGS HANDLERS ====================

  ipcMain.handle('get-whatsapp-settings', async () => {
    try {
      const settings = store.get('whatsappSettings');
      return settings || {
        enabled: false,
        phoneNumberId: '',
        accessToken: '',
        alwaysSendTo: ''
      };
    } catch (error) {
      console.error('Error getting whatsapp settings:', error);
      return null;
    }
  });

  ipcMain.handle('save-whatsapp-settings', async (event, settings) => {
    try {
      store.set('whatsappSettings', settings);
      return { success: true };
    } catch (error) {
      console.error('Error saving whatsapp settings:', error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('test-whatsapp-connection', async (event, settings) => {
    try {
      if (settings.mode === 'web') {
        return { success: true };
      }

      console.log(`[WHATSAPP] Testing connection for Phone ID: ${settings.phoneNumberId}`);
      const res = await fetch(`https://graph.facebook.com/v18.0/${settings.phoneNumberId}?fields=display_phone_number,quality_rating`, {
        headers: {
          'Authorization': `Bearer ${settings.accessToken}`
        }
      });

      if (!res.ok) {
        const errorText = await res.text();
        let parsed;
        try { parsed = JSON.parse(errorText); } catch (e) { parsed = { error: { message: errorText } }; }

        const errMsg = parsed.error?.message || errorText;
        const errCode = parsed.error?.code;

        if (errCode === 190) {
          throw new Error('Access Token is invalid or expired. Please check your Meta App System User settings.');
        } else if (errCode === 100) {
          throw new Error('Invalid Phone Number ID. Please ensure you are using the ID from the "WhatsApp Setup" page.');
        }
        throw new Error(`WhatsApp API Error (${res.status}): ${errMsg}`);
      }

      const data = await res.json();
      return { success: true, phone: data.display_phone_number };
    } catch (error) {
      console.error('[WHATSAPP] Connection test failed:', error.message);
      return { success: false, error: error.message };
    }
  });

  // ==================== PDF GENERATION & EMAIL/WHATSAPP SENDING ====================

  async function generateInvoicePDF(saleId, saleData, items) {
    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: 50 });
        const chunks = [];

        doc.on('data', chunk => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        // Header
        doc.fontSize(24).font('Helvetica-Bold').text('AL-TOUHEED GARMENTS', { align: 'center' });
        doc.fontSize(12).font('Helvetica-Bold').text('Invoice', { align: 'center' });
        doc.moveDown();

        // Invoice Details
        doc.fontSize(12);
        doc.font('Helvetica-Bold').text('Invoice #:', 50, 120);
        doc.font('Helvetica').text(`${saleData.invoiceNo} `, 120, 120);

        // Fetch the actual save time from database to avoid timezone issues
        let displayDate = saleData.saleDate;
        if (saleId) {
          try {
            const timeStmt = db.prepare('SELECT created_at FROM sales WHERE id = ?');
            timeStmt.bind([saleId]);
            if (timeStmt.step()) {
              displayDate = timeStmt.getAsObject().created_at;
            }
            timeStmt.free();
          } catch (e) {
            console.error('Failed to fetch sale time:', e);
          }
        }

        // Format date/time
        const formattedDate = new Date(displayDate.replace(' ', 'T')).toLocaleString('en-GB', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true
        }).toUpperCase();

        doc.font('Helvetica-Bold').text('Date:', 50, 140);
        doc.font('Helvetica').text(formattedDate, 120, 140);

        if (saleData.customerName) {
          doc.font('Helvetica-Bold').text('Customer:', 50, 160);
          doc.font('Helvetica').text(saleData.customerName, 120, 160);
          if (saleData.customerPhone) {
            doc.font('Helvetica-Bold').text('Phone:', 50, 180);
            doc.font('Helvetica').text(saleData.customerPhone, 120, 180);
          }
        }

        // Items Table Header
        const tableTop = saleData.customerName ? 220 : 180;
        doc.moveDown();
        doc.fontSize(12).font('Helvetica-Bold');

        const colX = { no: 50, code: 80, desc: 150, qty: 350, rate: 410, total: 480 };
        const lineY = tableTop - 5;

        doc.text('#', colX.no, tableTop);
        doc.text('Code', colX.code, tableTop);
        doc.text('Description', colX.desc, tableTop);
        doc.text('Qty', colX.qty, tableTop);
        doc.text('Rate', colX.rate, tableTop);
        doc.text('Total', colX.total, tableTop);

        doc.moveTo(50, lineY + 20).lineTo(550, lineY + 20).stroke();

        // Items
        doc.font('Helvetica').fontSize(11);
        let yPos = tableTop + 25;
        const lineHeight = 20;

        items.forEach((item, index) => {
          // Check if we need a new page
          if (yPos > 700) {
            doc.addPage();
            yPos = 50;
            doc.fontSize(11).font('Helvetica');
          }

          const total = (item.quantity || 0) * (item.sale_rate || 0);

          doc.text(`${index + 1} `, colX.no, yPos, { width: 25 });
          doc.text(item.item_code || '', colX.code, yPos, { width: 65 });
          doc.text(item.item_description || '', colX.desc, yPos, { width: 195 });
          doc.text(`${item.quantity} `, colX.qty, yPos, { width: 55 });
          doc.text(`${item.sale_rate} `, colX.rate, yPos, { width: 65 });
          doc.text(`${total.toFixed(0)} `, colX.total, yPos, { width: 65 });

          yPos += lineHeight;

          // Add image if available
          if (item.image && item.image.startsWith('data:image')) {
            try {
              // Extract base64 data
              const base64Data = item.image.split(',')[1];
              const imgBuffer = Buffer.from(base64Data, 'base64');

              // Check if we need a new page for image
              if (yPos > 650) {
                doc.addPage();
                yPos = 50;
                doc.fontSize(11).font('Helvetica');
              }

              doc.image(imgBuffer, colX.desc, yPos, { width: 80, height: 80 });
              yPos += 90;
            } catch (imgError) {
              console.error('Error adding image to PDF:', imgError);
            }
          }
        });

        // Totals Section
        yPos += 20;
        if (yPos > 680) {
          doc.addPage();
          yPos = 50;
        }

        doc.moveTo(350, yPos).lineTo(550, yPos).stroke();
        yPos += 10;

        const subtotal = items.reduce((sum, item) => sum + (item.quantity * item.sale_rate), 0);
        const discount = parseFloat(saleData.discount) || 0;
        const grandTotal = subtotal - discount;

        doc.fontSize(12).font('Helvetica-Bold');
        doc.text('Subtotal:', 350, yPos);
        doc.font('Helvetica').text(`PKR ${subtotal.toFixed(0)} `, 480, yPos, { align: 'right' });

        if (discount > 0) {
          yPos += 20;
          doc.font('Helvetica-Bold').text('Discount:', 350, yPos);
          doc.font('Helvetica').text(`PKR ${discount.toFixed(0)} `, 480, yPos, { align: 'right' });
        }

        yPos += 20;
        doc.fontSize(14).font('Helvetica-Bold');
        doc.text('Grand Total:', 350, yPos);
        doc.text(`PKR ${grandTotal.toFixed(0)} `, 480, yPos, { align: 'right' });

        if (saleData.paymentMethod) {
          yPos += 25;
          doc.fontSize(11).font('Helvetica-Bold');
          doc.text('Payment:', 350, yPos);
          doc.font('Helvetica').text(saleData.paymentMethod, 450, yPos);
        }

        // Footer
        doc.fontSize(10).font('Helvetica-Oblique');
        doc.text('Thank you for your business!', 50, 750, { align: 'center', width: 500 });

        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }

  async function sendInvoiceEmail(saleId, saleData, items) {
    try {
      const settings = store.get('emailSettings');

      if (!settings || !settings.enabled) {
        console.log('Email sending is disabled');
        return { success: false, reason: 'disabled' };
      }

      if (!settings.recipientEmail) {
        console.log('No recipient email configured');
        return { success: false, reason: 'no-recipient' };
      }

      // Generate PDF
      const pdfBuffer = await generateInvoicePDF(saleId, saleData, items);

      // Create transporter
      const transporter = nodemailer.createTransport({
        host: settings.smtpHost,
        port: parseInt(settings.smtpPort),
        secure: settings.smtpSecure,
        auth: {
          user: settings.smtpUser,
          pass: settings.smtpPass
        }
      });

      // Send email with PDF attachment
      await transporter.sendMail({
        from: `"${settings.senderName}" < ${settings.smtpUser}> `,
        to: settings.recipientEmail,
        subject: `Invoice #${saleData.invoiceNo} - Al - Touheed Garments`,
        text: `Please find attached invoice #${saleData.invoiceNo} from Al - Touheed Garments.`,
        html: `
      < div style = "font-family: Arial, sans-serif; padding: 20px;" >
          <h2>Invoice #${saleData.invoiceNo}</h2>
          <p>Date: ${new Date(saleData.saleDate).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>
          ${saleData.customerName ? `<p>Customer: ${saleData.customerName}</p>` : ''}
          <p>Total Amount: <strong>PKR ${items.reduce((sum, item) => sum + (item.quantity * item.sale_rate), 0) - (parseFloat(saleData.discount) || 0)}</strong></p>
          <p>Please find the detailed invoice attached as PDF.</p>
          <p style="color: #666; font-size: 12px; margin-top: 30px;">Thank you for your business!</p>
          <p style="color: #666; font-size: 12px;">Al-Touheed Garments</p>
        </div >
      `,
        attachments: [
          {
            filename: `Invoice - ${saleData.invoiceNo}.pdf`,
            content: pdfBuffer,
            contentType: 'application/pdf'
          }
        ]
      });

      console.log(`Invoice email sent successfully for sale #${saleId}`);
      return { success: true };
    } catch (error) {
      console.error('Error sending invoice email:', error);
      return { success: false, error: error.message };
    }
  }

  async function sendInvoiceWhatsapp(saleId, saleData, items) {
    try {
      const settings = store.get('whatsappSettings');

      if (!settings || !settings.enabled) {
        console.log('WhatsApp sending is disabled');
        return { success: false, reason: 'disabled' };
      }

      const recipient = settings.alwaysSendTo || saleData.customerPhone;
      if (!recipient) {
        console.log('No recipient phone number provided');
        return { success: false, reason: 'no-phone' };
      }

      // --- MODE 1: WhatsApp Web (Direct Internal Engine) ---
      if (settings.mode === 'web') {
        console.log('[WHATSAPP-WEB] Sending via internal engine...');

        // Generate PDF
        const pdfBuffer = await generateInvoicePDF(saleId, saleData, items);

        // Call bridge directly
        const result = await sendPDFDirect(
          recipient,
          pdfBuffer,
          `Invoice-${saleData.invoiceNo}.pdf`,
          `Here is your invoice #${saleData.invoiceNo} from Al-Touheed Garments.`
        );

        if (result) {
          console.log(`Invoice sent via WhatsApp Web for sale #${saleId}`);
          return { success: true };
        } else {
          throw new Error('Failed to send via internal WhatsApp engine');
        }
      }

      // --- MODE 2: WhatsApp Cloud API (Existing Meta implementation) ---
      if (!settings.phoneNumberId || !settings.accessToken) {
        console.log('WhatsApp API details missing');
        return { success: false, reason: 'no-credentials' };
      }

      // Generate PDF
      const pdfBuffer = await generateInvoicePDF(saleId, saleData, items);

      // Format phone for Meta API (No plus, no leading zero for Pak)
      let phoneStr = recipient.replace(/[^0-9]/g, '');
      if (phoneStr.startsWith('0')) {
        phoneStr = '92' + phoneStr.substring(1);
      }

      // 1. Upload Media Document
      const formData = new FormData();
      formData.append('messaging_product', 'whatsapp');
      formData.append('file', pdfBuffer, {
        filename: `Invoice-${saleData.invoiceNo}.pdf`,
        contentType: 'application/pdf'
      });

      const uploadRes = await fetch(`https://graph.facebook.com/v18.0/${settings.phoneNumberId}/media`, {
        method: 'POST',
        body: formData,
        headers: {
          'Authorization': `Bearer ${settings.accessToken}`
        }
      });

      if (!uploadRes.ok) {
        const respText = await uploadRes.text();
        throw new Error(`Media upload error ${uploadRes.status}: ${respText}`);
      }

      const uploadData = await uploadRes.json();
      const mediaId = uploadData.id;

      // 2. Send Message Payload
      const payload = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: phoneStr,
        type: "document",
        document: {
          id: mediaId,
          caption: `Here is your invoice #${saleData.invoiceNo} from Al-Touheed Garments.`,
          filename: `Invoice-${saleData.invoiceNo}.pdf`
        }
      };

      const sendRes = await fetch(`https://graph.facebook.com/v18.0/${settings.phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${settings.accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!sendRes.ok) {
        const respText = await sendRes.text();
        throw new Error(`Message send error ${sendRes.status}: ${respText}`);
      }

      return { success: true };
    } catch (error) {
      console.error('Error sending invoice whatsapp:', error);
      return { success: false, error: error.message };
    }
  }

  // Note: Local WhatsApp Service Handlers moved to electron/whatsapp-bridge.js

  // Helper to determine if a payment method is digital (non-cash)
  const isDigitalPaymentMethod = (method) => {
    if (!method) return false;
    const m = String(method).toLowerCase();
    return (
      m.includes('jazzcash') ||
      m.includes('easypais') ||
      m.includes('raast') ||
      m.includes('transfer') ||
      m.includes('bank') ||
      m.includes('online') ||
      m.includes('card') ||
      m.includes('stripe')
    );
  };

  // --- Reports Handlers ---

  ipcMain.handle('get-daily-report', async (event, { startDate, endDate, startTime, endTime }) => {
    try {
      const start = startDate;
      const end = endDate;

      // Optional time-of-day filter. created_at is stored in LOCAL time
      // (datetime('now','localtime')), so time(created_at) lines up with the
      // times shown in the report. <input type="time"> gives "HH:MM"; pad to a
      // full "HH:MM:SS" so the start/end minutes are fully inclusive.
      const hasTimeFilter = !!(startTime || endTime);
      const timeStart = startTime ? `${startTime}:00` : '00:00:00';
      const timeEnd = endTime ? `${endTime}:59` : '23:59:59';
      const timeClause = hasTimeFilter ? ' AND time(created_at) BETWEEN ? AND ?' : '';

      // Fetch all sales in range
      const salesStmt = db.prepare(`
      SELECT id, invoice_no, sale_date, created_at, customer_name, total_amount, total_quantity, payment_method, discount, misc_charges
      FROM sales
      WHERE date(sale_date) BETWEEN ? AND ?${timeClause}
      ORDER BY sale_date ASC, created_at ASC
    `);
      salesStmt.bind(hasTimeFilter ? [start, end, timeStart, timeEnd] : [start, end]);
      const sales = [];
      while (salesStmt.step()) sales.push(salesStmt.getAsObject());
      salesStmt.free();

      // For each sale, fetch its items
      const enrichedSales = sales.map(sale => {
        const itemsStmt = db.prepare(`
        SELECT item_code, item_description, quantity, sale_rate, purchase_rate, amount, profit
        FROM sale_items
        WHERE sale_id = ?
        ORDER BY id
      `);
        itemsStmt.bind([sale.id]);
        const items = [];
        while (itemsStmt.step()) items.push(itemsStmt.getAsObject());
        itemsStmt.free();

        // Parse payment_method string to extract DIGITAL amounts and collect breakdown.
        let digital = 0;
        const breakdown = {};
        if (sale.payment_method) {
          const parts = sale.payment_method.split(',');
          for (const part of parts) {
            const colonIdx = part.lastIndexOf(':');
            if (colonIdx === -1) continue;
            const fullMethod = part.slice(0, colonIdx).trim(); // e.g. "JazzCash (1234)"
            const methodName = fullMethod.toLowerCase();
            const amt = parseFloat(part.slice(colonIdx + 1).trim()) || 0;

            if (isDigitalPaymentMethod(methodName)) {
              digital += amt;
              breakdown[fullMethod] = (breakdown[fullMethod] || 0) + amt;
            }
          }
        }
        // Fallback: old plain-text format with no amounts
        if (digital === 0 && sale.payment_method) {
          const pm = sale.payment_method.toLowerCase();
          const netAmt = (sale.total_amount || 0) + (sale.misc_charges || 0) - (sale.discount || 0);
          if (isDigitalPaymentMethod(pm)) {
            digital = netAmt;
            breakdown[sale.payment_method] = netAmt;
          }
        }

        // Cash retained = what the customer owed minus what was paid digitally
        const billAmt = (sale.total_amount || 0) + (sale.misc_charges || 0) - (sale.discount || 0);
        const cash = billAmt - digital;

        const totalProfit = items.reduce((s, i) => s + (i.profit || 0), 0) + (sale.misc_charges || 0) - (sale.discount || 0);
        return { ...sale, items, cash, digital, profit: totalProfit, breakdown };
      });

      // Fetch all sales returns in range
      const returnsStmt = db.prepare(`
      SELECT id, return_no, invoice_no, return_date, created_at, customer_name, total_amount
      FROM sales_returns
      WHERE date(return_date) BETWEEN ? AND ?${timeClause}
      ORDER BY return_date ASC, created_at ASC
    `);
      returnsStmt.bind(hasTimeFilter ? [start, end, timeStart, timeEnd] : [start, end]);
      const returns = [];
      while (returnsStmt.step()) returns.push(returnsStmt.getAsObject());
      returnsStmt.free();

      // For each return, fetch its items WITH original purchase_rate for profit calc
      const enrichedReturns = returns.map(ret => {
        const itemsStmt = db.prepare(`
        SELECT 
          sri.item_code, sri.item_description, sri.quantity, sri.price as sale_rate, sri.amount,
          COALESCE(
            (SELECT purchase_rate FROM sale_items WHERE item_code = sri.item_code LIMIT 1),
            0
          ) as purchase_rate
        FROM sales_return_items sri
        WHERE sri.return_id = ?
        ORDER BY sri.id
      `);
        itemsStmt.bind([ret.id]);
        const items = [];
        while (itemsStmt.step()) items.push(itemsStmt.getAsObject());
        itemsStmt.free();

        // Profit that was LOST because items came back (margin per item × qty)
        const profitLost = items.reduce((s, i) => s + Math.max(0, (i.sale_rate - i.purchase_rate) * i.quantity), 0);
        return { ...ret, items, profitLost };
      });

      // Summary totals
      const totalSales = enrichedSales.reduce((s, i) => s + ((i.total_amount || 0) + (i.misc_charges || 0) - (i.discount || 0)), 0);
      const totalSoldItems = enrichedSales.reduce((s, i) => s + (i.total_quantity || 0), 0);
      const totalReturns = enrichedReturns.reduce((s, i) => s + (i.total_amount || 0), 0);
      const totalReturnedItems = enrichedReturns.reduce((s, i) => s + (i.items.reduce((sum, item) => sum + (item.quantity || 0), 0)), 0);
      const totalCash = enrichedSales.reduce((s, i) => s + (i.cash || 0), 0);
      const totalDigital = enrichedSales.reduce((s, i) => s + (i.digital || 0), 0);
      const grossProfit = enrichedSales.reduce((s, i) => s + (i.profit || 0), 0);
      const profitLostOnReturns = enrichedReturns.reduce((s, i) => s + (i.profitLost || 0), 0);
      const netProfit = grossProfit - profitLostOnReturns;

      // Aggregate digital breakdown across all sales
      const digitalBreakdown = {};
      enrichedSales.forEach(sale => {
        if (sale.breakdown) {
          Object.entries(sale.breakdown).forEach(([method, amt]) => {
            if (!digitalBreakdown[method]) {
              digitalBreakdown[method] = { amount: 0, count: 0 };
            }
            digitalBreakdown[method].amount += amt;
            digitalBreakdown[method].count += 1;
          });
        }
      });

      // Net cash = cash collected from sales minus cash refunded for returns
      const netCash = totalCash - totalReturns;

      return {
        sales: enrichedSales,
        returns: enrichedReturns,
        summary: {
          totalSales, totalSoldItems, totalReturns, totalReturnedItems,
          netSales: totalSales - totalReturns,
          totalCash,
          netCash,
          totalDigital,
          digitalBreakdown,
          grossProfit,
          profitLostOnReturns,
          netProfit
        }
      };
    } catch (err) {
      console.error('Error getting daily report:', err);
      return { error: err.message };
    }
  });

  ipcMain.handle('get-sales-report', async (event, { startDate, endDate }) => {
    try {
      const start = startDate; // plain date e.g. '2026-02-22'
      const end = endDate;

      // Aggregated Totals
      const tStmt = db.prepare(`
        SELECT 
            COUNT(id) as total_invoices,
            SUM(total_amount) as total_sales,
            SUM(total_quantity) as total_items,
            SUM(discount) as total_discount,
            SUM(misc_charges) as total_misc_charges
        FROM sales 
        WHERE date(sale_date) BETWEEN ? AND ?
    `);
      tStmt.bind([start, end]);
      let totals = {};
      if (tStmt.step()) totals = tStmt.getAsObject();
      tStmt.free();

      // Calculate Profit
      const pStmt = db.prepare(`
        SELECT SUM(profit) as total_profit
        FROM sale_items si
        JOIN sales s ON si.sale_id = s.id
        WHERE date(s.sale_date) BETWEEN ? AND ?
    `);
      pStmt.bind([start, end]);
      let profitRes = {};
      if (pStmt.step()) profitRes = pStmt.getAsObject();
      pStmt.free();

      // Daily Breakdown
      const dStmt = db.prepare(`
        SELECT 
            sale_date,
            COUNT(id) as invoices,
            SUM(total_amount) as sales,
            SUM(discount) as discount,
            SUM(misc_charges) as misc_charges
        FROM sales
        WHERE date(sale_date) BETWEEN ? AND ?
        GROUP BY sale_date
        ORDER BY sale_date DESC
    `);
      dStmt.bind([start, end]);
      const daily = [];
      while (dStmt.step()) {
        daily.push(dStmt.getAsObject());
      }
      dStmt.free();

      return {
        ...totals,
        total_profit: (profitRes?.total_profit || 0) + (totals.total_misc_charges || 0) - (totals.total_discount || 0),
        daily: daily.map(d => ({
          ...d,
          net_profit: (d.profit || 0) + (d.misc_charges || 0) - (d.discount || 0) // Optional: if we want to add net_profit to daily breakdown
        }))
      };
    } catch (err) {
      console.error('Error getting sales report:', err);
      return { error: err.message };
    }
  });

  ipcMain.handle('get-stock-report', async () => {
    try {
      const pvQuery = `
      SELECT 
        p.id as product_id, p.purchase_rate as p_purchase_rate, p.sale_rate as p_sale_rate,
        pv.sale_rate, pv.item_code
      FROM (SELECT * FROM product_variants GROUP BY item_code COLLATE NOCASE) pv
      JOIN products p ON pv.product_id = p.id
    `;
      const pvResult = db.exec(pvQuery);
      if (!pvResult.length) return {};

      const columns = pvResult[0].columns;
      let stockList = pvResult[0].values.map(row => {
        const item = {};
        columns.forEach((col, idx) => item[col] = row[idx]);
        item.total_purchased = 0;
        item.total_returned = 0;
        item.total_sold = 0;
        item.s_returned = 0;
        item.total_adjustment = 0;
        return item;
      });

      const stockMap = {};
      stockList.forEach(item => {
        if (item.item_code) {
          stockMap[String(item.item_code).toUpperCase()] = item;
        }
      });

      const fetchAggregate = (query) => {
        const res = db.exec(query);
        if (!res.length) return [];
        return res[0].values.map(row => ({ itemCode: String(row[0] || '').toUpperCase(), qty: parseInt(row[1]) || 0 }));
      };

      const purchases = fetchAggregate(`SELECT item_code, SUM(quantity) FROM purchase_items pi INNER JOIN purchases pu ON pi.purchase_id = pu.id WHERE pu.is_posted = 1 GROUP BY item_code COLLATE NOCASE`);
      const returns = fetchAggregate(`SELECT item_code, SUM(quantity) FROM purchase_return_items GROUP BY item_code COLLATE NOCASE`);
      const sReturns = fetchAggregate(`SELECT item_code, SUM(quantity) FROM sales_return_items GROUP BY item_code COLLATE NOCASE`);
      const sales = fetchAggregate(`SELECT item_code, SUM(quantity) FROM sale_items GROUP BY item_code COLLATE NOCASE`);
      const adjustments = fetchAggregate(`SELECT item_code, SUM(adjustment_qty) FROM stock_adjustments GROUP BY item_code COLLATE NOCASE`);

      let missingCodes = new Set();
      purchases.forEach(p => {
        if (stockMap[p.itemCode]) stockMap[p.itemCode].total_purchased += p.qty;
        else if (p.itemCode && p.itemCode !== 'N') missingCodes.add(p.itemCode);
      });
      if (missingCodes.size > 0) console.log('[DEBUG] Orphaned purchase item_codes (deleted products):', Array.from(missingCodes));

      returns.forEach(r => { if (stockMap[r.itemCode]) stockMap[r.itemCode].total_returned += r.qty; });
      sReturns.forEach(sr => { if (stockMap[sr.itemCode]) stockMap[sr.itemCode].s_returned += sr.qty; });
      sales.forEach(s => { if (stockMap[s.itemCode]) stockMap[s.itemCode].total_sold += s.qty; });
      adjustments.forEach(a => { if (stockMap[a.itemCode]) stockMap[a.itemCode].total_adjustment += a.qty; });

      let total_items_in_stock = 0;
      let total_purchase_value = 0;
      let total_sale_value = 0;

      stockList.forEach(item => {
        const available_stock = item.total_purchased - item.total_returned - item.total_sold + item.s_returned + item.total_adjustment;
        total_items_in_stock += available_stock;
        total_purchase_value += available_stock * (item.p_purchase_rate || 0);
        total_sale_value += available_stock * (item.sale_rate || item.p_sale_rate || 0);
      });

      try {
        const mismatchRes = db.exec(`
        SELECT p.item_no, p.description, pi.rate as bought_rate, p.purchase_rate as current_rate, SUM(pi.quantity) as qty
        FROM purchase_items pi
        JOIN products p ON pi.product_id = p.id
        JOIN purchases pu ON pu.id = pi.purchase_id
        WHERE pu.is_posted = 1 AND p.purchase_rate != pi.rate
        GROUP BY p.id, pi.rate
      `);
        if (mismatchRes.length) {
          console.log('[DEBUG] Items with mismatched purchase rates (Old Invoice Rate vs Current Catalog Rate):');
          let totalDiff = 0;
          mismatchRes[0].values.forEach(row => {
            const diff = row[4] * (row[3] - row[2]);
            totalDiff += diff;
            console.log(`- Item No: ${row[0]} | Desc: ${row[1]} | Bought @ ${row[2]} PKR | Current Rate: ${row[3]} PKR | Qty: ${row[4]} | Impact on Stock Value: ${diff > 0 ? '+' : ''}${diff} PKR`);
          });
          console.log(`[DEBUG] Total Absolute Difference Caused: ${totalDiff > 0 ? '+' : ''}${totalDiff} PKR`);
        }
      } catch (e) { console.error('Mismatch debug failed', e); }

      return {
        total_variants: stockList.length,
        total_items_in_stock,
        total_purchase_value,
        total_sale_value
      };
    } catch (err) {
      console.error('Error getting stock report:', err);
      return { error: err.message };
    }
  });

  ipcMain.handle('get-user-report', async (event, { startDate, endDate }) => {
    try {
      const start = startDate; // plain date e.g. '2026-02-22'
      const end = endDate;

      // Get Users
      const uStmt = db.prepare('SELECT id, username FROM users');
      const users = [];
      while (uStmt.step()) {
        users.push(uStmt.getAsObject());
      }
      uStmt.free();

      const report = users.map(user => {
        // Sales Stats (basic counts and total - no payment method parsing in SQL)
        const sStmt = db.prepare(`
            SELECT 
                COUNT(id) as invoice_count,
                SUM(total_quantity) as item_count,
                SUM(total_amount + COALESCE(misc_charges,0) - COALESCE(discount,0)) as total_sales
            FROM sales
            WHERE user_id = ? AND date(sale_date) BETWEEN ? AND ?
        `);
        sStmt.bind([user.id, start, end]);
        let salesStats = {};
        if (sStmt.step()) salesStats = sStmt.getAsObject();
        sStmt.free();

        // Sales Returns
        const rStmt = db.prepare(`
            SELECT 
                COUNT(id) as return_count,
                SUM(total_amount) as total_returned
            FROM sales_returns
            WHERE user_id = ? AND date(return_date) BETWEEN ? AND ?
        `);
        rStmt.bind([user.id, start, end]);
        let returnStats = {};
        if (rStmt.step()) returnStats = rStmt.getAsObject();
        rStmt.free();

        // Detailed Invoices — fetch payment_method to parse split amounts in JS
        const iStmt = db.prepare(`
            SELECT 
                sale_date, 
                created_at, 
                invoice_no, 
                total_quantity, 
                total_amount,
                discount,
                misc_charges,
                payment_method
            FROM sales 
            WHERE user_id = ? AND date(sale_date) BETWEEN ? AND ?
            ORDER BY created_at DESC
        `);
        iStmt.bind([user.id, start, end]);
        const invoices = [];
        while (iStmt.step()) {
          invoices.push(iStmt.getAsObject());
        }
        iStmt.free();

        // Helper: parse "Cash Received: 90, JazzCash: 500" → {cash, digital, breakdown}
        const parsePayment = (pm) => {
          let c = 0, d = 0;
          const b = {};
          if (!pm) return { c, d, b };
          const parts = pm.split(',');
          for (const part of parts) {
            const colonIdx = part.lastIndexOf(':');
            if (colonIdx === -1) continue;
            const fullMethod = part.slice(0, colonIdx).trim();
            const mName = fullMethod.toLowerCase();
            const amt = parseFloat(part.slice(colonIdx + 1).trim()) || 0;
            if (isDigitalPaymentMethod(mName)) {
              d += amt;
              b[fullMethod] = (b[fullMethod] || 0) + amt;
            }
            else if (mName.includes('cash')) c += amt;
          }
          // Fallback for old plain-text format
          if (c === 0 && d === 0 && pm) {
            const p = pm.toLowerCase();
            if (isDigitalPaymentMethod(p)) {
              d = 1;
              b[pm] = 1;
            }
            else if (p.includes('cash')) c = 1;
          }
          return { c, d, b };
        };

        let cash_sales = 0, digital_sales = 0;
        const combinedBreakdown = {};
        for (const inv of invoices) {
          const { c, d, b } = parsePayment(inv.payment_method);
          cash_sales += c;
          digital_sales += d;
          Object.entries(b).forEach(([meth, amt]) => {
            if (!combinedBreakdown[meth]) {
              combinedBreakdown[meth] = { amount: 0, count: 0 };
            }
            const numericAmt = typeof amt === 'number' ? amt : 1;
            combinedBreakdown[meth].amount += numericAmt;
            combinedBreakdown[meth].count += 1;
          });
        }

        return {
          user: user.username,
          invoices_count: salesStats.invoice_count || 0,
          items_sold: salesStats.item_count || 0,
          total_sales: salesStats.total_sales || 0,
          total_returns: returnStats.total_returned || 0,
          net_sales: (salesStats.total_sales || 0) - (returnStats.total_returned || 0),
          cash_sales,
          digital_sales,
          digital_breakdown: combinedBreakdown,
          invoices_list: invoices
        };
      });

      return report;

    } catch (err) {
      console.error('Error getting user report:', err);
      return { error: err.message };
    }
  });

  // --- Date Summary Report ---
  ipcMain.handle('get-date-summary', async (event, { startDate, endDate }) => {
    try {
      // Fetch all sales in range grouped by date
      const salesStmt = db.prepare(`
      SELECT date(sale_date) as day,
             SUM(total_amount + COALESCE(misc_charges,0) - COALESCE(discount,0)) as total_sales,
             SUM(total_quantity) as total_items,
             GROUP_CONCAT(payment_method || ':' || (total_amount + COALESCE(misc_charges,0) - COALESCE(discount,0))) as payment_breakdown
      FROM sales
      WHERE date(sale_date) BETWEEN ? AND ?
      GROUP BY date(sale_date)
      ORDER BY day ASC
    `);
      salesStmt.bind([startDate, endDate]);
      const rawSales = [];
      while (salesStmt.step()) rawSales.push(salesStmt.getAsObject());
      salesStmt.free();

      // Fetch all returns in range grouped by date
      const returnsStmt = db.prepare(`
      SELECT date(return_date) as day,
             SUM(total_amount) as total_returns,
             id as return_id
      FROM sales_returns
      WHERE date(return_date) BETWEEN ? AND ?
      GROUP BY date(return_date), id
      ORDER BY day ASC
    `);
      returnsStmt.bind([startDate, endDate]);
      const rawReturns = [];
      while (returnsStmt.step()) rawReturns.push(returnsStmt.getAsObject());
      returnsStmt.free();

      // Fetch return item counts
      const returnItemsStmt = db.prepare(`
      SELECT sr.id, COUNT(sri.id) as item_count
      FROM sales_returns sr
      JOIN sales_return_items sri ON sri.return_id = sr.id
      WHERE date(sr.return_date) BETWEEN ? AND ?
      GROUP BY sr.id
    `);
      returnItemsStmt.bind([startDate, endDate]);
      const returnItemMap = {};
      while (returnItemsStmt.step()) {
        const r = returnItemsStmt.getAsObject();
        returnItemMap[r.id] = r.item_count;
      }
      returnItemsStmt.free();

      // Build per-day map
      const dayMap = {};

      rawSales.forEach(s => {
        if (!dayMap[s.day]) dayMap[s.day] = { day: s.day, totalSales: 0, totalItems: 0, returnAmount: 0, returnItems: 0, totalCash: 0, totalDigital: 0 };
        const netAmt = parseFloat(s.total_sales) || 0;
        dayMap[s.day].totalSales += netAmt;
        dayMap[s.day].totalItems += parseInt(s.total_items) || 0;

        // Parse payment breakdown from grouped string if needed, 
        // but since we grouped by day, we need to handle the concat or iterate sales differently.
        // Better: let's re-run a detailed fetch for payments or handle it in the day loop.
      });

      // Actually, it's easier to fetch all individual sales and aggregate in JS for payments 
      // to keep the complex logic for multi-method payments correct.
      const detailedSalesStmt = db.prepare(`
      SELECT date(sale_date) as day, payment_method, (total_amount + COALESCE(misc_charges,0) - COALESCE(discount,0)) as bill_amt
      FROM sales
      WHERE date(sale_date) BETWEEN ? AND ?
    `);
      detailedSalesStmt.bind([startDate, endDate]);
      while (detailedSalesStmt.step()) {
        const s = detailedSalesStmt.getAsObject();
        if (!dayMap[s.day]) dayMap[s.day] = { day: s.day, totalSales: 0, totalItems: 0, returnAmount: 0, returnItems: 0, totalCash: 0, totalDigital: 0 };

        let digital = 0;
        if (s.payment_method) {
          const parts = s.payment_method.split(',');
          for (const part of parts) {
            const colonIdx = part.lastIndexOf(':');
            if (colonIdx === -1) continue;
            const fullMethod = part.slice(0, colonIdx).trim().toLowerCase();
            const amt = parseFloat(part.slice(colonIdx + 1).trim()) || 0;
            if (isDigitalPaymentMethod(fullMethod)) {
              digital += amt;
            }
          }
          if (digital === 0) {
            const pm = s.payment_method.toLowerCase();
            if (isDigitalPaymentMethod(pm)) {
              digital = s.bill_amt;
            }
          }
        }
        dayMap[s.day].totalDigital += digital;
        dayMap[s.day].totalCash += (s.bill_amt - digital);
      }
      detailedSalesStmt.free();

      rawReturns.forEach(r => {
        if (!dayMap[r.day]) dayMap[r.day] = { day: r.day, totalSales: 0, totalItems: 0, returnAmount: 0, returnItems: 0, totalCash: 0, totalDigital: 0 };
        const retAmt = parseFloat(r.total_returns) || 0;
        dayMap[r.day].returnAmount += retAmt;
        dayMap[r.day].returnItems += returnItemMap[r.return_id] || 0;
        // Subtract returns from cash to show "Net Cash" in the cash column
        dayMap[r.day].totalCash -= retAmt;
      });

      const rows = Object.values(dayMap).sort((a, b) => a.day.localeCompare(b.day));

      // Grand totals
      const totals = rows.reduce((acc, r) => {
        acc.totalSales += r.totalSales;
        acc.totalItems += r.totalItems;
        acc.returnAmount += r.returnAmount;
        acc.returnItems += r.returnItems;
        acc.totalCash += r.totalCash;
        acc.totalDigital += r.totalDigital;
        return acc;
      }, { totalSales: 0, totalItems: 0, returnAmount: 0, returnItems: 0, totalCash: 0, totalDigital: 0 });

      return { rows, totals };
    } catch (err) {
      console.error('Error getting date summary:', err);
      return { error: err.message };
    }
  });