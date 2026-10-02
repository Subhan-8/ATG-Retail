const { exec } = require('child_process');

function startApiServer(store, ipcHandlerFunctions, LOCAL_CHANNELS, syncDatabaseFromDisk, WRITE_EVENTS, broadcastChange, sseClients) {
  const express = require('express');
  const cors = require('cors');
  const expressApp = express();
  expressApp.use(cors());
  expressApp.use(express.json({ limit: '100mb' }));

  // Auth middleware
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

  // Health check
  expressApp.get('/api/ping', (req, res) => {
    const pkg = require('../../package.json');
    res.json({ ok: true, version: pkg.version });
  });

  // SSE push channel
  expressApp.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write('data: {"type":"connected"}\\n\\n');
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
  });

  // Universal IPC bridge
  expressApp.post('/api/ipc/:channel', async (req, res) => {
    const { channel } = req.params;
    const { args } = req.body;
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

module.exports = { startApiServer };
