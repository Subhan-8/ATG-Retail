/**
 * orderLabelGenerator.js
 * Utility to generate printable HTML documents for:
 * 1. Web Order Packing Slips on A4 (multiple slips per single A4 page with cut guides)
 * 2. Web Order Packing Slips on 76mm Thermal Roll
 * 3. Sale Invoices on A4 Sheet (Standard Page)
 * 4. Sale Receipts on 76mm Thermal Roll
 */

const rs = (n) => `PKR ${Math.round(Number(n) || 0).toLocaleString()}`;

const fmtDate = (d) => {
  if (!d) return '—';
  const date = new Date(String(d).replace(' ', 'T'));
  if (isNaN(date.getTime())) return String(d);
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
};

/**
 * Generates an A4 document with multiple packing slips per sheet.
 * @param {Array} orders Array of loaded web orders (with items, delivery info, and optional locationQr)
 * @param {Object} options Configuration options:
 *   - layout: '2-per-page' (default: 2 slips per A4), '4-per-page' (2x2 grid), '1-per-page'
 *   - receiptSettings: Store branding info { businessName, address, phone, websiteUrl, websiteQrCode }
 */
export function generateA4PackingSlipsHTML(orders = [], options = {}) {
  const {
    layout = '2-per-page',
    receiptSettings = {}
  } = options;

  const storeName = receiptSettings.businessName || 'AL-TOUHEED GARMENTS';
  const storePhone = receiptSettings.phone || '03XX-XXXXXXX';
  const storeAddress = receiptSettings.address || '';

  // Determine items per page according to layout
  const perPage = layout === '4-per-page' ? 4 : layout === '1-per-page' ? 1 : 2;

  // Chunk orders into pages
  const pages = [];
  for (let i = 0; i < orders.length; i += perPage) {
    pages.push(orders.slice(i, i + perPage));
  }

  const renderSlipInner = (order, isCompact = false) => {
    const isPaid = (order.paymentStatus || '').toLowerCase().includes('paid') ||
      (order.paymentMethod && !order.paymentMethod.toLowerCase().includes('cash on delivery') && !order.paymentMethod.toLowerCase().includes('pending'));
    const totalAmount = order.total || order.net_total || 0;
    const items = order.items || [];
    const totalQty = items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0) || order.total_quantity || 1;

    // Display max items to prevent overflow depending on layout
    const maxItems = isCompact ? 3 : 5;
    const displayedItems = items.slice(0, maxItems);
    const hiddenCount = items.length - maxItems;

    return `
      <div class="slip-header">
        <div class="slip-brand">
          <div class="slip-brand-title">${storeName}</div>
          <div class="slip-brand-sub">PARCEL PACKING SLIP &bull; DISPATCH LABEL</div>
          ${storePhone ? `<div class="slip-brand-phone">Helpline: ${storePhone}</div>` : ''}
        </div>
        <div class="slip-order-badge">
          <div class="slip-order-num">#${order.orderNumber || order.web_order_number || order.invoiceNo || 'WEB-ORDER'}</div>
          <div class="slip-order-date">${fmtDate(order.placedAt || order.created_at || order.sale_date)}</div>
        </div>
      </div>

      <div class="slip-meta-grid">
        <!-- Recipient Information -->
        <div class="slip-box recipient-box">
          <div class="box-title">DELIVER TO (CUSTOMER)</div>
          <div class="customer-name">${order.customerName || 'Valued Customer'}</div>
          <div class="customer-phone">📞 <strong>${order.customerPhone || '—'}</strong></div>
          <div class="customer-address">
            <strong>Address:</strong> ${order.address || order.deliveryAddress || 'Address not provided'}
            ${order.city ? `<span class="city-tag">${order.city}</span>` : ''}
          </div>
        </div>

        <!-- Payment & Delivery QR -->
        <div class="slip-box payment-qr-box">
          <div class="box-title">PAYMENT & LOCATION</div>
          ${isPaid ? `
            <div class="payment-badge prepaid">
              <div class="badge-tag">PAID ONLINE / PREPAID</div>
              <div class="badge-val">COLLECT: Rs. 0</div>
            </div>
          ` : `
            <div class="payment-badge cod">
              <div class="badge-tag">⚠️ CASH ON DELIVERY</div>
              <div class="badge-val">COLLECT: ${rs(totalAmount)}</div>
            </div>
          `}
          ${order.locationQr ? `
            <div class="location-qr-wrap">
              <img src="${order.locationQr}" class="qr-img" alt="Location QR" />
              <div class="qr-label">Scan for Google Maps Pin</div>
            </div>
          ` : `
            <div class="payment-method-text">Payment: <strong>${order.paymentMethod || 'Cash on Delivery'}</strong></div>
          `}
        </div>
      </div>

      <!-- Packing Items Checklist -->
      <div class="slip-items-section">
        <div class="items-head">
          <span>PACKING ITEMS CHECKLIST (${totalQty} pcs)</span>
          <span>AMOUNT</span>
        </div>
        <table class="slip-items-table">
          <tbody>
            ${displayedItems.map(it => `
              <tr>
                <td class="check-col"><span class="pack-checkbox">&#9633;</span></td>
                <td class="code-col"><strong>${it.itemCode || it.item_code}</strong></td>
                <td class="desc-col">${it.description || it.item_description || ''}</td>
                <td class="qty-col">Qty: <strong>${it.quantity}</strong></td>
                <td class="amt-col">${rs((it.quantity || 1) * (it.rate || it.sale_rate || 0))}</td>
              </tr>
            `).join('')}
            ${hiddenCount > 0 ? `
              <tr class="more-items-row">
                <td colspan="5">+ ${hiddenCount} more item line(s) &bull; Total Pieces: ${totalQty}</td>
              </tr>
            ` : ''}
          </tbody>
        </table>
      </div>

      <div class="slip-footer">
        <div class="slip-footer-left">
          <span>Total Items: <strong>${totalQty}</strong></span>
          ${order.delivery ? `<span>Delivery: <strong>${rs(order.delivery)}</strong></span>` : ''}
          ${order.discount ? `<span>Discount: <strong>-${rs(order.discount)}</strong></span>` : ''}
        </div>
        <div class="slip-footer-right">
          <span>Grand Total: <strong>${rs(totalAmount)}</strong></span>
        </div>
      </div>
    `;
  };

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <title>Web Order Packing Slips</title>
      <style>
        @page {
          size: A4 portrait;
          margin: 6mm 8mm;
        }
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
          font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif;
          color: #0f172a;
          background: #fff;
          font-size: 12px;
          line-height: 1.35;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }

        /* ── Page Containers ── */
        .a4-page {
          width: 100%;
          height: 284mm;
          max-height: 284mm;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          page-break-after: always;
          break-after: page;
          box-sizing: border-box;
          position: relative;
        }
        .a4-page:last-child {
          page-break-after: auto;
          break-after: auto;
        }

        /* ── 2 Slips Per Page Layout ── */
        .slip-half {
          height: 135mm;
          max-height: 135mm;
          border: 2px dashed #0f172a;
          border-radius: 8px;
          padding: 10px 14px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          background: #fff;
          position: relative;
          overflow: hidden;
        }

        .cut-line-horizontal {
          height: 10mm;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 11px;
          font-weight: 700;
          color: #64748b;
          letter-spacing: 1.5px;
          user-select: none;
        }
        .cut-line-horizontal::before,
        .cut-line-horizontal::after {
          content: '';
          flex: 1;
          border-bottom: 2px dashed #94a3b8;
          margin: 0 12px;
        }

        /* ── 4 Slips Per Page Layout (2x2 Grid) ── */
        .a4-page-grid {
          width: 100%;
          height: 284mm;
          max-height: 284mm;
          display: grid;
          grid-template-columns: 1fr 1fr;
          grid-template-rows: 1fr 1fr;
          gap: 6mm;
          page-break-after: always;
          break-after: page;
          box-sizing: border-box;
        }
        .a4-page-grid:last-child {
          page-break-after: auto;
          break-after: auto;
        }
        .slip-quarter {
          height: 136mm;
          max-height: 136mm;
          border: 2px dashed #0f172a;
          border-radius: 6px;
          padding: 8px 10px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          background: #fff;
          overflow: hidden;
          font-size: 11px;
        }

        /* ── 1 Slip Per Page Layout ── */
        .slip-full {
          height: 280mm;
          border: 2.5px dashed #0f172a;
          border-radius: 12px;
          padding: 20px 24px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          background: #fff;
        }

        /* ── Slip Header ── */
        .slip-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          border-bottom: 2px solid #0f172a;
          padding-bottom: 6px;
          margin-bottom: 8px;
        }
        .slip-brand-title {
          font-size: 16px;
          font-weight: 800;
          color: #0f172a;
          letter-spacing: 0.5px;
          text-transform: uppercase;
        }
        .slip-brand-sub {
          font-size: 10px;
          font-weight: 700;
          color: #475569;
          letter-spacing: 0.5px;
        }
        .slip-brand-phone {
          font-size: 10.5px;
          color: #334155;
          margin-top: 2px;
        }
        .slip-order-badge {
          text-align: right;
        }
        .slip-order-num {
          font-size: 18px;
          font-weight: 900;
          color: #0f172a;
          letter-spacing: 0.5px;
        }
        .slip-order-date {
          font-size: 10.5px;
          color: #64748b;
          font-weight: 600;
        }

        /* ── Metadata Two-Column Grid ── */
        .slip-meta-grid {
          display: flex;
          gap: 10px;
          margin-bottom: 8px;
        }
        .slip-box {
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          padding: 6px 10px;
          background: #f8fafc;
        }
        .recipient-box {
          flex: 1.3;
        }
        .payment-qr-box {
          flex: 1;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
        }
        .box-title {
          font-size: 9.5px;
          font-weight: 800;
          color: #64748b;
          letter-spacing: 0.5px;
          text-transform: uppercase;
          margin-bottom: 3px;
        }
        .customer-name {
          font-size: 14px;
          font-weight: 800;
          color: #0f172a;
        }
        .customer-phone {
          font-size: 13px;
          color: #0f172a;
          margin: 2px 0;
        }
        .customer-address {
          font-size: 11.5px;
          color: #334155;
          line-height: 1.3;
        }
        .city-tag {
          display: inline-block;
          background: #0f172a;
          color: #fff;
          font-size: 10px;
          font-weight: 700;
          padding: 1px 6px;
          border-radius: 4px;
          margin-left: 4px;
          text-transform: uppercase;
        }

        /* ── Payment Badges ── */
        .payment-badge {
          padding: 6px 8px;
          border-radius: 6px;
          text-align: center;
          margin-bottom: 4px;
        }
        .payment-badge.cod {
          background: #fef2f2;
          border: 1.5px solid #dc2626;
          color: #991b1b;
        }
        .payment-badge.cod .badge-tag {
          font-size: 10px;
          font-weight: 900;
          letter-spacing: 0.5px;
        }
        .payment-badge.cod .badge-val {
          font-size: 14px;
          font-weight: 900;
          color: #b91c1c;
          margin-top: 1px;
        }
        .payment-badge.prepaid {
          background: #f0fdf4;
          border: 1.5px solid #16a34a;
          color: #166534;
        }
        .payment-badge.prepaid .badge-tag {
          font-size: 10px;
          font-weight: 900;
        }
        .payment-badge.prepaid .badge-val {
          font-size: 13px;
          font-weight: 900;
          color: #15803d;
        }

        .location-qr-wrap {
          display: flex;
          align-items: center;
          gap: 6px;
          background: #fff;
          padding: 3px 6px;
          border: 1px solid #e2e8f0;
          border-radius: 4px;
        }
        .qr-img {
          width: 44px;
          height: 44px;
          image-rendering: pixelated;
        }
        .qr-label {
          font-size: 9px;
          font-weight: 700;
          color: #334155;
          line-height: 1.15;
          text-transform: uppercase;
        }
        .payment-method-text {
          font-size: 11px;
          color: #334155;
        }

        /* ── Items Checklist Table ── */
        .slip-items-section {
          flex: 1;
          display: flex;
          flex-direction: column;
          margin-bottom: 6px;
          overflow: hidden;
        }
        .items-head {
          display: flex;
          justify-content: space-between;
          font-size: 10px;
          font-weight: 800;
          color: #475569;
          border-bottom: 1px solid #cbd5e1;
          padding-bottom: 2px;
          margin-bottom: 3px;
          text-transform: uppercase;
        }
        .slip-items-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 11.5px;
        }
        .slip-items-table tr {
          border-bottom: 1px dashed #e2e8f0;
        }
        .slip-items-table td {
          padding: 3px 4px;
          vertical-align: middle;
        }
        .check-col { width: 18px; text-align: center; font-size: 13px; color: #64748b; }
        .code-col { width: 85px; font-weight: 700; color: #0f172a; white-space: nowrap; }
        .desc-col { color: #334155; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .qty-col { width: 65px; text-align: center; }
        .amt-col { width: 85px; text-align: right; font-weight: 700; color: #0f172a; }
        .more-items-row td {
          text-align: center;
          font-size: 10.5px;
          font-weight: 700;
          color: #64748b;
          padding: 4px 0;
          background: #f8fafc;
        }

        /* ── Slip Footer ── */
        .slip-footer {
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-top: 1.5px solid #0f172a;
          padding-top: 4px;
          font-size: 11.5px;
        }
        .slip-footer-left {
          display: flex;
          gap: 12px;
          color: #475569;
        }
        .slip-footer-right {
          font-size: 13px;
          font-weight: 800;
          color: #0f172a;
        }
      </style>
    </head>
    <body>
      ${pages.map(pageOrders => {
        if (layout === '4-per-page') {
          return `
            <div class="a4-page-grid">
              ${pageOrders.map(o => `<div class="slip-quarter">${renderSlipInner(o, true)}</div>`).join('')}
            </div>
          `;
        }
        if (layout === '1-per-page') {
          return `
            <div class="a4-page">
              <div class="slip-full">${renderSlipInner(pageOrders[0], false)}</div>
            </div>
          `;
        }
        // Default 2-per-page
        return `
          <div class="a4-page">
            <div class="slip-half">${renderSlipInner(pageOrders[0], false)}</div>
            ${pageOrders.length > 1 ? `
              <div class="cut-line-horizontal"><span>✂ CUT HERE FOR SEPARATE PARCEL LABELS</span></div>
              <div class="slip-half">${renderSlipInner(pageOrders[1], false)}</div>
            ` : ''}
          </div>
        `;
      }).join('')}
    </body>
    </html>
  `;
}

/**
 * Generates an A4 Sale Invoice HTML for retail/counter sales
 */
export function generateA4InvoiceHTML(paymentData = {}, invoiceData = {}, receiptSettings = {}) {
  const storeName = receiptSettings.businessName || 'AL-TOUHEED GARMENTS';
  const storePhone = receiptSettings.phone || 'Contact: 03XX-XXXXXXX';
  const storeAddress = receiptSettings.address || 'Your Store Address Here';
  const footerText = receiptSettings.footerText || 'Thank you for shopping with us! Items once sold can be exchanged within 7 days with original receipt.';
  const websiteUrl = receiptSettings.websiteUrl || 'https://atg-brown.vercel.app/';
  const websiteQrCode = receiptSettings.showWebsiteQr !== false ? receiptSettings.websiteQrCode : '';

  const invoiceNo = invoiceData.invoiceNo || paymentData.invoiceNo || 'INV-001';
  const saleDate = invoiceData.saleDate ? new Date(invoiceData.saleDate) : new Date();
  const customerName = invoiceData.customerName || 'Walk-in Customer';
  const customerPhone = invoiceData.customerPhone || '';
  const saleNotes = invoiceData.saleNotes || '';
  const items = invoiceData.items || [];
  const totals = invoiceData.totals || { totalQty: 0, subtotal: 0, grandTotal: 0 };
  const payments = paymentData.payments || [{ method: 'Cash', amount: totals.grandTotal }];
  const change = paymentData.change || 0;
  const discount = Number(invoiceData.discount) || 0;
  const miscCharges = Number(invoiceData.miscCharges) || 0;

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <title>Sale Invoice #${invoiceNo}</title>
      <style>
        @page {
          size: A4 portrait;
          margin: 12mm 15mm;
        }
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
          font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
          color: #0f172a;
          background: #fff;
          font-size: 13px;
          line-height: 1.45;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .inv-wrapper {
          width: 100%;
          min-height: 265mm;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
        }

        /* ── Invoice Header ── */
        .inv-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          border-bottom: 2.5px solid #0f172a;
          padding-bottom: 12px;
          margin-bottom: 14px;
        }
        .brand-name {
          font-size: 24px;
          font-weight: 900;
          color: #0f172a;
          letter-spacing: 0.5px;
          text-transform: uppercase;
        }
        .brand-sub {
          font-size: 12px;
          font-weight: 700;
          color: #475569;
          margin-top: 1px;
        }
        .brand-contact {
          font-size: 12px;
          color: #334155;
          margin-top: 4px;
          line-height: 1.35;
        }
        .inv-title-box {
          text-align: right;
        }
        .inv-badge {
          display: inline-block;
          font-size: 20px;
          font-weight: 900;
          color: #0f172a;
          letter-spacing: 1.5px;
          text-transform: uppercase;
          padding: 4px 14px;
          background: #f1f5f9;
          border: 1px solid #cbd5e1;
          border-radius: 6px;
        }
        .inv-meta-line {
          font-size: 12.5px;
          color: #475569;
          margin-top: 4px;
        }
        .inv-meta-line strong {
          color: #0f172a;
        }

        /* ── Customer / Bill To Card ── */
        .bill-to-card {
          display: flex;
          justify-content: space-between;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 10px 16px;
          margin-bottom: 16px;
        }
        .bill-col { flex: 1; }
        .bill-label {
          font-size: 10.5px;
          font-weight: 800;
          text-transform: uppercase;
          color: #64748b;
          letter-spacing: 0.5px;
          margin-bottom: 3px;
        }
        .bill-name {
          font-size: 16px;
          font-weight: 800;
          color: #0f172a;
        }
        .bill-sub {
          font-size: 12.5px;
          color: #334155;
          margin-top: 2px;
        }

        /* ── Items Table ── */
        .items-table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 16px;
        }
        .items-table th {
          background: #0f172a;
          color: #fff;
          font-size: 12px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          padding: 8px 12px;
          text-align: left;
        }
        .items-table th.center, .items-table td.center { text-align: center; }
        .items-table th.right, .items-table td.right { text-align: right; }
        .items-table td {
          padding: 8px 12px;
          border-bottom: 1px solid #e2e8f0;
          font-size: 13px;
        }
        .items-table tbody tr:nth-child(even) {
          background: #fafbfc;
        }

        /* ── Bottom Section ── */
        .inv-bottom {
          display: flex;
          justify-content: space-between;
          gap: 24px;
          margin-top: 10px;
        }
        .inv-bottom-left {
          flex: 1;
        }
        .payment-box {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 12px 14px;
          margin-bottom: 12px;
        }
        .payment-box-title {
          font-size: 11.5px;
          font-weight: 800;
          color: #475569;
          text-transform: uppercase;
          margin-bottom: 8px;
        }
        .pay-row {
          display: flex;
          justify-content: space-between;
          font-size: 13px;
          margin: 4px 0;
        }
        .pay-row strong {
          color: #0f172a;
        }

        .inv-bottom-right {
          width: 280px;
        }
        .summary-table {
          width: 100%;
          border-collapse: collapse;
        }
        .summary-table td {
          padding: 5px 0;
          font-size: 13px;
        }
        .summary-table tr.grand-row td {
          border-top: 2px solid #0f172a;
          border-bottom: 2px solid #0f172a;
          padding: 10px 0;
          font-size: 18px;
          font-weight: 900;
          color: #0f172a;
        }

        /* ── Footer ── */
        .inv-footer {
          border-top: 1.5px solid #cbd5e1;
          padding-top: 14px;
          margin-top: 24px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 11.5px;
          color: #64748b;
        }
        .footer-qr-wrap {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .footer-qr-img {
          width: 50px;
          height: 50px;
          image-rendering: pixelated;
        }
        .sig-box {
          text-align: right;
        }
        .sig-line {
          display: inline-block;
          width: 170px;
          border-top: 1px solid #0f172a;
          margin-top: 36px;
          text-align: center;
          padding-top: 4px;
          font-size: 11px;
          color: #334155;
          font-weight: 700;
        }
      </style>
    </head>
    <body>
      <div class="inv-wrapper">
        <div>
          <!-- Header -->
          <div class="inv-header">
            <div>
              <div class="brand-name">${storeName}</div>
              <div class="brand-sub">RETAIL & WHOLESALE GARMENTS</div>
              <div class="brand-contact">
                ${storeAddress ? `<div>${storeAddress}</div>` : ''}
                ${storePhone ? `<div>Helpline: ${storePhone}</div>` : ''}
              </div>
            </div>
            <div class="inv-title-box">
              <div class="inv-badge">SALE INVOICE</div>
              <div class="inv-meta-line">Invoice #: <strong>${invoiceNo}</strong></div>
              <div class="inv-meta-line">Date: <strong>${fmtDate(saleDate)}</strong></div>
            </div>
          </div>

          <!-- Bill To Card -->
          <div class="bill-to-card">
            <div class="bill-col">
              <div class="bill-label">BILL TO (CUSTOMER)</div>
              <div class="bill-name">${customerName}</div>
              ${customerPhone ? `<div class="bill-sub">Phone: <strong>${customerPhone}</strong></div>` : ''}
            </div>
            ${saleNotes ? `
              <div class="bill-col" style="text-align: right;">
                <div class="bill-label">NOTES / REMARKS</div>
                <div class="bill-sub">${saleNotes}</div>
              </div>
            ` : ''}
          </div>

          <!-- Items Table -->
          <table class="items-table">
            <thead>
              <tr>
                <th class="center" style="width: 40px;">#</th>
                <th style="width: 140px;">Item Code</th>
                <th>Description</th>
                <th class="center" style="width: 70px;">Qty</th>
                <th class="right" style="width: 100px;">Rate</th>
                <th class="right" style="width: 120px;">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${items.map((it, idx) => `
                <tr>
                  <td class="center" style="color: #64748b;">${idx + 1}</td>
                  <td><strong>${it.item_code}</strong></td>
                  <td>${it.item_description || '—'}</td>
                  <td class="center" style="font-weight: 700;">${it.quantity}</td>
                  <td class="right">${Number(it.sale_rate || 0).toLocaleString()}</td>
                  <td class="right" style="font-weight: 700;">${Math.round(it.quantity * it.sale_rate).toLocaleString()}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <!-- Bottom Section -->
          <div class="inv-bottom">
            <div class="inv-bottom-left">
              <div class="payment-box">
                <div class="payment-box-title">Payment Breakdown</div>
                ${payments.map(p => `
                  <div class="pay-row">
                    <span>${p.method}:</span>
                    <strong>PKR ${Number(p.amount || 0).toLocaleString()}</strong>
                  </div>
                `).join('')}
                ${change > 0 ? `
                  <div class="pay-row" style="border-top: 1px dashed #cbd5e1; padding-top: 4px; margin-top: 4px;">
                    <span>Change Returned:</span>
                    <strong>PKR ${Number(change).toLocaleString()}</strong>
                  </div>
                ` : ''}
              </div>
              <div style="font-size: 11.5px; color: #475569; font-style: italic;">
                ${footerText}
              </div>
            </div>

            <div class="inv-bottom-right">
              <table class="summary-table">
                <tbody>
                  <tr>
                    <td>Items Total:</td>
                    <td class="right" style="font-weight: 700;">PKR ${Math.round(totals.subtotal || totals.grandTotal).toLocaleString()}</td>
                  </tr>
                  ${discount > 0 ? `
                    <tr>
                      <td style="color: #dc2626;">Discount (-):</td>
                      <td class="right" style="color: #dc2626; font-weight: 700;">- PKR ${Math.round(discount).toLocaleString()}</td>
                    </tr>
                  ` : ''}
                  ${miscCharges > 0 ? `
                    <tr>
                      <td>Delivery / Misc:</td>
                      <td class="right" style="font-weight: 700;">+ PKR ${Math.round(miscCharges).toLocaleString()}</td>
                    </tr>
                  ` : ''}
                  <tr class="grand-row">
                    <td>Grand Total:</td>
                    <td class="right">PKR ${Math.round(totals.grandTotal).toLocaleString()}</td>
                  </tr>
                  <tr>
                    <td style="padding-top: 8px; color: #64748b;">Total Pieces:</td>
                    <td class="right" style="padding-top: 8px; font-weight: 700;">${totals.totalQty}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- Footer -->
        <div class="inv-footer">
          <div class="footer-qr-wrap">
            ${websiteQrCode ? `
              <img src="${websiteQrCode}" class="footer-qr-img" alt="Website QR" />
              <div>
                <div style="font-weight: 800; color: #0f172a;">SHOP ONLINE</div>
                <div style="font-size: 10px;">${websiteUrl}</div>
              </div>
            ` : `
              <div>Thank you for choosing ${storeName}!</div>
            `}
          </div>
          <div class="sig-box">
            <div class="sig-line">Authorized Signature</div>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;
}
