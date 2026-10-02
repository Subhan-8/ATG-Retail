/**
 * Backup IPC Handlers
 * Handles all USB backup / restore / snapshot operations.
 * These are LOCAL_CHANNELS — they must only ever run on this machine.
 */

const path = require('path');
const fs = require('fs');
const { dialog } = require('electron');

module.exports = function registerBackupHandlers(ipcMain, store, sharedDataDir, db, isRestoring, loadDatabaseFromFile, setIsRestoring, setDb) {
  // ── helpers ─────────────────────────────────────────────────────────────────

  function getSystemId() {
    let id = store.get('system_id');
    if (!id) {
      id = `atg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      store.set('system_id', id);
    }
    return id;
  }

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
    fs.copyFileSync(dbPath, dailyFile);
    console.log(`Daily snapshot updated for ${today}`);

    const files = fs.readdirSync(dailyDir)
      .filter(f => f.startsWith('altouheed_') && f.endsWith('.db'))
      .sort();
    if (files.length > 30) {
      const toDelete = files.slice(0, files.length - 30);
      toDelete.forEach(f => {
        try { fs.unlinkSync(path.join(dailyDir, f)); } catch (e) { /* ignore */ }
      });
    }
  }

  function findBackupDrive() {
    const systemId = getSystemId();
    const currentPath = store.get('backupDrivePath');

    if (currentPath) {
      try {
        const atgDir = path.join(currentPath, 'ATG_Backup');
        const idFile = path.join(atgDir, '.atg_system_id');
        if (fs.existsSync(idFile)) {
          const usbId = fs.readFileSync(idFile, 'utf8').trim();
          if (usbId === systemId) return currentPath;
        } else if (fs.existsSync(atgDir)) {
          fs.writeFileSync(idFile, systemId);
          console.log(`[BACKUP] Auto-paired existing drive at ${currentPath}`);
          return currentPath;
        }
      } catch (e) { /* continue search */ }
    }

    return null;
  }

  // ── IPC Handlers ─────────────────────────────────────────────────────────────

  ipcMain.handle('get-backup-settings', async () => {
    const backupRoot = findBackupDrive();
    const configuredPath = store.get('backupDrivePath') || '';

    let dailySnapshots = [];
    if (backupRoot) {
      const dailyDir = path.join(backupRoot, 'ATG_Backup', 'daily');
      try {
        if (fs.existsSync(dailyDir)) {
          dailySnapshots = fs.readdirSync(dailyDir)
            .filter(f => f.startsWith('altouheed_') && f.endsWith('.db'))
            .sort().reverse()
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

    store.set('backupDrivePath', drivePath);

    const atgDir = path.join(drivePath, 'ATG_Backup');
    fs.mkdirSync(atgDir, { recursive: true });

    const idFile = path.join(atgDir, '.atg_system_id');
    if (!fs.existsSync(idFile)) {
      fs.writeFileSync(idFile, getSystemId());
      console.log(`[BACKUP] USB paired with this system: ${getSystemId()}`);
    }

    const liveBackupFile = path.join(atgDir, 'altouheed.db');
    const hasExistingBackup = fs.existsSync(liveBackupFile);

    return {
      success: true,
      hasExistingBackup,
      message: 'Backup drive connected.'
    };
  });

  ipcMain.handle('test-backup', async () => {
    const backupRoot = findBackupDrive();
    if (!backupRoot) {
      store.set('lastBackupStatus', 'Drive not found (unplugged or missing)');
      return { success: false, error: 'No backup drive found. Please ensure it is plugged in.' };
    }
    try {
      const dbPath = path.join(sharedDataDir, 'altouheed.db');
      const atgDir = path.join(backupRoot, 'ATG_Backup');
      fs.mkdirSync(atgDir, { recursive: true });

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

  ipcMain.handle('restore-from-backup', async (event, specificFile) => {
    if (isRestoring()) return { success: false, error: 'A restore operation is already in progress.' };

    const backupRoot = store.get('backupDrivePath');
    if (!backupRoot) return { success: false, error: 'No backup path configured' };

    const fileToRestore = specificFile || path.join(backupRoot, 'ATG_Backup', 'altouheed.db');
    if (!fs.existsSync(fileToRestore)) {
      return { success: false, error: 'Backup file not found: ' + fileToRestore };
    }

    try {
      setIsRestoring(true);
      console.log('--- ENTERING RESTORE MODE ---');

      const dbPath = path.join(sharedDataDir, 'altouheed.db');

      const safetyPath = dbPath + '.before-restore';
      if (fs.existsSync(dbPath)) fs.copyFileSync(dbPath, safetyPath);

      fs.copyFileSync(fileToRestore, dbPath);

      // Reload the in-memory DB immediately!
      await loadDatabaseFromFile();

      console.log('--- RESTORE MODE COMPLETED ---');
      setIsRestoring(false);

      return {
        success: true,
        message: 'Database restored successfully! The app is now fully updated.'
      };
    } catch (err) {
      setIsRestoring(false);
      console.error('RESTORE MODE FAILED:', err.message);
      return { success: false, error: 'Restore failed: ' + err.message };
    }
  });

  ipcMain.handle('select-backup-dir', async (event, mainWindow) => {
    const result = await dialog.showOpenDialog({
      title: 'Select USB / External Drive Folder for Backup',
      properties: ['openDirectory'],
      buttonLabel: 'Use this folder',
    });
    if (result.canceled || !result.filePaths.length) return { canceled: true };
    return { path: result.filePaths[0] };
  });

  // Return helpers used by main.js for saveDatabase
  return { getSystemId, findBackupDrive, saveDailySnapshot, getLocalDateStr };
};
