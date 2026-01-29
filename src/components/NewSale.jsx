import React, { useEffect, useMemo, useRef, useState } from 'react';
import './NewSale.css';

const { ipcRenderer } = window.require('electron');

function NewSale({ onExit }) {
  const [invoiceNo, setInvoiceNo] = useState('');
  const [saleDate, setSaleDate] = useState(new Date());
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [items, setItems] = useState([]);
  const [scanCode, setScanCode] = useState('');
  const [scanQty, setScanQty] = useState(1);
  const [message, setMessage] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    const loadInvoice = async () => {
      const inv = await ipcRenderer.invoke('get-next-sale-invoice');
      setInvoiceNo(inv);
    };
    loadInvoice();
    const t = setInterval(() => setSaleDate(new Date()), 1000);
    // autofocus
    setTimeout(() => inputRef.current?.focus(), 0);

    const keyHandler = (e) => {
      if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        onSave();
      }
    };
    // Use document to capture even when inputs are focused
    document.addEventListener('keydown', keyHandler, { capture: true });
    return () => { clearInterval(t); document.removeEventListener('keydown', keyHandler, { capture: true }); };
  }, []);

  const totals = useMemo(() => {
    const sub = items.reduce((s, it) => s + (it.quantity * it.sale_rate), 0);
    return { subTotal: sub, grandTotal: sub };
  }, [items]);

  const addItemByCode = async (code) => {
    const cleaned = String(code || '').trim().toUpperCase();
    if (!cleaned) return;
    const found = await ipcRenderer.invoke('find-item-by-code', cleaned);
    if (!found) {
      setMessage(`Item ${cleaned} not found`);
      return;
    }

    // Check if exists
    setItems(prev => {
      const idx = prev.findIndex(p => p.item_code === cleaned);
      const qtyToAdd = Math.max(1, parseInt(scanQty) || 1);
      if (idx >= 0) {
        const copy = [...prev];
        const newQty = copy[idx].quantity + qtyToAdd;
        if (found.available_stock !== null && found.available_stock !== undefined && newQty > found.available_stock) {
          setMessage(`Only ${found.available_stock} in stock`);
          return prev;
        }
        copy[idx] = { ...copy[idx], quantity: newQty };
        return copy;
      }
      if (found.available_stock !== null && found.available_stock !== undefined && qtyToAdd > found.available_stock) {
        setMessage(`Only ${found.available_stock} in stock`);
        return prev;
      }
      return [
        ...prev,
        {
          product_id: found.product_id,
          item_code: cleaned,
          item_description: found.variant_name || `${found.size}+${found.description} ${found.label}`,
          variant_name: found.variant_name,
          size: found.size,
          sale_rate: Math.round(found.sale_rate || 0),
          product_purchase_rate: Math.round(found.purchase_rate || 0),
          quantity: qtyToAdd,
          available_stock: found.available_stock
        }
      ];
    });
    setScanCode('');
    setScanQty(1);
    setMessage('');
    inputRef.current?.focus();
  };

  const updateQty = (index, qty) => {
    setItems(prev => {
      const copy = [...prev];
      const newQty = Math.max(1, parseInt(qty) || 1);
      if (copy[index].available_stock !== null && copy[index].available_stock !== undefined && newQty > copy[index].available_stock) {
        setMessage(`Only ${copy[index].available_stock} in stock`);
        return prev;
      }
      copy[index] = { ...copy[index], quantity: newQty };
      return copy;
    });
  };

  const removeItem = (index) => {
    setItems(prev => prev.filter((_, i) => i !== index));
  };

  const onSave = async () => {
    if (items.length === 0) { setMessage('Add at least one item'); return; }
    const payload = {
      saleDate: saleDate.toISOString().slice(0,10),
      invoiceNo,
      customerName,
      customerPhone,
      items
    };
    const res = await ipcRenderer.invoke('save-sale', payload);
    if (res?.success) {
      setMessage('Sale saved successfully');
      setItems([]);
      const next = await ipcRenderer.invoke('get-next-sale-invoice');
      setInvoiceNo(next);
      inputRef.current?.focus();
    } else {
      setMessage(res?.error || 'Failed to save');
    }
  };

  const handleScanKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addItemByCode(scanCode);
    }
  };

  return (
    <div className="sale-page">
      <div className="sale-topbar">
        <div className="left">
          <h2 className="title">New Sale</h2>
          <div className="meta">
            <span className="inv">Invoice: <strong>{invoiceNo}</strong></span>
            <span className="dt">{saleDate.toLocaleDateString()} {saleDate.toLocaleTimeString()}</span>
          </div>
        </div>
        <div className="right">
          <button className="btn ghost" onClick={onExit}>Exit</button>
          <button className="btn primary" onClick={onSave}>Save (Ctrl+S)</button>
        </div>
      </div>

      <div className="sale-header">
        <div className="field">
          <label>Customer Name</label>
          <input value={customerName} onChange={e=>setCustomerName(e.target.value)} placeholder="Walk-in" />
        </div>
        <div className="field">
          <label>Customer Phone</label>
          <input value={customerPhone} onChange={e=>setCustomerPhone(e.target.value)} placeholder="03XX-XXXXXXX" />
        </div>
        <div className="scan">
          <label>Scan/Type Item Code</label>
          <div className="scan-row">
            <input 
              ref={inputRef}
              value={scanCode}
              onChange={(e)=>setScanCode(e.target.value)}
              onKeyDown={handleScanKeyDown}
              placeholder="e.g. 10A"
              className="scan-input"
            />
            <input 
              type="number"
              min={1}
              value={scanQty}
              onChange={(e)=>setScanQty(e.target.value)}
              className="qty-input"
            />
            <button className="btn" onClick={()=>addItemByCode(scanCode)}>Add</button>
          </div>
        </div>
      </div>

      {message && <div className="message">{message}</div>}

      <div className="sale-body">
        <table className="sale-table">
          <thead>
            <tr>
              <th style={{width: '90px'}}>Code</th>
              <th>Description</th>
              <th style={{width: '70px'}}>Size</th>
              <th className="right">Rate</th>
              <th style={{width: '100px'}}>Qty</th>
              <th className="right">Amount</th>
              <th style={{width: '50px'}}></th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, idx) => (
              <tr key={it.item_code}>
                <td className="mono">{it.item_code}</td>
                <td>
                  <div className="desc-main">{it.item_description}</div>
                </td>
                <td><span className="badge">{it.size}</span></td>
                <td className="right">PKR {Math.round(it.sale_rate)}</td>
                <td>
                  <input type="number" min={1} value={it.quantity} onChange={e=>updateQty(idx,e.target.value)} className="qty-field" />
                </td>
                <td className="right">PKR {Math.round(it.quantity*it.sale_rate)}</td>
                <td className="center"><button className="btn-icon" onClick={()=>removeItem(idx)}>✖</button></td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={7} className="empty">Scan or type an item code to add.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="sale-footer">
        <div className="totals">
          <div className="row"><span>Subtotal</span><strong>PKR {Math.round(totals.subTotal).toLocaleString()}</strong></div>
          <div className="row grand"><span>Grand Total</span><strong>PKR {Math.round(totals.grandTotal).toLocaleString()}</strong></div>
        </div>
        <div className="actions">
          <button className="btn ghost" onClick={()=>setItems([])}>New</button>
          <button className="btn primary" onClick={onSave}>Save Sale</button>
        </div>
      </div>
    </div>
  );
}

export default NewSale;
