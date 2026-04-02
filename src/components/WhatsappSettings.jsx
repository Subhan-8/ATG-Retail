import React, { useState, useEffect } from 'react';
import './WhatsappSettings.css';

const { ipcRenderer } = window.require('electron');

function WhatsappSettings({ onBack }) {
  const [settings, setSettings] = useState({
    enabled: false,
    phoneNumberId: '',
    accessToken: '',
    alwaysSendTo: ''
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notification, setNotification] = useState(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const data = await ipcRenderer.invoke('get-whatsapp-settings');
      if (data) {
        setSettings(data);
      }
    } catch (error) {
      console.error('Failed to load settings:', error);
      showNotification('Failed to load settings', 'error');
    } finally {
      setLoading(false);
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
      if (result.success) {
        showNotification('Settings saved successfully', 'success');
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
    if (!settings.phoneNumberId || !settings.accessToken) {
      showNotification('Please enter Phone Number ID and Access Token first', 'error');
      return;
    }
    
    setTesting(true);
    try {
      const result = await ipcRenderer.invoke('test-whatsapp-connection', settings);
      if (result.success) {
        showNotification(`Connected! Registered number: ${result.phone}`, 'success');
      } else {
        showNotification(result.error || 'Connection failed', 'error');
      }
    } catch (error) {
      showNotification('Connection test error: ' + error.message, 'error');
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
        </div>

        <div className={`form-section ${!settings.enabled ? 'disabled-section' : ''}`}>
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
              disabled={!settings.enabled}
              required={settings.enabled}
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
              disabled={!settings.enabled}
              required={settings.enabled}
            />
          </div>
        </div>

        <div className="form-actions">
          <button 
            type="button" 
            className="btn-secondary" 
            onClick={handleTestConnection} 
            disabled={testing || saving || !settings.enabled}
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
