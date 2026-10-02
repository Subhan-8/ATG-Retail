import React, { useState, useEffect, useMemo } from 'react';
import './WebOrderDetailsModal.css';

const { ipcRenderer, shell } = window.require('electron');

export default function WebOrderDetailsModal({ order, onClose }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showScreenshotModal, setShowScreenshotModal] = useState(false);
  const [previewProductImage, setPreviewProductImage] = useState(null);
  const [printing, setPrinting] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState('');
  const [liveReceiptUrl, setLiveReceiptUrl] = useState(
    order?.receipt_url ||
    (order?.notes && order.notes.match(/Receipt:\s*([^\s|]+)/i)?.[1]?.trim()) ||
    (order?.payment_method && order.payment_method.match(/Receipt:\s*([^\s|]+)/i)?.[1]?.trim()) ||
    (order?.stripe_payment_id?.startsWith('http') ? order.stripe_payment_id : null)
  );
  const [loadingReceipt, setLoadingReceipt] = useState(false);

  useEffect(() => {
    if (!order) return;
    setLoading(true);
    ipcRenderer.invoke('get-sale-items', order.id).then((loaded) => {
      setItems(loaded || []);
      setLoading(false);
    }).catch((err) => {
      console.error('Failed to load web order items:', err);
      setLoading(false);
    });
  }, [order?.id]);

  // Fetch live receipt screenshot from Supabase if not cached in order
  useEffect(() => {
    if (!order) return;
    const existing = order.receipt_url ||
      (order.notes && order.notes.match(/Receipt:\s*([^\s|]+)/i)?.[1]?.trim()) ||
      (order.payment_method && order.payment_method.match(/Receipt:\s*([^\s|]+)/i)?.[1]?.trim()) ||
      (order.stripe_payment_id?.startsWith('http') ? order.stripe_payment_id : null);

    if (existing) {
      setLiveReceiptUrl(existing);
      return;
    }

    const orderNum = order.web_order_number || (order.notes && (order.notes.match(/#(ATG-[0-9A-Z]+)/i) || order.notes.match(/#([A-Za-z0-9\-_]+)/i))?.[1]);
    if (orderNum || order.id) {
      setLoadingReceipt(true);
      ipcRenderer.invoke('get-web-order-receipt', { webOrderNumber: orderNum, saleId: order.id })
        .then((res) => {
          if (res && res.success && res.receiptUrl) {
            setLiveReceiptUrl(res.receiptUrl);
          }
        })
        .catch((err) => console.error('Error fetching live receipt:', err))
        .finally(() => setLoadingReceipt(false));
    }
  }, [order?.id, order?.web_order_number]);

  // Handle escape key to close
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showScreenshotModal) {
          setShowScreenshotModal(false);
        } else if (previewProductImage) {
          setPreviewProductImage(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showScreenshotModal, previewProductImage, onClose]);

  const meta = useMemo(() => {
    if (!order) return {};
    const notesStr = order.notes || '';
    const deliveryMatch = notesStr.match(/Delivery:\s*([^|]+)/i);
    const emailMatch = notesStr.match(/Email:\s*([^|]+)/i);
    const paymentStatusMatch = notesStr.match(/Payment Status:\s*([^|]+)/i);
    const orderMatch = notesStr.match(/#(ATG-[0-9A-Z]+)/i) || notesStr.match(/#([A-Za-z0-9\-_]+)/i);

    let pmDisplay = order.payment_method || 'Online';
    if (pmDisplay.includes(':')) {
      const parts = pmDisplay.split(':');
      if (parts.length > 1 && !isNaN(parts[parts.length - 1].trim())) {
        pmDisplay = parts.slice(0, -1).join(':').trim();
      }
    }

    const receiptMatch = notesStr.match(/Receipt:\s*([^\s|]+)/i) || (order.payment_method || '').match(/Receipt:\s*([^\s|]+)/i);
    const receiptUrl = liveReceiptUrl || order.receipt_url || (receiptMatch ? receiptMatch[1].trim() : '') || (order.stripe_payment_id?.startsWith('http') ? order.stripe_payment_id : '');

    const orderNumber = order.web_order_number || (orderMatch ? orderMatch[1] : (order.invoice_no || `INV-${order.id}`));
    const isPaid = (paymentStatusMatch && paymentStatusMatch[1].trim().toLowerCase().includes('paid')) ||
      (order.payment_method && !order.payment_method.toLowerCase().includes('cash on delivery') && !order.payment_method.toLowerCase().includes('pending'));

    return {
      orderNumber,
      deliveryAddress: deliveryMatch ? deliveryMatch[1].trim() : '',
      email: emailMatch ? emailMatch[1].trim() : '',
      paymentStatus: paymentStatusMatch ? paymentStatusMatch[1].trim() : (isPaid ? 'Paid' : 'Pending Verification'),
      isPaid,
      paymentMethod: pmDisplay,
      receiptUrl: receiptUrl
    };
  }, [order, liveReceiptUrl]);

  const displayDate = useMemo(() => {
    if (!order) return '';
    const d = new Date(order.created_at || order.sale_date);
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  }, [order]);

  const grandTotal = useMemo(() => {
    if (!order) return 0;
    return Math.max(0, (order.total_amount || 0) + (order.misc_charges || 0) - (order.discount || 0));
  }, [order]);

  const handleCopyAddress = () => {
    if (!meta.deliveryAddress) return;
    navigator.clipboard.writeText(meta.deliveryAddress).then(() => {
      setCopiedMsg('Address Copied!');
      setTimeout(() => setCopiedMsg(''), 2500);
    });
  };

  const handleOpenWhatsApp = (customText) => {
    const rawPhone = (order.customer_phone || '').replace(/\D/g, '');
    if (!rawPhone) return;
    const formattedPhone = rawPhone.startsWith('92')
      ? rawPhone
      : rawPhone.startsWith('0')
        ? '92' + rawPhone.slice(1)
        : rawPhone;

    const defaultMsg = `Assalam-o-Alaikum ${order.customer_name || 'Customer'}! Regarding your Al-Touheed Garments Order #${meta.orderNumber} (Rs. ${Math.round(grandTotal).toLocaleString()}):`;
    const textToSend = encodeURIComponent(customText || defaultMsg);
    const waUrl = `https://wa.me/${formattedPhone}?text=${textToSend}`;

    try {
      shell.openExternal(waUrl);
    } catch (_) {
      window.open(waUrl, '_blank');
    }
  };

  const handlePrintReceipt = async () => {
    setPrinting(true);
    try {
      const receiptSettings = (await ipcRenderer.invoke('get-receipt-settings')) || {};
      const printDate = new Date(order.created_at || order.sale_date);

      const receiptHTML = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8">
          <style>
            @page { margin: 0; size: 76mm auto; }
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body {
              font-family: 'Courier New', Courier, monospace;
              font-weight: 800 !important;
              width: 100%;
              padding: 2mm;
              margin: 0;
              font-size: 14px;
              line-height: 1.2;
              background: white;
              overflow-x: hidden;
              color: #000;
            }
            .center { text-align: center; }
            .bold { font-weight: bold; }
            .header { font-size: 16px; margin-bottom: 4px; font-weight: bold; }
            .subheader { font-size: 14px; margin-bottom: 2px; }
            .line { border-top: 1px dashed #000; margin: 5px 0; }
            .line-solid { border-top: 2px solid #000; margin: 5px 0; }
            .row { display: flex; justify-content: space-between; margin: 2px 0; }
            .item-row { display: flex; align-items: flex-start; gap: 1px; }
            .item-desc-col { flex: 1; font-size: 14px; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
            .qty-col { width: 40px; text-align: center; font-size: 16px; }
            .amt-col { width: 80px; text-align: right; font-size: 16px; }
            .total-row { font-size: 16px; font-weight: bold; margin-top: 10px; border-top: 2px solid #000; padding-top: 5px; }
            .footer { margin-top: 10px; font-size: 15px; }
          </style>
        </head>
        <body>
          <div class="center header">${receiptSettings.businessName || 'AL-TOUHEED GARMENTS'}</div>
          <div class="center subheader">${receiptSettings.address || 'Your Address Here'}</div>
          <div class="center subheader">${receiptSettings.phone || 'Contact: 03XX-XXXXXXX'}</div>
          <div class="center" style="margin-top: 4px; font-weight: bold; font-size: 13px;">ONLINE WEB ORDER / PACKING SLIP</div>
          <div class="line"></div>
          <div class="row" style="justify-content: flex-start; gap: 8px;"><span>Order #:</span><span style="font-size: 18px;" class="bold">${meta.orderNumber}</span></div>
          <div class="row" style="justify-content: flex-start; gap: 8px;"><span>Invoice:</span><span class="bold">${order.invoice_no || `INV-${order.id}`}</span></div>
          <div class="row" style="justify-content: flex-start; gap: 8px;"><span>Date:</span><span>${printDate.toLocaleString('en-GB')}</span></div>
          <div class="row" style="justify-content: flex-start; gap: 8px;"><span>Customer:</span><span class="bold">${order.customer_name || 'Customer'}</span></div>
          ${order.customer_phone ? `<div class="row" style="justify-content: flex-start; gap: 8px;"><span>Phone:</span><span>${order.customer_phone}</span></div>` : ''}
          ${meta.deliveryAddress ? `<div style="margin: 4px 0; font-size: 13px;"><strong>Delivery Address:</strong><br/>${meta.deliveryAddress}</div>` : ''}
          <div class="line-solid"></div>
          <div class="row bold" style="border-bottom: 1px solid #000; padding-bottom: 2px; margin-bottom: 4px;">
            <span style="flex: 1;">Item</span>
            <span class="qty-col">Qty</span>
            <span class="amt-col">Amount</span>
          </div>
          ${items.map(it => `
            <div class="item-row">
              <span class="item-desc-col">${it.item_code} ${it.item_description || ''}</span>
              <span class="qty-col">${it.quantity}</span>
              <span class="amt-col bold">${Math.round(it.quantity * it.sale_rate).toLocaleString()}</span>
            </div>
          `).join('')}
          <div class="row total-row"><span>Total:</span><span style="font-size: 22px;">PKR ${Math.round(grandTotal).toLocaleString()}</span></div>
          <div class="row" style="justify-content: flex-start; gap: 10px; font-weight: bold; font-size: 15px;"><span>Total Items:</span><span>${order.total_quantity || items.reduce((s, i) => s + (i.quantity || 0), 0)}</span></div>
          <div class="row" style="justify-content: flex-start; gap: 10px; margin-top: 4px;"><span>Payment:</span><span>${meta.paymentMethod} (${meta.paymentStatus})</span></div>
          <div class="line"></div>
          <div style="font-size: 18px;" class="center footer">${receiptSettings.footerText || 'Visit Again!'}</div>
          ${receiptSettings.websiteQrCode ? `
            <div class="line"></div>
            <div class="center" style="margin-top: 6px; padding-bottom: 2px;">
              <div style="font-size: 13px; font-weight: 800; letter-spacing: 0.5px; margin-bottom: 3px;">ORDER ONLINE</div>
              <img src="${receiptSettings.websiteQrCode}" style="width: 100px; height: 100px; display: block; margin: 0 auto; image-rendering: pixelated;" alt="Website QR" />
              <div style="font-size: 10.5px; font-weight: bold; margin-top: 4px; word-break: break-all;">${receiptSettings.websiteUrl || 'https://atg-brown.vercel.app/'}</div>
            </div>
          ` : ''}
        </body>
        </html>
      `;

      await ipcRenderer.invoke('print-receipt', receiptHTML);
    } catch (err) {
      console.error('Print error:', err);
      alert('Print failed: ' + err.message);
    } finally {
      setPrinting(false);
    }
  };

  if (!order) return null;

  return (
    <div className="web-order-modal-backdrop" onClick={onClose}>
      <div className="web-order-modal-container" onClick={(e) => e.stopPropagation()}>
        {/* ── Modal Header ── */}
        <div className="web-order-modal-header">
          <div className="web-order-header-left">
            <div className="web-order-icon-badge">🌐</div>
            <div className="web-order-header-info">
              <h3>
                Web Order #{meta.orderNumber}
                <span className={`web-order-status-pill ${meta.isPaid ? 'paid' : 'pending'}`}>
                  {meta.isPaid ? '✓ Paid' : `⏳ ${meta.paymentStatus}`}
                </span>
              </h3>
              <div className="web-order-header-meta">
                <span>🕒 {displayDate}</span>
                <span>•</span>
                <span>Invoice: {order.invoice_no || `INV-${order.id}`}</span>
              </div>
            </div>
          </div>

          <div className="web-order-header-actions">
            <button
              type="button"
              className="btn-web primary"
              onClick={handlePrintReceipt}
              disabled={printing}
              title="Print Thermal Packing Slip / Receipt"
            >
              {printing ? 'Printing...' : '🖨️ Print Slip'}
            </button>
            <button
              type="button"
              className="btn-web close"
              onClick={onClose}
              title="Close (Esc)"
            >
              ✕
            </button>
          </div>
        </div>

        {/* ── Modal Body ── */}
        <div className="web-order-modal-body">
          {/* Top Cards: Customer Info & Payment Details */}
          <div className="web-order-cards-grid">
            {/* Card 1: Customer & Delivery Details */}
            <div className="web-order-info-card">
              <div className="web-order-card-title">
                <span>📍</span> Customer & Delivery Address
              </div>

              <div className="web-order-detail-row">
                <span className="web-order-detail-label">Customer</span>
                <span className="web-order-detail-val" style={{ fontSize: '1rem', fontWeight: 700 }}>
                  {order.customer_name || 'Web Customer'}
                </span>
              </div>

              <div className="web-order-detail-row">
                <span className="web-order-detail-label">Phone</span>
                <div className="web-order-detail-val" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px' }}>
                  <span>{order.customer_phone || '—'}</span>
                  {order.customer_phone && (
                    <button
                      type="button"
                      className="btn-web whatsapp xs"
                      onClick={() => handleOpenWhatsApp()}
                      title="Open WhatsApp Chat"
                    >
                      💬 WhatsApp
                    </button>
                  )}
                </div>
              </div>

              {meta.email && (
                <div className="web-order-detail-row">
                  <span className="web-order-detail-label">Email</span>
                  <span className="web-order-detail-val">{meta.email}</span>
                </div>
              )}

              <div style={{ marginTop: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <span className="web-order-detail-label">Shipping Address</span>
                  {copiedMsg ? (
                    <span style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 700 }}>{copiedMsg}</span>
                  ) : (
                    <button
                      type="button"
                      style={{ background: 'transparent', border: 'none', color: '#0284c7', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                      onClick={handleCopyAddress}
                    >
                      📋 Copy Address
                    </button>
                  )}
                </div>
                <div className="web-order-address-box">
                  <span>{meta.deliveryAddress || 'No delivery address provided in order.'}</span>
                </div>
              </div>
            </div>

            {/* Card 2: Payment Details & Bank Transfer Proof */}
            <div className="web-order-info-card">
              <div className="web-order-card-title">
                <span>💳</span> Payment Information
              </div>

              <div className="web-order-detail-row">
                <span className="web-order-detail-label">Method</span>
                <span className="web-order-detail-val">
                  <strong>{meta.paymentMethod}</strong>
                </span>
              </div>

              <div className="web-order-detail-row">
                <span className="web-order-detail-label">Status</span>
                <span className="web-order-detail-val">
                  <span className={`web-order-status-pill ${meta.isPaid ? 'paid' : 'pending'}`}>
                    {meta.paymentStatus}
                  </span>
                </span>
              </div>

              {order.order_code && (
                <div className="web-order-detail-row">
                  <span className="web-order-detail-label">Confirmation Code</span>
                  <span className="web-order-detail-val">
                    <strong style={{ fontFamily: 'Consolas, monospace', letterSpacing: '1px' }}>{order.order_code}</strong>
                  </span>
                </div>
              )}

              {/* Payment Proof / Receipt Screenshot */}
              {meta.receiptUrl ? (
                <div className="receipt-proof-preview">
                  <div
                    className="receipt-proof-thumb-box"
                    onClick={() => setShowScreenshotModal(true)}
                    title="Click to view full payment screenshot"
                  >
                    <img
                      src={meta.receiptUrl}
                      alt="Payment Proof"
                      className="receipt-proof-thumb"
                    />
                    <div className="receipt-proof-zoom-overlay">
                      <span>🔍 Zoom</span>
                    </div>
                  </div>
                  <div className="receipt-proof-info">
                    <span className="receipt-proof-title">
                      <span>✓</span> Screenshot Attached
                    </span>
                    <div style={{ fontSize: '0.78rem', color: '#334155', fontWeight: 600 }}>
                      Customer uploaded payment transfer proof
                    </div>
                    <div className="receipt-proof-actions">
                      <button
                        type="button"
                        className="btn-web primary xs"
                        onClick={() => setShowScreenshotModal(true)}
                      >
                        🔍 View Fullscreen
                      </button>
                      <button
                        type="button"
                        className="btn-web secondary xs"
                        onClick={() => {
                          try {
                            shell.openExternal(meta.receiptUrl);
                          } catch (_) {
                            window.open(meta.receiptUrl, '_blank');
                          }
                        }}
                      >
                        🌐 Browser
                      </button>
                      {order.customer_phone && (
                        <button
                          type="button"
                          className="btn-web whatsapp xs"
                          onClick={() => {
                            const msg = `Assalam-o-Alaikum ${order.customer_name}! Your payment of Rs. ${Math.round(grandTotal).toLocaleString()} for Order #${meta.orderNumber} has been verified. Your order is confirmed and will be dispatched soon!`;
                            handleOpenWhatsApp(msg);
                          }}
                        >
                          ✓ Confirm via WA
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : loadingReceipt ? (
                <div style={{ marginTop: '12px', padding: '12px', background: '#eff6ff', border: '1.5px solid #bfdbfe', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '1.2rem' }}>⏳</span>
                  <span style={{ fontSize: '0.82rem', color: '#1e40af', fontWeight: 600 }}>Loading payment screenshot from cloud...</span>
                </div>
              ) : (
                <div style={{ marginTop: '12px', padding: '12px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#92400e', marginBottom: '4px' }}>
                    ⚠️ No Payment Screenshot Uploaded
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#78350f' }}>
                    If customer placed a bank transfer order, you can ask them for proof via WhatsApp.
                  </div>
                  {order.customer_phone && (
                    <button
                      type="button"
                      className="btn-web whatsapp xs"
                      style={{ marginTop: '8px' }}
                      onClick={() => {
                        const msg = `Assalam-o-Alaikum ${order.customer_name}! Please share your payment receipt / screenshot for Order #${meta.orderNumber} (Rs. ${Math.round(grandTotal).toLocaleString()}) so we can dispatch your parcel.`;
                        handleOpenWhatsApp(msg);
                      }}
                    >
                      💬 Ask Screenshot on WhatsApp
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Card 3: Ordered Products Table */}
          <div className="web-order-items-card">
            <div className="web-order-card-title">
              <span>📦</span> Ordered Items ({items.length})
            </div>

            {loading ? (
              <div style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>
                Loading items...
              </div>
            ) : items.length === 0 ? (
              <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8' }}>
                No items found for this order.
              </div>
            ) : (
              <table className="web-order-table">
                <thead>
                  <tr>
                    <th style={{ width: '56px' }}>Photo</th>
                    <th>Item Code</th>
                    <th>Description</th>
                    <th className="center">Size</th>
                    <th className="center">Qty</th>
                    <th className="right">Rate (PKR)</th>
                    <th className="right">Amount (PKR)</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => {
                    const lineTotal = (parseFloat(item.sale_rate) || 0) * (parseInt(item.quantity) || 0);
                    const imgSrc = item.image || (item.photo_path && item.photo_path.startsWith('http') ? item.photo_path : null) || item.photo_path;
                    const itemTitle = item.item_description || item.current_description || item.item_code;
                    return (
                      <tr key={item.id || idx}>
                        <td>
                          {imgSrc ? (
                            <div
                              className="web-item-thumb-container"
                              onClick={() => setPreviewProductImage({
                                url: imgSrc,
                                title: itemTitle,
                                code: item.item_code,
                                size: item.size
                              })}
                              title="Click to view bigger image"
                            >
                              <img
                                src={imgSrc}
                                alt={item.item_code}
                                className="web-item-thumb"
                              />
                              <span className="web-item-thumb-zoom-badge">🔍</span>
                            </div>
                          ) : (
                            <div className="web-item-thumb-placeholder">
                              👕
                            </div>
                          )}
                        </td>
                        <td>
                          <span className="web-item-code-badge">{item.item_code}</span>
                        </td>
                        <td style={{ fontWeight: 600 }}>{item.item_description || 'Product'}</td>
                        <td className="center">
                          {item.size ? <span className="web-size-badge">{item.size}</span> : '—'}
                        </td>
                        <td className="center" style={{ fontWeight: 700 }}>
                          {item.quantity}
                        </td>
                        <td className="right">
                          {Math.round(item.sale_rate || 0).toLocaleString()}
                        </td>
                        <td className="right" style={{ fontWeight: 700 }}>
                          {Math.round(lineTotal).toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Card 4: Order Financial Totals */}
          <div className="web-order-totals-card">
            <div className="web-totals-wrap">
              <div className="web-total-line">
                <span>Items Subtotal:</span>
                <span>PKR {Math.round(order.total_amount || 0).toLocaleString()}</span>
              </div>
              {order.misc_charges > 0 && (
                <div className="web-total-line">
                  <span>Delivery Charges:</span>
                  <span>+ PKR {Math.round(order.misc_charges).toLocaleString()}</span>
                </div>
              )}
              {order.discount > 0 && (
                <div className="web-total-line">
                  <span>Discount:</span>
                  <span>- PKR {Math.round(order.discount).toLocaleString()}</span>
                </div>
              )}
              <div className="web-total-line grand">
                <span>Total Amount:</span>
                <span>PKR {Math.round(grandTotal).toLocaleString()}</span>
              </div>
            </div>
          </div>
        </div>

        {/* ── Modal Footer ── */}
        <div className="web-order-modal-footer">
          <div className="web-footer-left">
            <span style={{ fontSize: '0.82rem', color: '#64748b', fontWeight: 600 }}>
              Order #{meta.orderNumber}
            </span>
          </div>
          <div className="web-footer-right">
            <button
              type="button"
              className="btn-web primary"
              onClick={handlePrintReceipt}
              disabled={printing}
            >
              {printing ? 'Printing...' : '🖨️ Print Packing Slip'}
            </button>
            <button
              type="button"
              className="btn-web close"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>
      </div>

      {/* Lightbox Modal for Receipt Screenshot */}
      {showScreenshotModal && meta.receiptUrl && (
        <div className="web-lightbox-overlay" onClick={() => setShowScreenshotModal(false)}>
          <div className="web-lightbox-content" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '1.25rem' }}>📸</span>
                <strong style={{ fontSize: '1.05rem', color: '#0f172a' }}>Payment Screenshot (#{meta.orderNumber})</strong>
                <span className="web-order-status-pill paid" style={{ fontSize: '0.72rem' }}>Verified Attachment</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  className="btn-web secondary xs"
                  onClick={() => {
                    try {
                      shell.openExternal(meta.receiptUrl);
                    } catch (_) {
                      window.open(meta.receiptUrl, '_blank');
                    }
                  }}
                >
                  🌐 Open in Browser
                </button>
                <button
                  type="button"
                  className="btn-web close xs"
                  onClick={() => setShowScreenshotModal(false)}
                >
                  ✕ Close
                </button>
              </div>
            </div>
            <div className="web-lightbox-img-wrapper">
              <img
                src={meta.receiptUrl}
                alt="Payment Screenshot"
                className="web-lightbox-img"
              />
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Modal for Clicked Product Item Photo */}
      {previewProductImage && (
        <div className="web-lightbox-overlay" onClick={() => setPreviewProductImage(null)}>
          <div className="web-lightbox-content" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span className="web-item-code-badge" style={{ fontSize: '0.85rem' }}>{previewProductImage.code}</span>
                <strong style={{ fontSize: '1.05rem', color: '#0f172a' }}>{previewProductImage.title}</strong>
                {previewProductImage.size && <span className="web-size-badge">{previewProductImage.size}</span>}
              </div>
              <button
                type="button"
                className="btn-web close xs"
                onClick={() => setPreviewProductImage(null)}
              >
                ✕ Close
              </button>
            </div>
            <div className="web-lightbox-img-wrapper">
              <img
                src={previewProductImage.url}
                alt={previewProductImage.title}
                className="web-lightbox-img"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
