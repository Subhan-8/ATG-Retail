/**
 * IPC Handler Registry — Central place that intercepts ipcMain.handle
 * to support:
 *   1. Automatic DB sync-from-disk before each handler call
 *   2. Server-Sent Events (SSE) broadcast on data mutations
 *   3. Client-mode proxy forwarding to server PC
 *   4. Handler function map for the Express LAN API server
 */

const { ipcMain } = require('electron');
const { syncDatabaseFromDisk } = require('../database');
const { LOCAL_CHANNELS, WRITE_EVENTS } = require('../server/channels');

// Map of channel → handler fn; used by the Express API server
const ipcHandlerFunctions = {};

// SSE clients (populated by api-server.js)
const sseClients = new Set();

function broadcastChange(type) {
  const data = `data: ${JSON.stringify({ type })}\n\n`;
  for (const client of sseClients) {
    try { client.write(data); } catch { }
  }
}

/**
 * Patches ipcMain.handle to wrap every handler with:
 *   - DB sync from disk (server mode) OR HTTP proxy (client mode)
 *   - SSE broadcast on mutation channels
 *
 * @param {object} opts
 * @param {boolean} opts.isClientMode - true if this PC forwards to server
 * @param {Function} opts.proxyToServer - function(channel, args) → result
 */
function patchIpcMain({ isClientMode, proxyToServer }) {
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
}

module.exports = {
  ipcHandlerFunctions,
  sseClients,
  broadcastChange,
  patchIpcMain,
};
