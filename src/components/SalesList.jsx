import React, { useEffect, useMemo, useState } from 'react';
import './SalesList.css';

const { ipcRenderer } = window.require('electron');

function SalesList() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => { load(); }, []);

  const load = async () => {
    setLoading(true);
    const data = await ipcRenderer.invoke('get-all-sales');
    setRows(data || []);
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
            <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by invoice or customer..." className="search-input"/>
          </div>
          <button className="btn btn-secondary sm" onClick={load}>🔄 Refresh</button>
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
                <th style={{width:'140px'}}>Invoice</th>
                <th>Date</th>
                <th>Customer</th>
                <th className="right-text">Amount</th>
                <th style={{width:'60px'}}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(s => (
                <tr key={s.id}>
                  <td className="font-bold">{s.invoice_no || `INV-${s.id}`}</td>
                  <td>{new Date(s.sale_date).toLocaleDateString()}</td>
                  <td>{s.customer_name || 'Walk-in'}</td>
                  <td className="right-text">PKR {Math.round(s.total_amount||0).toLocaleString()}</td>
                  <td className="center-text"><button className="btn-icon" title="View">👁️</button></td>
                </tr>
              ))}
              <tr>
                <td colSpan={3} className="right-text"><strong>Total</strong></td>
                <td className="right-text"><strong>PKR {Math.round(total).toLocaleString()}</strong></td>
                <td></td>
              </tr>
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export default SalesList;
