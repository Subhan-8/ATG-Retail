import React, { useState, useEffect } from 'react';
import './StoreSettings.css';

const { ipcRenderer } = window.require('electron');

const DEFAULTS = {
  deliveryCharges: 250,
  freeDeliveryThreshold: 3000,
  bankName: 'Meezan Bank Limited',
  accountTitle: 'Al-Touheed Garments',
  accountNumber: '02010108923451',
  iban: 'PK64MEZN0002010108923451',
  raastId: '',
  branchName: '',
  whatsappNumber: '923001234567',
  paymentInstructions: 'Transfer the payable amount to our bank account and send the payment screenshot with your Order ID via WhatsApp to confirm your order.',
  storeName: 'Al-Touheed Garments',
  storeAddress: '',
  storePhone: '',
  storeEmail: '',
  storeInstagram: '',
  storeFacebook: '',
};

export default function StoreSettings({ onBack }) {
  const [form, setForm] = useState(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [alert, setAlert] = useState(null);
  const [activeSection, setActiveSection] = useState('delivery');

  useEffect(() => { loadSettings(); }, []);

  const showAlert = (text, type = 'success') => {
    setAlert({ text, type });
    if (type !== 'error') setTimeout(() => setAlert(null), 4000);
  };

  const loadSettings = async () => {
    setLoading(true);
    try {
      const data = await ipcRenderer.invoke('get-store-settings');
      if (data) setForm(prev => ({ ...prev, ...data }));
    } catch (err) { console.error('Failed to load store settings:', err); }
    finally { setLoading(false); }
  };

  const handleChange = (key, value) => setForm(prev => ({ ...prev, [key]: value }));

  const handleSave = async () => {
    setSaving(true); setAlert(null);
    try {
      const result = await ipcRenderer.invoke('save-store-settings', form);
      if (result?.success) showAlert('Store settings saved and synced to your web store!', 'success');
      else showAlert('Failed to save: ' + (result?.error || 'Unknown error'), 'error');
    } catch (err) { showAlert('Error: ' + err.message, 'error'); }
    finally { setSaving(false); }
  };

  const sections = [
    { id: 'delivery', icon: '🚚', label: 'Delivery' },
    { id: 'bank', icon: '🏦', label: 'Bank Account' },
    { id: 'store', icon: '🏪', label: 'Store Info' },
  ];

  if (loading) return <div className="ss-loading"><div className="ss-spinner" /><p>Loading store settings...</p></div>;

  return (
    <div className="ss-page">
      <div className="ss-header">
        <div className="ss-header-left">
          <button className="ss-back-btn" onClick={onBack}>← Back</button>
          <div className="ss-title-wrap">
            <div className="ss-icon">🏪</div>
            <div>
              <h2 className="ss-title">Store Settings</h2>
              <p className="ss-subtitle">Delivery charges, bank account & store info — synced to your web store</p>
            </div>
          </div>
        </div>
        <button className="ss-save-btn" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving...' : 'Save & Sync to Web'}
        </button>
      </div>

      {alert && (
        <div className={'ss-alert ss-alert-' + alert.type}>
          {alert.text}
          <button className="ss-alert-close" onClick={() => setAlert(null)}>x</button>
        </div>
      )}

      <div className="ss-body">
        <div className="ss-sidebar">
          {sections.map(s => (
            <button key={s.id} className={'ss-section-btn' + (activeSection === s.id ? ' active' : '')} onClick={() => setActiveSection(s.id)}>
              <span>{s.icon}</span><span>{s.label}</span>
            </button>
          ))}
        </div>

        <div className="ss-content">
          {activeSection === 'delivery' && (
            <div className="ss-section">
              <div className="ss-section-head"><span>🚚</span><div><h3>Delivery Charges</h3><p>Set delivery fee and free delivery threshold. Changes sync to web checkout immediately after saving.</p></div></div>
              <div className="ss-fields">
                <div className="ss-row">
                  <div className="ss-field">
                    <label>Standard Delivery Charges</label>
                    <div className="ss-input-wrap"><span className="ss-prefix">PKR</span><input type="number" min="0" step="10" value={form.deliveryCharges} onChange={e => handleChange('deliveryCharges', Number(e.target.value))} className="ss-input pfix" placeholder="250" /></div>
                    <p className="ss-hint">Charged on orders below free delivery threshold</p>
                  </div>
                  <div className="ss-field">
                    <label>Free Delivery Threshold</label>
                    <div className="ss-input-wrap"><span className="ss-prefix">PKR</span><input type="number" min="0" step="100" value={form.freeDeliveryThreshold} onChange={e => handleChange('freeDeliveryThreshold', Number(e.target.value))} className="ss-input pfix" placeholder="3000" /></div>
                    <p className="ss-hint">Orders at or above this amount get free delivery</p>
                  </div>
                </div>
                <div className="ss-preview-box">
                  <div className="ss-preview-title">Live Preview (as shown on checkout)</div>
                  <div className="ss-preview-row"><span>Order below PKR {Number(form.freeDeliveryThreshold).toLocaleString()}</span><span className="ss-charge">+ PKR {Number(form.deliveryCharges).toLocaleString()} delivery</span></div>
                  <div className="ss-preview-row free"><span>Order PKR {Number(form.freeDeliveryThreshold).toLocaleString()} or above</span><span className="ss-charge free">🎉 FREE Delivery</span></div>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'bank' && (
            <div className="ss-section">
              <div className="ss-section-head"><span>🏦</span><div><h3>Bank Account Details</h3><p>Shown to customers at checkout for bank transfer payments. Keep these accurate to avoid missed payments.</p></div></div>
              <div className="ss-fields">
                <div className="ss-row">
                  <div className="ss-field"><label>Bank Name *</label><input type="text" value={form.bankName} onChange={e => handleChange('bankName', e.target.value)} className="ss-input" placeholder="Meezan Bank Limited" /></div>
                  <div className="ss-field"><label>Account Title *</label><input type="text" value={form.accountTitle} onChange={e => handleChange('accountTitle', e.target.value)} className="ss-input" placeholder="Al-Touheed Garments" /></div>
                </div>
                <div className="ss-row">
                  <div className="ss-field"><label>Account Number *</label><input type="text" value={form.accountNumber} onChange={e => handleChange('accountNumber', e.target.value)} className="ss-input" placeholder="02010108923451" /></div>
                  <div className="ss-field"><label>IBAN</label><input type="text" value={form.iban} onChange={e => handleChange('iban', e.target.value)} className="ss-input" placeholder="PK64MEZN0002010108923451" /></div>
                </div>
                <div className="ss-row">
                  <div className="ss-field"><label>Raast ID / Mobile</label><input type="text" value={form.raastId} onChange={e => handleChange('raastId', e.target.value)} className="ss-input" placeholder="03001234567 — leave blank to hide" /></div>
                  <div className="ss-field"><label>Branch Name</label><input type="text" value={form.branchName} onChange={e => handleChange('branchName', e.target.value)} className="ss-input" placeholder="Main Market Branch, Lahore" /></div>
                </div>
                <div className="ss-field">
                  <label>WhatsApp Number (payment confirmation)</label>
                  <div className="ss-input-wrap"><span className="ss-prefix">+</span><input type="text" value={form.whatsappNumber} onChange={e => handleChange('whatsappNumber', e.target.value)} className="ss-input pfix" placeholder="923001234567 (no +)" /></div>
                  <p className="ss-hint">International format without + — e.g. 923001234567</p>
                </div>
                <div className="ss-field">
                  <label>Payment Instructions</label>
                  <textarea value={form.paymentInstructions} onChange={e => handleChange('paymentInstructions', e.target.value)} className="ss-textarea" rows={3} placeholder="Instructions shown to customers at checkout..." />
                </div>
                <div className="ss-preview-box bank-preview">
                  <div className="ss-preview-title">Checkout Preview</div>
                  <div className="ss-bank-row"><span>Bank</span><strong>{form.bankName || '-'}</strong></div>
                  <div className="ss-bank-row"><span>Account Title</span><strong>{form.accountTitle || '-'}</strong></div>
                  <div className="ss-bank-row"><span>Account Number</span><strong>{form.accountNumber || '-'}</strong></div>
                  {form.iban && <div className="ss-bank-row"><span>IBAN</span><strong>{form.iban}</strong></div>}
                  {form.raastId && <div className="ss-bank-row"><span>Raast ID</span><strong>{form.raastId}</strong></div>}
                </div>
              </div>
            </div>
          )}

          {activeSection === 'store' && (
            <div className="ss-section">
              <div className="ss-section-head"><span>🏪</span><div><h3>Store Information</h3><p>Used in receipts, order confirmation emails, and your web store contact page.</p></div></div>
              <div className="ss-fields">
                <div className="ss-row">
                  <div className="ss-field"><label>Store / Business Name</label><input type="text" value={form.storeName} onChange={e => handleChange('storeName', e.target.value)} className="ss-input" placeholder="Al-Touheed Garments" /></div>
                  <div className="ss-field"><label>Contact Phone</label><input type="text" value={form.storePhone} onChange={e => handleChange('storePhone', e.target.value)} className="ss-input" placeholder="03XX-XXXXXXX" /></div>
                </div>
                <div className="ss-field"><label>Store Address</label><input type="text" value={form.storeAddress} onChange={e => handleChange('storeAddress', e.target.value)} className="ss-input" placeholder="Shop #5, Main Market, Lahore" /></div>
                <div className="ss-field"><label>Email Address</label><input type="email" value={form.storeEmail} onChange={e => handleChange('storeEmail', e.target.value)} className="ss-input" placeholder="info@altouheedgarments.com" /></div>
                <div className="ss-row">
                  <div className="ss-field"><label>Instagram Handle</label><div className="ss-input-wrap"><span className="ss-prefix">@</span><input type="text" value={form.storeInstagram} onChange={e => handleChange('storeInstagram', e.target.value.replace('@', ''))} className="ss-input pfix" placeholder="altouheedgarments" /></div></div>
                  <div className="ss-field"><label>Facebook Page URL</label><input type="text" value={form.storeFacebook} onChange={e => handleChange('storeFacebook', e.target.value)} className="ss-input" placeholder="https://facebook.com/..." /></div>
                </div>
                <div className="ss-info-box"><span>💡</span><div><strong>Tip:</strong> Store name, phone and address also update your thermal receipt header automatically — no need to change Receipt Settings separately.</div></div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
