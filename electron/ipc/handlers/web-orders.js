const { generateOrderCode } = require('../../order-code');
const { updateCloudOrderStatus, queueCloudWork } = require('../../cloud-sync');

/**
 * Web Orders page (src/components/WebOrders.jsx).
 *
 * A website order is a `sales` row with web_order_number set and invoice_no = the order number
 * (ATG-12), imported by processWebOrderToSale() in cloud-sync.js as web_status 'pending':
 *   pending   → its sale_items hold the stock; not in Sales History or reports
 *   confirmed → counted in reports from the confirmation date; customer gets the code
 *   cancelled → sale_items removed (snapshot in cancelled_items) so the stock returns
 * Reports count a sale only when COALESCE(web_status, 'confirmed') = 'confirmed'.
 */
module.exports = function registerWebOrderHandlers(ipcMain, db, saveDatabase, syncStockInstant, { sendOrderConfirmation, notifyShopOrder }) {
  const getSale = (saleId) => {
    const stmt = db.prepare('SELECT * FROM sales WHERE id = ? LIMIT 1');
    stmt.bind([parseInt(saleId, 10)]);
    const row = stmt.step() ? stmt.getAsObject() : null;
    stmt.free();
    return row;
  };

  const localNow = () => {
    const r = db.exec("SELECT datetime('now', 'localtime'), date('now', 'localtime')");
    return { now: r[0].values[0][0], today: r[0].values[0][1] };
  };

  /** Details saved at import (web_details JSON), falling back to the notes of older orders */
  function parseDetails(s) {
    let d = {};
    try { d = JSON.parse(s.web_details || '{}') || {}; } catch (_) { d = {}; }
    const notes = s.notes || '';
    const pick = (re) => (notes.match(re)?.[1] || '').trim();
    const receiptUrl = d.receiptUrl || s.receipt_url ||
      pick(/Receipt:\s*([^\s|]+)/i) || ((s.payment_method || '').match(/Receipt:\s*([^\s|]+)/i)?.[1] || '');
    // "Bank Transfer (Ref: 123): 1650" → "Bank Transfer (Ref: 123)"
    const paymentMethod = String(s.payment_method || '').replace(/:\s*-?\d+(\.\d+)?\s*$/, '').trim();
    return {
      address: d.address ?? pick(/Delivery:\s*([^|]+)/i),
      city: d.city || '',
      locationUrl: d.locationUrl || pick(/Location:\s*([^\s|]+)/i),
      email: d.email || pick(/Email:\s*([^|]+)/i),
      paymentStatus: (d.paymentStatus || pick(/Payment Status:\s*([^|]+)/i)).replace(/_/g, ' '), // pending_verification → pending verification
      receiptUrl,
      paymentMethod,
      // Items the shop no longer had when the order came in (cloud-sync.js findStockConflicts)
      stockConflicts: Array.isArray(d.stockConflicts) ? d.stockConflicts : [],
    };
  }

  const netTotal = (s) => Math.max(0, (s.total_amount || 0) + (s.misc_charges || 0) - (s.discount || 0));

  /** Everything about one web order, for the details window and the emails */
  function loadWebOrder(saleId) {
    const s = getSale(saleId);
    if (!s || !s.web_order_number) return null;

    let items = [];
    if (s.web_status === 'cancelled') {
      try { items = JSON.parse(s.cancelled_items || '[]'); } catch (_) { items = []; }
    } else {
      const stmt = db.prepare('SELECT item_code, item_description, quantity, sale_rate, amount, photo_path FROM sale_items WHERE sale_id = ? ORDER BY id');
      stmt.bind([s.id]);
      while (stmt.step()) items.push(stmt.getAsObject());
      stmt.free();
    }

    return {
      saleId: s.id,
      orderNumber: s.web_order_number,
      invoiceNo: s.invoice_no,
      status: s.web_status || 'confirmed',
      statusAt: s.web_status_at,
      statusBy: s.web_status_by,
      cancelReason: s.web_cancel_reason,
      placedAt: s.created_at,
      orderCode: s.order_code,
      customerName: s.customer_name || 'Online Customer',
      customerPhone: s.customer_phone || '',
      ...parseDetails(s),
      items: items.map((it) => ({
        itemCode: it.item_code,
        description: it.item_description,
        quantity: it.quantity,
        rate: it.sale_rate,
        amount: it.amount ?? (it.quantity * it.sale_rate),
        photo: it.photo_path || null, // the variant photo the customer saw (web URL)
      })),
      subtotal: s.total_amount || 0,
      delivery: s.misc_charges || 0,
      discount: s.discount || 0,
      total: netTotal(s),
    };
  }

  ipcMain.handle('get-web-orders', async () => {
    try {
      const res = db.exec(`
        SELECT s.*, (SELECT COUNT(*) FROM sale_items si WHERE si.sale_id = s.id) AS line_count
        FROM sales s
        WHERE s.web_order_number IS NOT NULL
        ORDER BY s.created_at DESC, s.id DESC
      `);
      const orders = res.length
        ? res[0].values.map((v) => {
          const s = {};
          res[0].columns.forEach((c, i) => { s[c] = v[i]; });
          return { ...s, web_status: s.web_status || 'confirmed', ...parseDetails(s), net_total: netTotal(s) };
        })
        : [];

      // Customers in checkout right now (bank-transfer / card holds, not yet orders)
      const holdsRes = db.exec(`
        SELECT web_order_number, MAX(customer_name), MAX(customer_phone), MIN(expires_at), SUM(quantity), GROUP_CONCAT(item_code, ', ')
        FROM stock_reservations
        WHERE status = 'active' AND datetime(expires_at) > datetime('now')
        GROUP BY web_order_number
        ORDER BY MIN(expires_at)
      `);
      const holds = holdsRes.length
        ? holdsRes[0].values.map(([orderNumber, customerName, customerPhone, expiresAt, quantity, itemCodes]) =>
          ({ orderNumber, customerName, customerPhone, expiresAt, quantity, itemCodes }))
        : [];

      return { orders, holds };
    } catch (err) {
      console.error('[WEB-ORDERS] get-web-orders failed:', err);
      return { orders: [], holds: [], error: err.message };
    }
  });

  // Sidebar badge
  ipcMain.handle('get-web-order-counts', async () => {
    try {
      const r = db.exec("SELECT COUNT(*) FROM sales WHERE web_order_number IS NOT NULL AND web_status = 'pending'");
      return { pending: r.length ? r[0].values[0][0] : 0 };
    } catch (err) {
      return { pending: 0 };
    }
  });

  ipcMain.handle('get-web-order', async (event, saleId) => {
    try {
      return loadWebOrder(saleId);
    } catch (err) {
      console.error('[WEB-ORDERS] get-web-order failed:', err);
      return null;
    }
  });

  ipcMain.handle('confirm-web-order', async (event, { saleId, userName } = {}) => {
    try {
      const s = getSale(saleId);
      if (!s || !s.web_order_number) return { success: false, error: 'Web order not found' };
      const status = s.web_status || 'confirmed';
      if (status === 'confirmed') return { success: false, error: `Order ${s.web_order_number} is already confirmed` };
      if (status === 'cancelled') return { success: false, error: `Order ${s.web_order_number} was cancelled and can't be confirmed` };

      let orderCode = s.order_code;
      let newCode = false;
      if (!orderCode) {
        try {
          orderCode = generateOrderCode(db, String(s.web_order_number).replace(/\D/g, ''), s.created_at);
          newCode = true;
        } catch (codeErr) {
          console.error('[WEB-ORDERS] Could not generate confirmation code:', codeErr.message);
        }
      }

      // Counted in reports from today (the day the shop accepted the payment)
      const { now, today } = localNow();
      db.run(
        "UPDATE sales SET web_status = 'confirmed', web_status_at = ?, web_status_by = ?, sale_date = ?, order_code = COALESCE(order_code, ?), updated_at = ? WHERE id = ?",
        [now, userName || null, today, orderCode || null, now, s.id]
      );
      saveDatabase();
      console.log(`[WEB-ORDERS] ✅ ${s.web_order_number} confirmed by ${userName || 'unknown'} (code ${orderCode || '—'})`);

      // With db: retried automatically if the internet is down right now
      updateCloudOrderStatus(s.web_order_number, { order_status: 'confirmed' }, db);
      if (newCode) updateCloudOrderStatus(s.web_order_number, { confirmation_code: orderCode }, db);

      const order = loadWebOrder(s.id);
      if (orderCode) {
        sendOrderConfirmation({
          orderCode,
          orderNumber: order.orderNumber,
          invoiceNo: order.invoiceNo,
          invoiceDateTime: order.placedAt,
          customerName: order.customerName,
          customerEmail: order.email,
          customerPhone: order.customerPhone,
          totalAmount: order.total,
        })
          .then((status) => {
<<<<<<< HEAD
            // No internet / SMTP issue: resend just email later (WhatsApp is handled by Supabase agent)
            const failed = ['email'].filter((ch) => String(status[ch] || '').startsWith('failed'));
=======
            // No internet / WhatsApp offline: resend just the failed channel(s) later
            const failed = ['email', 'whatsapp'].filter((ch) => String(status[ch] || '').startsWith('failed'));
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
            if (failed.length) queueCloudWork(db, 'customer_code', s.id, { only: failed }, failed.map((ch) => status[ch]).join('; '));
          })
          .catch((err) => {
            console.error('[WEB-ORDERS] Customer confirmation failed:', err.message);
<<<<<<< HEAD
            queueCloudWork(db, 'customer_code', s.id, { only: ['email'] }, err.message);
=======
            queueCloudWork(db, 'customer_code', s.id, { only: ['email', 'whatsapp'] }, err.message);
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
          });
      }
      notifyShopOrder(order, 'confirmed').catch(() => {});

      return { success: true, orderCode, orderNumber: s.web_order_number };
    } catch (err) {
      console.error('[WEB-ORDERS] confirm-web-order failed:', err);
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('cancel-web-order', async (event, { saleId, userName, reason } = {}) => {
    try {
      const s = getSale(saleId);
      if (!s || !s.web_order_number) return { success: false, error: 'Web order not found' };
      if (s.web_status === 'cancelled') return { success: false, error: `Order ${s.web_order_number} is already cancelled` };

      // A return already put some of these items back; removing the sale too would count them twice
      const retStmt = db.prepare('SELECT COUNT(*) AS cnt FROM sales_returns WHERE TRIM(COALESCE(invoice_no, \'\')) IN (?, ?)');
      retStmt.bind([String(s.invoice_no || '').trim(), String(s.web_order_number).trim()]);
      const returns = retStmt.step() ? retStmt.getAsObject().cnt : 0;
      retStmt.free();
      if (returns > 0) {
        return { success: false, error: `Order ${s.web_order_number} has a sales return. Delete that return first, or return the remaining items instead of cancelling.` };
      }

      const items = [];
      const itemsStmt = db.prepare('SELECT * FROM sale_items WHERE sale_id = ? ORDER BY id');
      itemsStmt.bind([s.id]);
      while (itemsStmt.step()) items.push(itemsStmt.getAsObject());
      itemsStmt.free();

      const { now } = localNow();
      db.run(
        "UPDATE sales SET web_status = 'cancelled', web_status_at = ?, web_status_by = ?, web_cancel_reason = ?, cancelled_items = ?, updated_at = ? WHERE id = ?",
        [now, userName || null, (reason || '').trim() || null, JSON.stringify(items), now, s.id]
      );
      // Removing the lines is what returns their stock (stock is computed from sale_items)
      db.run('DELETE FROM sale_items WHERE sale_id = ?', [s.id]);
      db.run("UPDATE stock_reservations SET status = 'cancelled' WHERE web_order_number = ? AND status = 'active'", [s.web_order_number]);
      saveDatabase();
      console.log(`[WEB-ORDERS] ❌ ${s.web_order_number} cancelled by ${userName || 'unknown'} — stock returned for ${items.length} line(s)`);

      const itemCodes = [...new Set(items.map((it) => it.item_code).filter((c) => c && c.toUpperCase() !== 'N'))];
      if (itemCodes.length) {
        syncStockInstant(db, { itemCodes }).catch((err) => console.warn('[WEB-ORDERS] Stock sync after cancel failed:', err.message));
      }
      updateCloudOrderStatus(s.web_order_number, { order_status: 'cancelled' }, db);

      return { success: true, orderNumber: s.web_order_number, restoredLines: items.length };
    } catch (err) {
      console.error('[WEB-ORDERS] cancel-web-order failed:', err);
      return { success: false, error: err.message };
    }
  });

  return { loadWebOrder };
};
