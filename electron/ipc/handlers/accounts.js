/**
 * Bank / Mobile Wallet Accounts (JazzCash, EasyPaisa, Raast, Bank Transfer, custom banks)
 * and manual deposits/payments (money in / money out) with live balance calculation.
 */

const normalizeToken = (val) => String(val || '').toLowerCase().replace(/[\s\-_]+/g, '').trim();

const isDigitalMethod = (pm) => {
  const n = String(pm || '').toLowerCase();
  return (
    n.includes('bank') ||
    n.includes('card') ||
    n.includes('jazzcash') ||
    n.includes('easypaisa') ||
    n.includes('raast') ||
    n.includes('transfer') ||
    n.includes('online')
  );
};

function parsePaymentParts(paymentMethodStr, billAmt) {
  const parts = [];
  if (!paymentMethodStr) return parts;

  const rawParts = String(paymentMethodStr).split(',');
  let parsedAny = false;
  for (const raw of rawParts) {
    const colonIdx = raw.lastIndexOf(':');
    if (colonIdx === -1) continue;
    const fullMethod = raw.slice(0, colonIdx).trim();
    const amt = parseFloat(raw.slice(colonIdx + 1).trim()) || 0;
    if (!fullMethod || amt <= 0) continue;
    parsedAny = true;

    let method = fullMethod;
    let accNo = '';
    const match = fullMethod.match(/^(.*?)\s*\((.*)\)\s*$/);
    if (match) {
      method = match[1].trim();
      accNo = match[2].trim();
    }
    parts.push({ fullMethod, method, accNo, amount: amt });
  }

  // Fallback for legacy plain-text format without amounts
  if (!parsedAny && billAmt > 0) {
    const fullMethod = String(paymentMethodStr).trim();
    let method = fullMethod;
    let accNo = '';
    const match = fullMethod.match(/^(.*?)\s*\((.*)\)\s*$/);
    if (match) {
      method = match[1].trim();
      accNo = match[2].trim();
    }
    parts.push({ fullMethod, method, accNo, amount: billAmt });
  }

  return parts;
}

function matchAccount(payment, accounts) {
  const payMethodNorm = normalizeToken(payment.method);
  if (payMethodNorm.includes('cash') && !payment.accNo) return null;

  const payAccNorm = normalizeToken(payment.accNo);
  const fullNorm = normalizeToken(payment.fullMethod);

  if (payAccNorm) {
    // 1. Exact account number + same method/provider
    const exactSameMethod = accounts.find(
      (a) =>
        normalizeToken(a.account_number) === payAccNorm &&
        (normalizeToken(a.method) === payMethodNorm ||
          (a.bank_name && normalizeToken(a.bank_name) === payMethodNorm))
    );
    if (exactSameMethod) return exactSameMethod;

    // 2. Exact account number regardless of method label
    const exactAcc = accounts.find((a) => normalizeToken(a.account_number) === payAccNorm);
    if (exactAcc) return exactAcc;

    // 3. Account number contains bank_name + number or matches title
    const byTitle = accounts.find(
      (a) =>
        (a.account_title && normalizeToken(a.account_title) === payAccNorm) ||
        (a.bank_name && normalizeToken(`${a.bank_name}${a.account_number}`) === payAccNorm)
    );
    if (byTitle) return byTitle;
  }

  // 4. Full method matches account's bank_name or method when only 1 account exists for it
  if (!payAccNorm) {
    const methodMatches = accounts.filter(
      (a) =>
        normalizeToken(a.method) === payMethodNorm ||
        (a.bank_name && normalizeToken(a.bank_name) === payMethodNorm)
    );
    if (methodMatches.length === 1) return methodMatches[0];
  }

  // 5. Fallback: custom bank method string matching a unique bank_name
  const bankMatches = accounts.filter(
    (a) => a.bank_name && fullNorm.includes(normalizeToken(a.bank_name)) && normalizeToken(a.bank_name).length >= 3
  );
  if (bankMatches.length === 1 && !payAccNorm) return bankMatches[0];

  return null;
}

function getAllActiveAccounts(db) {
  const res = db.exec(`
    SELECT id, method, bank_name, account_title, account_number, opening_balance, opening_date, is_active, is_default, notes, created_at, updated_at
    FROM bank_accounts
    WHERE is_active = 1
    ORDER BY method ASC, is_default DESC, id ASC
  `);
  if (!res.length) return [];
  const cols = res[0].columns;
  return res[0].values.map((row) => {
    const obj = {};
    cols.forEach((c, i) => { obj[c] = row[i]; });
    obj.opening_balance = parseFloat(obj.opening_balance) || 0;
    obj.is_active = Number(obj.is_active) === 1;
    obj.is_default = Number(obj.is_default) === 1;
    return obj;
  });
}

function computeAccountBalances(db) {
  const accounts = getAllActiveAccounts(db);
  const accMap = {};
  accounts.forEach((a) => {
    accMap[a.id] = {
      ...a,
      sales_in: 0,
      sales_count: 0,
      deposits_in: 0,
      payments_out: 0,
      tx_count: 0,
      current_balance: a.opening_balance,
    };
  });

  if (accounts.length > 0) {
    // Aggregate manual transactions
    const txRes = db.exec(`
      SELECT account_id, tx_type, SUM(amount) as total_amt, COUNT(id) as cnt
      FROM account_transactions
      GROUP BY account_id, tx_type
    `);
    if (txRes.length) {
      txRes[0].values.forEach(([accId, txType, totalAmt, cnt]) => {
        const entry = accMap[accId];
        if (!entry) return;
        const amt = parseFloat(totalAmt) || 0;
        const count = parseInt(cnt, 10) || 0;
        entry.tx_count += count;
        if (txType === 'deposit') entry.deposits_in += amt;
        else if (txType === 'payment') entry.payments_out += amt;
      });
    }

    // Aggregate sales received into accounts
    const salesRes = db.exec(`
      SELECT id, sale_date, payment_method, (total_amount + COALESCE(misc_charges, 0) - COALESCE(discount, 0)) as bill_amt
      FROM sales
      WHERE COALESCE(web_status, 'confirmed') = 'confirmed'
        AND payment_method IS NOT NULL
        AND payment_method != ''
    `);
    if (salesRes.length) {
      salesRes[0].values.forEach(([, saleDate, pm, billAmt]) => {
        const parts = parsePaymentParts(pm, parseFloat(billAmt) || 0);
        for (const p of parts) {
          const matched = matchAccount(p, accounts);
          if (!matched) continue;
          const entry = accMap[matched.id];
          if (!entry) continue;
          // Respect opening_date if set (avoid double-counting old sales included in opening balance)
          if (entry.opening_date && saleDate && String(saleDate).slice(0, 10) < String(entry.opening_date).slice(0, 10)) {
            continue;
          }
          entry.sales_in += p.amount;
          entry.sales_count += 1;
        }
      });
    }
  }

  const list = accounts.map((a) => {
    const e = accMap[a.id];
    e.current_balance = e.opening_balance + e.sales_in + e.deposits_in - e.payments_out;
    return e;
  });

  const totals = list.reduce(
    (acc, a) => {
      acc.total_opening += a.opening_balance;
      acc.total_sales_in += a.sales_in;
      acc.total_deposits_in += a.deposits_in;
      acc.total_payments_out += a.payments_out;
      acc.total_balance += a.current_balance;
      return acc;
    },
    {
      total_opening: 0,
      total_sales_in: 0,
      total_deposits_in: 0,
      total_payments_out: 0,
      total_balance: 0,
    }
  );

  return { accounts: list, ...totals };
}

function getAccountLedger(db, accountId) {
  const accounts = getAllActiveAccounts(db);
  const account = accounts.find((a) => Number(a.id) === Number(accountId));
  if (!account) return { error: 'Account not found' };

  const entries = [];

  // Opening balance row
  entries.push({
    key: `opening-${account.id}`,
    source: 'opening',
    date: account.opening_date || (account.created_at ? String(account.created_at).slice(0, 10) : ''),
    time: '00:00:00',
    tx_type: 'opening',
    title: 'Opening Balance',
    description: account.notes || 'Initial account balance',
    reference: '',
    amount_in: account.opening_balance >= 0 ? account.opening_balance : 0,
    amount_out: account.opening_balance < 0 ? Math.abs(account.opening_balance) : 0,
  });

  // Sales received into this account
  const salesStmt = db.prepare(`
    SELECT id, invoice_no, sale_date, created_at, customer_name, payment_method,
           (total_amount + COALESCE(misc_charges, 0) - COALESCE(discount, 0)) as bill_amt
    FROM sales
    WHERE COALESCE(web_status, 'confirmed') = 'confirmed'
      AND payment_method IS NOT NULL
      AND payment_method != ''
    ORDER BY sale_date ASC, created_at ASC
  `);
  while (salesStmt.step()) {
    const s = salesStmt.getAsObject();
    if (account.opening_date && s.sale_date && String(s.sale_date).slice(0, 10) < String(account.opening_date).slice(0, 10)) {
      continue;
    }
    const parts = parsePaymentParts(s.payment_method, parseFloat(s.bill_amt) || 0);
    for (const p of parts) {
      const matched = matchAccount(p, accounts);
      if (matched && Number(matched.id) === Number(account.id)) {
        entries.push({
          key: `sale-${s.id}-${entries.length}`,
          source: 'sale',
          sale_id: s.id,
          date: String(s.sale_date || '').slice(0, 10),
          time: s.created_at ? String(s.created_at).slice(11, 19) : '',
          created_at: s.created_at,
          tx_type: 'sale',
          title: `Sale Inv #${s.invoice_no || s.id}`,
          description: s.customer_name ? `Received from ${s.customer_name}` : 'Sale payment received',
          reference: s.invoice_no || String(s.id),
          amount_in: p.amount,
          amount_out: 0,
        });
      }
    }
  }
  salesStmt.free();

  // Manual transactions (deposits & payments out)
  const txStmt = db.prepare(`
    SELECT id, tx_type, amount, tx_date, description, reference, created_by, created_at
    FROM account_transactions
    WHERE account_id = ?
    ORDER BY tx_date ASC, created_at ASC, id ASC
  `);
  txStmt.bind([Number(account.id)]);
  while (txStmt.step()) {
    const tx = txStmt.getAsObject();
    const amt = parseFloat(tx.amount) || 0;
    const isDeposit = tx.tx_type === 'deposit';
    entries.push({
      key: `tx-${tx.id}`,
      source: 'manual',
      tx_id: tx.id,
      date: String(tx.tx_date || '').slice(0, 10),
      time: tx.created_at ? String(tx.created_at).slice(11, 19) : '',
      created_at: tx.created_at,
      tx_type: tx.tx_type,
      title: isDeposit ? 'Deposit / Money In' : 'Payment Made / Money Out',
      description: tx.description || '',
      reference: tx.reference || '',
      created_by: tx.created_by || '',
      amount_in: isDeposit ? amt : 0,
      amount_out: isDeposit ? 0 : amt,
    });
  }
  txStmt.free();

  // Sort chronologically (opening first)
  entries.sort((a, b) => {
    if (a.tx_type === 'opening') return -1;
    if (b.tx_type === 'opening') return 1;
    const dCmp = (a.date || '').localeCompare(b.date || '');
    if (dCmp !== 0) return dCmp;
    return (a.time || '').localeCompare(b.time || '');
  });

  // Compute running balance
  let running = 0;
  const ledger = entries.map((e) => {
    running += e.amount_in - e.amount_out;
    return { ...e, balance: running };
  });

  return {
    account: { ...account, current_balance: running },
    ledger,
  };
}

function registerAccountsHandlers(ipcMain, db, saveDatabase) {
  ipcMain.handle('get-bank-accounts', async () => {
    try {
      return computeAccountBalances(db);
    } catch (err) {
      console.error('Error getting bank accounts:', err);
      return { error: err.message, accounts: [], total_balance: 0 };
    }
  });

  ipcMain.handle('save-bank-account', async (event, payload) => {
    try {
      const method = String(payload.method || '').trim();
      const bank_name = String(payload.bank_name || '').trim();
      const account_title = String(payload.account_title || '').trim();
      const account_number = String(payload.account_number || '').trim();
      const opening_balance = parseFloat(payload.opening_balance) || 0;
      const opening_date = payload.opening_date ? String(payload.opening_date).slice(0, 10) : new Date().toISOString().slice(0, 10);
      const is_default = payload.is_default ? 1 : 0;
      const notes = String(payload.notes || '').trim();

      if (!method) return { success: false, error: 'Please select a bank / payment method.' };
      if (!account_number) return { success: false, error: 'Please enter an account number.' };

      if (is_default) {
        db.run('UPDATE bank_accounts SET is_default = 0 WHERE LOWER(method) = LOWER(?)', [method]);
      }

      db.run(
        `INSERT INTO bank_accounts (method, bank_name, account_title, account_number, opening_balance, opening_date, is_active, is_default, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, datetime('now', 'localtime'), datetime('now', 'localtime'))`,
        [method, bank_name, account_title, account_number, opening_balance, opening_date, is_default, notes]
      );
      saveDatabase();
      return { success: true, ...computeAccountBalances(db) };
    } catch (err) {
      console.error('Error saving bank account:', err);
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('update-bank-account', async (event, payload) => {
    try {
      const id = Number(payload.id);
      if (!id) return { success: false, error: 'Account ID is required.' };

      const method = String(payload.method || '').trim();
      const bank_name = String(payload.bank_name || '').trim();
      const account_title = String(payload.account_title || '').trim();
      const account_number = String(payload.account_number || '').trim();
      const opening_balance = parseFloat(payload.opening_balance) || 0;
      const opening_date = payload.opening_date ? String(payload.opening_date).slice(0, 10) : null;
      const is_default = payload.is_default ? 1 : 0;
      const notes = String(payload.notes || '').trim();

      if (!method) return { success: false, error: 'Please select a bank / payment method.' };
      if (!account_number) return { success: false, error: 'Please enter an account number.' };

      if (is_default) {
        db.run('UPDATE bank_accounts SET is_default = 0 WHERE LOWER(method) = LOWER(?) AND id != ?', [method, id]);
      }

      db.run(
        `UPDATE bank_accounts
         SET method = ?, bank_name = ?, account_title = ?, account_number = ?,
             opening_balance = ?, opening_date = ?, is_default = ?, notes = ?,
             updated_at = datetime('now', 'localtime')
         WHERE id = ?`,
        [method, bank_name, account_title, account_number, opening_balance, opening_date, is_default, notes, id]
      );
      saveDatabase();
      return { success: true, ...computeAccountBalances(db) };
    } catch (err) {
      console.error('Error updating bank account:', err);
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('delete-bank-account', async (event, accountId) => {
    try {
      const id = Number(accountId);
      if (!id) return { success: false, error: 'Account ID is required.' };
      db.run('DELETE FROM account_transactions WHERE account_id = ?', [id]);
      db.run('DELETE FROM bank_accounts WHERE id = ?', [id]);
      saveDatabase();
      return { success: true, ...computeAccountBalances(db) };
    } catch (err) {
      console.error('Error deleting bank account:', err);
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('get-account-ledger', async (event, accountId) => {
    try {
      return getAccountLedger(db, accountId);
    } catch (err) {
      console.error('Error getting account ledger:', err);
      return { error: err.message };
    }
  });

  ipcMain.handle('add-account-transaction', async (event, payload) => {
    try {
      const account_id = Number(payload.account_id);
      const tx_type = payload.tx_type === 'deposit' ? 'deposit' : 'payment';
      const amount = parseFloat(payload.amount);
      const tx_date = payload.tx_date ? String(payload.tx_date).slice(0, 10) : new Date().toISOString().slice(0, 10);
      const description = String(payload.description || '').trim();
      const reference = String(payload.reference || '').trim();
      const created_by = String(payload.created_by || '').trim();

      if (!account_id) return { success: false, error: 'Please select an account.' };
      if (!Number.isFinite(amount) || amount <= 0) return { success: false, error: 'Amount must be greater than 0.' };

      db.run(
        `INSERT INTO account_transactions (account_id, tx_type, amount, tx_date, description, reference, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))`,
        [account_id, tx_type, amount, tx_date, description, reference, created_by]
      );
      saveDatabase();
      return { success: true, ...computeAccountBalances(db) };
    } catch (err) {
      console.error('Error adding account transaction:', err);
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('delete-account-transaction', async (event, txId) => {
    try {
      const id = Number(txId);
      if (!id) return { success: false, error: 'Transaction ID is required.' };
      db.run('DELETE FROM account_transactions WHERE id = ?', [id]);
      saveDatabase();
      return { success: true, ...computeAccountBalances(db) };
    } catch (err) {
      console.error('Error deleting account transaction:', err);
      return { success: false, error: err.message };
    }
  });
}

module.exports = registerAccountsHandlers;
module.exports.computeAccountBalances = computeAccountBalances;
module.exports.getAllActiveAccounts = getAllActiveAccounts;
module.exports.isDigitalMethod = isDigitalMethod;
