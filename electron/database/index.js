/**
 * Database connection, persistence, and hot-reload logic.
 *
 * Exports a singleton context object (`ctx`) that holds the live `db` and
 * `SQL` references plus shared state flags. All modules import from here
 * instead of reaching into main.js globals.
 */

const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');

// ── Shared data directory (C:\ProgramData\al-touheed-garments) ──────────────
const sharedDataDir = path.join(
  process.env.ALLUSERSPROFILE || 'C:\\ProgramData',
  'al-touheed-garments'
);
if (!fs.existsSync(sharedDataDir)) {
  try { fs.mkdirSync(sharedDataDir, { recursive: true }); } catch (err) {
    console.error('Could not create shared directory:', err);
  }
}

// ── Module-level state ──────────────────────────────────────────────────────
let SQL = null;
let db = null;
let dbWasJustCreated = false;
let isRestoring = false;
let lastDbLoadTime = 0;

/**
 * Context object shared across all handler modules.
 * Use getters/setters so every consumer always sees the latest values.
 */
const ctx = {
  get db() { return db; },
  set db(v) { db = v; },
  get SQL() { return SQL; },
  get sharedDataDir() { return sharedDataDir; },
  get dbWasJustCreated() { return dbWasJustCreated; },
  set dbWasJustCreated(v) { dbWasJustCreated = v; },
  get isRestoring() { return isRestoring; },
  set isRestoring(v) { isRestoring = v; },
  get lastDbLoadTime() { return lastDbLoadTime; },
  set lastDbLoadTime(v) { lastDbLoadTime = v; },
};

// ── Load from disk ──────────────────────────────────────────────────────────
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

// ── Hot-reload for concurrent RDP users ─────────────────────────────────────
function syncDatabaseFromDisk() {
  const dbPath = path.join(sharedDataDir, 'altouheed.db');
  if (!fs.existsSync(dbPath) || !SQL || isRestoring) return;

  try {
    const stats = fs.statSync(dbPath);
    if (stats.mtimeMs > lastDbLoadTime + 10) {
      console.log(`[SYNC] External database change detected (File: ${stats.mtimeMs}, Mem: ${lastDbLoadTime}). Reloading...`);
      const buffer = fs.readFileSync(dbPath);
      const newDb = new SQL.Database(buffer);
      if (db) db.close();
      db = newDb;
      lastDbLoadTime = stats.mtimeMs;
    }
  } catch (err) {
    console.warn('[SYNC] Failed to hot-reload database from disk:', err.message);
  }
}

// ── Persist to disk + USB auto-backup ───────────────────────────────────────
function saveDatabase(findBackupDriveFn, isDatabaseBlankFn, saveDailySnapshotFn, store) {
  const dbPath = path.join(sharedDataDir, 'altouheed.db');
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(dbPath, buffer);

  const stats = fs.statSync(dbPath);
  lastDbLoadTime = stats.mtimeMs;

  if (isRestoring || dbWasJustCreated || isDatabaseBlankFn()) {
    console.log(`Skipping USB backup: ${isRestoring ? 'Restore In Progress' : 'DB Blank/Fresh'}`);
    return;
  }

  const backupRoot = findBackupDriveFn();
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
    saveDailySnapshotFn(dbPath, atgDir);
    store.set('lastBackupTime', new Date().toISOString());
    store.set('lastBackupStatus', 'OK');
  } catch (err) {
    console.error('Auto-backup failed:', err.message);
    store.set('lastBackupStatus', 'Error: ' + err.message);
  }
}

module.exports = {
  ctx,
  loadDatabaseFromFile,
  syncDatabaseFromDisk,
  saveDatabase,
  sharedDataDir,
};
