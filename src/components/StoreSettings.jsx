import React, { useState, useEffect } from 'react';
import './StoreSettings.css';

const { ipcRenderer } = window.require('electron');

// Must match the website's checkout cities (web/src/lib/delivery.ts → CHECKOUT_CITIES)
const CITIES = ['Lahore', 'Karachi', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Sialkot', 'Gujranwala', 'Quetta'];
const OTHER_CITY = 'Other';
const DISCOUNT_TYPES = [
  { id: 'none', label: 'No discount' },
  { id: 'delivery_rs', label: 'PKR off delivery' },
  { id: 'order_pct', label: '% off the order' },
  { id: 'order_rs', label: 'PKR off the order' },
];
const newCityRule = (city) => ({ city, free: false, charge: '', freeAbove: '', discountType: 'none', discountValue: '' });

// Bank/WhatsApp defaults are blank on purpose: saving must never publish an example account
const DEFAULTS = {
  deliveryCharges: 250,
  freeDeliveryThreshold: 3000,
  cityDeliveryRules: [{ ...newCityRule('Lahore'), free: true }],
  bankName: '',
  accountTitle: 'Al-Touheed Garments',
  accountNumber: '',
  iban: '',
  raastId: '',
  branchName: '',
  whatsappNumber: '',
  paymentInstructions: 'Transfer the payable amount to our bank account and send the payment screenshot with your Order ID via WhatsApp to confirm your order.',
  storeName: 'Al-Touheed Garments',
  storeAddress: '',
  storePhone: '',
  storeEmail: '',
  storeInstagram: '',
  storeFacebook: '',
  comingSoonMode: false,
};

export default function StoreSettings({ onBack }) {
  const [form, setForm] = useState(DEFAULTS);
  const [receiptForm, setReceiptForm] = useState({
    businessName: 'AL-TOUHEED GARMENTS',
    address: 'Your Address Here',
    phone: 'Contact: 03XX-XXXXXXX',
    footerText: 'Visit Again!',
    paperSize: 'thermal', // 'thermal' or 'a4'
    thermalPrinter: '',
    a4Printer: '',
    thermalCopies: 2,
    a4Copies: 1,
    websiteUrl: 'https://atg-brown.vercel.app/',
    showWebsiteQr: true,
  });
  const [printers, setPrinters] = useState([]);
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
      const [data, rSettings, printerList] = await Promise.all([
        ipcRenderer.invoke('get-store-settings').catch(() => null),
        ipcRenderer.invoke('get-receipt-settings').catch(() => null),
        ipcRenderer.invoke('get-printers').catch(() => [])
      ]);
      if (data) setForm(prev => ({ ...prev, ...data }));
      if (rSettings) setReceiptForm(prev => ({ ...prev, ...rSettings }));
      if (printerList) setPrinters(printerList);
    } catch (err) { console.error('Failed to load store settings:', err); }
    finally { setLoading(false); }
  };

  const handleChange = (key, value) => setForm(prev => ({ ...prev, [key]: value }));

  // ── City offers ──
  const rules = Array.isArray(form.cityDeliveryRules) ? form.cityDeliveryRules : [];
  const usedCities = new Set(rules.map(r => r.city));
  const freeCities = [...CITIES, OTHER_CITY].filter(c => !usedCities.has(c));
  const setRule = (idx, key, value) => setForm(prev => ({
    ...prev,
    cityDeliveryRules: prev.cityDeliveryRules.map((r, i) => (i === idx ? { ...r, [key]: value } : r)),
  }));
  const addRule = () => {
    if (!freeCities.length) return;
    setForm(prev => ({ ...prev, cityDeliveryRules: [...(prev.cityDeliveryRules || []), newCityRule(freeCities[0])] }));
  };
  const removeRule = (idx) => setForm(prev => ({ ...prev, cityDeliveryRules: prev.cityDeliveryRules.filter((_, i) => i !== idx) }));
  const pkr = (n) => `PKR ${Math.round(Number(n) || 0).toLocaleString()}`;
  const cityName = (c) => (c === OTHER_CITY ? 'Other cities (not listed)' : c);
  // One-line summary of what customers in that city get (mirrors the website's lib/delivery.ts)
  const describeRule = (r) => {
    const parts = [];
    const charge = r.charge === '' || r.charge == null ? form.deliveryCharges : r.charge;
    const freeAbove = r.freeAbove === '' || r.freeAbove == null ? form.freeDeliveryThreshold : r.freeAbove;
    const value = Number(r.discountValue) || 0;
    if (r.free) {
      parts.push('🎉 Free delivery on every order');
    } else {
      const off = r.discountType === 'delivery_rs' ? Math.min(value, Number(charge) || 0) : 0;
      parts.push(off > 0 ? `${pkr(Number(charge) - off)} delivery (${pkr(charge)} − ${pkr(off)})` : `${pkr(charge)} delivery`);
      parts.push(`free over ${pkr(freeAbove)}`);
    }
    if (r.discountType === 'order_pct' && value > 0) parts.push(`${Math.min(100, value)}% off the order`);
    if (r.discountType === 'order_rs' && value > 0) parts.push(`${pkr(value)} off the order`);
    return parts.join(' · ');
  };

  const handleSave = async () => {
    setSaving(true); setAlert(null);
    try {
      const [result] = await Promise.all([
        ipcRenderer.invoke('save-store-settings', form),
        ipcRenderer.invoke('save-receipt-settings', receiptForm)
      ]);
      if (result?.success && result.warning) showAlert(result.warning, 'error');
      else if (result?.success) showAlert('Store & printing settings saved successfully!', 'success');
      else showAlert('Failed to save: ' + (result?.error || 'Unknown error'), 'error');
    } catch (err) { showAlert('Error: ' + err.message, 'error'); }
    finally { setSaving(false); }
  };

  const sections = [
    { id: 'delivery', icon: '🚚', label: 'Delivery' },
    { id: 'bank', icon: '🏦', label: 'Bank Account' },
    { id: 'store', icon: '🏪', label: 'Store Info' },
    { id: 'website', icon: '🚧', label: 'Website Status', badge: form.comingSoonMode ? 'ON' : null },
    { id: 'print', icon: '🖨️', label: 'Print & Invoices' },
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
              <span>{s.icon}</span>
              <span>{s.label}</span>
              {s.badge && <span className="ss-nav-badge">{s.badge}</span>}
            </button>
          ))}
        </div>

        <div className="ss-content">
          {activeSection === 'delivery' && (
            <div className="ss-section">
              <div className="ss-section-head"><span>🚚</span><div><h3>Delivery Charges</h3><p>The standard charge and free-delivery amount apply to every city without its own offer below. Changes sync to web checkout immediately after saving.</p></div></div>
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

                <hr className="ss-divider" />
                <div>
                  <h4 className="ss-subhead">City offers</h4>
                  <p className="ss-hint">A city's offer replaces the settings above and is shown on the website only when the customer selects that city at checkout. Leave a PKR box empty to use the standard value. Express delivery is not affected.</p>
                </div>

                {rules.length === 0 && <p className="ss-hint">No city offers — every city uses the standard delivery above.</p>}

                {rules.map((r, idx) => (
                  <div key={idx} className="ss-city-card">
                    <div className="ss-city-top">
                      <select className="ss-input ss-city-select" value={r.city} onChange={e => setRule(idx, 'city', e.target.value)}>
                        {[...CITIES, OTHER_CITY].filter(c => c === r.city || !usedCities.has(c)).map(c => <option key={c} value={c}>{cityName(c)}</option>)}
                      </select>
                      <label className="ss-check">
                        <input type="checkbox" checked={Boolean(r.free)} onChange={e => setRule(idx, 'free', e.target.checked)} />
                        <span>Free delivery</span>
                      </label>
                      <button type="button" className="ss-city-remove" onClick={() => removeRule(idx)} title="Remove this city offer">✕</button>
                    </div>
                    <div className="ss-city-grid">
                      <div className="ss-field">
                        <label>Delivery charge</label>
                        <div className="ss-input-wrap"><span className="ss-prefix">PKR</span><input type="number" min="0" step="10" disabled={r.free} value={r.charge ?? ''} onChange={e => setRule(idx, 'charge', e.target.value)} className="ss-input pfix" placeholder={String(form.deliveryCharges)} /></div>
                      </div>
                      <div className="ss-field">
                        <label>Free delivery over</label>
                        <div className="ss-input-wrap"><span className="ss-prefix">PKR</span><input type="number" min="0" step="100" disabled={r.free} value={r.freeAbove ?? ''} onChange={e => setRule(idx, 'freeAbove', e.target.value)} className="ss-input pfix" placeholder={String(form.freeDeliveryThreshold)} /></div>
                      </div>
                      <div className="ss-field">
                        <label>Discount</label>
                        <select className="ss-input" value={r.discountType || 'none'} onChange={e => setRule(idx, 'discountType', e.target.value)}>
                          {DISCOUNT_TYPES.filter(t => !(r.free && t.id === 'delivery_rs')).map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                        </select>
                      </div>
                      <div className="ss-field">
                        <label>{r.discountType === 'order_pct' ? 'Percent' : 'Amount'}</label>
                        <div className="ss-input-wrap"><span className="ss-prefix">{r.discountType === 'order_pct' ? '%' : 'PKR'}</span><input type="number" min="0" max={r.discountType === 'order_pct' ? 100 : undefined} step={r.discountType === 'order_pct' ? 1 : 10} disabled={!r.discountType || r.discountType === 'none'} value={r.discountValue ?? ''} onChange={e => setRule(idx, 'discountValue', e.target.value)} className="ss-input pfix" placeholder="0" /></div>
                      </div>
                    </div>
                    <div className="ss-city-preview">{cityName(r.city)}: {describeRule(r)}</div>
                  </div>
                ))}

                <button type="button" className="ss-add-city" onClick={addRule} disabled={freeCities.length === 0}>+ Add city offer</button>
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

          {activeSection === 'website' && (
            <div className="ss-section">
              <div className="ss-section-head">
                <span>🚧</span>
                <div>
                  <h3>Website Status (Coming Soon Mode)</h3>
                  <p>Temporarily hide your entire online store and show only a &ldquo;Coming Soon — Try again later&rdquo; page to visitors.</p>
                </div>
              </div>
              <div className="ss-fields">
                <label className={'ss-toggle-card' + (form.comingSoonMode ? ' is-on' : '')}>
                  <input
                    type="checkbox"
                    checked={Boolean(form.comingSoonMode)}
                    onChange={e => handleChange('comingSoonMode', e.target.checked)}
                  />
                  <div className="ss-toggle-copy">
                    <strong>Show &ldquo;Coming Soon&rdquo; page</strong>
                    <span>
                      {form.comingSoonMode
                        ? 'ON — Only "Coming Soon — Try again later" is shown on the website. Remember to click "Save & Sync to Web".'
                        : 'OFF — Your normal online store is live and visible to customers.'}
                    </span>
                  </div>
                  <span className={'ss-toggle-pill' + (form.comingSoonMode ? ' is-on' : '')}>
                    {form.comingSoonMode ? 'COMING SOON' : 'LIVE'}
                  </span>
                </label>

                {form.comingSoonMode && (
                  <div className="ss-coming-soon-preview">
                    <div className="ss-preview-title">Visitor Preview</div>
                    <div className="ss-cs-box">
                      <div className="ss-cs-brand">{form.storeName || 'Al-Touheed Garments'}</div>
                      <div className="ss-cs-title">Coming Soon</div>
                      <div className="ss-cs-sub">Try again later</div>
                    </div>
                  </div>
                )}

                <div className="ss-info-box">
                  <span>💡</span>
                  <div>
                    <strong>How it works:</strong> After toggling this setting, click <strong>Save &amp; Sync to Web</strong> in the top-right corner. The website updates on the next page load with no rebuild required.
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'print' && (
            <div className="ss-section">
              <div className="ss-section-head">
                <span>🖨️</span>
                <div>
                  <h3>Sale Invoices & Receipt Printing Settings</h3>
                  <p>Configure paper sizes (A4 Standard Sheet vs. 76mm Thermal Roll) and printers for sale receipts and packing slips.</p>
                </div>
              </div>

              <div className="ss-fields">
                <div className="ss-field" style={{ background: '#f5f3ff', padding: '14px', borderRadius: '10px', border: '1.5px solid #ddd6fe' }}>
                  <label style={{ color: '#6d28d9', fontSize: '13px', fontWeight: 800 }}>Default Sale Invoice Printing Format</label>
                  <select
                    className="ss-input"
                    style={{ fontWeight: 700, fontSize: '14px', marginTop: '6px' }}
                    value={receiptForm.paperSize || 'thermal'}
                    onChange={e => setReceiptForm(prev => ({ ...prev, paperSize: e.target.value }))}
                  >
                    <option value="thermal">🧾 Thermal Printer (76mm Roll) — Fast silent POS printing</option>
                    <option value="a4">📄 A4 Page (Standard Sheet) — Full branded sale invoice for office printers</option>
                  </select>
                  <p className="ss-hint" style={{ marginTop: '6px' }}>
                    {receiptForm.paperSize === 'a4'
                      ? '✓ When completing or printing a sale, a full-size A4 invoice with items table, payments, and return policy will be printed.'
                      : '✓ When completing or printing a sale, a 76mm thermal receipt slip will be printed on your thermal roll printer.'}
                  </p>
                </div>

                <div className="ss-row">
                  <div className="ss-field">
                    <label>Thermal Receipt Printer</label>
                    <select
                      className="ss-input"
                      value={receiptForm.thermalPrinter || receiptForm.printer || ''}
                      onChange={e => setReceiptForm(prev => ({ ...prev, thermalPrinter: e.target.value }))}
                    >
                      <option value="">Default POS Printer</option>
                      {printers.map(p => (
                        <option key={p.name} value={p.name}>{p.name}{p.isDefault ? ' (Default)' : ''}</option>
                      ))}
                    </select>
                    <p className="ss-hint">Printer used for 76mm thermal receipts</p>
                  </div>

                  <div className="ss-field">
                    <label>A4 Document Printer</label>
                    <select
                      className="ss-input"
                      value={receiptForm.a4Printer || ''}
                      onChange={e => setReceiptForm(prev => ({ ...prev, a4Printer: e.target.value }))}
                    >
                      <option value="">Default Office Printer</option>
                      {printers.map(p => (
                        <option key={p.name} value={p.name}>{p.name}{p.isDefault ? ' (Default)' : ''}</option>
                      ))}
                    </select>
                    <p className="ss-hint">Printer used for A4 invoices & packing slips</p>
                  </div>
                </div>

                <div className="ss-row">
                  <div className="ss-field">
                    <label>Thermal Receipt Copies</label>
                    <input
                      type="number"
                      min="1"
                      max="5"
                      className="ss-input"
                      value={receiptForm.thermalCopies || 2}
                      onChange={e => setReceiptForm(prev => ({ ...prev, thermalCopies: parseInt(e.target.value, 10) || 1 }))}
                    />
                    <p className="ss-hint">Default: 2 copies (Customer + Store Copy)</p>
                  </div>

                  <div className="ss-field">
                    <label>A4 Invoice Copies</label>
                    <input
                      type="number"
                      min="1"
                      max="5"
                      className="ss-input"
                      value={receiptForm.a4Copies || 1}
                      onChange={e => setReceiptForm(prev => ({ ...prev, a4Copies: parseInt(e.target.value, 10) || 1 }))}
                    />
                    <p className="ss-hint">Default: 1 copy</p>
                  </div>
                </div>

                <hr className="ss-divider" />

                <div className="ss-field">
                  <label>Business Name on Invoices / Receipts</label>
                  <input
                    type="text"
                    className="ss-input"
                    value={receiptForm.businessName || ''}
                    onChange={e => setReceiptForm(prev => ({ ...prev, businessName: e.target.value }))}
                    placeholder="AL-TOUHEED GARMENTS"
                  />
                </div>

                <div className="ss-field">
                  <label>Store Address on Invoices</label>
                  <input
                    type="text"
                    className="ss-input"
                    value={receiptForm.address || ''}
                    onChange={e => setReceiptForm(prev => ({ ...prev, address: e.target.value }))}
                    placeholder="Main Bazaar, Shop #123, Lahore"
                  />
                </div>

                <div className="ss-field">
                  <label>Phone / Helpline on Invoices</label>
                  <input
                    type="text"
                    className="ss-input"
                    value={receiptForm.phone || ''}
                    onChange={e => setReceiptForm(prev => ({ ...prev, phone: e.target.value }))}
                    placeholder="0300-1234567"
                  />
                </div>

                <div className="ss-field">
                  <label>Footer / Exchange Policy Text</label>
                  <textarea
                    rows="2"
                    className="ss-textarea"
                    value={receiptForm.footerText || ''}
                    onChange={e => setReceiptForm(prev => ({ ...prev, footerText: e.target.value }))}
                    placeholder="Items once sold can be exchanged within 7 days with original receipt."
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
