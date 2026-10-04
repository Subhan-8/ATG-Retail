import React, { useEffect, useState } from 'react';
import './EmailSettings.css';

const { ipcRenderer } = window.require('electron');

function EmailSettings({ onBack }) {
  const [settings, setSettings] = useState({
    enabled: false,
    smtpHost: 'smtp.gmail.com',
    smtpPort: '587',
    smtpSecure: false,
    smtpUser: '',
    smtpPass: '',
    recipientEmail: '',
    senderName: 'Al-Touheed Garments'
  });
  const [message, setMessage] = useState('');
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    // Load saved settings
    ipcRenderer.invoke('get-email-settings').then(saved => {
      if (saved) {
        setSettings(saved);
      }
    });
  }, []);

  const handleChange = (field, value) => {
    setSettings(prev => ({ ...prev, [field]: value }));
  };

  const handleSave = async () => {
    const result = await ipcRenderer.invoke('save-email-settings', settings);
    if (result.success) {
      // The website emails new-order alerts with these settings too (works when this PC is off)
      const web = result.website;
      setMessage(
        web?.pushed
          ? (web.email ? 'Email settings saved — the website will also email you order alerts when this PC is off.' : 'Email settings saved successfully!')
          : `Email settings saved on this PC. Website alerts not on yet: ${web?.reason || 'unknown reason'}`
      );
      setTimeout(() => setMessage(''), web?.pushed ? 4000 : 9000);
    } else {
      setMessage('Error: ' + (result.error || 'Failed to save'));
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setMessage('Sending test email...');
    const result = await ipcRenderer.invoke('test-email', settings);
    setTesting(false);
    if (result.success) {
      setMessage('✓ Test email sent successfully! Check your inbox.');
    } else {
      setMessage('✗ Failed to send test email: ' + (result.error || 'Unknown error'));
    }
    setTimeout(() => setMessage(''), 5000);
  };

  return (
    <div className="email-settings-container">
      <div className="email-settings-header">
        <button className="back-btn" onClick={onBack}>← Back</button>
        <h2>Email Settings</h2>
      </div>

      {message && (
        <div className={`email-message ${message.includes('✗') || message.includes('Error') ? 'error' : 'success'}`}>
          {message}
        </div>
      )}

      <div className="email-settings-content">
        <div className="settings-section">
          <div className="setting-row">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(e) => handleChange('enabled', e.target.checked)}
              />
              <span>Enable automatic email sending</span>
            </label>
            <p className="setting-hint">When enabled, a PDF invoice will be automatically emailed after each sale.</p>
          </div>
        </div>

        <div className="settings-section">
          <h3>SMTP Server Configuration</h3>
          <p className="section-hint">For Gmail: Use smtp.gmail.com, port 587, and generate an <a href="https://support.google.com/accounts/answer/185833" target="_blank" rel="noopener noreferrer">App Password</a></p>

          <div className="setting-row">
            <label>SMTP Host</label>
            <input
              type="text"
              value={settings.smtpHost}
              onChange={(e) => handleChange('smtpHost', e.target.value)}
              placeholder="smtp.gmail.com"
            />
          </div>

          <div className="setting-row split">
            <div className="split-item">
              <label>SMTP Port</label>
              <input
                type="number"
                value={settings.smtpPort}
                onChange={(e) => handleChange('smtpPort', e.target.value)}
                placeholder="587"
              />
            </div>
            <div className="split-item">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={settings.smtpSecure}
                  onChange={(e) => handleChange('smtpSecure', e.target.checked)}
                />
                <span>Use SSL/TLS (port 465)</span>
              </label>
            </div>
          </div>

          <div className="setting-row">
            <label>Email Address (Login)</label>
            <input
              type="email"
              value={settings.smtpUser}
              onChange={(e) => handleChange('smtpUser', e.target.value)}
              placeholder="your-email@gmail.com"
            />
          </div>

          <div className="setting-row">
            <label>App Password (Not your Gmail password)</label>
            <input
              type="password"
              value={settings.smtpPass}
              onChange={(e) => handleChange('smtpPass', e.target.value)}
              placeholder="••••••••••••••••"
            />
          </div>
        </div>

        <div className="settings-section">
          <h3>Email Details</h3>

          <div className="setting-row">
            <label>Sender Name</label>
            <input
              type="text"
              value={settings.senderName}
              onChange={(e) => handleChange('senderName', e.target.value)}
              placeholder="Al-Touheed Garments"
            />
          </div>

          <div className="setting-row">
            <label>Recipient Email</label>
            <input
              type="email"
              value={settings.recipientEmail}
              onChange={(e) => handleChange('recipientEmail', e.target.value)}
              placeholder="recipient@example.com"
            />
            <p className="setting-hint">PDF invoices will be sent to this email address after each sale.</p>
          </div>
        </div>

        <div className="email-settings-actions">
          <button className="btn test-btn" onClick={handleTest} disabled={testing || !settings.smtpUser || !settings.smtpPass}>
            {testing ? 'Sending...' : 'Send Test Email'}
          </button>
          <button className="btn save-btn" onClick={handleSave}>
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
}

export default EmailSettings;
