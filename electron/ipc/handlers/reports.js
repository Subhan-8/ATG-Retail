const { computeAccountBalances, isDigitalMethod } = require('./accounts');

module.exports = function registerReportsHandlers(ipcMain, db) {
// Website orders count only once the shop confirms them (Web Orders page); pending and
// cancelled ones are left out. In-store sales have web_status NULL.
const COUNTED = "COALESCE(web_status, 'confirmed') = 'confirmed'";
const COUNTED_S = "COALESCE(s.web_status, 'confirmed') = 'confirmed'";
// Helper for identifying digital payments
const isDigitalPaymentMethod = isDigitalMethod;

    ipcMain.handle('get-daily-report', async (event, { startDate, endDate, startTime, endTime }) => {
      try {
        const start = startDate;
        const end = endDate;
  
        // Optional time-of-day filter. created_at is stored in LOCAL time
        // (datetime('now','localtime')), so time(created_at) lines up with the
        // times shown in the report. <input type="time"> gives "HH:MM"; pad to a
        // full "HH:MM:SS" so the start/end minutes are fully inclusive.
        const hasTimeFilter = !!(startTime || endTime);
        const timeStart = startTime ? `${startTime}:00` : '00:00:00';
        const timeEnd = endTime ? `${endTime}:59` : '23:59:59';
        const timeClause = hasTimeFilter ? ' AND time(created_at) BETWEEN ? AND ?' : '';
  
        // Fetch all sales in range
        const salesStmt = db.prepare(`
        SELECT id, invoice_no, sale_date, created_at, customer_name, total_amount, total_quantity, payment_method, discount, misc_charges
        FROM sales
        WHERE date(sale_date) BETWEEN ? AND ?${timeClause} AND ${COUNTED}
        ORDER BY sale_date ASC, created_at ASC
      `);
        salesStmt.bind(hasTimeFilter ? [start, end, timeStart, timeEnd] : [start, end]);
        const sales = [];
        while (salesStmt.step()) sales.push(salesStmt.getAsObject());
        salesStmt.free();
  
        // For each sale, fetch its items
        const enrichedSales = sales.map(sale => {
          const itemsStmt = db.prepare(`
          SELECT item_code, item_description, quantity, sale_rate, purchase_rate, amount, profit
          FROM sale_items
          WHERE sale_id = ?
          ORDER BY id
        `);
          itemsStmt.bind([sale.id]);
          const items = [];
          while (itemsStmt.step()) items.push(itemsStmt.getAsObject());
          itemsStmt.free();
  
          // Parse payment_method string to extract DIGITAL amounts and collect breakdown.
          let digital = 0;
          const breakdown = {};
          if (sale.payment_method) {
            const parts = sale.payment_method.split(',');
            for (const part of parts) {
              const colonIdx = part.lastIndexOf(':');
              if (colonIdx === -1) continue;
              const fullMethod = part.slice(0, colonIdx).trim(); // e.g. "JazzCash (1234)"
              const methodName = fullMethod.toLowerCase();
              const amt = parseFloat(part.slice(colonIdx + 1).trim()) || 0;
  
              if (isDigitalPaymentMethod(methodName)) {
                digital += amt;
                breakdown[fullMethod] = (breakdown[fullMethod] || 0) + amt;
              }
            }
          }
          // Fallback: old plain-text format with no amounts
          if (digital === 0 && sale.payment_method) {
            const pm = sale.payment_method.toLowerCase();
            const netAmt = (sale.total_amount || 0) + (sale.misc_charges || 0) - (sale.discount || 0);
            if (isDigitalPaymentMethod(pm)) {
              digital = netAmt;
              breakdown[sale.payment_method] = netAmt;
            }
          }
  
          // Cash retained = what the customer owed minus what was paid digitally
          const billAmt = (sale.total_amount || 0) + (sale.misc_charges || 0) - (sale.discount || 0);
          const cash = billAmt - digital;
  
          const totalProfit = items.reduce((s, i) => s + (i.profit || 0), 0) + (sale.misc_charges || 0) - (sale.discount || 0);
          return { ...sale, items, cash, digital, profit: totalProfit, breakdown };
        });
  
        // Fetch all sales returns in range
        const returnsStmt = db.prepare(`
        SELECT id, return_no, invoice_no, return_date, created_at, customer_name, total_amount
        FROM sales_returns
        WHERE date(return_date) BETWEEN ? AND ?${timeClause}
        ORDER BY return_date ASC, created_at ASC
      `);
        returnsStmt.bind(hasTimeFilter ? [start, end, timeStart, timeEnd] : [start, end]);
        const returns = [];
        while (returnsStmt.step()) returns.push(returnsStmt.getAsObject());
        returnsStmt.free();
  
        // For each return, fetch its items WITH original purchase_rate for profit calc
        const enrichedReturns = returns.map(ret => {
          const itemsStmt = db.prepare(`
          SELECT 
            sri.item_code, sri.item_description, sri.quantity, sri.price as sale_rate, sri.amount,
            COALESCE(
              (SELECT purchase_rate FROM sale_items WHERE item_code = sri.item_code LIMIT 1),
              0
            ) as purchase_rate
          FROM sales_return_items sri
          WHERE sri.return_id = ?
          ORDER BY sri.id
        `);
          itemsStmt.bind([ret.id]);
          const items = [];
          while (itemsStmt.step()) items.push(itemsStmt.getAsObject());
          itemsStmt.free();
  
          // Profit that was LOST because items came back (margin per item × qty)
          const profitLost = items.reduce((s, i) => s + Math.max(0, (i.sale_rate - i.purchase_rate) * i.quantity), 0);
          return { ...ret, items, profitLost };
        });
  
        // Summary totals
        const totalSales = enrichedSales.reduce((s, i) => s + ((i.total_amount || 0) + (i.misc_charges || 0) - (i.discount || 0)), 0);
        const totalSoldItems = enrichedSales.reduce((s, i) => s + (i.total_quantity || 0), 0);
        const totalReturns = enrichedReturns.reduce((s, i) => s + (i.total_amount || 0), 0);
        const totalReturnedItems = enrichedReturns.reduce((s, i) => s + (i.items.reduce((sum, item) => sum + (item.quantity || 0), 0)), 0);
        const totalCash = enrichedSales.reduce((s, i) => s + (i.cash || 0), 0);
        const totalDigital = enrichedSales.reduce((s, i) => s + (i.digital || 0), 0);
        const grossProfit = enrichedSales.reduce((s, i) => s + (i.profit || 0), 0);
        const profitLostOnReturns = enrichedReturns.reduce((s, i) => s + (i.profitLost || 0), 0);
        const netProfit = grossProfit - profitLostOnReturns;
  
        // Aggregate digital breakdown across all sales
        const digitalBreakdown = {};
        enrichedSales.forEach(sale => {
          if (sale.breakdown) {
            Object.entries(sale.breakdown).forEach(([method, amt]) => {
              if (!digitalBreakdown[method]) {
                digitalBreakdown[method] = { amount: 0, count: 0 };
              }
              digitalBreakdown[method].amount += amt;
              digitalBreakdown[method].count += 1;
            });
          }
        });
  
        // Net cash = cash collected from sales minus cash refunded for returns
        const netCash = totalCash - totalReturns;

        let accountsSummary = { accounts: [], total_balance: 0, total_opening: 0, total_sales_in: 0, total_deposits_in: 0, total_payments_out: 0 };
        try {
          accountsSummary = computeAccountBalances(db);
        } catch (accErr) {
          console.error('Error computing account balances for daily report:', accErr);
        }

        return {
          sales: enrichedSales,
          returns: enrichedReturns,
          accountsSummary,
          summary: {
            totalSales, totalSoldItems, totalReturns, totalReturnedItems,
            netSales: totalSales - totalReturns,
            totalCash,
            netCash,
            totalDigital,
            digitalBreakdown,
            grossProfit,
            profitLostOnReturns,
            netProfit
          }
        };
      } catch (err) {
        console.error('Error getting daily report:', err);
        return { error: err.message };
      }
    });
  
    ipcMain.handle('get-sales-report', async (event, { startDate, endDate }) => {
      try {
        const start = startDate; // plain date e.g. '2026-02-22'
        const end = endDate;
  
        // Aggregated Totals
        const tStmt = db.prepare(`
          SELECT 
              COUNT(id) as total_invoices,
              SUM(total_amount) as total_sales,
              SUM(total_quantity) as total_items,
              SUM(discount) as total_discount,
              SUM(misc_charges) as total_misc_charges
          FROM sales 
          WHERE date(sale_date) BETWEEN ? AND ? AND ${COUNTED}
      `);
        tStmt.bind([start, end]);
        let totals = {};
        if (tStmt.step()) totals = tStmt.getAsObject();
        tStmt.free();
  
        // Calculate Profit
        const pStmt = db.prepare(`
          SELECT SUM(profit) as total_profit
          FROM sale_items si
          JOIN sales s ON si.sale_id = s.id
          WHERE date(s.sale_date) BETWEEN ? AND ? AND ${COUNTED_S}
      `);
        pStmt.bind([start, end]);
        let profitRes = {};
        if (pStmt.step()) profitRes = pStmt.getAsObject();
        pStmt.free();
  
        // Daily Breakdown
        const dStmt = db.prepare(`
          SELECT 
              sale_date,
              COUNT(id) as invoices,
              SUM(total_amount) as sales,
              SUM(discount) as discount,
              SUM(misc_charges) as misc_charges
          FROM sales
          WHERE date(sale_date) BETWEEN ? AND ? AND ${COUNTED}
          GROUP BY sale_date
          ORDER BY sale_date DESC
      `);
        dStmt.bind([start, end]);
        const daily = [];
        while (dStmt.step()) {
          daily.push(dStmt.getAsObject());
        }
        dStmt.free();
  
        return {
          ...totals,
          total_profit: (profitRes?.total_profit || 0) + (totals.total_misc_charges || 0) - (totals.total_discount || 0),
          daily: daily.map(d => ({
            ...d,
            net_profit: (d.profit || 0) + (d.misc_charges || 0) - (d.discount || 0) // Optional: if we want to add net_profit to daily breakdown
          }))
        };
      } catch (err) {
        console.error('Error getting sales report:', err);
        return { error: err.message };
      }
    });
  
    ipcMain.handle('get-stock-report', async () => {
      try {
        const pvQuery = `
        SELECT 
          p.id as product_id, p.purchase_rate as p_purchase_rate, p.sale_rate as p_sale_rate,
          pv.sale_rate, pv.item_code
        FROM (SELECT * FROM product_variants GROUP BY item_code COLLATE NOCASE) pv
        JOIN products p ON pv.product_id = p.id
      `;
        const pvResult = db.exec(pvQuery);
        if (!pvResult.length) return {};
  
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
  
        const purchases = fetchAggregate(`SELECT item_code, SUM(quantity) FROM purchase_items pi INNER JOIN purchases pu ON pi.purchase_id = pu.id WHERE pu.is_posted = 1 GROUP BY item_code COLLATE NOCASE`);
        const returns = fetchAggregate(`SELECT item_code, SUM(quantity) FROM purchase_return_items GROUP BY item_code COLLATE NOCASE`);
        const sReturns = fetchAggregate(`SELECT item_code, SUM(quantity) FROM sales_return_items GROUP BY item_code COLLATE NOCASE`);
        const sales = fetchAggregate(`SELECT item_code, SUM(quantity) FROM sale_items GROUP BY item_code COLLATE NOCASE`);
        const adjustments = fetchAggregate(`SELECT item_code, SUM(adjustment_qty) FROM stock_adjustments GROUP BY item_code COLLATE NOCASE`);
  
        let missingCodes = new Set();
        purchases.forEach(p => {
          if (stockMap[p.itemCode]) stockMap[p.itemCode].total_purchased += p.qty;
          else if (p.itemCode && p.itemCode !== 'N') missingCodes.add(p.itemCode);
        });
        if (missingCodes.size > 0) console.log('[DEBUG] Orphaned purchase item_codes (deleted products):', Array.from(missingCodes));
  
        returns.forEach(r => { if (stockMap[r.itemCode]) stockMap[r.itemCode].total_returned += r.qty; });
        sReturns.forEach(sr => { if (stockMap[sr.itemCode]) stockMap[sr.itemCode].s_returned += sr.qty; });
        sales.forEach(s => { if (stockMap[s.itemCode]) stockMap[s.itemCode].total_sold += s.qty; });
        adjustments.forEach(a => { if (stockMap[a.itemCode]) stockMap[a.itemCode].total_adjustment += a.qty; });
  
        let total_items_in_stock = 0;
        let total_purchase_value = 0;
        let total_sale_value = 0;
  
        stockList.forEach(item => {
          const available_stock = item.total_purchased - item.total_returned - item.total_sold + item.s_returned + item.total_adjustment;
          total_items_in_stock += available_stock;
          total_purchase_value += available_stock * (item.p_purchase_rate || 0);
          total_sale_value += available_stock * (item.sale_rate || item.p_sale_rate || 0);
        });
  
        try {
          const mismatchRes = db.exec(`
          SELECT p.item_no, p.description, pi.rate as bought_rate, p.purchase_rate as current_rate, SUM(pi.quantity) as qty
          FROM purchase_items pi
          JOIN products p ON pi.product_id = p.id
          JOIN purchases pu ON pu.id = pi.purchase_id
          WHERE pu.is_posted = 1 AND p.purchase_rate != pi.rate
          GROUP BY p.id, pi.rate
        `);
          if (mismatchRes.length) {
            console.log('[DEBUG] Items with mismatched purchase rates (Old Invoice Rate vs Current Catalog Rate):');
            let totalDiff = 0;
            mismatchRes[0].values.forEach(row => {
              const diff = row[4] * (row[3] - row[2]);
              totalDiff += diff;
              console.log(`- Item No: ${row[0]} | Desc: ${row[1]} | Bought @ ${row[2]} PKR | Current Rate: ${row[3]} PKR | Qty: ${row[4]} | Impact on Stock Value: ${diff > 0 ? '+' : ''}${diff} PKR`);
            });
            console.log(`[DEBUG] Total Absolute Difference Caused: ${totalDiff > 0 ? '+' : ''}${totalDiff} PKR`);
          }
        } catch (e) { console.error('Mismatch debug failed', e); }
  
        return {
          total_variants: stockList.length,
          total_items_in_stock,
          total_purchase_value,
          total_sale_value
        };
      } catch (err) {
        console.error('Error getting stock report:', err);
        return { error: err.message };
      }
    });
  
    ipcMain.handle('get-user-report', async (event, { startDate, endDate }) => {
      try {
        const start = startDate; // plain date e.g. '2026-02-22'
        const end = endDate;
  
        // Get Users
        const uStmt = db.prepare('SELECT id, username FROM users');
        const users = [];
        while (uStmt.step()) {
          users.push(uStmt.getAsObject());
        }
        uStmt.free();
  
        const report = users.map(user => {
          // Sales Stats (basic counts and total - no payment method parsing in SQL)
          const sStmt = db.prepare(`
              SELECT 
                  COUNT(id) as invoice_count,
                  SUM(total_quantity) as item_count,
                  SUM(total_amount + COALESCE(misc_charges,0) - COALESCE(discount,0)) as total_sales
              FROM sales
              WHERE user_id = ? AND date(sale_date) BETWEEN ? AND ? AND ${COUNTED}
          `);
          sStmt.bind([user.id, start, end]);
          let salesStats = {};
          if (sStmt.step()) salesStats = sStmt.getAsObject();
          sStmt.free();
  
          // Sales Returns
          const rStmt = db.prepare(`
              SELECT 
                  COUNT(id) as return_count,
                  SUM(total_amount) as total_returned
              FROM sales_returns
              WHERE user_id = ? AND date(return_date) BETWEEN ? AND ?
          `);
          rStmt.bind([user.id, start, end]);
          let returnStats = {};
          if (rStmt.step()) returnStats = rStmt.getAsObject();
          rStmt.free();
  
          // Detailed Invoices — fetch payment_method to parse split amounts in JS
          const iStmt = db.prepare(`
              SELECT 
                  sale_date, 
                  created_at, 
                  invoice_no, 
                  total_quantity, 
                  total_amount,
                  discount,
                  misc_charges,
                  payment_method
              FROM sales 
              WHERE user_id = ? AND date(sale_date) BETWEEN ? AND ? AND ${COUNTED}
              ORDER BY created_at DESC
          `);
          iStmt.bind([user.id, start, end]);
          const invoices = [];
          while (iStmt.step()) {
            invoices.push(iStmt.getAsObject());
          }
          iStmt.free();
  
          // Helper: parse "Cash Received: 90, JazzCash: 500" → {cash, digital, breakdown}
          const parsePayment = (pm) => {
            let c = 0, d = 0;
            const b = {};
            if (!pm) return { c, d, b };
            const parts = pm.split(',');
            for (const part of parts) {
              const colonIdx = part.lastIndexOf(':');
              if (colonIdx === -1) continue;
              const fullMethod = part.slice(0, colonIdx).trim();
              const mName = fullMethod.toLowerCase();
              const amt = parseFloat(part.slice(colonIdx + 1).trim()) || 0;
              if (isDigitalPaymentMethod(mName)) {
                d += amt;
                b[fullMethod] = (b[fullMethod] || 0) + amt;
              }
              else if (mName.includes('cash')) c += amt;
            }
            // Fallback for old plain-text format
            if (c === 0 && d === 0 && pm) {
              const p = pm.toLowerCase();
              if (isDigitalPaymentMethod(p)) {
                d = 1;
                b[pm] = 1;
              }
              else if (p.includes('cash')) c = 1;
            }
            return { c, d, b };
          };
  
          let cash_sales = 0, digital_sales = 0;
          const combinedBreakdown = {};
          for (const inv of invoices) {
            const { c, d, b } = parsePayment(inv.payment_method);
            cash_sales += c;
            digital_sales += d;
            Object.entries(b).forEach(([meth, amt]) => {
              if (!combinedBreakdown[meth]) {
                combinedBreakdown[meth] = { amount: 0, count: 0 };
              }
              const numericAmt = typeof amt === 'number' ? amt : 1;
              combinedBreakdown[meth].amount += numericAmt;
              combinedBreakdown[meth].count += 1;
            });
          }
  
          return {
            user: user.username,
            invoices_count: salesStats.invoice_count || 0,
            items_sold: salesStats.item_count || 0,
            total_sales: salesStats.total_sales || 0,
            total_returns: returnStats.total_returned || 0,
            net_sales: (salesStats.total_sales || 0) - (returnStats.total_returned || 0),
            cash_sales,
            digital_sales,
            digital_breakdown: combinedBreakdown,
            invoices_list: invoices
          };
        });
  
        return report;
  
      } catch (err) {
        console.error('Error getting user report:', err);
        return { error: err.message };
      }
    });
  
    // --- Date Summary Report ---
    ipcMain.handle('get-date-summary', async (event, { startDate, endDate }) => {
      try {
        // Fetch all sales in range grouped by date
        const salesStmt = db.prepare(`
        SELECT date(sale_date) as day,
               SUM(total_amount + COALESCE(misc_charges,0) - COALESCE(discount,0)) as total_sales,
               SUM(total_quantity) as total_items,
               GROUP_CONCAT(payment_method || ':' || (total_amount + COALESCE(misc_charges,0) - COALESCE(discount,0))) as payment_breakdown
        FROM sales
        WHERE date(sale_date) BETWEEN ? AND ? AND ${COUNTED}
        GROUP BY date(sale_date)
        ORDER BY day ASC
      `);
        salesStmt.bind([startDate, endDate]);
        const rawSales = [];
        while (salesStmt.step()) rawSales.push(salesStmt.getAsObject());
        salesStmt.free();
  
        // Fetch all returns in range grouped by date
        const returnsStmt = db.prepare(`
        SELECT date(return_date) as day,
               SUM(total_amount) as total_returns,
               id as return_id
        FROM sales_returns
        WHERE date(return_date) BETWEEN ? AND ?
        GROUP BY date(return_date), id
        ORDER BY day ASC
      `);
        returnsStmt.bind([startDate, endDate]);
        const rawReturns = [];
        while (returnsStmt.step()) rawReturns.push(returnsStmt.getAsObject());
        returnsStmt.free();
  
        // Fetch return item counts
        const returnItemsStmt = db.prepare(`
        SELECT sr.id, COUNT(sri.id) as item_count
        FROM sales_returns sr
        JOIN sales_return_items sri ON sri.return_id = sr.id
        WHERE date(sr.return_date) BETWEEN ? AND ?
        GROUP BY sr.id
      `);
        returnItemsStmt.bind([startDate, endDate]);
        const returnItemMap = {};
        while (returnItemsStmt.step()) {
          const r = returnItemsStmt.getAsObject();
          returnItemMap[r.id] = r.item_count;
        }
        returnItemsStmt.free();
  
        // Build per-day map
        const dayMap = {};
  
        rawSales.forEach(s => {
          if (!dayMap[s.day]) dayMap[s.day] = { day: s.day, totalSales: 0, totalItems: 0, returnAmount: 0, returnItems: 0, totalCash: 0, totalDigital: 0 };
          const netAmt = parseFloat(s.total_sales) || 0;
          dayMap[s.day].totalSales += netAmt;
          dayMap[s.day].totalItems += parseInt(s.total_items) || 0;
  
          // Parse payment breakdown from grouped string if needed, 
          // but since we grouped by day, we need to handle the concat or iterate sales differently.
          // Better: let's re-run a detailed fetch for payments or handle it in the day loop.
        });
  
        // Actually, it's easier to fetch all individual sales and aggregate in JS for payments 
        // to keep the complex logic for multi-method payments correct.
        const detailedSalesStmt = db.prepare(`
        SELECT date(sale_date) as day, payment_method, (total_amount + COALESCE(misc_charges,0) - COALESCE(discount,0)) as bill_amt
        FROM sales
        WHERE date(sale_date) BETWEEN ? AND ? AND ${COUNTED}
      `);
        detailedSalesStmt.bind([startDate, endDate]);
        while (detailedSalesStmt.step()) {
          const s = detailedSalesStmt.getAsObject();
          if (!dayMap[s.day]) dayMap[s.day] = { day: s.day, totalSales: 0, totalItems: 0, returnAmount: 0, returnItems: 0, totalCash: 0, totalDigital: 0 };
  
          let digital = 0;
          if (s.payment_method) {
            const parts = s.payment_method.split(',');
            for (const part of parts) {
              const colonIdx = part.lastIndexOf(':');
              if (colonIdx === -1) continue;
              const fullMethod = part.slice(0, colonIdx).trim().toLowerCase();
              const amt = parseFloat(part.slice(colonIdx + 1).trim()) || 0;
              if (isDigitalPaymentMethod(fullMethod)) {
                digital += amt;
              }
            }
            if (digital === 0) {
              const pm = s.payment_method.toLowerCase();
              if (isDigitalPaymentMethod(pm)) {
                digital = s.bill_amt;
              }
            }
          }
          dayMap[s.day].totalDigital += digital;
          dayMap[s.day].totalCash += (s.bill_amt - digital);
        }
        detailedSalesStmt.free();
  
        rawReturns.forEach(r => {
          if (!dayMap[r.day]) dayMap[r.day] = { day: r.day, totalSales: 0, totalItems: 0, returnAmount: 0, returnItems: 0, totalCash: 0, totalDigital: 0 };
          const retAmt = parseFloat(r.total_returns) || 0;
          dayMap[r.day].returnAmount += retAmt;
          dayMap[r.day].returnItems += returnItemMap[r.return_id] || 0;
          // Subtract returns from cash to show "Net Cash" in the cash column
          dayMap[r.day].totalCash -= retAmt;
        });
  
        const rows = Object.values(dayMap).sort((a, b) => a.day.localeCompare(b.day));
  
        // Grand totals
        const totals = rows.reduce((acc, r) => {
          acc.totalSales += r.totalSales;
          acc.totalItems += r.totalItems;
          acc.returnAmount += r.returnAmount;
          acc.returnItems += r.returnItems;
          acc.totalCash += r.totalCash;
          acc.totalDigital += r.totalDigital;
          return acc;
        }, { totalSales: 0, totalItems: 0, returnAmount: 0, returnItems: 0, totalCash: 0, totalDigital: 0 });
  
        return { rows, totals };
      } catch (err) {
        console.error('Error getting date summary:', err);
        return { error: err.message };
      }
    });
};
