import React, { useState, useEffect } from 'react';
import './WhatsappSettings.css';

const { ipcRenderer } = window.require('electron');

function WhatsappSettings({ onBack }) {
  const [settings, setSettings] = useState({
    enabled: false,
    mode: 'cloud', // 'cloud' or 'web'
    phoneNumberId: '',
    accessToken: '',
    alwaysSendTo: '',
    orderAlertNumbers: ''
  });
  const [testingAlert, setTestingAlert] = useState(false);
  const [testingCallMeBot, setTestingCallMeBot] = useState(false);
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
    // Linking is needed for web order alerts too, not only for automatic invoices
    if (settings.mode === 'web') {
      fetchWebStatus();
      interval = setInterval(fetchWebStatus, 2000);
    }
    return () => clearInterval(interval);
  }, [settings.mode]);

  const handleTestCallMeBot = async () => {
    setTestingCallMeBot(true);
    try {
      const result = await ipcRenderer.invoke('test-callmebot', { phone: settings.callmebotPhone, apiKey: settings.callmebotApiKey });
      if (result?.success) showNotification('Test sent through CallMeBot — check WhatsApp (it can take a minute). Now press Save Settings.', 'success');
      else showNotification(`CallMeBot test failed: ${result?.error || 'unknown error'}`, 'error');
    } catch (err) {
      showNotification(`CallMeBot test failed: ${err.message}`, 'error');
    } finally {
      setTestingCallMeBot(false);
    }
  };

  const handleTestAlert = async () => {
    setTestingAlert(true);
    try {
      const result = await ipcRenderer.invoke('test-shop-whatsapp', settings);
      if (result === 'sent') showNotification('Test alert sent — check the phone(s).', 'success');
      else showNotification(`Test alert not sent: ${result}`, 'error');
    } catch (err) {
      showNotification(`Test alert failed: ${err.message}`, 'error');
    } finally {
      setTestingAlert(false);
    }
  };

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
      if (result.success && result.website && !result.website.pushed && (settings.callmebotPhone || settings.callmebotApiKey)) {
        showNotification(`Saved on this PC, but website alerts aren't on yet: ${result.website.reason}`, 'error');
      } else if (result.success) {
        showNotification(result.website?.whatsapp ? 'Settings saved — the website will WhatsApp you even when this PC is off.' : 'Settings saved successfully', 'success');
      } else {
        showNotification(result.error || 'Failed to save settings', 'error');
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
      if (result.success) {
        showNotification(settings.mode === 'web' ? 'Connected to WhatsApp Web!' : `Connected! Registered number: ${result.phone}`, 'success');
        if (settings.mode === 'web') fetchWebStatus();
      } else {
        showNotification(result.error || 'Connection failed', 'error');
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
      if (result.success) {
        showNotification('Logged out successfully.', 'success');
        fetchWebStatus();
      } else {
        showNotification(result.error || 'Logout failed', 'error');
      }
    } catch (error) {
      showNotification('Logout error: ' + error.message, 'error');
    }
  };

  const handleRestart = async () => {
    setTesting(true);
    try {
      const result = await ipcRenderer.invoke('whatsapp-web-restart');
      if (result.success) {
        showNotification('Connection refreshed.', 'success');
        fetchWebStatus();
      } else {
        showNotification(result.error || 'Refresh failed', 'error');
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
    }, 3000);
  };

  if (loading) {
    return <div className="whatsapp-settings-container"><div className="loading-spinner">Loading...</div></div>;
  }

  return (
    <div className="whatsapp-settings-container">
      <div className="whatsapp-settings-header">
        <button className="btn-back" onClick={onBack}>← Back</button>
        <h2>WhatsApp API Settings</h2>
      </div>

      {notification && (
        <div className={`notification ${notification.type}`}>
          {notification.message}
        </div>
      )}

      <form className="whatsapp-settings-form" onSubmit={handleSave}>
        <div className="form-section">
          <h3>General</h3>
          <div className="form-group toggle-group">
            <label>
              <input
                type="checkbox"
                name="enabled"
                checked={settings.enabled}
                onChange={handleChange}
              />
              Enable Automatic WhatsApp Invoices
            </label>
            <p className="help-text">When enabled, generated PDF invoices will be sent to the customer if their phone number is provided.</p>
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
                <span style={{ marginLeft: '8px' }}>WhatsApp Web (Free)</span>
              </label>
              <label style={{ cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="mode"
                  value="cloud"
                  checked={settings.mode === 'cloud'}
                  onChange={handleChange}
                />
                <span style={{ marginLeft: '8px' }}>Meta Cloud API (Paid/Official)</span>
              </label>
            </div>
            <p className="help-text">Choose how you want to send messages.</p>
          </div>

          <div className="form-group">
            <label>Fixed Recipient Number (Optional)</label>
            <input
              type="text"
              name="alwaysSendTo"
              value={settings.alwaysSendTo}
              onChange={handleChange}
              placeholder="e.g., 923001234567"
            />
            <p className="help-text">If provided, ALL invoices will be sent to this number instead of the customer's phone number.</p>
          </div>

          <div className="form-group">
            <label>Web Order Alerts To</label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                name="orderAlertNumbers"
                value={settings.orderAlertNumbers || ''}
                onChange={handleChange}
                placeholder="e.g., 03001234567, 03211234567"
                style={{ flex: 1 }}
              />
              <button type="button" className="btn-secondary" onClick={handleTestAlert} disabled={testingAlert || !settings.orderAlertNumbers}>
                {testingAlert ? 'Sending...' : '📨 Send Test'}
              </button>
            </div>
            <p className="help-text">
              Get a WhatsApp for every web order email: checkout started, checkout expired, new order (with full details and map pin) and order confirmed.
              Works whether or not automatic invoices are enabled. Use a <strong>different number</strong> from the WhatsApp linked below —
              WhatsApp doesn't notify you about messages sent from your own number. Separate several numbers with commas.
            </p>
          </div>
        </div>

        <div className="form-section">
          <h3>Website Alerts — work when this PC is off</h3>
          <p className="help-text" style={{ marginTop: 0 }}>
            The website itself messages you when a checkout starts and when an order is placed (customer, address + map pin, items with
            photo links, total, payment screenshot link), through the free <strong>CallMeBot</strong> service. When this is set, this PC
            doesn't send those two alerts again. The website also emails you with the photos using Email Settings.
          </p>
          <ol className="help-text" style={{ margin: '6px 0 12px', paddingLeft: '18px', lineHeight: 1.6 }}>
            <li>Open <strong>callmebot.com/blog/free-api-whatsapp-messages</strong> and save the bot's phone number shown there in the contacts of the phone that should get the alerts. (If the page says the bot is full, try again in a few days.)</li>
            <li>Send it this WhatsApp message: <strong>I allow callmebot to send me messages</strong></li>
            <li>It replies with your API key. Enter that phone number and the key below, press Send Test, then Save Settings.</li>
          </ol>
          <div className="form-group">
            <label>Your WhatsApp number</label>
            <input
              type="text"
              name="callmebotPhone"
              value={settings.callmebotPhone || ''}
              onChange={handleChange}
              placeholder="e.g., 03001234567"
            />
          </div>
          <div className="form-group">
            <label>CallMeBot API key</label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                name="callmebotApiKey"
                value={settings.callmebotApiKey || ''}
                onChange={handleChange}
                placeholder="e.g., 1234567"
                style={{ flex: 1 }}
              />
              <button type="button" className="btn-secondary" onClick={handleTestCallMeBot} disabled={testingCallMeBot || !settings.callmebotPhone || !settings.callmebotApiKey}>
                {testingCallMeBot ? 'Sending...' : '📨 Send Test'}
              </button>
            </div>
            <p className="help-text">CallMeBot is a third-party service: the alert text (customer name, phone, address) passes through it.</p>
          </div>
        </div>

        {settings.mode === 'web' ? (
          <div className="form-section">
            <h3>WhatsApp Web Connection</h3>
            <div className="web-status-box" style={{ 
              background: '#f8fafc', 
              padding: '15px', 
              borderRadius: '8px', 
              border: '1px solid #e2e8f0',
              textAlign: 'center'
            }}>
              <div className="status-indicator" style={{ marginBottom: '15px' }}>
                Status: <strong style={{ 
                  color: webStatus.status === 'Connected' ? '#10b981' : '#f59e0b' 
                }}>{webStatus.status}</strong>
              </div>

              {webStatus.status === 'QR_Ready' && webStatus.qr && (
                <div className="qr-container">
                  <p style={{ fontSize: '0.9rem', marginBottom: '10px' }}>Scan this code with your phone's WhatsApp:</p>
                  <img src={webStatus.qr} alt="WhatsApp QR Code" style={{ maxWidth: '200px', border: '10px solid white', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} />
                </div>
              )}

              {webStatus.status === 'Connected' && (
                <div className="connected-msg" style={{ color: '#047857' }}>
                  ✅ Your WhatsApp is linked and ready to send messages.
                </div>
              )}

              {webStatus.status === 'Offline' && (
                <div className="offline-msg" style={{ color: '#b91c1c' }}>
                  ⚠️ WhatsApp service is not running.
                </div>
              )}

              {(webStatus.status === 'Connected' || webStatus.status === 'Authenticated' || webStatus.status === 'Connection Hung') && (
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
                value={settings.phoneNumberId}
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
                value={settings.accessToken}
                onChange={handleChange}
                placeholder="Your Permanent System User Access Token"
                required={settings.mode === 'cloud' && settings.enabled}
              />
            </div>
          </div>
        )}

        <div className="form-actions">
          <button 
            type="button" 
            className="btn-secondary" 
            onClick={handleTestConnection} 
            disabled={testing || saving}
            style={{ marginRight: 'auto' }}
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
