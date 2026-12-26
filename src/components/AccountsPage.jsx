import React, { useState, useEffect, useCallback } from 'react';

const { ipcRenderer } = window.require('electron');

const METHOD_PRESETS = ['JazzCash', 'EasyPaisa', 'Raast', 'Bank Transfer'];

const METHOD_COLORS = {
  jazzcash: { bg: '#fef2f2', border: '#dc2626', text: '#b91c1c', badge: '#fee2e2' },
  easypaisa: { bg: '#f0fdf4', border: '#16a34a', text: '#15803d', badge: '#dcfce7' },
  raast: { bg: '#eff6ff', border: '#2563eb', text: '#1d4ed8', badge: '#dbeafe' },
  bank: { bg: '#f5f3ff', border: '#7c3aed', text: '#6d28d9', badge: '#ede9fe' },
  default: { bg: '#f8fafc', border: '#475569', text: '#334155', badge: '#e2e8f0' },
};

function getMethodTheme(method) {
  const m = String(method || '').toLowerCase();
  if (m.includes('jazzcash')) return METHOD_COLORS.jazzcash;
  if (m.includes('easypaisa')) return METHOD_COLORS.easypaisa;
  if (m.includes('raast')) return METHOD_COLORS.raast;
  if (m.includes('bank') || m.includes('transfer')) return METHOD_COLORS.bank;
  return METHOD_COLORS.default;
}

function getLocalDate() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60 * 1000).toISOString().slice(0, 10);
}

function fmt(amount) {
  return Math.round(Number(amount) || 0).toLocaleString();
}

function fmtDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string' || !dateStr.includes('-')) return dateStr || '-';
  const parts = dateStr.slice(0, 10).split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return dateStr;
}

const modalOverlayStyle = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(15, 23, 42, 0.55)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1200,
  padding: '16px',
};

const modalBoxStyle = {
  background: '#fff',
  borderRadius: '10px',
  width: '100%',
  maxWidth: '500px',
  boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
  overflow: 'hidden',
};

const inputStyle = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: '6px',
  border: '1px solid #cbd5e1',
  fontSize: '14px',
  boxSizing: 'border-box',
  color: '#0f172a',
};

const labelStyle = {
  display: 'block',
  fontSize: '12px',
  fontWeight: 700,
  color: '#334155',
  marginBottom: '4px',
};

function AccountsPage({ currentUser, onAccountsChanged }) {
  const [data, setData] = useState({
    accounts: [],
    total_opening: 0,
    total_sales_in: 0,
    total_deposits_in: 0,
    total_payments_out: 0,
    total_balance: 0,
  });
  const [loading, setLoading] = useState(false);

  // Add/Edit Account modal
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [methodChoice, setMethodChoice] = useState('JazzCash');
  const [customMethod, setCustomMethod] = useState('');
  const [form, setForm] = useState({
    bank_name: '',
    account_title: '',
    account_number: '',
    opening_balance: '',
    opening_date: getLocalDate(),
    is_default: false,
    notes: '',
  });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Deposit / Payment modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txForm, setTxForm] = useState({
    account_id: '',
    tx_type: 'payment',
    amount: '',
    tx_date: getLocalDate(),
    description: '',
    reference: '',
  });
  const [txError, setTxError] = useState('');
  const [txSaving, setTxSaving] = useState(false);

  // Ledger modal
  const [ledgerData, setLedgerData] = useState(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await ipcRenderer.invoke('get-bank-accounts');
      if (res && !res.error) {
        setData(res);
        if (onAccountsChanged) onAccountsChanged(res);
      }
    } catch (err) {
      console.error('Failed to load accounts:', err);
    } finally {
      setLoading(false);
    }
  }, [onAccountsChanged]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const openAddAccount = () => {
    setEditingAccount(null);
    setMethodChoice('JazzCash');
    setCustomMethod('');
    setForm({
      bank_name: '',
      account_title: '',
      account_number: '',
      opening_balance: '0',
      opening_date: getLocalDate(),
      is_default: false,
      notes: '',
    });
    setFormError('');
    setAccountModalOpen(true);
  };

  const openEditAccount = (acc) => {
    setEditingAccount(acc);
    if (METHOD_PRESETS.includes(acc.method)) {
      setMethodChoice(acc.method);
      setCustomMethod('');
    } else {
      setMethodChoice('CUSTOM');
      setCustomMethod(acc.method || '');
    }
    setForm({
      bank_name: acc.bank_name || '',
      account_title: acc.account_title || '',
      account_number: acc.account_number || '',
      opening_balance: String(acc.opening_balance ?? 0),
      opening_date: acc.opening_date ? String(acc.opening_date).slice(0, 10) : getLocalDate(),
      is_default: Boolean(acc.is_default),
      notes: acc.notes || '',
    });
    setFormError('');
    setAccountModalOpen(true);
  };

  const handleSaveAccount = async (e) => {
    e.preventDefault();
    const resolvedMethod = methodChoice === 'CUSTOM' ? customMethod.trim() : methodChoice;
    if (!resolvedMethod) {
      setFormError('Please enter or select a bank / payment method.');
      return;
    }
    if (!form.account_number.trim()) {
      setFormError('Please enter an account number.');
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      const payload = {
        method: resolvedMethod,
        bank_name: form.bank_name.trim(),
        account_title: form.account_title.trim(),
        account_number: form.account_number.trim(),
        opening_balance: parseFloat(form.opening_balance) || 0,
        opening_date: form.opening_date || getLocalDate(),
        is_default: form.is_default,
        notes: form.notes.trim(),
      };
      const res = editingAccount
        ? await ipcRenderer.invoke('update-bank-account', { ...payload, id: editingAccount.id })
        : await ipcRenderer.invoke('save-bank-account', payload);

      if (res && res.success) {
        setData(res);
        if (onAccountsChanged) onAccountsChanged(res);
        setAccountModalOpen(false);
      } else {
        setFormError(res?.error || 'Could not save account.');
      }
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async (acc) => {
    const label = `${acc.method}${acc.bank_name ? ` - ${acc.bank_name}` : ''} (${acc.account_number})`;
    const confirmed = window.confirm(
      `Delete account "${label}"?\n\nThis will permanently remove the account and its manual deposits/payments.\nPast sales invoices will NOT be deleted.`
    );
    if (!confirmed) return;
    try {
      const res = await ipcRenderer.invoke('delete-bank-account', acc.id);
      if (res && res.success) {
        setData(res);
        if (onAccountsChanged) onAccountsChanged(res);
        if (ledgerData?.account?.id === acc.id) setLedgerData(null);
      } else {
        alert(res?.error || 'Failed to delete account.');
      }
    } catch (err) {
      alert('Failed to delete account: ' + err.message);
    }
  };

  const openTxModal = (txType, accountId = '') => {
    const fallbackId = data.accounts[0]?.id ? String(data.accounts[0].id) : '';
    setTxForm({
      account_id: accountId ? String(accountId) : fallbackId,
      tx_type: txType,
      amount: '',
      tx_date: getLocalDate(),
      description: '',
      reference: '',
    });
    setTxError('');
    setTxModalOpen(true);
  };

  const handleSaveTx = async (e) => {
    e.preventDefault();
    const amt = parseFloat(txForm.amount);
    if (!txForm.account_id) {
      setTxError('Please select an account.');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setTxError('Please enter a valid amount greater than 0.');
      return;
    }
    setTxError('');
    setTxSaving(true);
    try {
      const res = await ipcRenderer.invoke('add-account-transaction', {
        ...txForm,
        account_id: Number(txForm.account_id),
        amount: amt,
        created_by: currentUser?.username || '',
      });
      if (res && res.success) {
        setData(res);
        if (onAccountsChanged) onAccountsChanged(res);
        setTxModalOpen(false);
        if (ledgerData?.account?.id === Number(txForm.account_id)) {
          openLedger(Number(txForm.account_id));
        }
      } else {
        setTxError(res?.error || 'Could not save transaction.');
      }
    } catch (err) {
      setTxError(err.message);
    } finally {
      setTxSaving(false);
    }
  };

  const openLedger = async (accountId) => {
    setLedgerLoading(true);
    try {
      const res = await ipcRenderer.invoke('get-account-ledger', accountId);
      if (res && !res.error) {
        setLedgerData(res);
      } else {
        alert(res?.error || 'Failed to load ledger.');
      }
    } catch (err) {
      alert('Failed to load ledger: ' + err.message);
    } finally {
      setLedgerLoading(false);
    }
  };

  const handleDeleteTx = async (txId, accountId) => {
    if (!window.confirm('Delete this transaction? The account balance will be recalculated automatically.')) return;
    try {
      const res = await ipcRenderer.invoke('delete-account-transaction', txId);
      if (res && res.success) {
        setData(res);
        if (onAccountsChanged) onAccountsChanged(res);
        openLedger(accountId);
      } else {
        alert(res?.error || 'Failed to delete transaction.');
      }
    } catch (err) {
      alert('Failed to delete transaction: ' + err.message);
    }
  };

  return (
    <div>
      {/* Top Totals Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px', marginBottom: '18px' }}>
        <div style={{ padding: '16px', background: '#1e3a8a', color: '#fff', borderRadius: '8px', boxShadow: '0 2px 6px rgba(30,58,138,0.2)' }}>
          <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.85 }}>Total Balance (All Accounts)</div>
          <div style={{ fontSize: '1.7rem', fontWeight: 800, marginTop: '4px' }}>PKR {fmt(data.total_balance)}</div>
          <div style={{ fontSize: '12px', opacity: 0.85, marginTop: '2px' }}>{data.accounts.length} active account{data.accounts.length !== 1 ? 's' : ''}</div>
        </div>
        <div style={{ padding: '14px 16px', background: '#fff', borderRadius: '8px', boxShadow: '0 1px 4px rgba(0,0,0,0.08)', borderLeft: '4px solid #64748b' }}>
          <div style={{ fontSize: '11px', color: '#6b7280', textTransform: 'uppercase' }}>Opening Balance</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#334155', marginTop: '4px' }}>{fmt(data.total_opening)}</div>
        </div>
        <div style={{ padding: '14px 16px', background: '#fff', borderRadius: '8px', boxShadow: '0 1px 4px rgba(0,0,0,0.08)', borderLeft: '4px solid #10b981' }}>
          <div style={{ fontSize: '11px', color: '#6b7280', textTransform: 'uppercase' }}>Received (Sales + Deposits)</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#059669', marginTop: '4px' }}>+{fmt(data.total_sales_in + data.total_deposits_in)}</div>
          <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '2px' }}>Sales: {fmt(data.total_sales_in)} · Deposits: {fmt(data.total_deposits_in)}</div>
        </div>
        <div style={{ padding: '14px 16px', background: '#fff', borderRadius: '8px', boxShadow: '0 1px 4px rgba(0,0,0,0.08)', borderLeft: '4px solid #ef4444' }}>
          <div style={{ fontSize: '11px', color: '#6b7280', textTransform: 'uppercase' }}>Payments Made (Out)</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#dc2626', marginTop: '4px' }}>-{fmt(data.total_payments_out)}</div>
        </div>
      </div>

      {/* Action Bar */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '18px', padding: '12px', background: '#f3f4f6', borderRadius: '8px', alignItems: 'center' }}>
        <button className="btn btn-primary" onClick={openAddAccount}>
          ➕ Add Account
        </button>
        <button
          className="btn btn-secondary"
          onClick={() => openTxModal('payment')}
          disabled={data.accounts.length === 0}
          style={{ background: '#fef2f2', color: '#b91c1c', border: '1px solid #fca5a5', fontWeight: 700 }}
        >
          💸 Make Payment (Out)
        </button>
        <button
          className="btn btn-secondary"
          onClick={() => openTxModal('deposit')}
          disabled={data.accounts.length === 0}
          style={{ background: '#f0fdf4', color: '#15803d', border: '1px solid #86efac', fontWeight: 700 }}
        >
          💰 Receive / Deposit (In)
        </button>
        <button className="btn btn-secondary" onClick={loadAccounts} disabled={loading} style={{ marginLeft: 'auto' }}>
          {loading ? 'Loading...' : '🔄 Refresh'}
        </button>
      </div>

      {/* Accounts Grid */}
      {data.accounts.length === 0 ? (
        <div style={{ padding: '40px', textAlign: 'center', background: '#fff', borderRadius: '8px', border: '1px dashed #cbd5e1', color: '#64748b' }}>
          <div style={{ fontSize: '2rem', marginBottom: '8px' }}>🏦</div>
          <div style={{ fontSize: '16px', fontWeight: 700, color: '#334155' }}>No bank or wallet accounts added yet</div>
          <div style={{ fontSize: '13px', marginTop: '4px', marginBottom: '16px' }}>
            Add your JazzCash, EasyPaisa, Raast, or Bank account with an opening balance. It will appear automatically in Payment Method when making sales.
          </div>
          <button className="btn btn-primary" onClick={openAddAccount}>➕ Add First Account</button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', gap: '14px' }}>
          {data.accounts.map((acc) => {
            const theme = getMethodTheme(acc.method);
            return (
              <div
                key={acc.id}
                style={{
                  background: '#fff',
                  borderRadius: '10px',
                  border: `1px solid #e2e8f0`,
                  borderTop: `4px solid ${theme.border}`,
                  boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span style={{ background: theme.badge, color: theme.text, padding: '2px 8px', borderRadius: '999px', fontSize: '11px', fontWeight: 800 }}>
                        {acc.method}
                      </span>
                      {acc.bank_name && acc.bank_name.toLowerCase() !== acc.method.toLowerCase() && (
                        <span style={{ fontSize: '12px', fontWeight: 700, color: '#475569' }}>{acc.bank_name}</span>
                      )}
                      {acc.is_default && (
                        <span style={{ background: '#fef3c7', color: '#92400e', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: 700 }}>
                          ★ DEFAULT
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '16px', fontWeight: 800, color: '#0f172a', marginTop: '6px', fontFamily: 'monospace' }}>
                      {acc.account_number}
                    </div>
                    {acc.account_title && (
                      <div style={{ fontSize: '13px', color: '#475569', fontWeight: 600 }}>{acc.account_title}</div>
                    )}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '10px', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Balance</div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 800, color: acc.current_balance >= 0 ? '#0f172a' : '#dc2626' }}>
                      {fmt(acc.current_balance)}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', background: '#f8fafc', padding: '8px', borderRadius: '6px', fontSize: '11px' }}>
                  <div>
                    <div style={{ color: '#64748b' }}>Opening</div>
                    <div style={{ fontWeight: 700, color: '#334155' }}>{fmt(acc.opening_balance)}</div>
                  </div>
                  <div>
                    <div style={{ color: '#64748b' }}>Sales ({acc.sales_count})</div>
                    <div style={{ fontWeight: 700, color: '#059669' }}>+{fmt(acc.sales_in)}</div>
                  </div>
                  <div>
                    <div style={{ color: '#64748b' }}>Deposits</div>
                    <div style={{ fontWeight: 700, color: '#0284c7' }}>+{fmt(acc.deposits_in)}</div>
                  </div>
                  <div>
                    <div style={{ color: '#64748b' }}>Paid Out</div>
                    <div style={{ fontWeight: 700, color: '#dc2626' }}>-{fmt(acc.payments_out)}</div>
                  </div>
                </div>

                <div style={{ fontSize: '11px', color: '#64748b' }}>
                  {acc.opening_date ? `Counting sales from ${fmtDate(acc.opening_date)}` : 'Counting all sales'}
                  {acc.notes ? ` · ${acc.notes}` : ''}
                </div>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', paddingTop: '6px', borderTop: '1px solid #f1f5f9' }}>
                  <button
                    className="btn btn-secondary"
                    onClick={() => openTxModal('payment', acc.id)}
                    style={{ padding: '5px 9px', fontSize: '12px', background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontWeight: 700 }}
                  >
                    💸 Pay
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => openTxModal('deposit', acc.id)}
                    style={{ padding: '5px 9px', fontSize: '12px', background: '#f0fdf4', color: '#15803d', border: '1px solid #bbf7d0', fontWeight: 700 }}
                  >
                    💰 Deposit
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => openLedger(acc.id)}
                    style={{ padding: '5px 9px', fontSize: '12px', fontWeight: 700 }}
                  >
                    📒 Ledger
                  </button>
                  <div style={{ marginLeft: 'auto', display: 'flex', gap: '6px' }}>
                    <button
                      className="btn btn-secondary"
                      onClick={() => openEditAccount(acc)}
                      title="Edit Account"
                      style={{ padding: '5px 8px', fontSize: '12px' }}
                    >
                      ✏️
                    </button>
                    <button
                      className="btn btn-secondary"
                      onClick={() => handleDeleteAccount(acc)}
                      title="Delete Account"
                      style={{ padding: '5px 8px', fontSize: '12px', color: '#dc2626' }}
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== ADD / EDIT ACCOUNT MODAL ==================== */}
      {accountModalOpen && (
        <div style={modalOverlayStyle} onClick={() => !saving && setAccountModalOpen(false)}>
          <div style={modalBoxStyle} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '14px 18px', background: '#1e3a8a', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '16px' }}>{editingAccount ? 'Edit Account' : 'Add Bank / Wallet Account'}</h3>
              <button type="button" onClick={() => setAccountModalOpen(false)} style={{ background: 'none', border: 'none', color: '#fff', fontSize: '20px', cursor: 'pointer' }}>&times;</button>
            </div>
            <form onSubmit={handleSaveAccount} style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {formError && (
                <div style={{ padding: '8px 10px', background: '#fee2e2', color: '#991b1b', borderRadius: '6px', fontSize: '13px', fontWeight: 600 }}>
                  {formError}
                </div>
              )}

              <div>
                <label style={labelStyle}>Payment Method / Provider *</label>
                <select value={methodChoice} onChange={(e) => setMethodChoice(e.target.value)} style={inputStyle}>
                  {METHOD_PRESETS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                  <option value="CUSTOM">Other / Custom Bank...</option>
                </select>
              </div>

              {methodChoice === 'CUSTOM' && (
                <div>
                  <label style={labelStyle}>Custom Bank / Wallet Name *</label>
                  <input
                    type="text"
                    value={customMethod}
                    onChange={(e) => setCustomMethod(e.target.value)}
                    placeholder="e.g. Meezan Bank, HBL, SadaPay, NayaPay"
                    style={inputStyle}
                    required
                  />
                </div>
              )}

              {methodChoice === 'Bank Transfer' && (
                <div>
                  <label style={labelStyle}>Bank Name (optional)</label>
                  <input
                    type="text"
                    value={form.bank_name}
                    onChange={(e) => setForm((f) => ({ ...f, bank_name: e.target.value }))}
                    placeholder="e.g. Meezan Bank, HBL, UBL, Allied Bank"
                    style={inputStyle}
                  />
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={labelStyle}>Account Number / Mobile No *</label>
                  <input
                    type="text"
                    value={form.account_number}
                    onChange={(e) => setForm((f) => ({ ...f, account_number: e.target.value }))}
                    placeholder="e.g. 0300-1234567"
                    style={inputStyle}
                    required
                  />
                </div>
                <div>
                  <label style={labelStyle}>Account Title / Label</label>
                  <input
                    type="text"
                    value={form.account_title}
                    onChange={(e) => setForm((f) => ({ ...f, account_title: e.target.value }))}
                    placeholder="e.g. Main Shop"
                    style={inputStyle}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={labelStyle}>Opening Balance (PKR)</label>
                  <input
                    type="number"
                    step="1"
                    value={form.opening_balance}
                    onChange={(e) => setForm((f) => ({ ...f, opening_balance: e.target.value }))}
                    placeholder="0"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Opening Date</label>
                  <input
                    type="date"
                    value={form.opening_date}
                    onChange={(e) => setForm((f) => ({ ...f, opening_date: e.target.value }))}
                    style={inputStyle}
                  />
                </div>
              </div>
              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '-6px' }}>
                Sales received into this account on or after the Opening Date are added to the Opening Balance automatically.
              </div>

              <div>
                <label style={labelStyle}>Notes (optional)</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Branch, remarks, etc."
                  style={inputStyle}
                />
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.is_default}
                  onChange={(e) => setForm((f) => ({ ...f, is_default: e.target.checked }))}
                  style={{ width: '16px', height: '16px' }}
                />
                Set as default account for {methodChoice === 'CUSTOM' ? (customMethod || 'this method') : methodChoice}
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '8px', borderTop: '1px solid #e2e8f0' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setAccountModalOpen(false)} disabled={saving}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : (editingAccount ? 'Update Account' : 'Save Account')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MAKE PAYMENT / DEPOSIT MODAL ==================== */}
      {txModalOpen && (
        <div style={modalOverlayStyle} onClick={() => !txSaving && setTxModalOpen(false)}>
          <div style={modalBoxStyle} onClick={(e) => e.stopPropagation()}>
            <div style={{
              padding: '14px 18px',
              background: txForm.tx_type === 'payment' ? '#b91c1c' : '#15803d',
              color: '#fff',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}>
              <h3 style={{ margin: 0, fontSize: '16px' }}>
                {txForm.tx_type === 'payment' ? '💸 Make Payment (Money Out)' : '💰 Receive Payment / Deposit (Money In)'}
              </h3>
              <button type="button" onClick={() => setTxModalOpen(false)} style={{ background: 'none', border: 'none', color: '#fff', fontSize: '20px', cursor: 'pointer' }}>&times;</button>
            </div>
            <form onSubmit={handleSaveTx} style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {txError && (
                <div style={{ padding: '8px 10px', background: '#fee2e2', color: '#991b1b', borderRadius: '6px', fontSize: '13px', fontWeight: 600 }}>
                  {txError}
                </div>
              )}

              <div>
                <label style={labelStyle}>Account *</label>
                <select
                  value={txForm.account_id}
                  onChange={(e) => setTxForm((f) => ({ ...f, account_id: e.target.value }))}
                  style={inputStyle}
                  required
                >
                  <option value="" disabled>Select Account</option>
                  {data.accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.method}{acc.bank_name && acc.bank_name.toLowerCase() !== acc.method.toLowerCase() ? ` (${acc.bank_name})` : ''} · {acc.account_number} — Bal: PKR {fmt(acc.current_balance)}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={labelStyle}>Amount (PKR) *</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={txForm.amount}
                    onChange={(e) => setTxForm((f) => ({ ...f, amount: e.target.value }))}
                    placeholder="0"
                    style={inputStyle}
                    autoFocus
                    required
                  />
                </div>
                <div>
                  <label style={labelStyle}>Date *</label>
                  <input
                    type="date"
                    value={txForm.tx_date}
                    onChange={(e) => setTxForm((f) => ({ ...f, tx_date: e.target.value }))}
                    style={inputStyle}
                    required
                  />
                </div>
              </div>

              <div>
                <label style={labelStyle}>{txForm.tx_type === 'payment' ? 'Paid To / Description' : 'Received From / Description'}</label>
                <input
                  type="text"
                  value={txForm.description}
                  onChange={(e) => setTxForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder={txForm.tx_type === 'payment' ? 'e.g. Supplier payment, Rent, Electricity bill' : 'e.g. Cash deposit, Customer recovery'}
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={labelStyle}>Reference # (optional)</label>
                <input
                  type="text"
                  value={txForm.reference}
                  onChange={(e) => setTxForm((f) => ({ ...f, reference: e.target.value }))}
                  placeholder="TID / Cheque / Slip #"
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '8px', borderTop: '1px solid #e2e8f0' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setTxModalOpen(false)} disabled={txSaving}>Cancel</button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={txSaving}
                  style={{ background: txForm.tx_type === 'payment' ? '#dc2626' : '#16a34a', borderColor: 'transparent' }}
                >
                  {txSaving ? 'Saving...' : (txForm.tx_type === 'payment' ? 'Record Payment' : 'Record Deposit')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== ACCOUNT LEDGER MODAL ==================== */}
      {(ledgerLoading || ledgerData) && (
        <div style={modalOverlayStyle} onClick={() => !ledgerLoading && setLedgerData(null)}>
          <div style={{ ...modalBoxStyle, maxWidth: '860px', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '14px 18px', background: '#0f172a', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px' }}>
                  📒 {ledgerData?.account ? `${ledgerData.account.method}${ledgerData.account.bank_name ? ` (${ledgerData.account.bank_name})` : ''} · ${ledgerData.account.account_number}` : 'Loading Ledger...'}
                </h3>
                {ledgerData?.account && (
                  <div style={{ fontSize: '12px', opacity: 0.85, marginTop: '2px' }}>
                    {ledgerData.account.account_title ? `${ledgerData.account.account_title} · ` : ''}
                    Current Balance: <strong>PKR {fmt(ledgerData.account.current_balance)}</strong>
                  </div>
                )}
              </div>
              <button type="button" onClick={() => setLedgerData(null)} style={{ background: 'none', border: 'none', color: '#fff', fontSize: '22px', cursor: 'pointer' }}>&times;</button>
            </div>

            <div style={{ padding: '14px 18px', overflowY: 'auto', flex: 1 }}>
              {ledgerLoading ? (
                <div style={{ padding: '30px', textAlign: 'center', color: '#64748b' }}>Loading transactions...</div>
              ) : (
                <table className="users-table" style={{ width: '100%', fontSize: '13px' }}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Details</th>
                      <th style={{ textAlign: 'right' }}>In (+)</th>
                      <th style={{ textAlign: 'right' }}>Out (-)</th>
                      <th style={{ textAlign: 'right' }}>Balance</th>
                      <th style={{ width: '44px' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {(ledgerData?.ledger || []).map((row) => (
                      <tr key={row.key}>
                        <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(row.date)}</td>
                        <td>
                          <span style={{
                            padding: '2px 6px',
                            borderRadius: '4px',
                            fontSize: '11px',
                            fontWeight: 700,
                            background:
                              row.tx_type === 'opening' ? '#e2e8f0'
                              : row.tx_type === 'sale' ? '#dcfce7'
                              : row.tx_type === 'deposit' ? '#dbeafe'
                              : '#fee2e2',
                            color:
                              row.tx_type === 'opening' ? '#334155'
                              : row.tx_type === 'sale' ? '#166534'
                              : row.tx_type === 'deposit' ? '#1e40af'
                              : '#991b1b',
                          }}>
                            {row.tx_type === 'opening' ? 'Opening'
                              : row.tx_type === 'sale' ? 'Sale'
                              : row.tx_type === 'deposit' ? 'Deposit'
                              : 'Payment'}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700, color: '#0f172a' }}>{row.title}</div>
                          {(row.description || row.reference) && (
                            <div style={{ fontSize: '11px', color: '#64748b' }}>
                              {row.description}{row.reference && row.tx_type !== 'sale' ? ` (Ref: ${row.reference})` : ''}
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', color: '#059669', fontWeight: 700 }}>
                          {row.amount_in > 0 ? `+${fmt(row.amount_in)}` : '—'}
                        </td>
                        <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 700 }}>
                          {row.amount_out > 0 ? `-${fmt(row.amount_out)}` : '—'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: row.balance >= 0 ? '#0f172a' : '#dc2626' }}>
                          {fmt(row.balance)}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {row.source === 'manual' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteTx(row.tx_id, ledgerData.account.id)}
                              title="Delete transaction"
                              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#dc2626', fontSize: '14px' }}
                            >
                              🗑️
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AccountsPage;
