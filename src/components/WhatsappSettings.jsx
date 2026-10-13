import React, { useState, useEffect } from 'react';
import './WhatsappSettings.css';

const { ipcRenderer } = window.require('electron');

function WhatsappSettings({ onBack }) {
  const [settings, setSettings] = useState({
    enabled: false,
    mode: 'web', // 'web' or 'cloud'
    phoneNumberId: '',
    accessToken: '',
    alwaysSendTo: ''
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notification, setNotification] = useState(null);
  const [testing, setTesting] = useState(false);
  const [webStatus, setWebStatus] = useState({ status: 'Disconnected', qr: '' });

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const data = await ipcRenderer.invoke('get-whatsapp-settings');
      if (data) {
        setSettings(prev => ({ ...prev, ...data }));
        if (data.mode === 'web') fetchWebStatus();
      }
    } catch (error) {
      console.error('Failed to load settings:', error);
      showNotification('Failed to load settings', 'error');
    } finally {
      setLoading(false);
    }
  };

  const fetchWebStatus = async () => {
    try {
      const data = await ipcRenderer.invoke('whatsapp-web-get-status');
      setWebStatus(data);
    } catch (err) {
      console.error('Failed to fetch web status:', err);
    }
  };

  useEffect(() => {
    let interval;
    if (settings.mode === 'web') {
      fetchWebStatus();
      interval = setInterval(fetchWebStatus, 2000);
    }
    return () => clearInterval(interval);
  }, [settings.mode]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setSettings(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const result = await ipcRenderer.invoke('save-whatsapp-settings', settings);
      if (result && result.success) {
        showNotification('WhatsApp invoice settings saved successfully', 'success');
      } else {
        showNotification(result?.error || 'Failed to save settings', 'error');
      }
    } catch (error) {
      console.error('Error saving settings:', error);
      showNotification('Failed to save settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    if (settings.mode === 'cloud' && (!settings.phoneNumberId || !settings.accessToken)) {
      showNotification('Please enter Phone Number ID and Access Token first', 'error');
      return;
    }
    
    setTesting(true);
    try {
      const result = await ipcRenderer.invoke('test-whatsapp-connection', settings);
      if (result && result.success) {
        showNotification(settings.mode === 'web' ? 'Connected to WhatsApp Web!' : `Connected! Registered number: ${result.phone}`, 'success');
        if (settings.mode === 'web') fetchWebStatus();
      } else {
        showNotification(result?.error || 'Connection failed', 'error');
      }
    } catch (error) {
      showNotification('Connection test error: ' + error.message, 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleLogout = async () => {
    if (!window.confirm('Are you sure you want to logout and remove this WhatsApp account? You will need to scan the QR code again to reconnect.')) return;
    
    try {
      const result = await ipcRenderer.invoke('whatsapp-web-logout');
      if (result && result.success) {
        showNotification('Logged out successfully.', 'success');
        fetchWebStatus();
      } else {
        showNotification(result?.error || 'Logout failed', 'error');
      }
    } catch (error) {
      showNotification('Logout error: ' + error.message, 'error');
    }
  };

  const handleRestart = async () => {
    setTesting(true);
    try {
      const result = await ipcRenderer.invoke('whatsapp-web-restart');
      if (result && result.success) {
        showNotification('Connection refreshed.', 'success');
        fetchWebStatus();
      } else {
        showNotification(result?.error || 'Refresh failed', 'error');
      }
    } catch (error) {
      showNotification('Refresh error: ' + error.message, 'error');
    } finally {
      setTesting(false);
    }
  };

  const showNotification = (message, type) => {
    setNotification({ message, type });
    setTimeout(() => {
      setNotification(null);
    }, 3500);
  };

  if (loading) {
    return <div className="whatsapp-settings-container"><div className="loading-spinner">Loading...</div></div>;
  }

  return (
    <div className="whatsapp-settings-container">
      <div className="whatsapp-settings-header">
        <button className="btn-back" onClick={onBack}>← Back</button>
        <div>
          <h2>WhatsApp Settings — Sale Invoices</h2>
          <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: '0.85rem' }}>
            Configure WhatsApp to automatically deliver PDF sale invoices to customers at checkout.
          </p>
        </div>
      </div>

      <div style={{
        backgroundColor: '#eff6ff',
        border: '1px solid #bfdbfe',
        borderRadius: '6px',
        padding: '12px 16px',
        marginBottom: '20px',
        fontSize: '0.88rem',
        color: '#1e40af',
        lineHeight: 1.5
      }}>
        💡 <strong>Note:</strong> Web order texts and confirmations are handled directly by your Supabase WhatsApp agent. WhatsApp settings on this PC are dedicated exclusively to <strong>Sale Invoice (PDF)</strong> dispatch.
      </div>

      {notification && (
        <div className={`notification ${notification.type}`}>
          {notification.message}
        </div>
      )}

      <form className="whatsapp-settings-form" onSubmit={handleSave}>
        <div className="form-section">
          <h3>Sale Invoice Delivery</h3>
          <div className="form-group toggle-group">
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: '600' }}>
              <input
                type="checkbox"
                name="enabled"
                checked={settings.enabled}
                onChange={handleChange}
              />
              Enable Automatic WhatsApp Invoices
            </label>
            <p className="help-text">When enabled, generated PDF invoices will be sent to the customer upon saving a sale if their phone number is provided.</p>
          </div>

          <div className="form-group">
            <label>Connection Mode</label>
            <div className="mode-selector" style={{ display: 'flex', gap: '20px', marginTop: '10px' }}>
              <label style={{ cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="mode"
                  value="web"
                  checked={settings.mode === 'web'}
                  onChange={handleChange}
                />
                <span style={{ marginLeft: '8px', fontWeight: '500' }}>WhatsApp Web (Free)</span>
              </label>
              <label style={{ cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="mode"
                  value="cloud"
                  checked={settings.mode === 'cloud'}
                  onChange={handleChange}
                />
                <span style={{ marginLeft: '8px', fontWeight: '500' }}>Meta Cloud API (Paid/Official)</span>
              </label>
            </div>
            <p className="help-text">Choose which engine to use when sending sales invoice PDFs.</p>
          </div>

          <div className="form-group">
            <label>Fixed Recipient Number (Optional)</label>
            <input
              type="text"
              name="alwaysSendTo"
              value={settings.alwaysSendTo || ''}
              onChange={handleChange}
              placeholder="e.g., 923001234567"
            />
            <p className="help-text">If provided, ALL sale invoices will be sent to this number instead of the customer's phone number.</p>
          </div>
        </div>

        {settings.mode === 'web' ? (
          <div className="form-section">
            <h3>WhatsApp Web Connection</h3>
            <div className="web-status-box" style={{ 
              background: '#f8fafc', 
              padding: '18px', 
              borderRadius: '8px', 
              border: '1px solid #e2e8f0',
              textAlign: 'center'
            }}>
              <div className="status-indicator" style={{ marginBottom: '15px' }}>
                Status:{' '}
                <strong style={{ 
                  color: webStatus.status === 'Connected' ? '#10b981' : (webStatus.status === 'QR_Ready' ? '#2563eb' : '#f59e0b') 
                }}>
                  {webStatus.status}
                </strong>
              </div>

              {webStatus.status === 'QR_Ready' && webStatus.qr && (
                <div className="qr-container">
                  <p style={{ fontSize: '0.9rem', marginBottom: '10px', color: '#374151' }}>
                    Open WhatsApp on your phone &rarr; <strong>Linked Devices</strong> &rarr; <strong>Link a Device</strong>:
                  </p>
                  <img src={webStatus.qr} alt="WhatsApp QR Code" style={{ maxWidth: '210px', border: '10px solid white', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} />
                </div>
              )}

              {webStatus.status === 'Connected' && (
                <div className="connected-msg" style={{ color: '#047857', fontWeight: '600' }}>
                  ✅ Your WhatsApp is linked and ready to send sale invoice PDFs.
                </div>
              )}

              {webStatus.status === 'Offline' && (
                <div className="offline-msg" style={{ color: '#b91c1c' }}>
                  ⚠️ WhatsApp Web service is offline.
                </div>
              )}

              {(webStatus.status === 'Connected' || webStatus.status === 'Authenticated' || webStatus.status === 'Connection Hung' || webStatus.status === 'QR_Ready') && (
                <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '15px' }}>
                  <button 
                    type="button" 
                    onClick={handleRestart}
                    disabled={testing}
                    className="btn-restart"
                    style={{
                      padding: '8px 16px',
                      background: '#3b82f6',
                      color: 'white',
                      border: 'none',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      fontSize: '0.9rem'
                    }}
                  >
                    {testing ? 'Refreshing...' : '🔄 Reconnect / Fix'}
                  </button>
                  <button 
                    type="button" 
                    onClick={handleLogout}
                    className="btn-logout"
                    style={{
                      padding: '8px 16px',
                      background: '#ef4444',
                      color: 'white',
                      border: 'none',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      fontSize: '0.9rem'
                    }}
                  >
                    Logout / Switch Account
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="form-section">
            <h3>Meta Cloud API Credentials</h3>
            <p className="help-text" style={{marginBottom: '15px'}}>Provide your Facebook Developer Meta Cloud API credentials.</p>

            <div className="form-group">
              <label>Phone Number ID</label>
              <input
                type="text"
                name="phoneNumberId"
                value={settings.phoneNumberId || ''}
                onChange={handleChange}
                placeholder="e.g., 123456789012345"
                required={settings.mode === 'cloud' && settings.enabled}
              />
            </div>

            <div className="form-group">
              <label>Access Token</label>
              <input
                type="password"
                name="accessToken"
                value={settings.accessToken || ''}
                onChange={handleChange}
                placeholder="Your Permanent System User Access Token"
                required={settings.mode === 'cloud' && settings.enabled}
              />
            </div>
          </div>
        )}

        <div className="form-actions" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button 
            type="button" 
            className="btn-secondary" 
            onClick={handleTestConnection} 
            disabled={testing || saving}
          >
            {testing ? 'Testing...' : '🧪 Test Connection'}
          </button>
          <button type="submit" className="btn-primary" disabled={saving || testing}>
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default WhatsappSettings;
