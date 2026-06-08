import React, { useState, useEffect } from 'react';
import './NetworkSettings.css';

const { ipcRenderer } = window.require('electron');

export default function NetworkSettings() {
  const [settings, setSettings] = useState(null);
  const [mode, setMode] = useState('server');
  const [serverAddress, setServerAddress] = useState('');
  const [networkToken, setNetworkToken] = useState('');
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('success');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  useEffect(() => { loadSettings(); }, []);

  function showMsg(text, type = 'success') {
    setMessage(text);
    setMessageType(type);
  }

  async function loadSettings() {
    const s = await ipcRenderer.invoke('get-network-settings');
    setSettings(s);
    setMode(s.networkMode);
    setServerAddress(s.serverAddress || '');
    setNetworkToken(s.networkToken || '');
    setLoading(false);
  }

  async function handleSave() {
    const result = await ipcRenderer.invoke('save-network-settings', {
      networkMode: mode,
      serverAddress,
      networkToken,
    });
    if (result.success) {
      // Persist the new networkMode in our copy of settings, but track the mode
      // the process is actually RUNNING in separately (settings.runningMode). The
      // mode switch is not live until the app restarts, so do NOT pretend it is.
      setSettings(prev => ({ ...prev, networkMode: mode }));
      if (mode !== settings.runningMode) {
        showMsg('Settings saved. The app must restart to switch roles.');
      } else {
        showMsg('Settings saved.');
      }
    } else {
      showMsg(`Error: ${result.error}`, 'error');
    }
  }

  async function handleRestart() {
    await ipcRenderer.invoke('relaunch-app');
  }

  async function handleGenerateToken() {
    setGenerating(true);
    const result = await ipcRenderer.invoke('generate-network-token');
    setNetworkToken(result.token);
    setGenerating(false);
    showMsg('New token generated. Click Save Settings to apply.');
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    const result = await ipcRenderer.invoke('test-network-connection', {
      serverAddress,
      networkToken,
    });
    setTesting(false);
    setTestResult(result);
  }

  function handleCopy(text) {
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      showMsg('Copied to clipboard!');
      setTimeout(() => setMessage(''), 2000);
    });
  }

  if (loading) {
    return <div className="ns-container"><div className="ns-inner"><p>Loading...</p></div></div>;
  }

  // Restart is required whenever the selected role differs from the role this
  // process is actually running in. settings.runningMode reflects the live process,
  // not just what's persisted — so this stays accurate even after a save.
  const restartNeeded = settings && mode !== settings.runningMode;

  return (
    <div className="ns-container">
      <div className="ns-inner">
        <h2 className="ns-title">Network Settings</h2>

        {/* ── Mode toggle ── */}
        <div className="ns-section">
          <label className="ns-label">This PC's Role</label>
          <div className="ns-mode-row">
            <button
              className={`ns-mode-btn ${mode === 'server' ? 'active' : ''}`}
              onClick={() => setMode('server')}
            >
              Server
              <span className="ns-mode-hint">Hosts the database</span>
            </button>
            <button
              className={`ns-mode-btn ${mode === 'client' ? 'active' : ''}`}
              onClick={() => setMode('client')}
            >
              Client
              <span className="ns-mode-hint">Connects to server PC</span>
            </button>
          </div>
          {restartNeeded && (
            <div className="ns-restart-warn">
              <span>
                This PC is currently running as <strong>{settings.runningMode === 'server' ? 'Server' : 'Client'}</strong>.
                Save your settings, then restart to switch to <strong>{mode === 'server' ? 'Server' : 'Client'}</strong>.
              </span>
              <button className="ns-btn-restart" onClick={handleRestart}>
                Restart Now
              </button>
            </div>
          )}
        </div>

        <hr className="ns-divider" />

        {/* ── Server mode ── */}
        {mode === 'server' && (
          <>
            <div className="ns-section">
              <label className="ns-label">API Server Status</label>
              <div className="ns-status-box">
                <span className="ns-status-dot running" />
                Running on port <strong>&nbsp;3001</strong>&nbsp;— Windows Firewall rule is applied automatically.
              </div>
            </div>

            <div className="ns-section">
              <label className="ns-label">Connect Client PC Using This Address</label>
              {settings.localIPs.length === 0 ? (
                <p className="ns-hint">No network interfaces found. Connect to a network first.</p>
              ) : (
                <ul className="ns-ip-list">
                  {settings.localIPs.map(ip => (
                    <li key={ip} className="ns-ip-row">
                      <code className="ns-ip-code">http://{ip}:3001</code>
                      <button className="ns-btn-copy" onClick={() => handleCopy(`http://${ip}:3001`)}>
                        Copy
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="ns-hint">
                Use the IP address that matches your wired network (usually 192.168.x.x).
              </p>
            </div>

            <div className="ns-section">
              <label className="ns-label">Network Token</label>
              <div className="ns-token-row">
                <input
                  type="text"
                  className="ns-input ns-input-token"
                  value={networkToken}
                  readOnly
                  placeholder="No token — click Generate below"
                />
                <button
                  className="ns-btn-copy"
                  onClick={() => handleCopy(networkToken)}
                  disabled={!networkToken}
                >
                  Copy
                </button>
              </div>
              <button
                className="ns-btn-secondary"
                onClick={handleGenerateToken}
                disabled={generating}
              >
                {generating ? 'Generating...' : 'Generate New Token'}
              </button>
              <p className="ns-hint">
                Copy the token and paste it into the client PC's Network Settings.
                Regenerating invalidates the old token — client PC must be updated.
              </p>
            </div>
          </>
        )}

        {/* ── Client mode ── */}
        {mode === 'client' && (
          <>
            <div className="ns-info-box">
              All data operations (sales, products, stock, reports, users) will be forwarded
              to the server PC. Printing, backup, and this settings page always run locally.
            </div>

            <div className="ns-section">
              <label className="ns-label">Server Address</label>
              <input
                type="text"
                className="ns-input"
                value={serverAddress}
                onChange={e => { setServerAddress(e.target.value); setTestResult(null); }}
                placeholder="http://192.168.1.10:3001"
              />
              <p className="ns-hint">Copy this from the server PC's Network Settings page.</p>
            </div>

            <div className="ns-section">
              <label className="ns-label">Network Token</label>
              <input
                type="text"
                className="ns-input"
                value={networkToken}
                onChange={e => { setNetworkToken(e.target.value); setTestResult(null); }}
                placeholder="Paste the token from the server PC"
              />
            </div>

            <div className="ns-section">
              <label className="ns-label">Connection Test</label>
              <div className="ns-test-row">
                <button
                  className="ns-btn-test"
                  onClick={handleTest}
                  disabled={testing || !serverAddress}
                >
                  {testing ? 'Testing...' : 'Test Connection'}
                </button>
                {testResult && (
                  <span className={`ns-test-result ${testResult.success ? 'success' : 'error'}`}>
                    {testResult.success
                      ? `Connected — server v${testResult.version}`
                      : `Failed: ${testResult.error}`}
                  </span>
                )}
              </div>
              <p className="ns-hint">
                Make sure both PCs are on the same wired (or Wi-Fi) network and the token matches.
              </p>
            </div>
          </>
        )}

        {/* ── Message ── */}
        {message && (
          <p className={`ns-msg ${messageType === 'error' ? 'ns-msg-error' : 'ns-msg-success'}`}>
            {message}
          </p>
        )}

        {/* ── Save ── */}
        <div className="ns-actions">
          <button className="ns-btn-save" onClick={handleSave}>
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
}
