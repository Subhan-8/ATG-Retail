module.exports = function registerStockHandlers(ipcMain, db, saveDatabase, syncStockInstant) {
  ipcMain.handle('get-stock-levels', async () => {
    try {
      const pvQuery = `
        SELECT 
          p.id as product_id, p.item_no, p.description, p.category, p.size_range, p.purchase_rate as p_purchase_rate,
          pv.id as variant_id, pv.size, pv.label, pv.value as variant_name, pv.sale_rate, pv.item_code, pv.position
        FROM (SELECT * FROM product_variants GROUP BY item_code COLLATE NOCASE) pv
        INNER JOIN products p ON pv.product_id = p.id
        ORDER BY p.item_no, pv.position
      `;
      const pvResult = db.exec(pvQuery);
      if (!pvResult.length) return [];
  
      const columns = pvResult[0].columns;
      let stockList = pvResult[0].values.map(row => {
        const item = {};
        columns.forEach((col, idx) => item[col] = row[idx]);
        item.total_purchased = 0;
        item.total_returned = 0;
        item.total_sold = 0;
        item.s_returned = 0;
        item.total_adjustment = 0;
        return item;
      });
  
      const stockMap = {};
      stockList.forEach(item => {
        if (item.item_code) {
          stockMap[String(item.item_code).toUpperCase()] = item;
        }
      });
  
      const fetchAggregate = (query) => {
        const res = db.exec(query);
        if (!res.length) return [];
        return res[0].values.map(row => ({ itemCode: String(row[0] || '').toUpperCase(), qty: parseInt(row[1]) || 0 }));
      };
  
      const purchases = fetchAggregate(`SELECT item_code, SUM(quantity) FROM purchase_items pi INNER JOIN purchases pu ON pi.purchase_id = pu.id WHERE pu.is_posted = 1 GROUP BY item_code`);
      const returns = fetchAggregate(`SELECT item_code, SUM(quantity) FROM purchase_return_items GROUP BY item_code`);
      const sReturns = fetchAggregate(`SELECT item_code, SUM(quantity) FROM sales_return_items GROUP BY item_code`);
      const sales = fetchAggregate(`SELECT item_code, SUM(quantity) FROM sale_items GROUP BY item_code`);
      const adjustments = fetchAggregate(`SELECT item_code, SUM(adjustment_qty) FROM stock_adjustments GROUP BY item_code`);
  
      purchases.forEach(p => { if (stockMap[p.itemCode]) stockMap[p.itemCode].total_purchased += p.qty; });
      returns.forEach(r => { if (stockMap[r.itemCode]) stockMap[r.itemCode].total_returned += r.qty; });
      sReturns.forEach(sr => { if (stockMap[sr.itemCode]) stockMap[sr.itemCode].s_returned += sr.qty; });
      sales.forEach(s => { if (stockMap[s.itemCode]) stockMap[s.itemCode].total_sold += s.qty; });
      adjustments.forEach(a => { if (stockMap[a.itemCode]) stockMap[a.itemCode].total_adjustment += a.qty; });
  
      stockList.forEach(item => {
        item.available_stock = item.total_purchased - item.total_returned - item.total_sold + item.s_returned + item.total_adjustment;
      });
  
      return stockList;
    } catch (error) {
      console.error('Error fetching stock levels:', error);
      return [];
    }
  });
  
  // Chunked for faster perceived performance
  ipcMain.handle('get-stock-levels-chunked', async (event, { limit, offset }) => {
    try {
      const pvQuery = `
        SELECT 
          p.id as product_id, p.item_no, p.description, p.category, p.size_range, p.purchase_rate as p_purchase_rate,
          pv.id as variant_id, pv.size, pv.label, pv.value as variant_name, pv.sale_rate, pv.item_code, pv.position
        FROM (SELECT * FROM product_variants GROUP BY item_code COLLATE NOCASE) pv
        INNER JOIN products p ON pv.product_id = p.id
        ORDER BY p.item_no, pv.position
        LIMIT ${limit} OFFSET ${offset}
      `;
      const pvResult = db.exec(pvQuery);
      if (!pvResult.length) return { items: [], total: 0 };
  
      const countRes = db.exec('SELECT COUNT(*) FROM (SELECT item_code FROM product_variants GROUP BY item_code)');
      const totalCount = countRes[0].values[0][0];
  
      const columns = pvResult[0].columns;
      let stockList = pvResult[0].values.map(row => {
        const item = {};
        columns.forEach((col, idx) => item[col] = row[idx]);
        item.total_purchased = 0;
        item.total_returned = 0;
        item.total_sold = 0;
        item.s_returned = 0;
        item.total_adjustment = 0;
        return item;
      });
  
      const currentItemCodes = stockList.map(i => `'${i.item_code}'`).join(',');
      if (!currentItemCodes) return { items: stockList, total: totalCount };
  
      const stockMap = {};
      stockList.forEach(item => { if (item.item_code) stockMap[String(item.item_code).toUpperCase()] = item; });
  
      const fetchFilteredAggregate = (query) => {
        const res = db.exec(query);
        if (!res.length) return [];
        return res[0].values.map(row => ({ itemCode: String(row[0] || '').toUpperCase(), qty: parseInt(row[1]) || 0 }));
      };
  
      const purchases = fetchFilteredAggregate(`SELECT item_code, SUM(quantity) FROM purchase_items pi INNER JOIN purchases pu ON pi.purchase_id = pu.id WHERE pu.is_posted = 1 AND item_code IN (${currentItemCodes}) GROUP BY item_code`);
      const returns = fetchFilteredAggregate(`SELECT item_code, SUM(quantity) FROM purchase_return_items WHERE item_code IN (${currentItemCodes}) GROUP BY item_code`);
      const sReturns = fetchFilteredAggregate(`SELECT item_code, SUM(quantity) FROM sales_return_items WHERE item_code IN (${currentItemCodes}) GROUP BY item_code`);
      const sales = fetchFilteredAggregate(`SELECT item_code, SUM(quantity) FROM sale_items WHERE item_code IN (${currentItemCodes}) GROUP BY item_code`);
      const adjustments = fetchFilteredAggregate(`SELECT item_code, SUM(adjustment_qty) FROM stock_adjustments WHERE item_code IN (${currentItemCodes}) GROUP BY item_code`);
  
      purchases.forEach(p => { if (stockMap[p.itemCode]) stockMap[p.itemCode].total_purchased += p.qty; });
      returns.forEach(r => { if (stockMap[r.itemCode]) stockMap[r.itemCode].total_returned += r.qty; });
      sReturns.forEach(sr => { if (stockMap[sr.itemCode]) stockMap[sr.itemCode].s_returned += sr.qty; });
      sales.forEach(s => { if (stockMap[s.itemCode]) stockMap[s.itemCode].total_sold += s.qty; });
      adjustments.forEach(a => { if (stockMap[a.itemCode]) stockMap[a.itemCode].total_adjustment += a.qty; });
  
      stockList.forEach(item => {
        item.available_stock = item.total_purchased - item.total_returned - item.total_sold + item.s_returned + item.total_adjustment;
      });
  
      return { items: stockList, total: totalCount };
    } catch (error) {
      console.error('Error fetching stock chunked:', error);
      return { items: [], total: 0 };
    }
  });
  
  // Stock Adjustment
  ipcMain.handle('adjust-stock', async (event, { item_code: rawItemCode, adjustment_qty, notes }) => {
    try {
      // Stock queries join on exact item_code, so store it normalised like every other table
      const item_code = String(rawItemCode || '').trim().toUpperCase();
      db.run(
        'INSERT INTO stock_adjustments (item_code, adjustment_qty, notes, created_at) VALUES (?, ?, ?, datetime("now"))',
        [item_code, adjustment_qty, notes || '']
      );
      saveDatabase();
  
      // Instant cloud sync for the adjusted item
      if (item_code) {
        syncStockInstant(db, { itemCodes: [item_code] }).catch(err => {
          console.warn('[CLOUD-SYNC] Failed instant stock sync on adjust-stock:', err.message);
        });
      }
  
      return { success: true };
    } catch (error) {
      console.error('Error adjusting stock:', error);
      return { success: false, error: error.message };
    }
  });
  
  // Update Variant Sale Rate
  ipcMain.handle('update-variant-sale-rate', async (event, { item_code, new_rate }) => {
    try {
      const saleRate = Math.round(parseFloat(new_rate) || 0);
  
      db.run(
        'UPDATE product_variants SET sale_rate = ? WHERE item_code = ? COLLATE NOCASE',
        [saleRate, item_code]
      );
  
      // Re-calculate the average sale rate for the parent product to keep base metadata in sync
      const prodRes = db.exec('SELECT product_id FROM product_variants WHERE item_code = ? COLLATE NOCASE', [item_code]);
      let parentProductId = null;
      if (prodRes.length > 0 && prodRes[0].values.length > 0) {
        parentProductId = prodRes[0].values[0][0];
  
        const avgRes = db.exec('SELECT AVG(sale_rate) FROM product_variants WHERE product_id = ?', [parentProductId]);
        if (avgRes.length > 0 && avgRes[0].values.length > 0) {
          const avg = avgRes[0].values[0][0];
          db.run('UPDATE products SET sale_rate = ? WHERE id = ?', [Math.round(avg), parentProductId]);
        }
      }
  
      saveDatabase();
  
      // Instant cloud sync for variant rate & stock
      if (item_code) {
        syncStockInstant(db, { itemCodes: [item_code] }).catch(err => {
          console.warn('[CLOUD-SYNC] Failed instant stock sync on update-variant-sale-rate:', err.message);
        });
        // Also update sale_rate directly in Supabase
        const { supabase } = require('./cloud-sync');
        supabase.from('product_variants').update({ sale_rate: saleRate, updated_at: new Date().toISOString() }).ilike('item_code', item_code).catch(() => {});
        if (parentProductId) {
          const pAvg = db.exec('SELECT sale_rate FROM products WHERE id = ?', [parentProductId]);
          if (pAvg.length && pAvg[0].values.length) {
            supabase.from('products').update({ sale_rate: pAvg[0].values[0][0], updated_at: new Date().toISOString() }).eq('id', parentProductId).catch(() => {});
          }
        }
      }
  
      return { success: true };
    } catch (error) {
      console.error('Error updating sale rate:', error);
      return { success: false, error: error.message };
    }
  });
  
  // Profit sheet handlers
  ipcMain.handle('get-profit-sheet', async () => {
    try {
      const result = db.exec('SELECT category, size, percent, rs FROM profit_sheet');
      if (result.length === 0) return [];
      const rows = result[0].values.map(r => ({ category: r[0], size: r[1], percent: r[2], rs: r[3] }));
      return rows;
    } catch (error) {
      console.error('Error fetching profit sheet:', error);
      return [];
    }
  });
  
  ipcMain.handle('save-profit-sheet', async (event, entries) => {
    try {
      // Replace existing profit sheet entries with provided ones
      db.run('DELETE FROM profit_sheet');
  
      const insertStmt = db.prepare('INSERT INTO profit_sheet (category, size, percent, rs, updated_at) VALUES ($c, $s, $p, $r, datetime(\'now\'))');
      for (const e of entries) {
        insertStmt.run({ $c: e.category, $s: e.size, $p: parseFloat(e.percent) || 0, $r: parseFloat(e.rs) || 0 });
      }
      insertStmt.free();
  
      saveDatabase();
      return { success: true };
    } catch (error) {
      console.error('Error saving profit sheet:', error);
      return { success: false, error: error.message };
    }
  });
  
  // Company handlers
  ipcMain.handle('get-companies', async () => {
    try {
      const result = db.exec('SELECT name FROM companies ORDER BY name ASC');
      if (result.length === 0) return [];
      const companies = result[0].values.map(r => r[0]);
      return companies;
    } catch (error) {
      console.error('Error fetching companies:', error);
      return [];
    }
  });
  
  ipcMain.handle('save-company', async (event, companyName) => {
    try {
      db.run('INSERT OR IGNORE INTO companies (name) VALUES ($name)', { $name: companyName });
      saveDatabase();
      return { success: true };
    } catch (error) {
      console.error('Error saving company:', error);
      return { success: false, error: error.message };
    }
  });
  
  ipcMain.handle('delete-company', async (event, companyName) => {
    try {
      db.run('DELETE FROM companies WHERE name = $name', { $name: companyName });
      saveDatabase();
      return { success: true };
    } catch (error) {
      console.error('Error deleting company:', error);
      return { success: false, error: error.message };
    }
  });
  
  // Sales utilities
  
};
