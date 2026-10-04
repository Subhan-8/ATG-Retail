import React, { useState, useEffect } from 'react';
import './CloudSettings.css';

const { ipcRenderer, shell } = window.require('electron');

const DEFAULT_SETTINGS = {
  supabaseUrl: 'https://fmhopmvmicietfjkxguu.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZtaG9wbXZtaWNpZXRmamt4Z3V1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODc2MzUsImV4cCI6MjEwNTY2MzYzNX0.S5JQwjMRWBzYLocTx56DHG5OsiSrwiM2MFUkvo4QFPc',
  supabaseServiceKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZtaG9wbXZtaWNpZXRmamt4Z3V1Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc5MDA4NzYzNSwiZXhwIjoyMTA1NjYzNjM1fQ.xasoxM9sDWHLxKgqq552y_Uuak_zCgLmsevQja540Ic',
  websiteUrl: 'https://atg-brown.vercel.app/'
};

export default function CloudSettings({ onBack }) {
  const [supabaseUrl, setSupabaseUrl] = useState('');
  const [supabaseAnonKey, setSupabaseAnonKey] = useState('');
  const [supabaseServiceKey, setSupabaseServiceKey] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');

  const [showAnonKey, setShowAnonKey] = useState(false);
  const [showServiceKey, setShowServiceKey] = useState(false);

  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null);

  const [alert, setAlert] = useState(null); // { type: 'success' | 'error' | 'info', text: string }

  useEffect(() => {
    loadSettings();
  }, []);

  const showAlert = (text, type = 'success') => {
    setAlert({ text, type });
    if (type === 'success') {
      setTimeout(() => setAlert(null), 4000);
    }
  };

  const loadSettings = async () => {
    setLoading(true);
    try {
      const data = await ipcRenderer.invoke('get-cloud-settings');
      if (data) {
        setSupabaseUrl(data.supabaseUrl || DEFAULT_SETTINGS.supabaseUrl);
        setSupabaseAnonKey(data.supabaseAnonKey || DEFAULT_SETTINGS.supabaseAnonKey);
        setSupabaseServiceKey(data.supabaseServiceKey || DEFAULT_SETTINGS.supabaseServiceKey);
        const webUrl = data.websiteUrl || DEFAULT_SETTINGS.websiteUrl;
        setWebsiteUrl(webUrl);

        if (data.websiteQrCode) {
          setQrCodeDataUrl(data.websiteQrCode);
        } else {
          updateQrCode(webUrl);
        }
      }
    } catch (err) {
      console.error('Failed to load cloud settings:', err);
      showAlert('Failed to load settings: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const updateQrCode = async (url) => {
    const targetUrl = url || 'https://atg-brown.vercel.app/';
    try {
      const res = await ipcRenderer.invoke('generate-qr-code', targetUrl, { width: 180, margin: 1 });
      if (res && res.dataUrl) {
        setQrCodeDataUrl(res.dataUrl);
      }
    } catch (err) {
      console.warn('QR Code generation failed:', err);
    }
  };

  const handleWebsiteUrlChange = (e) => {
    const newUrl = e.target.value;
    setWebsiteUrl(newUrl);
    updateQrCode(newUrl);
  };

  const handleTestConnection = async () => {
    if (!supabaseUrl.trim() || !supabaseServiceKey.trim()) {
      showAlert('Supabase URL and Service Role Key are required to test connection.', 'error');
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const result = await ipcRenderer.invoke('test-cloud-settings', {
        supabaseUrl: supabaseUrl.trim(),
        supabaseAnonKey: supabaseAnonKey.trim(),
        supabaseServiceKey: supabaseServiceKey.trim()
      });
      setTestResult(result);
      if (result.success) {
        showAlert(result.message || 'Connected to Supabase successfully!', 'success');
      } else {
        showAlert(result.error || 'Connection failed.', 'error');
      }
    } catch (err) {
      setTestResult({ success: false, error: err.message });
      showAlert('Connection test error: ' + err.message, 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    if (!supabaseUrl.trim() || !supabaseServiceKey.trim()) {
      showAlert('Supabase Project URL and Service Role Key cannot be empty.', 'error');
      return;
    }

    setSaving(true);
    try {
      const res = await ipcRenderer.invoke('save-cloud-settings', {
        supabaseUrl: supabaseUrl.trim(),
        supabaseAnonKey: supabaseAnonKey.trim(),
        supabaseServiceKey: supabaseServiceKey.trim(),
        websiteUrl: websiteUrl.trim() || 'https://atg-brown.vercel.app/'
      });

      if (res.success) {
        if (res.websiteQrCode) setQrCodeDataUrl(res.websiteQrCode);
        showAlert('Cloud settings saved and applied successfully!', 'success');
      } else {
        showAlert(res.error || 'Failed to save settings', 'error');
      }
    } catch (err) {
      showAlert('Error saving settings: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncAllProducts = async () => {
    const confirmed = window.confirm(
      'This will sync all active products and variants from the local database to Supabase. Continue?'
    );
    if (!confirmed) return;

    setSyncing(true);
    setSyncResult(null);
    try {
      const res = await ipcRenderer.invoke('sync-all-to-cloud');
      setSyncResult(res);
      if (res.success) {
        const hidden = res.hiddenLiveItems || [];
        showAlert(
          `Sync complete! On the website: ${res.productsCount || 0} products & ${res.variantsCount || 0} variants (only variants with their own photo).` +
            (hidden.length ? ` Live but hidden — no variant photos: ${hidden.join(', ')}.` : ''),
          'success'
        );
      } else {
        showAlert(res.error || 'Cloud sync failed', 'error');
      }
    } catch (err) {
      showAlert('Sync error: ' + err.message, 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleResetDefaults = () => {
    const confirmed = window.confirm(
      'Reset all Supabase credentials and website URL to defaults?'
    );
    if (!confirmed) return;

    setSupabaseUrl(DEFAULT_SETTINGS.supabaseUrl);
    setSupabaseAnonKey(DEFAULT_SETTINGS.supabaseAnonKey);
    setSupabaseServiceKey(DEFAULT_SETTINGS.supabaseServiceKey);
    setWebsiteUrl(DEFAULT_SETTINGS.websiteUrl);
    updateQrCode(DEFAULT_SETTINGS.websiteUrl);
    showAlert('Reset fields to defaults. Click "Save Settings" to persist.', 'info');
  };

  const handleOpenWebsite = () => {
    const url = websiteUrl.trim() || 'https://atg-brown.vercel.app/';
    try {
      shell.openExternal(url);
    } catch (_) {
      window.open(url, '_blank');
    }
  };

  const handleCopy = (text, label) => {
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      showAlert(`Copied ${label} to clipboard!`, 'info');
    });
  };

  if (loading) {
    return (
      <div className="cloud-settings-container">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '300px', gap: '10px' }}>
          <div className="cloud-spinner" style={{ width: '24px', height: '24px' }}></div>
          <span style={{ fontSize: '1rem', color: '#64748b' }}>Loading Cloud Settings...</span>
        </div>
      </div>
    );
  }

  const isConnected = testResult?.success;

  return (
    <div className="cloud-settings-container">
      {/* ── Top Header ── */}
      <div className="cloud-settings-header">
        <div className="cloud-header-left">
          <div className="cloud-header-icon">☁️</div>
          <div className="cloud-header-title">
            <h2>Cloud & Supabase Settings</h2>
            <p>Configure Supabase credentials, online store link, and live receipt QR code</p>
          </div>
        </div>
        <div className="cloud-header-actions">
          <div className={`status-pill ${testResult ? (testResult.success ? 'connected' : 'error') : ''}`}>
            <span className="status-dot"></span>
            {testResult ? (testResult.success ? 'Connected' : 'Connection Error') : 'Configured'}
          </div>
          {onBack && (
            <button type="button" className="btn-cloud secondary" onClick={onBack}>
              ✕ Close
            </button>
          )}
        </div>
      </div>

      {/* ── Alert Notification ── */}
      {alert && (
        <div className={`cloud-alert ${alert.type}`}>
          <span>{alert.text}</span>
          <button className="cloud-alert-close" onClick={() => setAlert(null)}>✕</button>
        </div>
      )}

      {/* ── Main Two-Column Grid ── */}
      <form onSubmit={handleSave}>
        <div className="cloud-grid">
          {/* Left Column: Database & Web Configuration */}
          <div className="cloud-col-main">
            {/* Supabase API Credentials Card */}
            <div className="cloud-card">
              <div className="cloud-card-header">
                <div>
                  <div className="cloud-card-title">
                    <span>⚡</span> Supabase API Configuration
                  </div>
                  <div className="cloud-card-subtitle">
                    Project credentials used for catalog syncing and live web order reception
                  </div>
                </div>
              </div>

              {/* Project URL */}
              <div className="cloud-form-group">
                <div className="cloud-label-row">
                  <label className="cloud-label" htmlFor="supabaseUrl">
                    Project URL
                    <span className="cloud-label-tag">HTTPS</span>
                  </label>
                  <button
                    type="button"
                    className="cloud-icon-btn"
                    title="Copy Project URL"
                    onClick={() => handleCopy(supabaseUrl, 'Project URL')}
                  >
                    📋 Copy
                  </button>
                </div>
                <div className="cloud-input-wrapper">
                  <input
                    id="supabaseUrl"
                    type="text"
                    className="cloud-input mono"
                    value={supabaseUrl}
                    placeholder="https://xyzcompany.supabase.co"
                    onChange={(e) => setSupabaseUrl(e.target.value)}
                    required
                  />
                </div>
                <div className="cloud-help-text">
                  Your Supabase project URL (found in Project Settings &gt; API).
                </div>
              </div>

              {/* Anon Public Key */}
              <div className="cloud-form-group">
                <div className="cloud-label-row">
                  <label className="cloud-label" htmlFor="supabaseAnonKey">
                    Anon / Public Key
                    <span className="cloud-label-tag">Client</span>
                  </label>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="cloud-icon-btn"
                      onClick={() => setShowAnonKey(!showAnonKey)}
                    >
                      {showAnonKey ? '🙈 Hide' : '👁️ Show'}
                    </button>
                    <button
                      type="button"
                      className="cloud-icon-btn"
                      title="Copy Anon Key"
                      onClick={() => handleCopy(supabaseAnonKey, 'Anon Key')}
                    >
                      📋 Copy
                    </button>
                  </div>
                </div>
                <div className="cloud-input-wrapper">
                  <input
                    id="supabaseAnonKey"
                    type={showAnonKey ? 'text' : 'password'}
                    className="cloud-input mono"
                    value={supabaseAnonKey}
                    placeholder="eyJhbGciOiJIUzI1NiIsIn..."
                    onChange={(e) => setSupabaseAnonKey(e.target.value)}
                  />
                </div>
                <div className="cloud-help-text">
                  Publishable client key with Row Level Security (RLS).
                </div>
              </div>

              {/* Service Role Secret Key */}
              <div className="cloud-form-group">
                <div className="cloud-label-row">
                  <label className="cloud-label" htmlFor="supabaseServiceKey">
                    Service Role Key
                    <span className="cloud-label-tag secret">🔒 Secret / Admin</span>
                  </label>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="cloud-icon-btn"
                      onClick={() => setShowServiceKey(!showServiceKey)}
                    >
                      {showServiceKey ? '🙈 Hide' : '👁️ Show'}
                    </button>
                    <button
                      type="button"
                      className="cloud-icon-btn"
                      title="Copy Service Role Key"
                      onClick={() => handleCopy(supabaseServiceKey, 'Service Role Key')}
                    >
                      📋 Copy
                    </button>
                  </div>
                </div>
                <div className="cloud-input-wrapper">
                  <input
                    id="supabaseServiceKey"
                    type={showServiceKey ? 'text' : 'password'}
                    className="cloud-input mono"
                    value={supabaseServiceKey}
                    placeholder="eyJhbGciOiJIUzI1NiIsIn..."
                    onChange={(e) => setSupabaseServiceKey(e.target.value)}
                    required
                  />
                </div>
                <div className="cloud-help-text">
                  Bypasses RLS to allow the POS system to sync stock changes and import incoming orders.
                </div>
              </div>

              {/* Test Connection Button & Result Box */}
              <div style={{ marginTop: '16px', display: 'flex', gap: '10px', alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn-cloud test"
                  onClick={handleTestConnection}
                  disabled={testing}
                >
                  {testing ? (
                    <>
                      <span className="cloud-spinner"></span> Testing Connection...
                    </>
                  ) : (
                    <>🔌 Test Supabase Connection</>
                  )}
                </button>
              </div>

              {testResult && (
                <div className={`test-result-box ${testResult.success ? 'success' : 'error'}`}>
                  <div className="test-result-header">
                    <span>{testResult.success ? '✓ Connection Verified' : '✕ Connection Test Failed'}</span>
                    {testResult.latency !== undefined && (
                      <span className="test-latency-badge">⚡ {testResult.latency}ms</span>
                    )}
                  </div>
                  <div>{testResult.message || testResult.error}</div>
                  {testResult.details && (
                    <div className="test-checklist">
                      <div className="test-check-item">
                        <span>{testResult.details.productsTable ? '✓' : '✗'}</span> Products Table: OK
                      </div>
                      <div className="test-check-item">
                        <span>{testResult.details.webOrdersTable ? '✓' : '✗'}</span> Web Orders Table: OK
                      </div>
                      <div className="test-check-item">
                        <span>{testResult.details.storageBucket ? '✓' : '✗'}</span> Storage Bucket: {String(testResult.details.storageBucket)}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Online Store Website Card */}
            <div className="cloud-card">
              <div className="cloud-card-header">
                <div>
                  <div className="cloud-card-title">
                    <span>🌐</span> Online Website Store
                  </div>
                  <div className="cloud-card-subtitle">
                    The public store address customer orders originate from and thermal receipts link to
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-cloud secondary"
                  style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                  onClick={handleOpenWebsite}
                >
                  🔗 Open Store
                </button>
              </div>

              <div className="cloud-form-group">
                <div className="cloud-label-row">
                  <label className="cloud-label" htmlFor="websiteUrl">
                    Store Website URL
                  </label>
                  <button
                    type="button"
                    className="cloud-icon-btn"
                    title="Copy Store URL"
                    onClick={() => handleCopy(websiteUrl, 'Website URL')}
                  >
                    📋 Copy
                  </button>
                </div>
                <div className="cloud-input-wrapper">
                  <input
                    id="websiteUrl"
                    type="url"
                    className="cloud-input"
                    value={websiteUrl}
                    placeholder="https://atg-brown.vercel.app/"
                    onChange={handleWebsiteUrlChange}
                    required
                  />
                </div>
                <div className="cloud-help-text">
                  This URL is converted into a scannable QR code and printed at the bottom of all sales receipts.
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Live Thermal Receipt QR Code Preview */}
          <div className="cloud-col-side">
            <div className="receipt-preview-card-wrap">
              <div className="receipt-card">
                <div className="cloud-card-header" style={{ marginBottom: '12px' }}>
                  <div className="cloud-card-title" style={{ fontSize: '0.98rem' }}>
                    <span>🧾</span> Live Thermal Receipt QR Preview
                  </div>
                </div>

                <div className="receipt-paper">
                  <div className="receipt-paper-title">AL-TOUHEED GARMENTS</div>
                  <div className="receipt-paper-subtitle">Thermal Invoice Bottom Print</div>
                  <div className="receipt-paper-divider"></div>

                  <div className="receipt-qr-wrap">
                    <div className="receipt-qr-badge">ORDER ONLINE</div>
                    {qrCodeDataUrl ? (
                      <img
                        src={qrCodeDataUrl}
                        alt="Website QR Code"
                        className="receipt-qr-img"
                      />
                    ) : (
                      <div style={{ width: '140px', height: '140px', background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <span className="cloud-spinner"></span>
                      </div>
                    )}
                    <div className="receipt-qr-url">{websiteUrl || 'https://atg-brown.vercel.app/'}</div>
                  </div>

                  <div className="receipt-paper-divider"></div>
                  <div className="receipt-paper-footer">Visit Again!</div>
                </div>

                <div className="receipt-actions">
                  <div style={{ fontSize: '0.78rem', color: '#64748b', textAlign: 'center', lineHeight: 1.4 }}>
                    📱 Point your phone's camera at the QR code above to verify it opens your website instantly.
                  </div>

                  <button
                    type="button"
                    className="btn-cloud sync"
                    onClick={handleSyncAllProducts}
                    disabled={syncing}
                    style={{ marginTop: '10px' }}
                  >
                    {syncing ? (
                      <>
                        <span className="cloud-spinner"></span> Syncing Catalog to Cloud...
                      </>
                    ) : (
                      <>📦 Sync All Products to Supabase</>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── Footer Action Bar ── */}
        <div className="cloud-footer-bar">
          <div className="cloud-footer-left">
            <button
              type="button"
              className="btn-cloud secondary"
              onClick={handleResetDefaults}
            >
              ↺ Reset to Defaults
            </button>
          </div>
          <div className="cloud-footer-right">
            <button
              type="submit"
              className="btn-cloud primary"
              disabled={saving}
              style={{ minWidth: '150px' }}
            >
              {saving ? (
                <>
                  <span className="cloud-spinner"></span> Saving...
                </>
              ) : (
                <>💾 Save Settings</>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
