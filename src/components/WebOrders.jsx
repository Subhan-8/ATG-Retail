import React, { useEffect, useMemo, useState } from 'react';
import './WebOrders.css';
import WebOrderDetailsModal from './WebOrderDetailsModal';
import WebOrderBatchPrintModal from './WebOrderBatchPrintModal';
import { useDataVersion } from '../context/DataContext';

const { ipcRenderer } = window.require('electron');

// Website orders arrive as 'pending' (stock held, not in reports). Confirm → customer gets the
// confirmation code and the amount counts in reports from today. Cancel → stock is returned.
const STATUS = {
  pending: { label: 'Pending', icon: '⏳' },
  confirmed: { label: 'Confirmed', icon: '✅' },
  cancelled: { label: 'Cancelled', icon: '✕' },
};
const FILTERS = ['pending', 'confirmed', 'cancelled', 'all'];

const rs = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString()}`;

const toDate = (value) => (value ? new Date(String(value).replace(' ', 'T')) : null);
const fmtDateTime = (value) => {
  const d = toDate(value);
  if (!d || isNaN(d)) return '—';
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
};
const fmtTime = (value) => {
  const d = value ? new Date(value) : null;
  return d && !isNaN(d) ? d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }) : '';
};

function WebOrders({ currentUser, isActive, canManage, onExit }) {
  const salesVersion = useDataVersion('sales');
  const stockVersion = useDataVersion('stock');
  const [orders, setOrders] = useState([]);
  const [holds, setHolds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('pending');
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [selected, setSelected] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  // Multi-order selection for A4 batch label printing
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [showBatchPrint, setShowBatchPrint] = useState(false);

  // Confirmation code checker (moved here from Sales History)
  const [showVerify, setShowVerify] = useState(false);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyResult, setVerifyResult] = useState(null);

  const load = async () => {
    try {
      const res = await ipcRenderer.invoke('get-web-orders');
      setOrders(res?.orders || []);
      setHolds(res?.holds || []);
      // Keep the sidebar badge in step even if the live-update stream is down
      const pending = (res?.orders || []).filter((o) => o.web_status === 'pending').length;
      window.dispatchEvent(new CustomEvent('web-orders-pending', { detail: pending }));
      if (res?.error) setMessage({ type: 'error', text: `❌ ${res.error}` });
    } catch (err) {
      setMessage({ type: 'error', text: `❌ Could not load web orders: ${err.message}` });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isActive) load();
  }, [isActive, salesVersion, stockVersion]);

  // Checkout holds expire on their own; refresh while the page is open
  useEffect(() => {
    if (!isActive) return undefined;
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [isActive]);

  useEffect(() => {
    if (!message) return undefined;
    const t = setTimeout(() => setMessage(null), 9000);
    return () => clearTimeout(t);
  }, [message]);

  // Keep the open details window in step with the list after confirm/cancel
  useEffect(() => {
    if (selected) {
      const fresh = orders.find((o) => o.id === selected.id);
      if (fresh && fresh !== selected) setSelected(fresh);
    }
  }, [orders]);

  const counts = useMemo(() => {
    const c = { pending: 0, confirmed: 0, cancelled: 0, all: orders.length };
    orders.forEach((o) => { c[o.web_status] = (c[o.web_status] || 0) + 1; });
    return c;
  }, [orders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter !== 'all' && o.web_status !== filter) return false;
      if (!q) return true;
      return [o.web_order_number, o.customer_name, o.customer_phone, o.city, o.address, o.order_code, o.invoice_no]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [orders, filter, search]);

  const filteredTotal = filtered.reduce((sum, o) => sum + (o.web_status === 'cancelled' ? 0 : o.net_total), 0);

  const allFilteredSelected = filtered.length > 0 && filtered.every((o) => selectedIds.has(o.id));
  const someFilteredSelected = filtered.some((o) => selectedIds.has(o.id));

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        filtered.forEach((o) => next.delete(o.id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        filtered.forEach((o) => next.add(o.id));
        return next;
      });
    }
  };

  const confirmOrder = async (o) => {
    const clash = (o.stockConflicts || []).length
      ? `⚠️ STOCK CLASH: the shop didn't have enough of ${o.stockConflicts.map((c) => `${c.itemCode} (short ${c.short})`).join(', ')} ` +
        'when this order came in. Check the shelf first.\n\n'
      : '';
    const ok = await ipcRenderer.invoke('show-confirm-dialog', {
      title: 'Confirm web order',
      message:
        clash +
        `Confirm order ${o.web_order_number} from ${o.customer_name || 'the customer'} for ${rs(o.net_total)}?\n\n` +
        'Make sure the payment has been received. The customer will get their confirmation code by email/WhatsApp, ' +
        "and the amount will be added to today's reports.",
      confirmLabel: 'Confirm Order',
      cancelLabel: 'Go Back',
    });
    if (!ok) return;
    setBusyId(o.id);
    try {
      const res = await ipcRenderer.invoke('confirm-web-order', { saleId: o.id, userName: currentUser?.username });
      setMessage(res?.success
        ? { type: 'success', text: `✅ ${o.web_order_number} confirmed.${res.orderCode ? ` Code ${res.orderCode} is being sent to the customer.` : ''}` }
        : { type: 'error', text: `❌ ${res?.error || 'Could not confirm the order'}` });
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: `❌ ${err.message}` });
    } finally {
      setBusyId(null);
    }
  };

  const openCancel = (o) => {
    setCancelReason('');
    setCancelTarget(o);
  };

  const submitCancel = async () => {
    const o = cancelTarget;
    if (!o) return;
    setBusyId(o.id);
    try {
      const res = await ipcRenderer.invoke('cancel-web-order', { saleId: o.id, userName: currentUser?.username, reason: cancelReason });
      setMessage(res?.success
        ? { type: 'success', text: `✅ ${o.web_order_number} cancelled — stock returned for ${res.restoredLines} item line(s).` }
        : { type: 'error', text: `❌ ${res?.error || 'Could not cancel the order'}` });
      if (res?.success) setCancelTarget(null);
      await load();
    } catch (err) {
      setMessage({ type: 'error', text: `❌ ${err.message}` });
    } finally {
      setBusyId(null);
    }
  };

  const runVerify = async () => {
    if (!verifyCode.trim()) return;
    try {
      setVerifyResult(await ipcRenderer.invoke('decode-order-code', verifyCode));
    } catch (err) {
      setVerifyResult({ valid: false, error: err.message });
    }
  };

  const renderVerifyResult = () => {
    const r = verifyResult;
    if (!r) return null;
    if (!r.valid) return <div className="wo-verify-result error">❌ {r.error}</div>;
    const sale = r.sale;
    const order = sale && orders.find((o) => o.id === sale.id);
    const details = sale && (
      <>
        {' — '}<strong>{sale.web_order_number || `Invoice ${sale.invoice_no}`}</strong>
        {sale.customer_name && <> · {sale.customer_name}</>}
        {' · '}{fmtDateTime(sale.created_at || sale.sale_date)}
        {sale.web_status && <> · {STATUS[sale.web_status]?.label || sale.web_status}</>}
        {order && <button className="wo-btn ghost sm" onClick={() => setSelected(order)}>Open</button>}
      </>
    );
    if (r.matchesSaved) return <div className="wo-verify-result ok">✅ Genuine code{details}</div>;
    if (r.invoiceNo && sale) return <div className="wo-verify-result warn">⚠️ Code decodes but does not match the code saved on this order{details}</div>;
    return <div className="wo-verify-result error">❌ No order has this code. Check the digits and try again.</div>;
  };

  return (
    <div className="web-orders">
      <div className="wo-header">
        <div>
          <h2 className="wo-title">Web Orders</h2>
          <p className="wo-subtitle">Orders from the website. Confirm once payment is received; cancelling returns the stock.</p>
        </div>
        <div className="wo-header-actions">
          <div className="wo-search">
            <span>🔍</span>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Order no, customer, phone, city…" />
          </div>
          <button className="wo-btn ghost" onClick={() => { setShowVerify((v) => !v); setVerifyResult(null); }}>🔐 Verify Code</button>
          <button className="wo-btn ghost" onClick={load}>🔄 Refresh</button>
          {onExit && <button className="wo-btn ghost" onClick={onExit}>Exit</button>}
        </div>
      </div>

      {showVerify && (
        <div className="wo-panel">
          <div className="wo-verify-row">
            <strong>Order confirmation code:</strong>
            <input
              autoFocus
              value={verifyCode}
              onChange={(e) => { setVerifyCode(e.target.value); setVerifyResult(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); runVerify(); } }}
              placeholder="Confirmation code"
              inputMode="numeric"
              className="wo-code-input"
            />
            <button className="wo-btn primary sm" onClick={runVerify}>Check</button>
          </div>
          {renderVerifyResult()}
        </div>
      )}

      {message && <div className={`wo-message ${message.type}`}>{message.text}</div>}

      {holds.length > 0 && (
        <div className="wo-holds">
          <span className="wo-holds-title">🛒 In checkout now</span>
          {holds.map((h) => (
            <span key={h.orderNumber} className="wo-hold-chip" title={`Items: ${h.itemCodes}`}>
              <strong>{h.orderNumber}</strong> · {h.customerName || 'Customer'} · {h.quantity} item{h.quantity === 1 ? '' : 's'} held until {fmtTime(h.expiresAt)}
            </span>
          ))}
        </div>
      )}

      {selectedIds.size > 0 && (
        <div className="wo-bulk-bar">
          <div className="wo-bulk-left">
            <span className="wo-bulk-badge">🏷️ <strong>{selectedIds.size}</strong> of {filtered.length} order(s) selected</span>
            <button type="button" className="wo-bulk-link" onClick={toggleSelectAll}>
              {allFilteredSelected ? 'Deselect visible' : `Select all ${filtered.length} visible`}
            </button>
          </div>
          <div className="wo-bulk-right">
            <button
              type="button"
              className="wo-btn primary"
              onClick={() => setShowBatchPrint(true)}
              title="Print multiple packing slips on A4 pages"
            >
              📄 Print Slips (A4)
            </button>
            <button
              type="button"
              className="wo-btn ghost sm"
              onClick={() => setSelectedIds(new Set())}
            >
              ✕ Clear
            </button>
          </div>
        </div>
      )}

      <div className="wo-tabs">
        {FILTERS.map((f) => (
          <button key={f} className={`wo-tab ${filter === f ? 'active' : ''} ${f}`} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : STATUS[f].label}
            <span className="wo-tab-count">{counts[f] || 0}</span>
          </button>
        ))}
      </div>

      <div className="wo-table-wrap">
        {loading ? (
          <div className="wo-empty">Loading web orders…</div>
        ) : filtered.length === 0 ? (
          <div className="wo-empty">
            {filter === 'pending' && !search ? '🎉 No orders waiting for confirmation.' : 'No web orders found.'}
          </div>
        ) : (
          <table className="wo-table">
            <thead>
              <tr>
                <th className="wo-th-check">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    ref={(el) => { if (el) el.indeterminate = !allFilteredSelected && someFilteredSelected; }}
                    onChange={toggleSelectAll}
                    title="Select/Deselect All Visible"
                  />
                </th>
                <th>Order</th>
                <th>Placed</th>
                <th>Customer</th>
                <th>Delivery</th>
                <th className="num">Items</th>
                <th className="num">Total</th>
                <th>Payment</th>
                <th>Status</th>
                {canManage && <th className="actions">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((o) => {
                const st = STATUS[o.web_status] || STATUS.confirmed;
                const busy = busyId === o.id;
                const isSelected = selectedIds.has(o.id);
                return (
                  <tr key={o.id} className={`wo-row ${o.web_status} ${isSelected ? 'selected' : ''}`} onClick={() => setSelected(o)}>
                    <td className="wo-td-check" onClick={(e) => { e.stopPropagation(); toggleSelect(o.id); }}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(o.id)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </td>
                    <td>
                      <div className="wo-order-no">{o.web_order_number}</div>
                      {o.invoice_no && o.invoice_no !== o.web_order_number && <div className="wo-muted">Invoice {o.invoice_no}</div>}
                      {(o.stockConflicts || []).length > 0 && o.web_status !== 'cancelled' && (
                        <div className="wo-clash" title={o.stockConflicts.map((c) => `${c.itemCode}: ordered ${c.ordered}, short by ${c.short}`).join('\n')}>
                          ⚠️ Stock clash
                        </div>
                      )}
                    </td>
                    <td className="wo-nowrap">{fmtDateTime(o.created_at)}</td>
                    <td>
                      <div className="wo-strong">{o.customer_name || 'Online Customer'}</div>
                      <div className="wo-muted">{o.customer_phone || '—'}</div>
                    </td>
                    <td>
                      <div>{o.city || '—'}</div>
                      {o.locationUrl ? <div className="wo-pin">📍 Pinned</div> : <div className="wo-muted">No pin</div>}
                    </td>
                    <td className="num">{o.total_quantity || 0}</td>
                    <td className={`num wo-strong ${o.web_status === 'cancelled' ? 'wo-struck' : ''}`}>{rs(o.net_total)}</td>
                    <td>
                      <div>{o.paymentMethod?.replace(/\s*\|.*$/, '') || 'Online'}</div>
                      {o.receiptUrl ? <div className="wo-pin">📸 Screenshot</div> : <div className="wo-muted">{o.paymentStatus || ''}</div>}
                    </td>
                    <td>
                      <span className={`wo-status ${o.web_status}`}>{st.icon} {st.label}</span>
                      {o.web_status !== 'pending' && o.web_status_at && (
                        <div className="wo-muted">{fmtDateTime(o.web_status_at)}{o.web_status_by ? ` · ${o.web_status_by}` : ''}</div>
                      )}
                    </td>
                    {canManage && (
                      <td className="actions" onClick={(e) => e.stopPropagation()}>
                        {o.web_status === 'pending' && (
                          <>
                            <button className="wo-btn success sm" disabled={busy} onClick={() => confirmOrder(o)}>✓ Confirm</button>
                            <button className="wo-btn danger-ghost sm" disabled={busy} onClick={() => openCancel(o)}>Cancel</button>
                          </>
                        )}
                        {o.web_status === 'confirmed' && (
                          <button className="wo-btn danger-ghost sm" disabled={busy} onClick={() => openCancel(o)}>Cancel</button>
                        )}
                        {o.web_status === 'cancelled' && o.web_cancel_reason && (
                          <span className="wo-muted" title={o.web_cancel_reason}>“{o.web_cancel_reason}”</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={6} className="num">{filtered.length} order{filtered.length === 1 ? '' : 's'}</td>
                <td className="num wo-strong">{rs(filteredTotal)}</td>
                <td colSpan={canManage ? 3 : 2} />
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      {showBatchPrint && (
        <WebOrderBatchPrintModal
          orderIds={Array.from(selectedIds)}
          onClose={() => setShowBatchPrint(false)}
        />
      )}

      {selected && (
        <WebOrderDetailsModal
          order={selected}
          onClose={() => setSelected(null)}
          onConfirm={canManage && selected.web_status === 'pending' ? () => confirmOrder(selected) : undefined}
          onCancelOrder={canManage && selected.web_status !== 'cancelled' ? () => openCancel(selected) : undefined}
          busy={busyId === selected.id}
        />
      )}

      {cancelTarget && (
        <div className="wo-dialog-backdrop" onClick={() => busyId !== cancelTarget.id && setCancelTarget(null)}>
          <div className="wo-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Cancel order {cancelTarget.web_order_number}?</h3>
            <p>
              {cancelTarget.customer_name || 'Customer'} · {rs(cancelTarget.net_total)} · {cancelTarget.total_quantity || 0} item(s)
            </p>
            <ul>
              <li>The items go back into stock (also on the website).</li>
              {cancelTarget.web_status === 'confirmed' && <li>The amount is removed from your reports.</li>}
              <li>The customer is <strong>not</strong> messaged automatically — refund them if they already paid.</li>
            </ul>
            <label htmlFor="wo-cancel-reason">Reason (optional)</label>
            <textarea
              id="wo-cancel-reason"
              autoFocus
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Payment not received"
            />
            <div className="wo-dialog-actions">
              <button className="wo-btn ghost" disabled={busyId === cancelTarget.id} onClick={() => setCancelTarget(null)}>Keep Order</button>
              <button className="wo-btn danger" disabled={busyId === cancelTarget.id} onClick={submitCancel}>
                {busyId === cancelTarget.id ? 'Cancelling…' : 'Cancel Order & Return Stock'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(WebOrders, (prev, next) => prev.isActive === next.isActive && prev.currentUser === next.currentUser && prev.canManage === next.canManage);
