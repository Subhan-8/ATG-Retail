/**
 * Database schema: table creation and additive column migrations.
 * Called once at startup after the database is loaded into memory.
 *
 * @param {object} db - The sql.js Database instance (in-memory)
 */
function runMigrations(db) {
  // ── Products ────────────────────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_no TEXT UNIQUE NOT NULL,
      sku TEXT,
      description TEXT NOT NULL,
      purchase_rate REAL NOT NULL,
      sale_rate REAL NOT NULL,
      sizing TEXT NOT NULL,
      packing_quantity INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Add SKU column for existing databases if missing
  const columns = db.exec("PRAGMA table_info(products);");
  const hasCol = (name) => Array.isArray(columns) && columns.length > 0 && columns[0].values.some((row) => row[1] === name);

  if (!hasCol('sku'))         db.run('ALTER TABLE products ADD COLUMN sku TEXT;');
  if (!hasCol('category'))    db.run('ALTER TABLE products ADD COLUMN category TEXT;');
  if (!hasCol('size_range'))  db.run('ALTER TABLE products ADD COLUMN size_range TEXT;');
  if (!hasCol('photo_path'))  db.run('ALTER TABLE products ADD COLUMN photo_path TEXT;');
  if (!hasCol('item_name'))   db.run('ALTER TABLE products ADD COLUMN item_name TEXT;');
  if (!hasCol('is_live'))     db.run('ALTER TABLE products ADD COLUMN is_live INTEGER DEFAULT 0;');
  if (!hasCol('updated_at'))  db.run('ALTER TABLE products ADD COLUMN updated_at DATETIME;');
  if (!hasCol('web_price'))   { try { db.run('ALTER TABLE products ADD COLUMN web_price REAL;'); } catch (e) {} }

  // ── Product Variants ────────────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS product_variants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      size TEXT NOT NULL,
      label TEXT NOT NULL,
      value TEXT,
      sale_rate REAL,
      position INTEGER NOT NULL,
      FOREIGN KEY (product_id) REFERENCES products(id)
    );
  `);

  // Add sale_rate column to variants if missing
  const variantColumns = db.exec("PRAGMA table_info(product_variants);");
  const vHasCol = (name) => Array.isArray(variantColumns) && variantColumns.length > 0 && variantColumns[0].values.some((row) => row[1] === name);

  if (!vHasCol('sale_rate'))   db.run('ALTER TABLE product_variants ADD COLUMN sale_rate REAL;');
  if (!vHasCol('photo_path'))  db.run('ALTER TABLE product_variants ADD COLUMN photo_path TEXT;');
  if (!vHasCol('item_code')) {
    db.run('ALTER TABLE product_variants ADD COLUMN item_code TEXT;');
    // Migration: Populate item_code for existing variants (ItemNo + Label)
    db.run(`
      UPDATE product_variants 
      SET item_code = (SELECT item_no FROM products WHERE products.id = product_variants.product_id) || label
    `);
    console.log('[MIGRATION] Populated item_code in product_variants');
  }
  if (!vHasCol('web_price')) { try { db.run('ALTER TABLE product_variants ADD COLUMN web_price REAL;'); } catch (e) {} }

  // Extra product photos and videos (New Item → "More photos & videos"), shown after the main
  // photo on the website. Files live in <photos>/media/, named by content hash (no duplicates).
  // cloud_url caches the Supabase Storage URL so an unchanged file is never uploaded twice.
  db.run(`
    CREATE TABLE IF NOT EXISTS product_media (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      kind TEXT NOT NULL,          -- 'image' | 'video'
      file_name TEXT NOT NULL,     -- inside <photos>/media/
      position INTEGER NOT NULL DEFAULT 0,
      cloud_url TEXT,
      created_at DATETIME DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (product_id) REFERENCES products(id)
    );
  `);
  db.run('CREATE INDEX IF NOT EXISTS idx_product_media_product ON product_media(product_id, position);');

  // ── Website catch-up queue ──────────────────────────────────────────────
  // Website updates that failed (no internet / Supabase down), retried by runCloudCatchUp()
  // in cloud-sync.js. One row per kind+key (e.g. 'stock' + '10A', 'product' + id).
  db.run(`
    CREATE TABLE IF NOT EXISTS cloud_outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      key TEXT NOT NULL,
      payload TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      next_try_at TEXT,            -- UTC ISO; NULL = try on the next pass
      created_at DATETIME,
      updated_at DATETIME,
      UNIQUE(kind, key)
    );
  `);

  // ── Users ───────────────────────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Check if users table has 'role' and 'permissions' columns
  const userColumns = db.exec("PRAGMA table_info(users);");
  const uHasCol = (name) => Array.isArray(userColumns) && userColumns.length > 0 && userColumns[0].values.some((row) => row[1] === name);

  if (!uHasCol('role')) {
    db.run("ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'user';");
    db.run("ALTER TABLE users ADD COLUMN permissions TEXT DEFAULT '[]';");
    // Set first user as admin if exists
    db.run(`UPDATE users SET role = 'admin', permissions = '["all"]' WHERE id = 1`);
  }

  // Two-Factor Authentication columns (additive, idempotent)
  if (!uHasCol('two_factor_enabled')) {
    console.log('[MIGRATION] Adding two-factor authentication columns to users table');
    db.run("ALTER TABLE users ADD COLUMN two_factor_enabled INTEGER DEFAULT 0;");
    db.run("ALTER TABLE users ADD COLUMN two_factor_method TEXT DEFAULT '';");
    db.run("ALTER TABLE users ADD COLUMN two_factor_contact TEXT DEFAULT '';");
  }

  // 2FA now supports BOTH channels at once: separate email + phone columns.
  if (!uHasCol('two_factor_email')) {
    console.log('[MIGRATION] Adding two_factor_email / two_factor_phone columns to users table');
    db.run("ALTER TABLE users ADD COLUMN two_factor_email TEXT DEFAULT '';");
    db.run("ALTER TABLE users ADD COLUMN two_factor_phone TEXT DEFAULT '';");
    // Backfill from the legacy single method/contact so existing 2FA users keep working
    db.run("UPDATE users SET two_factor_email = two_factor_contact WHERE two_factor_method = 'email' AND IFNULL(two_factor_contact,'') <> '';");
    db.run("UPDATE users SET two_factor_phone = two_factor_contact WHERE two_factor_method = 'whatsapp' AND IFNULL(two_factor_contact,'') <> '';");
  }

  // Facial Recognition Login columns (additive, idempotent)
  if (!uHasCol('face_required')) db.run('ALTER TABLE users ADD COLUMN face_required INTEGER DEFAULT 0;');
  if (!uHasCol('face_enabled')) {
    console.log('[MIGRATION] Adding facial recognition columns to users table');
    db.run("ALTER TABLE users ADD COLUMN face_enabled INTEGER DEFAULT 0;");
    db.run("ALTER TABLE users ADD COLUMN face_descriptors TEXT DEFAULT '[]';");
    db.run("ALTER TABLE users ADD COLUMN face_updated_at DATETIME;");
  }

  // ── Purchases ───────────────────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      purchase_date DATE NOT NULL,
      invoice_no TEXT,
      supplier_name TEXT NOT NULL,
      total_amount REAL NOT NULL,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Add invoice_no column for existing databases if missing
  const purchaseColumns = db.exec("PRAGMA table_info(purchases);");
  const pHasCol = (name) => Array.isArray(purchaseColumns) && purchaseColumns.length > 0 && purchaseColumns[0].values.some((row) => row[1] === name);

  if (!pHasCol('invoice_no'))   db.run('ALTER TABLE purchases ADD COLUMN invoice_no TEXT;');
  if (!pHasCol('is_posted'))    db.run('ALTER TABLE purchases ADD COLUMN is_posted INTEGER DEFAULT 0;');
  if (!pHasCol('discount'))     db.run('ALTER TABLE purchases ADD COLUMN discount REAL DEFAULT 0;');
  if (!pHasCol('misc_charges')) db.run('ALTER TABLE purchases ADD COLUMN misc_charges REAL DEFAULT 0;');

  // ── Purchase Items ──────────────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS purchase_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      purchase_id INTEGER NOT NULL,
      product_id INTEGER,
      item_code TEXT,
      item_description TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      rate REAL NOT NULL,
      amount REAL NOT NULL,
      FOREIGN KEY (purchase_id) REFERENCES purchases(id),
      FOREIGN KEY (product_id) REFERENCES products(id)
    );
  `);

  // ── Purchase Returns ────────────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS purchase_returns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_date DATE NOT NULL,
      invoice_no TEXT,
      supplier_name TEXT NOT NULL,
      total_amount REAL NOT NULL,
      notes TEXT,
      return_no TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Migration for return_no in purchase_returns
  const prCols = db.exec("PRAGMA table_info(purchase_returns);");
  if (!prCols[0].values.some(r => r[1] === 'return_no')) {
    db.run('ALTER TABLE purchase_returns ADD COLUMN return_no TEXT;');
  }

  // Re-numbering logic for purchase_returns if they have big numbers
  const prBig = db.exec("SELECT COUNT(*) FROM purchase_returns WHERE CAST(return_no AS INTEGER) > 1000000 OR return_no IS NULL");
  if (prBig[0].values[0][0] > 0) {
    const allPR = db.exec("SELECT id FROM purchase_returns ORDER BY id ASC");
    if (allPR.length > 0 && allPR[0].values) {
      allPR[0].values.forEach((row, index) => {
        db.run("UPDATE purchase_returns SET return_no = ? WHERE id = ?", [String(index + 1), row[0]]);
      });
      console.log(`[MIGRATION] Re-numbered ${allPR[0].values.length} purchase returns`);
    }
  }

  // Add is_posted column to purchase_returns if missing
  const returnColumns = db.exec("PRAGMA table_info(purchase_returns);");
  const rHasCol = (name) => Array.isArray(returnColumns) && returnColumns.length > 0 && returnColumns[0].values.some((row) => row[1] === name);
  if (!rHasCol('is_posted')) {
    db.run('ALTER TABLE purchase_returns ADD COLUMN is_posted INTEGER DEFAULT 0;');
    console.log('Added is_posted column to purchase_returns');
  }

  // ── Sales Returns ───────────────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS sales_returns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_date DATE NOT NULL,
      invoice_no TEXT,
      customer_name TEXT,
      total_amount REAL,
      notes TEXT,
      return_no TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Migration for return_no, is_posted, is_open_return in sales_returns
  const srCols = db.exec("PRAGMA table_info(sales_returns);");
  const srColValues = srCols[0].values;
  if (!srColValues.some(r => r[1] === 'return_no'))  db.run('ALTER TABLE sales_returns ADD COLUMN return_no TEXT;');
  if (!srColValues.some(r => r[1] === 'is_posted')) {
    db.run('ALTER TABLE sales_returns ADD COLUMN is_posted INTEGER DEFAULT 0;');
    console.log('[MIGRATION] Added is_posted column to sales_returns');
  }
  if (!srColValues.some(r => r[1] === 'is_open_return')) {
    db.run('ALTER TABLE sales_returns ADD COLUMN is_open_return INTEGER DEFAULT 0;');
    console.log('[MIGRATION] Added is_open_return column to sales_returns');
  }

  // Re-numbering logic for sales_returns if they have big numbers
  const srBig = db.exec("SELECT COUNT(*) FROM sales_returns WHERE CAST(return_no AS INTEGER) > 1000000 OR return_no IS NULL");
  if (srBig[0].values[0][0] > 0) {
    const allSR = db.exec("SELECT id FROM sales_returns ORDER BY id ASC");
    if (allSR.length > 0 && allSR[0].values) {
      allSR[0].values.forEach((row, index) => {
        db.run("UPDATE sales_returns SET return_no = ? WHERE id = ?", [String(index + 1), row[0]]);
      });
      console.log(`[MIGRATION] Re-numbered ${allSR[0].values.length} sales returns`);
    }
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS sales_return_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_id INTEGER,
      product_id INTEGER,
      item_code TEXT,
      item_description TEXT,
      quantity REAL,
      price REAL,
      amount REAL,
      discount REAL DEFAULT 0,
      web_price REAL,
      is_web_sale INTEGER DEFAULT 0,
      sold_rate REAL,
      sold_customer_name TEXT,
      sold_invoice_no TEXT,
      FOREIGN KEY(return_id) REFERENCES sales_returns(id)
    )
  `);

  // Ensure discount, web_price, is_web_sale, sold_rate, sold_customer_name, sold_invoice_no columns exist in sales_return_items
  const sriCols = db.exec("PRAGMA table_info(sales_return_items);");
  const sriHasCol = (name) => Array.isArray(sriCols) && sriCols.length > 0 && sriCols[0].values.some((row) => row[1] === name);
  if (!sriHasCol('discount'))           { try { db.run('ALTER TABLE sales_return_items ADD COLUMN discount REAL DEFAULT 0;'); } catch (e) {} }
  if (!sriHasCol('web_price'))          { try { db.run('ALTER TABLE sales_return_items ADD COLUMN web_price REAL;'); } catch (e) {} }
  if (!sriHasCol('is_web_sale'))        { try { db.run('ALTER TABLE sales_return_items ADD COLUMN is_web_sale INTEGER DEFAULT 0;'); } catch (e) {} }
  if (!sriHasCol('sold_rate'))          { try { db.run('ALTER TABLE sales_return_items ADD COLUMN sold_rate REAL;'); } catch (e) {} }
  if (!sriHasCol('sold_customer_name')) { try { db.run('ALTER TABLE sales_return_items ADD COLUMN sold_customer_name TEXT;'); } catch (e) {} }
  if (!sriHasCol('sold_invoice_no'))    { try { db.run('ALTER TABLE sales_return_items ADD COLUMN sold_invoice_no TEXT;'); } catch (e) {} }

  // ── Purchase Return Items ───────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS purchase_return_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_id INTEGER NOT NULL,
      product_id INTEGER,
      item_code TEXT,
      item_description TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      rate REAL NOT NULL,
      amount REAL NOT NULL,
      FOREIGN KEY (return_id) REFERENCES purchase_returns(id),
      FOREIGN KEY (product_id) REFERENCES products(id)
    );
  `);

  // ── Profit Sheet ────────────────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS profit_sheet (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      size TEXT NOT NULL,
      percent REAL DEFAULT 0,
      rs REAL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // ── Companies ───────────────────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS companies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // ── Default placeholder item "N" ────────────────────────────────────────
  const existingN = db.exec("SELECT id, item_no FROM products WHERE item_no = 'N' LIMIT 1;");
  if (existingN && existingN.length > 0 && existingN[0].values && existingN[0].values.length > 0) {
    const productId = existingN[0].values[0][0];
    db.run('DELETE FROM product_variants WHERE product_id = ?', [productId]);
    db.run(`
      UPDATE products 
      SET size_range = 'Zero', sizing = 'Zero', purchase_rate = 0, sale_rate = 0, description = 'Placeholder'
      WHERE id = ?
    `, [productId]);
    db.run(`
      INSERT INTO product_variants (product_id, size, label, value, sale_rate, position, item_code)
      VALUES (?, 'Zero', '', 'Zero+', 0, 0, 'N')
    `, [productId]);
    db.run(`
      UPDATE product_variants 
      SET item_code = 'N' 
      WHERE product_id = ? AND (item_code IS NULL OR item_code = '' OR item_code != 'N');
    `, [productId]);
    console.log('Updated existing placeholder item N to new structure');
  } else {
    db.run(`
      INSERT INTO products (item_no, description, category, size_range, purchase_rate, sale_rate, packing_quantity, sizing, created_at)
      VALUES ('N', 'Placeholder', 'Boy F/S', 'Zero', 0, 0, 6, 'Zero', datetime('now'))
    `);
    const productResult = db.exec("SELECT id FROM products WHERE item_no = 'N' LIMIT 1;");
    if (productResult && productResult.length > 0 && productResult[0].values && productResult[0].values.length > 0) {
      const productId = productResult[0].values[0][0];
      db.run(`
        INSERT INTO product_variants (product_id, size, label, value, sale_rate, position, item_code)
        VALUES (?, 'Zero', '', 'Zero+', 0, 0, 'N')
      `, [productId]);
    }
    console.log('Created default placeholder item N with 0 rates');
  }

  // ── Add item_code column to purchase_items if missing ───────────────────
  const piColumns = db.exec("PRAGMA table_info(purchase_items);");
  const piHasCol = (name) => Array.isArray(piColumns) && piColumns.length > 0 && piColumns[0].values.some((row) => row[1] === name);
  if (!piHasCol('item_code')) db.run('ALTER TABLE purchase_items ADD COLUMN item_code TEXT;');

  // ── Sales ───────────────────────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_date DATE NOT NULL,
      invoice_no TEXT,
      customer_name TEXT,
      total_amount REAL NOT NULL,
      payment_method TEXT DEFAULT 'Cash',
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Add columns to sales if missing
  const salesColumns = db.exec("PRAGMA table_info(sales);");
  const sHasCol = (name) => Array.isArray(salesColumns) && salesColumns.length > 0 && salesColumns[0].values.some((row) => row[1] === name);

  if (!sHasCol('updated_at'))      db.run('ALTER TABLE sales ADD COLUMN updated_at DATETIME;');
  if (!sHasCol('discount'))        db.run('ALTER TABLE sales ADD COLUMN discount REAL DEFAULT 0;');
  if (!sHasCol('misc_charges'))    db.run('ALTER TABLE sales ADD COLUMN misc_charges REAL DEFAULT 0;');
  if (!sHasCol('customer_phone'))  db.run('ALTER TABLE sales ADD COLUMN customer_phone TEXT;');
  if (!sHasCol('total_quantity')) {
    db.run('ALTER TABLE sales ADD COLUMN total_quantity INTEGER DEFAULT 0;');
    // Backfill existing sales with calculated quantities
    try {
      db.run(`
        UPDATE sales 
        SET total_quantity = (
          SELECT COALESCE(SUM(quantity), 0) 
          FROM sale_items 
          WHERE sale_items.sale_id = sales.id
        )
      `);
    } catch (e) { console.error('Error backfilling total_quantity:', e); }
  }
  if (!sHasCol('user_id'))          db.run('ALTER TABLE sales ADD COLUMN user_id INTEGER;');
  if (!sHasCol('created_by_name'))  { try { db.run('ALTER TABLE sales ADD COLUMN created_by_name TEXT;'); } catch (_) {} }
  if (!sHasCol('web_order_number')) { try { db.run('ALTER TABLE sales ADD COLUMN web_order_number TEXT;'); } catch (_) {} }
  if (!sHasCol('receipt_url'))      { try { db.run('ALTER TABLE sales ADD COLUMN receipt_url TEXT;'); } catch (_) {} }
  // Website order confirmation code (electron/order-code.js)
  if (!sHasCol('order_code'))       db.run('ALTER TABLE sales ADD COLUMN order_code TEXT;');

  // Website orders workflow (Web Orders page): 'pending' → 'confirmed' | 'cancelled'.
  // NULL = in-store sale. Only in-store and confirmed web orders count in reports; a pending
  // order keeps its sale_items so its stock stays held, and cancelling removes them (snapshot
  // kept in cancelled_items) so the stock returns.
  if (!sHasCol('web_status'))        db.run('ALTER TABLE sales ADD COLUMN web_status TEXT;');
  if (!sHasCol('web_status_at'))     db.run('ALTER TABLE sales ADD COLUMN web_status_at TEXT;');
  if (!sHasCol('web_status_by'))     db.run('ALTER TABLE sales ADD COLUMN web_status_by TEXT;');
  if (!sHasCol('web_cancel_reason')) db.run('ALTER TABLE sales ADD COLUMN web_cancel_reason TEXT;');
  if (!sHasCol('cancelled_items'))   db.run('ALTER TABLE sales ADD COLUMN cancelled_items TEXT;');
  // Delivery details as received from the website (JSON: address, city, locationUrl, email, …)
  if (!sHasCol('web_details'))       db.run('ALTER TABLE sales ADD COLUMN web_details TEXT;');

  // Backfill: older web orders only carried their number inside notes ("Online Web Order #ATG-12 | …")
  try {
    const legacy = db.exec("SELECT id, notes FROM sales WHERE web_order_number IS NULL AND notes LIKE 'Online Web Order #%'");
    if (legacy.length) {
      for (const [id, notes] of legacy[0].values) {
        const m = String(notes || '').match(/^Online Web Order #([A-Za-z0-9_-]+)/);
        if (m) db.run('UPDATE sales SET web_order_number = ? WHERE id = ?', [m[1], id]);
      }
      console.log(`[MIGRATION] Linked ${legacy[0].values.length} older web orders to their order numbers`);
    }
  } catch (e) { console.error('[MIGRATION] web_order_number backfill failed:', e.message); }
  // Web orders imported before the confirm/cancel workflow were already counted as sales
  try {
    db.run("UPDATE sales SET web_status = 'confirmed' WHERE web_order_number IS NOT NULL AND web_status IS NULL");
  } catch (e) { console.error('[MIGRATION] web_status backfill failed:', e.message); }

  // Key/value app settings that must travel with the DB (e.g. order code secret)
  db.run(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
  `);

  // Add user_id column to sales_returns if missing
  try { db.exec('ALTER TABLE sales_returns ADD COLUMN user_id INTEGER'); } catch (e) { /* Column likely exists */ }

  // ── Sale Items ──────────────────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL,
      product_id INTEGER,
      item_code TEXT,
      item_description TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      sale_rate REAL NOT NULL,
      purchase_rate REAL NOT NULL,
      amount REAL NOT NULL,
      profit REAL NOT NULL,
      FOREIGN KEY (sale_id) REFERENCES sales(id),
      FOREIGN KEY (product_id) REFERENCES products(id)
    );
  `);

  // Add item_code and photo_path columns to sale_items if missing
  const siColumns = db.exec("PRAGMA table_info(sale_items);");
  const siHasCol = (name) => Array.isArray(siColumns) && siColumns.length > 0 && siColumns[0].values.some((row) => row[1] === name);
  if (!siHasCol('item_code'))   db.run('ALTER TABLE sale_items ADD COLUMN item_code TEXT;');
  if (!siHasCol('photo_path'))  { try { db.run('ALTER TABLE sale_items ADD COLUMN photo_path TEXT;'); } catch (e) {} }

  // ── Backfill item_code for all transaction tables ───────────────────────
  const tablesToBackfill = ['purchase_items', 'sale_items', 'purchase_return_items', 'sales_return_items'];
  tablesToBackfill.forEach(table => {
    try {
      db.run(`
        UPDATE ${table} 
        SET item_code = (
          SELECT pv.item_code 
          FROM product_variants pv 
          WHERE pv.product_id = ${table}.product_id 
          ORDER BY pv.position ASC 
          LIMIT 1
        )
        WHERE (item_code IS NULL OR item_code = '') 
        AND product_id IS NOT NULL;
      `);
      console.log(`[MIGRATION] Backfilled item_code in ${table}`);
    } catch (e) {
      console.error(`[MIGRATION] Failed backfill for ${table}:`, e.message);
    }
  });

  // ── Stock Adjustments ───────────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS stock_adjustments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_code TEXT NOT NULL,
      adjustment_qty INTEGER NOT NULL,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // ── Stock Reservations ──────────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS stock_reservations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      web_order_number TEXT NOT NULL,
      customer_name TEXT,
      customer_phone TEXT,
      customer_email TEXT,
      item_code TEXT NOT NULL,
      quantity INTEGER DEFAULT 1,
      size TEXT,
      expires_at TEXT NOT NULL,
      status TEXT DEFAULT 'active',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // ── Bank & Wallet Accounts ──────────────────────────────────────────────
  db.run(`
    CREATE TABLE IF NOT EXISTS bank_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      method TEXT NOT NULL,
      bank_name TEXT DEFAULT '',
      account_title TEXT DEFAULT '',
      account_number TEXT NOT NULL,
      opening_balance REAL DEFAULT 0,
      opening_date DATE,
      is_active INTEGER DEFAULT 1,
      is_default INTEGER DEFAULT 0,
      notes TEXT DEFAULT '',
      created_at DATETIME DEFAULT (datetime('now', 'localtime')),
      updated_at DATETIME DEFAULT (datetime('now', 'localtime'))
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS account_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL,
      tx_type TEXT NOT NULL,
      amount REAL NOT NULL,
      tx_date DATE NOT NULL,
      description TEXT DEFAULT '',
      reference TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      created_at DATETIME DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (account_id) REFERENCES bank_accounts(id)
    );
  `);

  // ── Indexes ─────────────────────────────────────────────────────────────
  db.run('CREATE INDEX IF NOT EXISTS idx_variant_item_code ON product_variants(item_code);');
  db.run('CREATE INDEX IF NOT EXISTS idx_sale_item_code ON sale_items(item_code);');
  db.run('CREATE INDEX IF NOT EXISTS idx_purchase_item_code ON purchase_items(item_code);');
  db.run('CREATE INDEX IF NOT EXISTS idx_purchase_returns_item_code ON purchase_return_items(item_code);');
  db.run('CREATE INDEX IF NOT EXISTS idx_sales_returns_item_code ON sales_return_items(item_code);');
  db.run('CREATE INDEX IF NOT EXISTS idx_stock_adjustments_item_code ON stock_adjustments(item_code);');
  db.run('CREATE INDEX IF NOT EXISTS idx_stock_res_code ON stock_reservations(item_code, status);');
  db.run('CREATE INDEX IF NOT EXISTS idx_stock_res_order ON stock_reservations(web_order_number);');
  db.run('CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase_id ON purchase_items(purchase_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON sale_items(sale_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_sales_returns_return_id ON sales_return_items(return_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_account_tx_account_id ON account_transactions(account_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_account_tx_date ON account_transactions(tx_date);');
}

module.exports = { runMigrations };
