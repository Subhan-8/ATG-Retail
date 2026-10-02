/**
 * Network Settings IPC Handlers
 * Handles all multi-PC LAN mode configuration.
 * These are LOCAL_CHANNELS — they always run locally.
 */

module.exports = function registerNetworkHandlers(ipcMain, store, networkMode, saveDatabase, app) {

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

  ipcMain.handle('relaunch-app', async () => {
    saveDatabase();
    app.releaseSingleInstanceLock();
    app.relaunch();
    app.exit(0);
  });

  ipcMain.handle('test-network-connection', async (event, { serverAddress, networkToken }) => {
    const fetch = require('node-fetch');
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
};
