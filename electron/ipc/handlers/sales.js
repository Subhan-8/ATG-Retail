const fs = require('fs');
const path = require('path');
const { BrowserWindow } = require('electron');
const { decodeOrderCode } = require('../../order-code');

module.exports = function registerSalesHandlers(ipcMain, db, saveDatabase, syncStockInstant, { sendInvoiceEmail, sendInvoiceWhatsapp }) {
  // Returns a message per item_code whose requested qty would eat into stock held
  // by an active web checkout reservation. Codes without active holds are skipped.
  const findReservationConflicts = (items) => {
    const requested = {};
    for (const it of items) {
      const code = String(it.item_code || '').trim().toUpperCase();
      if (!code || code === 'N') continue;
      requested[code] = (requested[code] || 0) + (parseFloat(it.quantity) || 0);
    }

    const stmt = db.prepare(`
      SELECT
        (SELECT COALESCE(SUM(quantity), 0) FROM stock_reservations
          WHERE item_code = $c COLLATE NOCASE AND status = 'active' AND datetime(expires_at) > datetime('now')) AS reserved,
        (SELECT COALESCE(SUM(pi.quantity), 0) FROM purchase_items pi INNER JOIN purchases pu ON pi.purchase_id = pu.id
          WHERE pu.is_posted = 1 AND pi.item_code = $c COLLATE NOCASE)
        - (SELECT COALESCE(SUM(quantity), 0) FROM purchase_return_items WHERE item_code = $c COLLATE NOCASE)
        - (SELECT COALESCE(SUM(quantity), 0) FROM sale_items WHERE item_code = $c COLLATE NOCASE)
        + (SELECT COALESCE(SUM(quantity), 0) FROM sales_return_items WHERE item_code = $c COLLATE NOCASE)
        + (SELECT COALESCE(SUM(adjustment_qty), 0) FROM stock_adjustments WHERE item_code = $c COLLATE NOCASE) AS stock
    `);
    const conflicts = [];
    try {
      for (const [code, qty] of Object.entries(requested)) {
        stmt.bind({ $c: code });
        const row = stmt.step() ? stmt.getAsObject() : null;
        stmt.reset();
        if (!row || !(row.reserved > 0)) continue;
        const free = Math.max(0, (row.stock || 0) - row.reserved);
        if (qty > free) conflicts.push(`${code} (${row.reserved} held, ${free} free)`);
      }
    } finally {
      stmt.free();
    }
    return conflicts;
  };

  // Website order confirmation code → invoice no. + date/time, matched against the saved sale
  ipcMain.handle('decode-order-code', async (event, code) => {
    try {
      const decoded = decodeOrderCode(db, code);
      const cols = 'id, invoice_no, sale_date, created_at, customer_name, customer_phone, total_amount, discount, misc_charges, web_order_number, order_code, payment_method, web_status';
      const digits = String(code || '').replace(/\D/g, '');

      // The code saved on the sale is the source of truth (6-digit codes carry no check digits)
      const byCode = db.prepare(`SELECT ${cols} FROM sales WHERE REPLACE(REPLACE(order_code, '-', ''), ' ', '') = ? ORDER BY id DESC LIMIT 1`);
      byCode.bind([digits]);
      let sale = byCode.step() ? byCode.getAsObject() : null;
      byCode.free();
      const matchesSaved = !!sale;
      if (sale) return { ...decoded, valid: true, sale, matchesSaved };
      if (!decoded.valid) return decoded;

      // The code decodes to an order — show it, flagged, even though its saved code differs.
      // Web orders are numbered ATG-12 (older ones carried a numeric sale invoice instead).
      if (decoded.invoiceNo) {
        const byInvoice = db.prepare(`SELECT ${cols} FROM sales WHERE web_order_number = ? OR TRIM(invoice_no) = ? ORDER BY (web_order_number = ?) DESC LIMIT 1`);
        const webNo = `ATG-${decoded.invoiceNo}`;
        byInvoice.bind([webNo, decoded.invoiceNo, webNo]);
        sale = byInvoice.step() ? byInvoice.getAsObject() : null;
        byInvoice.free();
      }

      return { ...decoded, sale, matchesSaved };
    } catch (error) {
      return { valid: false, error: error.message };
    }
  });

  ipcMain.handle('get-next-sale-invoice', async () => {
    try {
      // Get the maximum invoice number from all sales
      // Try to extract numeric value from invoice_no field
      const result = db.exec(`
        SELECT MAX(CAST(invoice_no AS INTEGER)) as max_invoice 
        FROM sales 
        WHERE invoice_no GLOB '[0-9]*'
      `);
  
      let maxInvoice = 0;
      if (result.length > 0 && result[0].values.length > 0 && result[0].values[0][0] !== null) {
        maxInvoice = result[0].values[0][0];
      }
  
      // Return next sequential number
      return String(maxInvoice + 1);
    } catch (error) {
      console.error('Error generating invoice no:', error);
      // Fallback: count all sales and add 1
      try {
        const countResult = db.exec('SELECT COUNT(*) as cnt FROM sales');
        const totalCount = (countResult.length > 0 && countResult[0].values.length > 0) ? (countResult[0].values[0][0] || 0) : 0;
        return String(totalCount + 1);
      } catch (e) {
        return '1';
      }
    }
  });
  
  ipcMain.handle('get-next-sales-return-no', async () => {
    try {
      const result = db.exec(`
        SELECT MAX(CAST(return_no AS INTEGER)) as max_no 
        FROM sales_returns 
        WHERE return_no GLOB '[0-9]*' AND CAST(return_no AS INTEGER) < 1000000
      `);
  
      let maxNo = 0;
      if (result.length > 0 && result[0].values.length > 0 && result[0].values[0][0] !== null) {
        maxNo = result[0].values[0][0];
      }
      return String(maxNo + 1);
    } catch (error) {
      console.error('Error generating sales return no:', error);
      return '1';
    }
  });
  
  ipcMain.handle('get-next-purchase-return-no', async () => {
    try {
      const result = db.exec(`
        SELECT MAX(CAST(return_no AS INTEGER)) as max_no 
        FROM purchase_returns 
        WHERE return_no GLOB '[0-9]*' AND CAST(return_no AS INTEGER) < 1000000
      `);
  
      let maxNo = 0;
      if (result.length > 0 && result[0].values.length > 0 && result[0].values[0][0] !== null) {
        maxNo = result[0].values[0][0];
      }
      return String(maxNo + 1);
    } catch (error) {
      console.error('Error generating purchase return no:', error);
      return '1';
    }
  });
  
  // Print receipt directly to thermal printer or A4 document
  // Print receipt - Testing mode: Window with print dialog | Production mode: Silent thermal/A4 print
  ipcMain.handle('print-receipt', async (event, payload) => {
    try {
      let htmlContent = payload;
      let copies = 1; // Default to 1 copy unless configured
      let deviceName = '';
      let pageSize = undefined;
      let silent = true;
      let margins = { marginType: 'none' };
  
      // If sent as an object (e.g. from Reports, NewSale, WebOrders)
      if (payload && typeof payload === 'object' && payload.html) {
        htmlContent = payload.html;
        if (payload.copies !== undefined) copies = parseInt(payload.copies, 10) || 1;
        if (payload.printer) deviceName = String(payload.printer).trim();
        if (payload.pageSize) pageSize = payload.pageSize;
        if (payload.silent !== undefined) silent = Boolean(payload.silent);
        if (payload.margins) margins = payload.margins;
      } else {
        // Legacy single string payload from NewSale default
        copies = 2;
      }
  
      const win = new BrowserWindow({
        show: !silent,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true
        }
      });
  
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);
  
      const printOpts = {
        silent: silent,
        printBackground: true,
        margins: margins
      };
      if (deviceName) printOpts.deviceName = deviceName;
      if (pageSize) printOpts.pageSize = pageSize;
  
      for (let i = 0; i < copies; i++) {
        await new Promise((resolve) => {
          win.webContents.print(printOpts, (success, errorType) => {
            if (!success) console.error(`Print ${i + 1} failed:`, errorType);
            resolve(success);
          });
        });
      }
  
      setTimeout(() => {
        if (!win.isDestroyed()) win.close();
      }, 1000);
      return { success: true, mode: silent ? 'silent' : 'dialog' };
  
    } catch (error) {
      console.error('Print error:', error);
      return { success: false, error: error.message };
    }
  });
  
    // Helper to resolve product / variant images (URLs, local photos, web/public assets, or catalog fallbacks)
    const resolveProductPhoto = (pPath, desc = '', cat = '') => {
      if (pPath) {
        if (pPath.startsWith('http://') || pPath.startsWith('https://') || pPath.startsWith('data:')) {
          return pPath;
        }
        if (fs.existsSync(pPath)) {
          try {
            const ext = path.extname(pPath).toLowerCase();
            const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
            const buffer = fs.readFileSync(pPath);
            return `data:${mime};base64,${buffer.toString('base64')}`;
          } catch (e) {
            console.error('Error reading item photo', e);
          }
        }
        const webPublicPath = path.join(__dirname, '../web/public', pPath.replace(/^\//, ''));
        if (fs.existsSync(webPublicPath)) {
          try {
            const ext = path.extname(webPublicPath).toLowerCase();
            const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 'image/png';
            const buffer = fs.readFileSync(webPublicPath);
            return `data:${mime};base64,${buffer.toString('base64')}`;
          } catch (e) { }
        }
      }
      // Category / description based fallback for web catalog garments
      const text = `${desc || ''} ${cat || ''}`.toLowerCase();
      let fallbackFile = null;
      if (text.includes('girl') || text.includes('frock') || text.includes('dress') || text.includes('zainab')) {
        fallbackFile = path.join(__dirname, '../web/public/girl_dress.jpg');
      } else if (text.includes('boy') || text.includes('kurta') || text.includes('ad boy') || text.includes('baba')) {
        fallbackFile = path.join(__dirname, '../web/public/boy_kurta.jpg');
      }
      if (fallbackFile && fs.existsSync(fallbackFile)) {
        try {
          const buffer = fs.readFileSync(fallbackFile);
          return `data:image/jpeg;base64,${buffer.toString('base64')}`;
        } catch (e) { }
      }
      return null;
    };
  
    // Find item by item code like "10A"
    ipcMain.handle('find-item-by-code', async (event, itemCode) => {
      try {
        if (!itemCode) return null;
        const stmt = db.prepare(`
        SELECT 
          p.id as product_id,
          p.item_no,
          p.description,
          p.purchase_rate,
          COALESCE(p.is_live, 0) as is_live,
          COALESCE(pv.photo_path, p.photo_path) as photo_path,
          pv.size,
          pv.label,
          pv.value as variant_name,
          COALESCE(pv.sale_rate, p.sale_rate) as sale_rate,
          COALESCE(pv.web_price, p.web_price, pv.sale_rate, p.sale_rate) as web_price,
          COALESCE(pur.total_purchased, 0) - COALESCE(sal.total_sold, 0) - COALESCE(ret.total_returned, 0) + COALESCE(s_ret.total_returned, 0) + COALESCE(adj.total_adjustment, 0) - COALESCE(res.total_reserved, 0) AS available_stock,
          COALESCE(res.total_reserved, 0) as reserved_stock
        FROM product_variants pv
        INNER JOIN products p ON pv.product_id = p.id
        LEFT JOIN (
          SELECT item_code, SUM(quantity) as total_purchased
          FROM purchase_items pi
          INNER JOIN purchases pu ON pi.purchase_id = pu.id
          WHERE pu.is_posted = 1
          GROUP BY item_code
        ) pur ON pur.item_code = pv.item_code
        LEFT JOIN (
          SELECT item_code, SUM(quantity) as total_sold
          FROM sale_items
          GROUP BY item_code
        ) sal ON sal.item_code = pv.item_code
        LEFT JOIN (
          SELECT item_code, SUM(quantity) as total_returned
          FROM purchase_return_items
          GROUP BY item_code
        ) ret ON ret.item_code = pv.item_code
        LEFT JOIN (
          SELECT item_code, SUM(quantity) as total_returned
          FROM sales_return_items
          GROUP BY item_code
        ) s_ret ON s_ret.item_code = pv.item_code
        LEFT JOIN (
          SELECT item_code, SUM(adjustment_qty) as total_adjustment
          FROM stock_adjustments
          GROUP BY item_code
        ) adj ON adj.item_code = pv.item_code
        LEFT JOIN (
          SELECT item_code, SUM(quantity) as total_reserved
          FROM stock_reservations
          WHERE status = 'active' AND datetime(expires_at) > datetime('now')
          GROUP BY item_code
        ) res ON res.item_code = pv.item_code
        WHERE pv.item_code = $code
        LIMIT 1
      `);
        const cleanCode = String(itemCode).trim().toUpperCase();
        stmt.bind({ $code: cleanCode });
        let item = null;
        if (stmt.step()) {
          item = stmt.getAsObject();
          item.image = resolveProductPhoto(item.photo_path, item.description || item.variant_name);
        }
        stmt.free();
  
        if (!item && cleanCode === 'N') {
          let prodRes = db.exec("SELECT id FROM products WHERE item_no = 'N' LIMIT 1;");
          let productId = null;
          if (prodRes && prodRes.length > 0 && prodRes[0].values.length > 0) {
            productId = prodRes[0].values[0][0];
          } else {
            db.run(`
            INSERT INTO products (item_no, description, category, size_range, purchase_rate, sale_rate, packing_quantity, sizing, created_at)
            VALUES ('N', 'Placeholder', 'Boy F/S', 'Zero', 0, 0, 6, 'Zero', datetime('now'))
          `);
            prodRes = db.exec("SELECT id FROM products WHERE item_no = 'N' LIMIT 1;");
            if (prodRes && prodRes.length > 0 && prodRes[0].values.length > 0) {
              productId = prodRes[0].values[0][0];
            }
          }
          if (productId) {
            db.run('DELETE FROM product_variants WHERE product_id = ?', [productId]);
            db.run(`
            INSERT INTO product_variants (product_id, size, label, value, sale_rate, position, item_code)
            VALUES (?, 'Zero', '', 'Zero+', 0, 0, 'N')
          `, [productId]);
            item = {
              product_id: productId,
              item_no: 'N',
              description: 'Placeholder',
              purchase_rate: 0,
              photo_path: null,
              size: 'Zero',
              label: '',
              variant_name: 'Zero+',
              sale_rate: 0,
              available_stock: 0
            };
          }
        }
  
        if (!item) return null;

        // Website activity on this item, for the sale-page alert: checkout holds that are running
        // and website orders still waiting for the shop to confirm them (their stock is taken).
        item.web_activity = [];
        if (cleanCode !== 'N') {
          try {
            const holds = db.prepare(`
              SELECT web_order_number, MAX(customer_name) AS customer_name, SUM(quantity) AS qty, MAX(expires_at) AS expires_at
              FROM stock_reservations
              WHERE UPPER(TRIM(item_code)) = ? AND status = 'active' AND datetime(expires_at) > datetime('now')
              GROUP BY web_order_number
            `);
            holds.bind([cleanCode]);
            while (holds.step()) {
              const h = holds.getAsObject();
              item.web_activity.push({ type: 'hold', orderNumber: h.web_order_number, customerName: h.customer_name || '', quantity: h.qty || 0, expiresAt: h.expires_at });
            }
            holds.free();
            const orders = db.prepare(`
              SELECT s.web_order_number, s.customer_name, SUM(si.quantity) AS qty
              FROM sales s
              INNER JOIN sale_items si ON si.sale_id = s.id
              WHERE s.web_status = 'pending' AND UPPER(TRIM(si.item_code)) = ?
              GROUP BY s.id
            `);
            orders.bind([cleanCode]);
            while (orders.step()) {
              const o = orders.getAsObject();
              item.web_activity.push({ type: 'order', orderNumber: o.web_order_number, customerName: o.customer_name || '', quantity: o.qty || 0 });
            }
            orders.free();
          } catch (webErr) {
            console.warn('[SALES] Web activity lookup failed:', webErr.message);
          }
        }

        if (item.photo_path && fs.existsSync(item.photo_path)) {
          try {
            const buffer = fs.readFileSync(item.photo_path);
            item.image = `data:image/png;base64,${buffer.toString('base64')}`;
          } catch (e) { /* ignore */ }
        }
        // Normalize response: add shorthand fields for frontend consumers
        return {
          ...item,
          found: true,
          productId: item.product_id,
          purchaseRate: item.purchase_rate,
          description: item.variant_name || item.description,
        };
      } catch (error) {
        console.error('Error finding item by code:', error);
        return null;
      }
    });
  
    // Query actual sold rate & web order info for an item (for sales returns)
    ipcMain.handle('get-item-sold-info', async (event, { itemCode, invoiceNo }) => {
      try {
        const cleanCode = String(itemCode || '').trim().toUpperCase();
        const cleanInv = String(invoiceNo || '').trim();
  
        // 1. If invoiceNo is specified, query sale_items for that specific invoice/web order
        if (cleanInv) {
          const invStmt = db.prepare(`
            SELECT si.sale_rate, si.quantity, s.invoice_no, s.web_order_number, s.customer_name, s.notes, s.sale_date
            FROM sale_items si
            JOIN sales s ON si.sale_id = s.id
            WHERE (s.invoice_no = ? OR s.web_order_number = ? OR s.notes LIKE ?)
              AND UPPER(si.item_code) = ?
            -- an exact invoice / order number beats a partial notes match (ATG-1 vs ATG-12)
            ORDER BY (s.invoice_no = ? OR s.web_order_number = ?) DESC, s.id DESC LIMIT 1
          `);
          invStmt.bind([cleanInv, cleanInv, `%${cleanInv}%`, cleanCode, cleanInv, cleanInv]);
          if (invStmt.step()) {
            const row = invStmt.getAsObject();
            invStmt.free();
            const isWeb = Boolean(row.web_order_number || (row.notes && row.notes.toLowerCase().includes('online')));
            const rawCust = String(row.customer_name || '').trim();
            const isWalkIn = !rawCust || rawCust.toLowerCase() === 'walk-in' || rawCust.toLowerCase() === 'walk-in customer';
            return {
              found: true,
              soldRate: row.sale_rate,
              quantity: row.quantity,
              isWebSale: isWeb,
              invoiceNo: row.invoice_no,
              webOrderNumber: row.web_order_number,
              customerName: isWalkIn ? '' : rawCust,
              saleDate: row.sale_date
            };
          }
          invStmt.free();
        }
  
        // 2. If no invoiceNo provided or not found, query the MOST RECENT sale of this item
        const recentStmt = db.prepare(`
          SELECT si.sale_rate, si.quantity, s.invoice_no, s.web_order_number, s.customer_name, s.notes, s.sale_date
          FROM sale_items si
          JOIN sales s ON si.sale_id = s.id
          WHERE UPPER(si.item_code) = ?
          ORDER BY s.id DESC LIMIT 1
        `);
        recentStmt.bind([cleanCode]);
        if (recentStmt.step()) {
          const row = recentStmt.getAsObject();
          recentStmt.free();
          const isWeb = Boolean(row.web_order_number || (row.notes && row.notes.toLowerCase().includes('online')));
          const rawCust = String(row.customer_name || '').trim();
          const isWalkIn = !rawCust || rawCust.toLowerCase() === 'walk-in' || rawCust.toLowerCase() === 'walk-in customer';
          return {
            found: true,
            soldRate: row.sale_rate,
            quantity: row.quantity,
            isWebSale: isWeb,
            invoiceNo: row.invoice_no,
            webOrderNumber: row.web_order_number,
            customerName: isWalkIn ? '' : rawCust,
            saleDate: row.sale_date
          };
        }
        recentStmt.free();
  
        return { found: false, soldRate: null, isWebSale: false };
      } catch (err) {
        console.error('Error getting item sold info:', err);
        return { found: false, error: err.message };
      }
    });
  
    // Save sale with items
    ipcMain.handle('save-sale', async (event, saleData) => {
      try {
        // Migration: Add user_id to sales if not exists (Idempotent)
        try {
          db.exec("ALTER TABLE sales ADD COLUMN user_id INTEGER");
        } catch (e) { /* Column likely exists */ }
  
        const { saleDate, invoiceNo, customerName, customerPhone, items, notes, paymentMethod, discount, miscCharges, userId } = saleData;
        if (!Array.isArray(items) || items.length === 0) {
          return { success: false, error: 'No items to save' };
        }

        // Block selling stock that is on hold in a website checkout (bank transfer or card).
        // The cart check in NewSale only runs when an item is added, so a hold that
        // starts while the bill is open must be caught here.
        const heldConflicts = findReservationConflicts(items);
        if (heldConflicts.length > 0) {
          return {
            success: false,
            error: `Cannot save: ${heldConflicts.join(', ')} on hold in an online checkout. Remove or reduce these items.`
          };
        }

        let normalizedInvoiceNo = String(invoiceNo || '').trim();
  
        // Atomically resolve invoice_no: if the requested number is already taken
        // (race between two PCs that both pulled the same MAX+1), bump to the next
        // available numeric one. IPC handlers are serialized in Node's event loop,
        // so this loop is race-free as long as we don't await between check and INSERT.
        const isNumeric = /^\d+$/.test(normalizedInvoiceNo);
        const invoiceTakenStmt = db.prepare('SELECT 1 FROM sales WHERE TRIM(invoice_no) = $i LIMIT 1');
        const invoiceIsTaken = (candidate) => {
          invoiceTakenStmt.bind({ $i: candidate });
          const taken = invoiceTakenStmt.step();
          invoiceTakenStmt.reset();
          return taken;
        };
  
        if (normalizedInvoiceNo && invoiceIsTaken(normalizedInvoiceNo)) {
          if (isNumeric) {
            // Numeric collision — pick the next free number.
            const maxRes = db.exec(
              "SELECT MAX(CAST(invoice_no AS INTEGER)) FROM sales WHERE invoice_no GLOB '[0-9]*'"
            );
            let next = (maxRes.length && maxRes[0].values[0][0]) ? maxRes[0].values[0][0] + 1 : 1;
            while (invoiceIsTaken(String(next))) next++;
            normalizedInvoiceNo = String(next);
          } else {
            // Non-numeric (manual) duplicate — surface to the user.
            invoiceTakenStmt.free();
            return {
              success: false,
              duplicate: true,
              error: `Invoice ${normalizedInvoiceNo} is already saved`
            };
          }
        }
        invoiceTakenStmt.free();
  
        const totalAmount = items.reduce((sum, i) => sum + (i.quantity * i.sale_rate), 0);
        const totalQuantity = items.reduce((sum, i) => sum + (parseInt(i.quantity) || 0), 0);
        const discountAmount = parseFloat(discount) || 0;
        const miscAmount = parseFloat(miscCharges) || 0;
  
        db.run(`
        INSERT INTO sales (sale_date, invoice_no, customer_name, customer_phone, total_amount, total_quantity, payment_method, notes, discount, misc_charges, user_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
      `, [saleDate || new Date().toISOString().slice(0, 10), normalizedInvoiceNo || '', customerName || '', customerPhone || '', totalAmount, totalQuantity, paymentMethod || 'Cash', notes || '', discountAmount, miscAmount, userId || null]);
  
        const idRes = db.exec('SELECT last_insert_rowid() as id');
        const saleId = idRes[0].values[0][0];
  
        // Insert items
        const insertItem = db.prepare(`
        INSERT INTO sale_items (sale_id, product_id, item_code, item_description, quantity, sale_rate, purchase_rate, amount, profit)
        VALUES ($sale_id, $product_id, $item_code, $desc, $qty, $sale_rate, $purchase_rate, $amount, $profit)
      `);
        for (const it of items) {
          const purchaseRate = Math.round(parseFloat(it.purchase_rate || it.product_purchase_rate || 0));
          const qty = parseInt(it.quantity) || 0;
          const rate = Math.round(parseFloat(it.sale_rate) || 0);
          const amount = qty * rate;
          const profit = qty * (rate - purchaseRate);
          insertItem.run({
            $sale_id: saleId,
            $product_id: it.product_id || null,
            $item_code: it.item_code,
            $desc: it.item_description || it.variant_name || '',
            $qty: qty,
            $sale_rate: rate,
            $purchase_rate: purchaseRate,
            $amount: amount,
            $profit: profit
          });
        }
        insertItem.free();
  
        saveDatabase();
  
        // Instant cloud stock sync for all sold items
        const soldItemCodes = items.map(it => it.item_code).filter(Boolean);
        if (soldItemCodes.length > 0) {
          syncStockInstant(db, { itemCodes: soldItemCodes }).catch(err => {
            console.warn('[CLOUD-SYNC] Failed instant stock sync on save-sale:', err.message);
          });
        }
  
        // Send invoice email if enabled
        // Enrich items with images for PDF
        const enrichedItems = items.map(it => {
          const item = { ...it };
          if (it.product_id) {
            try {
              const productStmt = db.prepare('SELECT photo_path FROM products WHERE id = ?');
              productStmt.bind([it.product_id]);
              if (productStmt.step()) {
                const product = productStmt.getAsObject();
                if (product.photo_path && fs.existsSync(product.photo_path)) {
                  const buffer = fs.readFileSync(product.photo_path);
                  item.image = `data:image/png;base64,${buffer.toString('base64')}`;
                }
              }
              productStmt.free();
            } catch (e) {
              console.error('Error loading product image for email:', e);
            }
          }
          return item;
        });
  
        // Send email asynchronously (don't wait for it)
        sendInvoiceEmail(saleId, {
          invoiceNo: normalizedInvoiceNo,
          saleDate: saleDate || new Date().toISOString().slice(0, 10),
          customerName,
          customerPhone,
          paymentMethod,
          discount: discountAmount
        }, enrichedItems).catch(err => {
          console.error('Failed to send invoice email:', err);
        });
  
        // Send whatsapp asynchronously
        sendInvoiceWhatsapp(saleId, {
          invoiceNo: normalizedInvoiceNo,
          saleDate: saleDate || new Date().toISOString().slice(0, 10),
          customerName,
          customerPhone,
          paymentMethod,
          discount: discountAmount
        }, enrichedItems).catch(err => {
          console.error('Failed to send invoice whatsapp:', err);
        });
  
        return { success: true, saleId, invoiceNo: normalizedInvoiceNo };
      } catch (error) {
        console.error('Error saving sale:', error);
        return { success: false, error: error.message };
      }
    });
  
    ipcMain.handle('delete-sale', async (event, payload) => {
      try {
        const saleId = payload?.id;
        if (!saleId) {
          return { success: false, error: 'Missing sale ID' };
        }
  
        const saleStmt = db.prepare('SELECT id, TRIM(COALESCE(invoice_no, \"\")) AS invoice_no FROM sales WHERE id = ? LIMIT 1');
        saleStmt.bind([saleId]);
        let sale = null;
        if (saleStmt.step()) {
          sale = saleStmt.getAsObject();
        }
        saleStmt.free();
  
        if (!sale) {
          return { success: false, error: 'Sale not found' };
        }
  
        const normalizedInvoiceNo = String(sale.invoice_no || '').trim();
  
        // Safety: if this invoice already has a posted return and this is the only sale row
        // for that invoice number, prevent deletion to avoid stock/report mismatches.
        if (normalizedInvoiceNo) {
          const countSalesStmt = db.prepare('SELECT COUNT(*) AS cnt FROM sales WHERE TRIM(COALESCE(invoice_no, \"\")) = ?');
          countSalesStmt.bind([normalizedInvoiceNo]);
          let sameInvoiceSalesCount = 0;
          if (countSalesStmt.step()) {
            sameInvoiceSalesCount = parseInt(countSalesStmt.getAsObject().cnt || 0);
          }
          countSalesStmt.free();
  
          const countReturnsStmt = db.prepare('SELECT COUNT(*) AS cnt FROM sales_returns WHERE TRIM(COALESCE(invoice_no, \"\")) = ?');
          countReturnsStmt.bind([normalizedInvoiceNo]);
          let linkedReturnsCount = 0;
          if (countReturnsStmt.step()) {
            linkedReturnsCount = parseInt(countReturnsStmt.getAsObject().cnt || 0);
          }
          countReturnsStmt.free();
  
          if (linkedReturnsCount > 0 && sameInvoiceSalesCount <= 1) {
            return {
              success: false,
              error: `Cannot delete invoice ${normalizedInvoiceNo} because sales return records exist. Delete linked return entries first.`
            };
          }
        }
  
        // Collect item codes before deleting from sale_items
        const deletedItemCodes = [];
        const itemCodesStmt = db.prepare('SELECT DISTINCT item_code FROM sale_items WHERE sale_id = ?');
        itemCodesStmt.bind([saleId]);
        while (itemCodesStmt.step()) {
          const c = itemCodesStmt.getAsObject().item_code;
          if (c) deletedItemCodes.push(c);
        }
        itemCodesStmt.free();
  
        db.run('DELETE FROM sale_items WHERE sale_id = ?', [saleId]);
        db.run('DELETE FROM sales WHERE id = ?', [saleId]);
        saveDatabase();
  
        // Instant cloud stock sync to restore stock in Supabase
        if (deletedItemCodes.length > 0) {
          syncStockInstant(db, { itemCodes: deletedItemCodes }).catch(err => {
            console.warn('[CLOUD-SYNC] Failed instant stock sync on delete-sale:', err.message);
          });
        }
  
        return {
          success: true,
          saleId,
          invoiceNo: normalizedInvoiceNo
        };
      } catch (error) {
        console.error('Error deleting sale:', error);
        return { success: false, error: error.message };
      }
    });
  
    // Sales list handlers
    ipcMain.handle('get-all-sales', async () => {
      try {
        const result = db.exec(`
        SELECT s.*, 
          COALESCE(u.username, s.created_by_name, CASE WHEN s.web_order_number IS NOT NULL OR s.notes LIKE '%Online%' THEN (s.customer_name || ' Online') ELSE NULL END) AS created_by 
        FROM sales s 
        LEFT JOIN users u ON s.user_id = u.id 
        WHERE s.web_order_number IS NULL -- website orders live on the Web Orders page
        ORDER BY s.sale_date DESC, s.id DESC
      `);
        if (result.length === 0) return [];
        const cols = result[0].columns;
        return result[0].values.map(v => {
          const row = {}; cols.forEach((c, i) => row[c] = v[i]); return row;
        });
      } catch (e) {
        console.error('Error fetching sales:', e);
        return [];
      }
    });
  
    ipcMain.handle('get-sale-items', async (event, saleId) => {
      try {
        const stmt = db.prepare(`
        SELECT 
          si.*,
          COALESCE(pv.photo_path, p.photo_path, si.photo_path) as photo_path,
          p.category as current_category,
          p.id as current_product_id,
          p.sizing as current_size,
          p.description as current_description,
          p.purchase_rate as current_purchase_rate,
          COALESCE(p.is_live, 0) as is_live,
          p.sale_rate as current_sale_rate,
          pv.value as current_variant_name,
          (
             SELECT 
                COALESCE(purchases.total_purchased, 0) - COALESCE(sales.total_sold, 0) - COALESCE(returns.total_returned, 0) + COALESCE(s_returns.total_returned, 0) + COALESCE(adj.total_adjustment, 0)
             FROM product_variants pv_inner
             JOIN products p_inner ON pv_inner.product_id = p_inner.id
             LEFT JOIN (
               SELECT item_code, SUM(quantity) as total_purchased FROM purchase_items pi JOIN purchases pu ON pi.purchase_id = pu.id WHERE pu.is_posted = 1 GROUP BY item_code
             ) purchases ON purchases.item_code = pv_inner.item_code
             LEFT JOIN (
               SELECT item_code, SUM(quantity) as total_sold FROM sale_items GROUP BY item_code
             ) sales ON sales.item_code = pv_inner.item_code
             LEFT JOIN (
               SELECT item_code, SUM(quantity) as total_returned FROM purchase_return_items GROUP BY item_code
             ) returns ON returns.item_code = pv_inner.item_code
             LEFT JOIN (
               SELECT item_code, SUM(quantity) as total_returned FROM sales_return_items GROUP BY item_code
             ) s_returns ON s_returns.item_code = pv_inner.item_code
             LEFT JOIN (
               SELECT item_code, SUM(adjustment_qty) as total_adjustment FROM stock_adjustments GROUP BY item_code
             ) adj ON adj.item_code = pv_inner.item_code
             WHERE pv_inner.product_id = si.product_id AND pv_inner.item_code = si.item_code
             LIMIT 1
          ) as current_stock
        FROM sale_items si 
        LEFT JOIN products p ON si.product_id = p.id
        LEFT JOIN product_variants pv ON pv.item_code = si.item_code
        WHERE si.sale_id = $id 
        ORDER BY si.id
      `);
        const out = [];
        stmt.bind({ $id: saleId });
        while (stmt.step()) {
          const item = stmt.getAsObject();
  
          // Handle item image (variant photo prioritized, then product photo, web order image, or catalog fallback)
          item.image = resolveProductPhoto(
            item.photo_path,
            item.item_description || item.current_description,
            item.current_category
          );
  
          // Check if this is a placeholder N item
          const isPlaceholderN = item.item_code.toUpperCase() === 'N';
  
          // Merge current product details if available and not placeholder
          if (!isPlaceholderN && item.current_product_id) {
            item.product_id = item.current_product_id;
            item.size = item.current_size;
            item.available_stock = item.current_stock;
            item.product_purchase_rate = item.current_purchase_rate;
            item.current_description_formatted = item.current_variant_name ||
              `${item.current_size} +${item.current_description} ${item.current_label} `;
          }
  
          item.isPlaceholderN = isPlaceholderN;
  
          out.push(item);
        }
        stmt.free();
        return out;
      } catch (e) {
        console.error('Error fetching sale items:', e);
        return [];
      }
    });
  
    ipcMain.handle('update-sale', async (event, saleData) => {
      try {
        const { id, saleDate, invoiceNo, customerName, customerPhone, items, notes, paymentMethod, discount, miscCharges } = saleData;
  
        if (!id) return { success: false, error: 'Missing sale ID' };
        if (!Array.isArray(items) || items.length === 0) {
          return { success: false, error: 'No items to save' };
        }
  
        const totalAmount = items.reduce((sum, i) => sum + (i.quantity * i.sale_rate), 0);
        const totalQuantity = items.reduce((sum, i) => sum + (parseInt(i.quantity) || 0), 0);
        const discountAmount = parseFloat(discount) || 0;
        const miscAmount = parseFloat(miscCharges) || 0;
  
        // Update sale record
        db.run(`
        UPDATE sales 
        SET sale_date = ?, invoice_no = ?, customer_name = ?, customer_phone = ?, total_amount = ?, total_quantity = ?, payment_method = ?, notes = ?, discount = ?, misc_charges = ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
        `, [saleDate, invoiceNo, customerName, customerPhone || '', totalAmount, totalQuantity, paymentMethod, notes || '', discountAmount, miscAmount, id]);
  
        // Delete existing items
        db.run('DELETE FROM sale_items WHERE sale_id = ?', [id]);
  
        // Re-insert items
        const insertItem = db.prepare(`
        INSERT INTO sale_items(sale_id, product_id, item_code, item_description, quantity, sale_rate, purchase_rate, amount, profit)
      VALUES($sale_id, $product_id, $item_code, $desc, $qty, $sale_rate, $purchase_rate, $amount, $profit)
      `);
  
        for (const it of items) {
          const purchaseRate = Math.round(parseFloat(it.purchase_rate || it.product_purchase_rate || 0));
          const qty = parseInt(it.quantity) || 0;
          const rate = Math.round(parseFloat(it.sale_rate) || 0);
          const amount = qty * rate;
          const profit = qty * (rate - purchaseRate);
          insertItem.run({
            $sale_id: id,
            $product_id: it.product_id || null,
            $item_code: it.item_code,
            $desc: it.item_description || it.variant_name || '',
            $qty: qty,
            $sale_rate: rate,
            $purchase_rate: purchaseRate,
            $amount: amount,
            $profit: profit
          });
        }
        insertItem.free();
  
        saveDatabase();

        // Instant cloud stock sync for updated items
        const updatedItemCodes = items.map(it => it.item_code).filter(Boolean);
        if (updatedItemCodes.length > 0) {
          syncStockInstant(db, { itemCodes: updatedItemCodes }).catch(err => {
            console.warn('[CLOUD-SYNC] Failed instant stock sync on update-sale:', err.message);
          });
        }
  
        // Send updated invoice email if enabled
        // Enrich items with images for PDF
        const enrichedItems = items.map(it => {
          const item = { ...it };
          if (it.product_id) {
            try {
              const productStmt = db.prepare('SELECT photo_path FROM products WHERE id = ?');
              productStmt.bind([it.product_id]);
              if (productStmt.step()) {
                const product = productStmt.getAsObject();
                if (product.photo_path && fs.existsSync(product.photo_path)) {
                  const buffer = fs.readFileSync(product.photo_path);
                  item.image = `data:image/png;base64,${buffer.toString('base64')}`;
                }
              }
              productStmt.free();
            } catch (e) {
              console.error('Error loading product image for email:', e);
            }
          }
          return item;
        });
  
        // Send email asynchronously (don't wait for it)
        sendInvoiceEmail(id, {
          invoiceNo,
          saleDate,
          customerName,
          customerPhone,
          paymentMethod,
          discount: discountAmount
        }, enrichedItems).catch(err => {
          console.error('Failed to send updated invoice email:', err);
        });
  
        // Send updated invoice whatsapp
        sendInvoiceWhatsapp(id, {
          invoiceNo,
          saleDate,
          customerName,
          customerPhone,
          paymentMethod,
          discount: discountAmount
        }, enrichedItems).catch(err => {
          console.error('Failed to send updated invoice whatsapp:', err);
        });
  
        return { success: true };
      } catch (error) {
        console.error('Error updating sale:', error);
        return { success: false, error: error.message };
      }
    });
  
  
};
