const bcrypt = require('bcryptjs');

module.exports = function registerPurchaseHandlers(ipcMain, db, saveDatabase, syncStockInstant) {
  // Purchase Handlers
  ipcMain.handle('save-purchase', async (event, purchaseData) => {
    try {
      const { id, date, invoiceNo, supplier, items, notes, discount, miscCharges } = purchaseData;
  
      // Calculate total
      const itemsTotal = items.reduce((sum, item) => sum + (item.quantity * item.rate), 0);
      const parsedDiscount = parseFloat(discount) || 0;
      const parsedMisc = parseFloat(miscCharges) || 0;
      const totalAmount = itemsTotal + parsedMisc - parsedDiscount;
  
      let purchaseId = id;
  
      if (purchaseId) {
        // Update existing purchase
        db.run(`
          UPDATE purchases 
          SET purchase_date = ?, invoice_no = ?, supplier_name = ?, total_amount = ?, notes = ?, discount = ?, misc_charges = ?
          WHERE id = ?
        `, [date, invoiceNo || '', supplier, totalAmount, notes || '', parsedDiscount, parsedMisc, purchaseId]);
  
        // Remove old items
        db.run('DELETE FROM purchase_items WHERE purchase_id = ?', [purchaseId]);
      } else {
        // Insert new purchase
        db.run(`
          INSERT INTO purchases (purchase_date, invoice_no, supplier_name, total_amount, notes, created_at, discount, misc_charges)
          VALUES (?, ?, ?, ?, ?, datetime('now'), ?, ?)
        `, [date, invoiceNo || '', supplier, totalAmount, notes || '', parsedDiscount, parsedMisc]);
  
        // Get the last inserted ID
        const idResult = db.exec('SELECT last_insert_rowid() as id');
        purchaseId = idResult[0].values[0][0];
      }
  
      // Insert purchase items
      items.forEach(item => {
        const amount = item.quantity * item.rate;
        db.run(`
          INSERT INTO purchase_items (purchase_id, product_id, item_code, item_description, quantity, rate, amount)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [purchaseId, item.productId || null, item.itemNo || '', item.description, item.quantity, item.rate, amount]);
      });
  
      saveDatabase();
  
      return { success: true, purchaseId };
    } catch (error) {
      console.error('Error saving purchase:', error);
      return { success: false, error: error.message };
    }
  });
  
  ipcMain.handle('save-purchase-return', async (event, returnData) => {
    try {
      const { id, date, invoiceNo, supplier, items, notes, returnNo } = returnData;
  
      // Calculate total
      const totalAmount = items.reduce((sum, item) => sum + (item.quantity * item.rate), 0);
  
      let returnId = id;
  
      if (returnId) {
        // Update existing return (only if not posted)
        const checkResult = db.exec('SELECT is_posted FROM purchase_returns WHERE id = ?', [returnId]);
        if (checkResult.length > 0 && checkResult[0].values.length > 0 && checkResult[0].values[0][0] === 1) {
          return { success: false, error: 'Cannot edit posted return' };
        }
  
        db.run(`
          UPDATE purchase_returns 
          SET return_date = ?, invoice_no = ?, supplier_name = ?, total_amount = ?, notes = ?, return_no = ?
          WHERE id = ?
        `, [date, invoiceNo || '', supplier, totalAmount, notes || '', returnNo || null, returnId]);
  
        // Remove old items
        db.run('DELETE FROM purchase_return_items WHERE return_id = ?', [returnId]);
      } else {
        // Insert new return
        db.run(`
          INSERT INTO purchase_returns (return_date, invoice_no, supplier_name, total_amount, notes, is_posted, return_no, created_at)
          VALUES (?, ?, ?, ?, ?, 0, ?, datetime('now'))
        `, [date, invoiceNo || '', supplier, totalAmount, notes || '', returnNo || null]);
  
        // Get the last inserted ID
        const idResult = db.exec('SELECT last_insert_rowid() as id');
        returnId = idResult[0].values[0][0];
      }
  
      // Insert return items
      items.forEach(item => {
        const amount = item.quantity * item.rate;
        db.run(`
          INSERT INTO purchase_return_items (return_id, product_id, item_code, item_description, quantity, rate, amount)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [returnId, item.productId || null, item.itemNo || '', item.description, item.quantity, item.rate, amount]);
      });
  
      saveDatabase();
  
      // Instant cloud stock sync for purchase returned items
      const pretCodes = items.map(it => it.itemCode || it.item_code || it.itemNo).filter(Boolean);
      if (pretCodes.length > 0) {
        syncStockInstant(db, { itemCodes: pretCodes }).catch(err => {
          console.warn('[CLOUD-SYNC] Failed instant stock sync on save-purchase-return:', err.message);
        });
      }
  
      return { success: true, returnId };
    } catch (error) {
      console.error('Error saving purchase return:', error);
      return { success: false, error: error.message };
    }
  });
  
  ipcMain.handle('get-purchase-return-items', async (event, returnId) => {
    try {
      const result = db.exec('SELECT * FROM purchase_return_items WHERE return_id = ?', [returnId]);
      if (result.length === 0) return [];
  
      const columns = result[0].columns;
      const values = result[0].values;
  
      return values.map(row => {
        const item = {};
        columns.forEach((col, index) => {
          item[col] = row[index];
        });
        return item;
      });
    } catch (error) {
      console.error('Error fetching purchase return items:', error);
      return [];
    }
  });
  
  // Get all purchase returns
  ipcMain.handle('get-purchase-returns', async () => {
    try {
      const result = db.exec(`
        SELECT 
          id,
          return_date,
          invoice_no,
          supplier_name,
          total_amount,
          notes,
          is_posted,
          return_no,
          created_at
        FROM purchase_returns 
        ORDER BY return_date DESC, id DESC
      `);
  
      if (result.length === 0) return [];
  
      const columns = result[0].columns;
      const values = result[0].values;
  
      return values.map(row => {
        const obj = {};
        columns.forEach((col, idx) => {
          obj[col] = row[idx];
        });
        return obj;
      });
    } catch (error) {
      console.error('Error fetching purchase returns:', error);
      return [];
    }
  });
  
  // Get single purchase return for editing
  ipcMain.handle('get-purchase-return', async (event, returnId) => {
    try {
      // Get return header
      const headerResult = db.exec('SELECT * FROM purchase_returns WHERE id = ?', [returnId]);
      if (headerResult.length === 0) return null;
  
      const header = {};
      headerResult[0].columns.forEach((col, idx) => {
        header[col] = headerResult[0].values[0][idx];
      });
  
      // Get return items
      const itemsResult = db.exec('SELECT * FROM purchase_return_items WHERE return_id = ?', [returnId]);
      const items = itemsResult.length > 0 ? itemsResult[0].values.map(row => {
        const item = {};
        itemsResult[0].columns.forEach((col, idx) => {
          item[col] = row[idx];
        });
        return item;
      }) : [];
  
      return { ...header, items };
    } catch (error) {
      console.error('Error fetching purchase return:', error);
      return null;
    }
  });
  
  // Post purchase returns (batch)
  ipcMain.handle('post-purchase-returns', async (event, { start, end }) => {
    try {
      db.run('UPDATE purchase_returns SET is_posted = 1 WHERE id >= ? AND id <= ?',
        [Math.min(start, end), Math.max(start, end)]);
      saveDatabase();
      return { success: true };
    } catch (error) {
      console.error('Error posting returns:', error);
      return { success: false, error: error.message };
    }
  });
  
  // Delete purchase return
  ipcMain.handle('delete-purchase-return', async (event, returnId) => {
    try {
      // Check if posted
      const checkResult = db.exec('SELECT is_posted FROM purchase_returns WHERE id = ?', [returnId]);
      if (checkResult.length > 0 && checkResult[0].values.length > 0 && checkResult[0].values[0][0] === 1) {
        return { success: false, error: 'Cannot delete posted return' };
      }
  
      // Collect item codes before deletion
      const delRetCodes = [];
      const pretStmt = db.prepare('SELECT DISTINCT item_code FROM purchase_return_items WHERE return_id = ?');
      pretStmt.bind([returnId]);
      while (pretStmt.step()) {
        const c = pretStmt.getAsObject().item_code;
        if (c) delRetCodes.push(c);
      }
      pretStmt.free();
  
      db.run('DELETE FROM purchase_return_items WHERE return_id = ?', [returnId]);
      db.run('DELETE FROM purchase_returns WHERE id = ?', [returnId]);
      saveDatabase();
  
      // Instant cloud stock sync
      if (delRetCodes.length > 0) {
        syncStockInstant(db, { itemCodes: delRetCodes }).catch(err => {
          console.warn('[CLOUD-SYNC] Failed instant stock sync on delete-purchase-return:', err.message);
        });
      }
  
      return { success: true };
    } catch (error) {
      console.error('Error deleting return:', error);
      return { success: false, error: error.message };
    }
  });
  
  // --- Sales Returns ---
  
  // Get returnable quantity for an item (sold qty - already returned qty)
  ipcMain.handle('get-returnable-quantity', async (event, itemCode) => {
    try {
      const cleanCode = String(itemCode).trim().toUpperCase();
  
      // Get total sold quantity
      const soldStmt = db.prepare(`
        SELECT COALESCE(SUM(quantity), 0) as total_sold 
        FROM sale_items 
        WHERE item_code = $code
      `);
      soldStmt.bind({ $code: cleanCode });
      let totalSold = 0;
      if (soldStmt.step()) {
        totalSold = soldStmt.getAsObject().total_sold;
      }
      soldStmt.free();
  
      // Get total already returned quantity
      const returnedStmt = db.prepare(`
        SELECT COALESCE(SUM(quantity), 0) as total_returned 
        FROM sales_return_items 
        WHERE item_code = $code
      `);
      returnedStmt.bind({ $code: cleanCode });
      let totalReturned = 0;
      if (returnedStmt.step()) {
        totalReturned = returnedStmt.getAsObject().total_returned;
      }
      returnedStmt.free();
  
      const returnable = totalSold - totalReturned;
      return {
        totalSold,
        totalReturned,
        returnable: Math.max(0, returnable)
      };
    } catch (error) {
      console.error('Error getting returnable quantity:', error);
      return { totalSold: 0, totalReturned: 0, returnable: 0 };
    }
  });
  
  // Check if an item has been sold (exists in sale_items)
  ipcMain.handle('check-item-was-sold', async (event, itemCode) => {
    try {
      const stmt = db.prepare(`
        SELECT COUNT(*) as count 
        FROM sale_items 
        WHERE item_code = $code
      `);
      stmt.bind({ $code: String(itemCode).trim().toUpperCase() });
      let wasSold = false;
      if (stmt.step()) {
        const result = stmt.getAsObject();
        wasSold = result.count > 0;
      }
      stmt.free();
      return wasSold;
    } catch (error) {
      console.error('Error checking if item was sold:', error);
      return false;
    }
  });
  
  ipcMain.handle('save-sales-return', async (event, returnData) => {
    try {
      // Migration safeguards for sales_returns and sales_return_items
      try { db.exec("ALTER TABLE sales_returns ADD COLUMN user_id INTEGER"); } catch (e) {}
      try { db.exec("ALTER TABLE sales_returns ADD COLUMN is_open_return INTEGER DEFAULT 0"); } catch (e) {}
      try { db.exec("ALTER TABLE sales_return_items ADD COLUMN is_web_sale INTEGER DEFAULT 0"); } catch (e) {}
      try { db.exec("ALTER TABLE sales_return_items ADD COLUMN sold_rate REAL"); } catch (e) {}
      try { db.exec("ALTER TABLE sales_return_items ADD COLUMN sold_customer_name TEXT"); } catch (e) {}
      try { db.exec("ALTER TABLE sales_return_items ADD COLUMN sold_invoice_no TEXT"); } catch (e) {}
  
      const { id, date, invoiceNo, customerName, items, notes, userId, returnNo, isOpenReturn } = returnData;
      const isOpenVal = (isOpenReturn || returnData.is_open_return) ? 1 : 0;
      let returnId = id;
      const totalAmount = items.reduce((sum, item) => sum + (item.quantity * item.price), 0);
  
      // Backend deduplication safeguard: if no returnId is provided but a return with returnNo already exists,
      // update that return rather than creating an accidental duplicate row!
      if (!returnId && returnNo) {
        const existingRes = db.exec('SELECT id FROM sales_returns WHERE return_no = ?', [returnNo]);
        if (existingRes.length > 0 && existingRes[0].values.length > 0) {
          returnId = existingRes[0].values[0][0];
          console.warn(`[SALES-RETURN] Duplicate save detected for return_no ${returnNo}. Updating existing return ID ${returnId} instead of inserting duplicate.`);
        }
      }
  
      if (returnId) {
        db.run('UPDATE sales_returns SET return_date = ?, invoice_no = ?, customer_name = ?, total_amount = ?, notes = ?, user_id = ?, return_no = ?, is_open_return = ? WHERE id = ?',
          [date, invoiceNo, customerName, totalAmount, notes, userId || null, returnNo || null, isOpenVal, returnId]);
        db.run('DELETE FROM sales_return_items WHERE return_id = ?', [returnId]);
      } else {
        db.run('INSERT INTO sales_returns (return_date, invoice_no, customer_name, total_amount, notes, user_id, return_no, is_open_return, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime("now", "localtime"))',
          [date, invoiceNo, customerName, totalAmount, notes, userId || null, returnNo || null, isOpenVal]);
        const idRes = db.exec('SELECT last_insert_rowid() as id');
        returnId = idRes[0].values[0][0];
      }
  
      items.forEach(item => {
        const amount = item.quantity * item.price;
        const discount = item.discount || 0;
        const webPrice = item.webPrice || null;
        const isWebSale = (item.isWebSale || item.is_web_sale) ? 1 : 0;
        const soldRate = (item.soldRate !== undefined && item.soldRate !== null) ? Number(item.soldRate) : null;
        const soldCustomer = item.soldCustomerName || item.sold_customer_name || null;
        const soldInvoice = item.soldInvoiceNo || item.sold_invoice_no || null;

        db.run('INSERT INTO sales_return_items (return_id, product_id, item_code, item_description, quantity, price, amount, discount, web_price, is_web_sale, sold_rate, sold_customer_name, sold_invoice_no) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [returnId, item.productId, item.itemCode, item.description, item.quantity, item.price, amount, discount, webPrice, isWebSale, soldRate, soldCustomer, soldInvoice]);
      });
  
      saveDatabase();
  
      // Instant cloud stock sync for returned items
      const returnedCodes = items.map(it => it.itemCode || it.item_code).filter(Boolean);
      if (returnedCodes.length > 0) {
        syncStockInstant(db, { itemCodes: returnedCodes }).catch(err => {
          console.warn('[CLOUD-SYNC] Failed instant stock sync on save-sales-return:', err.message);
        });
      }
  
      return { success: true, returnId };
    } catch (error) {
      console.error('Error saving sales return:', error);
      return { success: false, error: error.message };
    }
  });
  
  ipcMain.handle('get-sales-returns', async () => {
    try {
      const result = db.exec(`SELECT * FROM sales_returns ORDER BY return_date DESC, id DESC`);
      if (result.length > 0) {
        return result[0].values.map(row => {
          const obj = {};
          result[0].columns.forEach((col, i) => obj[col] = row[i]);
          return obj;
        });
      }
      return [];
    } catch (e) { console.error(e); return []; }
  });
  
  ipcMain.handle('get-sales-return', async (event, id) => {
    try {
      const headerRes = db.exec('SELECT * FROM sales_returns WHERE id = ?', [id]);
      if (headerRes.length === 0) return null;
      const header = {};
      headerRes[0].columns.forEach((col, i) => header[col] = headerRes[0].values[0][i]);
  
      const itemsRes = db.exec('SELECT * FROM sales_return_items WHERE return_id = ?', [id]);
      const items = itemsRes.length > 0 ? itemsRes[0].values.map(row => {
        const obj = {};
        itemsRes[0].columns.forEach((col, i) => obj[col] = row[i]);
        return obj;
      }) : [];
      return { ...header, items };
    } catch (e) { console.error(e); return null; }
  });
  
  ipcMain.handle('post-sales-returns', async (event, { start, end }) => {
    try {
      db.run('UPDATE sales_returns SET is_posted = 1 WHERE id >= ? AND id <= ?',
        [Math.min(start, end), Math.max(start, end)]);
      saveDatabase();
      return { success: true };
    } catch (e) { return { success: false, error: e.message }; }
  });
  
  ipcMain.handle('get-all-purchases', async () => {
    try {
      const result = db.exec('SELECT * FROM purchases ORDER BY purchase_date DESC, id DESC');
      if (result.length === 0) return [];
  
      const columns = result[0].columns;
      const values = result[0].values;
  
      return values.map(row => {
        const item = {};
        columns.forEach((col, index) => {
          item[col] = row[index];
        });
        return item;
      });
    } catch (error) {
      console.error('Error fetching purchases:', error);
      return [];
    }
  });
  
  ipcMain.handle('get-all-purchase-returns', async () => {
    try {
      const result = db.exec('SELECT * FROM purchase_returns ORDER BY return_date DESC, id DESC');
      if (result.length === 0) return [];
  
      const columns = result[0].columns;
      const values = result[0].values;
  
      return values.map(row => {
        const item = {};
        columns.forEach((col, index) => {
          item[col] = row[index];
        });
        return item;
      });
    } catch (error) {
      console.error('Error fetching purchase returns:', error);
      return [];
    }
  });
  
  ipcMain.handle('get-purchase-items', async (event, purchaseId) => {
    try {
      const stmt = db.prepare(`
        SELECT pi.*, p.item_no 
        FROM purchase_items pi 
        LEFT JOIN products p ON pi.product_id = p.id 
        WHERE pi.purchase_id = $id
      `);
      const result = [];
      stmt.bind({ $id: purchaseId });
      while (stmt.step()) {
        result.push(stmt.getAsObject());
      }
      stmt.free();
      return result;
    } catch (error) {
      console.error('Error fetching purchase items:', error);
      return [];
    }
  });
  
  ipcMain.handle('get-purchase-barcode-data', async (event, purchaseId) => {
    try {
      // Fetch purchase items first
      const itemsStmt = db.prepare(`
        SELECT 
          pi.item_code,
          pi.item_description,
          pi.quantity,
          pi.product_id,
          p.item_no
        FROM purchase_items pi
        LEFT JOIN products p ON pi.product_id = p.id
        WHERE pi.purchase_id = $id
        ORDER BY pi.id
      `);
  
      const items = [];
      itemsStmt.bind({ $id: purchaseId });
      while (itemsStmt.step()) {
        items.push(itemsStmt.getAsObject());
      }
      itemsStmt.free();
  
      // For each item, find the sale rate from product_variants
      const result = [];
      for (const item of items) {
        let saleRate = 0;
        let itemSize = '';
  
        if (item.product_id && item.item_code) {
          // Find variant precisely using item_code
          const variantStmt = db.prepare('SELECT sale_rate, size FROM product_variants WHERE product_id = ? AND item_code = ?');
          variantStmt.bind([item.product_id, item.item_code]);
          if (variantStmt.step()) {
            const varObj = variantStmt.getAsObject();
            saleRate = varObj.sale_rate || 0;
            itemSize = varObj.size || '';
          }
          variantStmt.free();
        }
  
        result.push({
          item_code: item.item_code || '-',
          item_name: item.item_description || 'Unknown',
          quantity: item.quantity || 0,
          sale_rate: saleRate,
          size: itemSize
        });
      }
  
      return result;
    } catch (error) {
      console.error('Error fetching barcode data:', error);
      return [];
    }
  });
  
  ipcMain.handle('post-purchases', async (event, { fromId, toId, password }) => {
    try {
      // 1. Verify password
      // Get all users to check password against (assuming any valid user can post)
      const usersResult = db.exec('SELECT password_hash FROM users');
      let isAuthenticated = false;
  
      if (usersResult.length > 0 && usersResult[0].values.length > 0) {
        for (const row of usersResult[0].values) {
          const hash = row[0];
          if (await bcrypt.compare(password, hash)) {
            isAuthenticated = true;
            break;
          }
        }
      }
  
      if (!isAuthenticated) {
        return { success: false, error: 'Invalid password' };
      }
  
      // 2. Update purchases
      // Ensure IDs are integers
      const start = parseInt(fromId);
      const end = parseInt(toId);
  
      if (isNaN(start) || isNaN(end)) {
        return { success: false, error: 'Invalid ID range' };
      }
  
      db.run('UPDATE purchases SET is_posted = 1 WHERE id >= ? AND id <= ?', [Math.min(start, end), Math.max(start, end)]);
      saveDatabase();
  
      // Instant cloud stock sync for newly posted purchase items
      const minId = Math.min(start, end);
      const maxId = Math.max(start, end);
      const pItemsStmt = db.prepare('SELECT DISTINCT item_code FROM purchase_items WHERE purchase_id >= ? AND purchase_id <= ?');
      pItemsStmt.bind([minId, maxId]);
      const postedCodes = [];
      while (pItemsStmt.step()) {
        const code = pItemsStmt.getAsObject().item_code;
        if (code) postedCodes.push(code);
      }
      pItemsStmt.free();
  
      if (postedCodes.length > 0) {
        syncStockInstant(db, { itemCodes: postedCodes }).catch(err => {
          console.warn('[CLOUD-SYNC] Failed instant stock sync on post-purchases:', err.message);
        });
      }
  
      // Get count of updated
      const changes = db.getRowsModified();
  
      return { success: true, count: changes };
    } catch (error) {
      console.error('Error posting purchases:', error);
      return { success: false, error: error.message };
    }
  });
  
  
};
