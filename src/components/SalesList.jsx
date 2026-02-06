import React, { useEffect, useMemo, useState } from 'react';
import './SalesList.css';

const { ipcRenderer } = window.require('electron');

function SalesList({ onEditSale, onNewSale, onExit }) {
  const [rows, setRows] = useState([]);
  const [saleItems, setSaleItems] = useState({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => { load(); }, []);

  const load = async () => {
    setLoading(true);
    const data = await ipcRenderer.invoke('get-all-sales');
    setRows(data || []);

    // Load items for each sale to calculate quantities
    const itemsData = {};
    for (const sale of data || []) {
      const items = await ipcRenderer.invoke('get-sale-items', sale.id);
      itemsData[sale.id] = items;
    }
    setSaleItems(itemsData);
    setLoading(false);
  };

  const filtered = useMemo(() => {
    const s = search.toLowerCase();
    return rows.filter(r =>
      (r.invoice_no || '').toLowerCase().includes(s) ||
      (r.customer_name || '').toLowerCase().includes(s)
    );
  }, [rows, search]);

  const total = filtered.reduce((sum, r) => sum + (r.total_amount || 0), 0);

  return (
    <div className="sales-list">
      <div className="dashboard-header">
        <h2 className="title">Sales</h2>
        <div className="header-actions">
          <div className="search-box">
            <span className="search-icon">🔍</span>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by invoice or customer..." className="search-input" />
          </div>
          <button className="btn btn-secondary sm" onClick={load}>🔄 Refresh</button>
          {onNewSale && <button className="btn btn-primary sm" onClick={onNewSale}>+ New Sale</button>}
          {onExit && <button className="btn btn-tertiary sm" onClick={onExit}>Exit</button>}
        </div>
      </div>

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
                <th>Total Qty</th>
                <th>Total Amount</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(s => {
                const items = saleItems[s.id] || [];
                const totalQty = items.reduce((sum, item) => sum + (item.quantity || 0), 0);
                // Show updated_at if exists (edited), otherwise created_at (original)
                const displayDateTime = s.updated_at || s.created_at || s.sale_date;
                const saleDateTime = new Date(displayDateTime);
                return (
                  <tr key={s.id} onClick={() => onEditSale && onEditSale(s)} className="clickable-row">
                    <td className="font-bold">{s.invoice_no || `INV-${s.id}`}</td>
                    <td>
                      {saleDateTime.toLocaleString('en-GB', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                        hour12: true
                      }).toUpperCase()}
                    </td>
                    <td className="center-text">{totalQty}</td>
                    <td className="right-text">PKR {Math.round(s.total_amount || 0).toLocaleString()}</td>
                  </tr>
                );
              })}
              <tr style={{ borderTop: '2px solid #e5e7eb', background: '#f8fafc' }}>
                <td colSpan={2} className="right-text"><strong>Total Sales</strong></td>
                <td className="center-text"><strong>{filtered.reduce((sum, s) => {
                  const items = saleItems[s.id] || [];
                  return sum + items.reduce((itemSum, item) => itemSum + (item.quantity || 0), 0);
                }, 0)}</strong></td>
                <td className="right-text"><strong>PKR {Math.round(total).toLocaleString()}</strong></td>
              </tr>
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export default SalesList;
