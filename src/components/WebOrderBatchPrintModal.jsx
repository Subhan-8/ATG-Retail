import React, { useState, useEffect, useMemo } from 'react';
import './WebOrderBatchPrintModal.css';
import { generateA4PackingSlipsHTML } from '../utils/orderLabelGenerator';

const { ipcRenderer } = window.require('electron');

export default function WebOrderBatchPrintModal({ orderIds = [], onClose }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [layout, setLayout] = useState('2-per-page'); // '2-per-page' | '4-per-page' | '1-per-page'
  const [receiptSettings, setReceiptSettings] = useState({});
  const [printers, setPrinters] = useState([]);
  const [selectedPrinter, setSelectedPrinter] = useState('');
  const [printing, setPrinting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  // Load orders with full items, receipt settings, and printers
  useEffect(() => {
    let active = true;

    async function loadData() {
      setLoading(true);
      try {
        // 1. Load receipt settings & printers in parallel
        const [settings, printerList, loadedOrders] = await Promise.all([
          ipcRenderer.invoke('get-receipt-settings').catch(() => ({})),
          ipcRenderer.invoke('get-printers').catch(() => []),
          ipcRenderer.invoke('get-web-orders-batch', orderIds).catch(() => [])
        ]);

        if (!active) return;

        setReceiptSettings(settings || {});
        setPrinters(printerList || []);

        const defaultP = (settings?.a4Printer) ||
          (printerList?.find(p => p.isDefault)?.name) ||
          (printerList?.[0]?.name) || '';
        setSelectedPrinter(defaultP);

        // 2. Generate location QRs for orders that have locationUrl
        const ordersWithQr = await Promise.all(
          (loadedOrders || []).map(async (ord) => {
            if (ord.locationUrl) {
              try {
                const qrRes = await ipcRenderer.invoke('generate-qr-code', ord.locationUrl, { width: 140, margin: 1 });
                if (qrRes && qrRes.success && qrRes.dataUrl) {
                  return { ...ord, locationQr: qrRes.dataUrl };
                }
              } catch (_) { }
            }
            return ord;
          })
        );

        if (active) {
          setOrders(ordersWithQr);
        }
      } catch (err) {
        console.error('Failed to load batch print data:', err);
        if (active) setStatusMessage({ type: 'error', text: 'Failed to load order details: ' + err.message });
      } finally {
        if (active) setLoading(false);
      }
    }

    loadData();

    return () => { active = false; };
  }, [orderIds]);

  // Handle escape key to close
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Generate preview HTML
  const previewHTML = useMemo(() => {
    if (!orders.length) return '';
    return generateA4PackingSlipsHTML(orders, { layout, receiptSettings });
  }, [orders, layout, receiptSettings]);

  const perPage = layout === '4-per-page' ? 4 : layout === '1-per-page' ? 1 : 2;
  const totalPages = Math.ceil(orders.length / perPage);

  // Print A4 slips
  const handlePrintA4 = async (silent = true) => {
    if (!orders.length) return;
    setPrinting(true);
    setStatusMessage(null);
    try {
      const res = await ipcRenderer.invoke('print-receipt', {
        html: previewHTML,
        pageSize: 'A4',
        printer: selectedPrinter || undefined,
        silent: silent,
        copies: 1,
        margins: { marginType: 'printableArea' }
      });

      if (res?.success) {
        setStatusMessage({
          type: 'success',
          text: `✅ ${orders.length} order slip(s) sent to printer (${totalPages} A4 sheet${totalPages === 1 ? '' : 's'})!`
        });
        setTimeout(() => {
          onClose();
        }, 1800);
      } else {
        setStatusMessage({ type: 'error', text: '❌ Print failed: ' + (res?.error || 'Unknown error') });
      }
    } catch (err) {
      setStatusMessage({ type: 'error', text: '❌ Print error: ' + err.message });
    } finally {
      setPrinting(false);
    }
  };

  // Batch Print Thermal Slips (continuous rolls)
  const handlePrintThermalBatch = async () => {
    if (!orders.length) return;
    setPrinting(true);
    setStatusMessage(null);
    try {
      let count = 0;
      for (const ord of orders) {
        const thermalHTML = `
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
            </style>
          </head>
          <body>
            <div class="center header">${receiptSettings.businessName || 'AL-TOUHEED GARMENTS'}</div>
            <div class="center subheader">${receiptSettings.address || ''}</div>
            <div class="center subheader">${receiptSettings.phone || ''}</div>
            <div class="center" style="margin-top: 4px; font-weight: bold; font-size: 13px;">PARCEL PACKING SLIP</div>
            <div class="line"></div>
            <div class="row" style="justify-content: flex-start; gap: 8px;"><span>Order #:</span><span style="font-size: 18px;" class="bold">${ord.orderNumber || ord.web_order_number || ord.invoiceNo}</span></div>
            <div class="row" style="justify-content: flex-start; gap: 8px;"><span>Customer:</span><span class="bold">${ord.customerName || 'Customer'}</span></div>
            ${ord.customerPhone ? `<div class="row" style="justify-content: flex-start; gap: 8px;"><span>Phone:</span><span>${ord.customerPhone}</span></div>` : ''}
            ${ord.address || ord.deliveryAddress ? `<div style="margin: 4px 0; font-size: 13px;"><strong>Address:</strong><br/>${ord.address || ord.deliveryAddress}</div>` : ''}
            ${ord.locationQr ? `
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 4px 0 2px;">
                <div style="flex: 1; text-align: left; font-size: 11px; font-weight: 800; line-height: 1.2;">SCAN FOR MAPS LOCATION</div>
                <img src="${ord.locationQr}" style="width: 55px; height: 55px; flex-shrink: 0; image-rendering: pixelated;" alt="Location QR" />
              </div>
            ` : ''}
            <div class="line-solid"></div>
            <div class="row bold" style="border-bottom: 1px solid #000; padding-bottom: 2px; margin-bottom: 4px;">
              <span style="flex: 1;">Item</span>
              <span class="qty-col">Qty</span>
              <span class="amt-col">Amount</span>
            </div>
            ${(ord.items || []).map(it => `
              <div class="item-row">
                <span class="item-desc-col">${it.itemCode || it.item_code} ${it.description || it.item_description || ''}</span>
                <span class="qty-col">${it.quantity}</span>
                <span class="amt-col bold">${Math.round((it.quantity || 1) * (it.rate || it.sale_rate || 0)).toLocaleString()}</span>
              </div>
            `).join('')}
            <div class="row total-row"><span>Total:</span><span style="font-size: 20px;">PKR ${Math.round(ord.total || ord.net_total || 0).toLocaleString()}</span></div>
            <div class="row" style="justify-content: flex-start; gap: 10px; margin-top: 4px;"><span>Payment:</span><span>${ord.paymentMethod || 'Online'} (${ord.paymentStatus || 'Pending'})</span></div>
            <div class="line"></div>
            <div style="font-size: 14px;" class="center">${receiptSettings.footerText || 'Visit Again!'}</div>
          </body>
          </html>
        `;

        await ipcRenderer.invoke('print-receipt', {
          html: thermalHTML,
          printer: receiptSettings.thermalPrinter || undefined,
          silent: true,
          copies: 1
        });
        count++;
      }

      setStatusMessage({ type: 'success', text: `✅ Printed ${count} thermal slips!` });
      setTimeout(() => { onClose(); }, 1800);
    } catch (err) {
      setStatusMessage({ type: 'error', text: '❌ Thermal print error: ' + err.message });
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div className="wob-overlay" onClick={onClose}>
      <div className="wob-modal" onClick={e => e.stopPropagation()}>
        {/* Modal Topbar */}
        <div className="wob-header">
          <div className="wob-title-wrap">
            <div className="wob-icon-badge">📄</div>
            <div>
              <h3>Print Order Packing Slips</h3>
              <p className="wob-subtitle">
                <strong>{orders.length}</strong> order{orders.length === 1 ? '' : 's'} selected &bull; Ready to print on A4 sheet
              </p>
            </div>
          </div>
          <button className="wob-close-btn" onClick={onClose} title="Close (Esc)">✕</button>
        </div>

        {/* Toolbar: Layout switcher, printer selector, and print buttons */}
        <div className="wob-toolbar">
          <div className="wob-toolbar-left">
            {/* Layout selector */}
            <div className="wob-control-group">
              <label>Slips per A4 Page:</label>
              <div className="wob-pill-group">
                <button
                  type="button"
                  className={`wob-pill-btn ${layout === '2-per-page' ? 'active' : ''}`}
                  onClick={() => setLayout('2-per-page')}
                  title="2 Slips per A4 Page (Recommended for parcel boxes & courier bags)"
                >
                  ✂️ 2 per Page (Half A4)
                </button>
                <button
                  type="button"
                  className={`wob-pill-btn ${layout === '4-per-page' ? 'active' : ''}`}
                  onClick={() => setLayout('4-per-page')}
                  title="4 Slips per A4 Page (2x2 grid compact label format)"
                >
                  🏷️ 4 per Page (Quarter A4)
                </button>
                <button
                  type="button"
                  className={`wob-pill-btn ${layout === '1-per-page' ? 'active' : ''}`}
                  onClick={() => setLayout('1-per-page')}
                  title="1 Large Slip per A4 Page (Full Manifest)"
                >
                  📄 1 per Page (Full A4)
                </button>
              </div>
            </div>

            {/* Printer selector */}
            {printers.length > 0 && (
              <div className="wob-control-group">
                <label>Printer:</label>
                <select
                  className="wob-select"
                  value={selectedPrinter}
                  onChange={e => setSelectedPrinter(e.target.value)}
                >
                  <option value="">Default Office Printer</option>
                  {printers.map(p => (
                    <option key={p.name} value={p.name}>
                      {p.name}{p.isDefault ? ' (Default)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="wob-toolbar-right">
            <button
              type="button"
              className="wob-btn secondary"
              onClick={handlePrintThermalBatch}
              disabled={printing || loading || !orders.length}
              title="Print standard 76mm thermal slip for each order"
            >
              🧾 Thermal Slips (76mm)
            </button>
            <button
              type="button"
              className="wob-btn secondary"
              onClick={() => handlePrintA4(false)}
              disabled={printing || loading || !orders.length}
              title="Open Windows Print Dialog"
            >
              🖨️ System Dialog
            </button>
            <button
              type="button"
              className="wob-btn primary"
              onClick={() => handlePrintA4(true)}
              disabled={printing || loading || !orders.length}
            >
              {printing ? 'Printing...' : `🖨️ Print Slips (A4)`}
            </button>
          </div>
        </div>

        {/* Status Alert Banner */}
        {statusMessage && (
          <div className={`wob-alert ${statusMessage.type}`}>
            {statusMessage.text}
          </div>
        )}

        {/* Live Print Preview Body */}
        <div className="wob-body">
          {loading ? (
            <div className="wob-loading-state">
              <div className="wob-spinner" />
              <p>Preparing {orderIds.length} packing slips & generating map QR codes...</p>
            </div>
          ) : (
            <div className="wob-iframe-container">
              <iframe
                title="A4 Packing Slips Preview"
                srcDoc={previewHTML}
                className="wob-preview-frame"
              />
            </div>
          )}
        </div>

        {/* Modal Footer with Summary */}
        <div className="wob-footer">
          <div className="wob-footer-summary">
            <span>
              <strong>{orders.length}</strong> Order{orders.length === 1 ? '' : 's'} &bull; 
              Layout: <strong>{layout === '2-per-page' ? '2 Slips / A4 Page' : layout === '4-per-page' ? '4 Slips / A4 Page' : '1 Slip / A4 Page'}</strong> &bull; 
              Requires <strong>{totalPages}</strong> A4 Sheet{totalPages === 1 ? '' : 's'}
            </span>
          </div>
          <div className="wob-footer-actions">
            <button type="button" className="wob-btn ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
