import React, { useEffect, useMemo, useRef, useState } from 'react';
import './SalesList.css';
import WebOrderDetailsModal from './WebOrderDetailsModal';
import { useDataVersion } from '../context/DataContext';

const { ipcRenderer } = window.require('electron');

function SalesList({ onEditSale, onNewSale, onExit, isActive }) {
  const salesVersion = useDataVersion('sales');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [selectedWebOrder, setSelectedWebOrder] = useState(null);
  const selectedRowRef = useRef(null);

  const [filterDate, setFilterDate] = useState(() => {
    const today = new Date();
    const offset = today.getTimezoneOffset();
    const localDate = new Date(today.getTime() - (offset * 60 * 1000));
    return localDate.toISOString().split('T')[0];
  });
  const [showAll, setShowAll] = useState(false);

  // Website order confirmation code checker
  const [showVerify, setShowVerify] = useState(false);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyResult, setVerifyResult] = useState(null);

  const runVerify = async () => {
    if (!verifyCode.trim()) return;
    try {
      setVerifyResult(await ipcRenderer.invoke('decode-order-code', verifyCode));
    } catch (err) {
      setVerifyResult({ valid: false, error: err.message });
    }
  };

  useEffect(() => {
    if (isActive) {
      load();
    }
  }, [isActive, salesVersion]);

  const load = async () => {
    setLoading(true);
    const data = await ipcRenderer.invoke('get-all-sales');
    setRows(data || []);
    setLoading(false);
  };

  const isWebOrder = (s) => {
    if (!s) return false;
    return Boolean(
      s.web_order_number ||
      (s.created_by && s.created_by.includes('Online')) ||
      (s.notes && (s.notes.includes('Online Web Order') || s.notes.includes('Delivery:')))
    );
  };

  const handleRowClick = (s) => {
    if (isWebOrder(s)) {
      setSelectedWebOrder(s);
    } else if (onEditSale) {
      onEditSale(s);
    }
  };

  const filtered = useMemo(() => {
    const s = search.toLowerCase();
    return rows.filter(r => {
      const matchSearch = (r.invoice_no || '').toLowerCase().includes(s) ||
        (r.customer_name || '').toLowerCase().includes(s) ||
        (r.created_by || '').toLowerCase().includes(s) ||
        (r.web_order_number || '').toLowerCase().includes(s) ||
        (r.payment_method || '').toLowerCase().includes(s) ||
        (r.notes || '').toLowerCase().includes(s);

      const matchDate = showAll || ((r.sale_date || '').startsWith(filterDate)) || ((r.created_at || '').startsWith(filterDate));

      return matchSearch && matchDate;
    });
  }, [rows, search, filterDate, showAll]);

  // Net amount = items total - discount + misc charges (matches the sale's grand total).
  // total_amount is stored gross, so the discount/misc must be applied here for display.
  const netAmount = (r) => Math.max(0, (r.total_amount || 0) + (r.misc_charges || 0) - (r.discount || 0));

  const total = filtered.reduce((sum, r) => sum + netAmount(r), 0);

  // Arrow key navigation
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!isActive) return;
      if (selectedWebOrder) return; // Do not navigate rows when web order modal is open
      if (filtered.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex(prev => Math.min(prev + 1, filtered.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(prev => Math.max(prev - 1, 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filtered[selectedIndex]) {
          handleRowClick(filtered[selectedIndex]);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [filtered, selectedIndex, onEditSale, isActive, selectedWebOrder]);

  // Reset selected index when filtered data changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [filtered.length, search]);

  // Scroll selected row into view
  useEffect(() => {
    if (selectedRowRef.current) {
      selectedRowRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedIndex]);

  return (
    <div className="sales-list">
      <div className="dashboard-header">
        <h2 className="title">Sales</h2>
        <div className="header-actions">
          <div className="search-box">
            <span className="search-icon">🔍</span>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by invoice or customer..." className="search-input" />
          </div>
          <input
            type="date"
            value={filterDate}
            onChange={e => {
              setFilterDate(e.target.value);
              setShowAll(false);
            }}
            className="search-input"
            style={{ width: '130px', padding: '6px 10px' }}
          />
          <button className="btn btn-secondary sm" onClick={() => setShowAll(true)}>Retrieve</button>
          <button className="btn btn-secondary sm" onClick={load}>🔄 Refresh</button>
          <button className="btn btn-secondary sm" onClick={() => { setShowVerify(v => !v); setVerifyResult(null); }}>🔐 Verify Code</button>
          {onNewSale && <button className="btn btn-primary sm" onClick={onNewSale}>+ New Sale</button>}
          {onExit && <button className="btn btn-tertiary sm" onClick={onExit}>Exit</button>}
        </div>
      </div>

      {showVerify && (
        <div style={{ margin: '0 0 12px', padding: '12px 14px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '0.85rem' }}>Order confirmation code:</strong>
            <input
              autoFocus
              value={verifyCode}
              onChange={e => { setVerifyCode(e.target.value); setVerifyResult(null); }}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); runVerify(); } }}
              placeholder="Confirmation code"
              inputMode="numeric"
              className="search-input"
              style={{ width: '160px', fontFamily: 'Consolas, monospace', letterSpacing: '2px', fontSize: '1rem' }}
            />
            <button className="btn btn-primary sm" onClick={runVerify}>Check</button>
          </div>
          {verifyResult && (() => {
            const r = verifyResult;
            const sale = r.sale;
            const when = sale
              ? new Date(String(sale.created_at || sale.sale_date).replace(' ', 'T')).toLocaleString([], { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
              : '';
            const details = sale && (
              <>
                {' — '}Invoice <strong>#{sale.invoice_no}</strong>{when && <>, {when}</>}
                {sale.web_order_number && <> · Order <strong>{sale.web_order_number}</strong></>}
                {sale.customer_name && <> · {sale.customer_name}</>}
                {' · '}Rs. {Math.round(netAmount(sale)).toLocaleString()}
                {' '}
                <button className="btn btn-secondary sm" onClick={() => handleRowClick(rows.find(x => x.id === sale.id) || sale)}>Open</button>
              </>
            );
            if (!r.valid) {
              return <div style={{ marginTop: '10px', fontSize: '0.85rem', color: '#b91c1c' }}>❌ {r.error}</div>;
            }
            if (r.matchesSaved) {
              return <div style={{ marginTop: '10px', fontSize: '0.85rem', color: '#166534' }}>✅ Genuine code{details}</div>;
            }
            if (r.invoiceNo && sale) {
              return (
                <div style={{ marginTop: '10px', fontSize: '0.85rem', color: '#92400e' }}>
                  ⚠️ Code decodes but does not match the code saved on this invoice{details}
                </div>
              );
            }
            return (
              <div style={{ marginTop: '10px', fontSize: '0.85rem', color: '#b91c1c' }}>
                ❌ No order has this code. Check the digits and try again.
              </div>
            );
          })()}
        </div>
      )}

      <div className="table-wrapper">
        {loading ? (
          <div className="loading-state">Loading sales...</div>
        ) : filtered.length === 0 ? (
          <div className="empty-state"><p>No sales found.</p></div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Date & Time</th>
                <th>User</th>
                <th>Total Qty</th>
                <th>Total Amount</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s, idx) => {
                const totalQty = s.total_quantity || 0;
                // Show created_at (original) to correctly sort and display invoices based on when they were actually created
                const displayDateTime = s.created_at || s.sale_date;
                const saleDateTime = new Date(displayDateTime);
                const isWeb = isWebOrder(s);
                return (
                  <tr
                    key={s.id}
                    ref={idx === selectedIndex ? selectedRowRef : null}
                    onClick={() => handleRowClick(s)}
                    className={`sales-row clickable-row ${idx === selectedIndex ? 'selected-row' : ''} ${isWeb ? 'web-order-row' : ''}`}
                  >
                    <td className="font-bold">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>{s.invoice_no || `INV-${s.id}`}</span>
                        {isWeb && (
                          <span style={{
                            background: '#dbeafe',
                            color: '#1d4ed8',
                            fontSize: '0.68rem',
                            fontWeight: 800,
                            padding: '2px 6px',
                            borderRadius: '4px',
                            letterSpacing: '0.02em',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px'
                          }}>
                            🌐 Web
                          </span>
                        )}
                      </div>
                      {s.web_order_number && (
                        <div style={{ fontSize: '0.74rem', color: '#4338ca', fontWeight: 700, fontFamily: 'monospace', marginTop: '2px' }}>
                          #{s.web_order_number}
                        </div>
                      )}
                    </td>
                    <td>
                      {`${String(saleDateTime.getDate()).padStart(2, '0')}-${String(saleDateTime.getMonth() + 1).padStart(2, '0')}-${saleDateTime.getFullYear()}, ${saleDateTime.toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }).toUpperCase()}`}
                    </td>
                    <td>
                      {isWeb ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 'bold', color: '#0369a1' }}>
                          <span style={{ fontSize: '11px' }}>🌐</span> {s.created_by || 'Online Store'}
                          {(s.receipt_url || (s.notes && s.notes.includes('Receipt:')) || (s.payment_method && s.payment_method.includes('Receipt:'))) && (
                            <span title="Payment Screenshot Attached" style={{ fontSize: '12px', marginLeft: '3px', cursor: 'pointer' }}>📸</span>
                          )}
                        </span>
                      ) : (
                        s.created_by || '—'
                      )}
                    </td>
                    <td className="center-text">{totalQty}</td>
                    <td className="right-text">PKR {Math.round(netAmount(s)).toLocaleString()}</td>
                  </tr>
                );
              })}
              <tr style={{ borderTop: '2px solid #e5e7eb', background: '#f8fafc' }}>
                <td colSpan={3} className="right-text"><strong>Total Sales</strong></td>
                <td className="center-text"><strong>{filtered.reduce((sum, s) => sum + (s.total_quantity || 0), 0)}</strong></td>
                <td className="right-text"><strong>PKR {Math.round(total).toLocaleString()}</strong></td>
              </tr>
            </tbody>
          </table>
        )}
      </div>

      {selectedWebOrder && (
        <WebOrderDetailsModal
          order={selectedWebOrder}
          onClose={() => setSelectedWebOrder(null)}
        />
      )}
    </div>
  );
}

export default React.memo(SalesList, (prev, next) => prev.isActive === next.isActive && prev.currentUser === next.currentUser);
