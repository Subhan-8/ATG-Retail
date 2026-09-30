const nodeFetch = require('node-fetch');
const WebSocket = require('ws');

// Polyfill Web Fetch APIs and WebSocket for Electron Node.js environment
if (typeof global.fetch === 'undefined') {
  global.fetch = nodeFetch;
}
if (typeof global.Headers === 'undefined') {
  global.Headers = nodeFetch.Headers;
}
if (typeof global.Request === 'undefined') {
  global.Request = nodeFetch.Request;
}
if (typeof global.Response === 'undefined') {
  global.Response = nodeFetch.Response;
}
if (typeof global.WebSocket === 'undefined') {
  global.WebSocket = WebSocket;
}

const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
const Store = require('electron-store');

// ── Shared Storage for Configuration ─────────────────────────────────────────
const sharedDataDir = path.join(process.env.ALLUSERSPROFILE || 'C:\\ProgramData', 'al-touheed-garments');
const store = new Store({ cwd: sharedDataDir });

// ── Default Fallback Configuration ──────────────────────────────────────────
const DEFAULT_CLOUD_SETTINGS = {
  supabaseUrl: 'https://fmhopmvmicietfjkxguu.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZtaG9wbXZtaWNpZXRmamt4Z3V1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwODc2MzUsImV4cCI6MjEwNTY2MzYzNX0.S5JQwjMRWBzYLocTx56DHG5OsiSrwiM2MFUkvo4QFPc',
  supabaseServiceKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZtaG9wbXZtaWNpZXRmamt4Z3V1Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc5MDA4NzYzNSwiZXhwIjoyMTA1NjYzNjM1fQ.xasoxM9sDWHLxKgqq552y_Uuak_zCgLmsevQja540Ic',
  websiteUrl: 'https://atg-brown.vercel.app/'
};

/**
 * Returns current cloud settings from store or defaults
 */
function getCloudConfig() {
  const saved = store.get('cloudSettings');
  return {
    supabaseUrl: (saved && typeof saved.supabaseUrl === 'string' && saved.supabaseUrl.trim()) 
      ? saved.supabaseUrl.trim() 
      : DEFAULT_CLOUD_SETTINGS.supabaseUrl,
    supabaseAnonKey: (saved && typeof saved.supabaseAnonKey === 'string' && saved.supabaseAnonKey.trim()) 
      ? saved.supabaseAnonKey.trim() 
      : DEFAULT_CLOUD_SETTINGS.supabaseAnonKey,
    supabaseServiceKey: (saved && typeof saved.supabaseServiceKey === 'string' && saved.supabaseServiceKey.trim()) 
      ? saved.supabaseServiceKey.trim() 
      : DEFAULT_CLOUD_SETTINGS.supabaseServiceKey,
    websiteUrl: (saved && typeof saved.websiteUrl === 'string' && saved.websiteUrl.trim()) 
      ? saved.websiteUrl.trim() 
      : DEFAULT_CLOUD_SETTINGS.websiteUrl,
  };
}

let currentClient = null;
let currentClientUrl = null;
let currentClientKey = null;

/**
 * Gets or instantiates the Supabase client based on active store configuration
 */
function getSupabaseClient() {
  const config = getCloudConfig();
  if (!config.supabaseUrl || !config.supabaseServiceKey) {
    return null;
  }
  if (!currentClient || currentClientUrl !== config.supabaseUrl || currentClientKey !== config.supabaseServiceKey) {
    try {
      currentClient = createClient(config.supabaseUrl, config.supabaseServiceKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
        global: {
          fetch: nodeFetch,
        },
        realtime: {
          transport: WebSocket,
        }
      });
      currentClientUrl = config.supabaseUrl;
      currentClientKey = config.supabaseServiceKey;
    } catch (err) {
      console.warn('[CLOUD-SYNC] Failed to initialize Supabase client:', err.message);
      return null;
    }
  }
  return currentClient;
}

/**
 * Transparent proxy for Supabase client:
 * Delegates dynamically to the currently configured Supabase client instance,
 * returning graceful error stubs if unconfigured so callers never crash.
 */
const supabase = new Proxy({}, {
  get(target, prop) {
    const client = getSupabaseClient();
    if (!client) {
      if (prop === 'from') {
        return () => ({
          select: () => Promise.resolve({ data: [], error: new Error('Supabase not configured or keys missing') }),
          upsert: () => Promise.resolve({ data: null, error: new Error('Supabase not configured or keys missing') }),
          update: () => ({
            eq: () => Promise.resolve({ data: null, error: new Error('Supabase not configured or keys missing') }),
            ilike: () => Promise.resolve({ data: null, error: new Error('Supabase not configured or keys missing') }),
          }),
          delete: () => ({
            eq: () => Promise.resolve({ data: null, error: new Error('Supabase not configured or keys missing') })
          })
        });
      }
      if (prop === 'storage') {
        return {
          from: () => ({
            upload: () => Promise.resolve({ data: null, error: new Error('Supabase not configured or keys missing') }),
            getPublicUrl: () => ({ data: { publicUrl: '' } })
          })
        };
      }
      if (prop === 'channel') {
        return () => ({
          on: function() { return this; },
          subscribe: () => ({})
        });
      }
      if (prop === 'removeChannel') {
        return () => {};
      }
      return undefined;
    }
    const val = client[prop];
    return typeof val === 'function' ? val.bind(client) : val;
  }
});

const BUCKET_NAME = 'product-images';
const CHUNK_SIZE = 100;

// ── Database Utilities ───────────────────────────────────────────────────────

/**
 * Converts sql.js result { columns: [...], values: [[...]] } into an array of objects
 */
function parseRows(sqlResult) {
  if (!sqlResult || !sqlResult.length || !sqlResult[0].values) return [];
  const cols = sqlResult[0].columns;
  return sqlResult[0].values.map(row => {
    const obj = {};
    cols.forEach((col, i) => { obj[col] = row[i]; });
    return obj;
  });
}

/**
 * Calculates live stock quantity for item codes matching desktop app logic:
 * available = purchases - purchase_returns - sales + sales_returns + adjustments
 */
function getLiveStockMap(db) {
  const fetchAggregate = (query) => {
    try {
      const res = db.exec(query);
      if (!res.length) return {};
      const map = {};
      res[0].values.forEach(row => {
        const code = String(row[0] || '').toUpperCase();
        map[code] = (map[code] || 0) + (parseInt(row[1]) || 0);
      });
      return map;
    } catch {
      return {};
    }
  };

  const purchases = fetchAggregate(`SELECT item_code, SUM(quantity) FROM purchase_items pi INNER JOIN purchases pu ON pi.purchase_id = pu.id WHERE pu.is_posted = 1 GROUP BY item_code`);
  const pReturns = fetchAggregate(`SELECT item_code, SUM(quantity) FROM purchase_return_items GROUP BY item_code`);
  const sReturns = fetchAggregate(`SELECT item_code, SUM(quantity) FROM sales_return_items GROUP BY item_code`);
  const sales = fetchAggregate(`SELECT item_code, SUM(quantity) FROM sale_items GROUP BY item_code`);
  const adjustments = fetchAggregate(`SELECT item_code, SUM(adjustment_qty) FROM stock_adjustments GROUP BY item_code`);

  return {
    get(itemCode) {
      if (!itemCode) return 0;
      const code = String(itemCode).toUpperCase();
      const pur = purchases[code] || 0;
      const pret = pReturns[code] || 0;
      const sret = sReturns[code] || 0;
      const sld = sales[code] || 0;
      const adj = adjustments[code] || 0;
      return pur - pret - sld + sret + adj;
    }
  };
}

// ── Data Transformers ────────────────────────────────────────────────────────

/**
 * Maps a SQLite product record to a Supabase-compatible schema
 */
function toCloudProduct(p, imageUrl = null) {
  let finalImageUrl = imageUrl;
  const isLive = Boolean(p.is_live);
  if (!finalImageUrl && p.image_url) {
    finalImageUrl = p.image_url;
  } else if (!finalImageUrl && (p.item_name || p.is_live !== undefined)) {
    finalImageUrl = JSON.stringify({
      name: p.item_name ? p.item_name.trim() : null,
      main: null,
      variants: {},
      is_live: isLive
    });
  }

  let cloudPhotoPath = p.photo_path || null;
  if (finalImageUrl && typeof finalImageUrl === 'string' && finalImageUrl.startsWith('{')) {
    try {
      const parsed = JSON.parse(finalImageUrl);
      if (parsed.main) cloudPhotoPath = parsed.main;
    } catch {}
  } else if (finalImageUrl && typeof finalImageUrl === 'string' && (finalImageUrl.startsWith('http://') || finalImageUrl.startsWith('https://'))) {
    cloudPhotoPath = finalImageUrl;
  }

  return {
    id: p.id,
    item_no: p.item_no || '',
    sku: p.sku || '',
    description: p.description || '',
    sale_rate: p.sale_rate || 0,
    category: p.category || '',
    sizing: p.sizing || '',
    packing_quantity: p.packing_quantity || 1,
    size_range: p.size_range || '',
    photo_path: cloudPhotoPath,
    image_url: finalImageUrl,
    updated_at: new Date().toISOString()
  };
}

/**
 * Maps a SQLite variant record to a Supabase-compatible schema
 */
function toCloudVariant(v, stockQty = 0, defaultSaleRate = 0) {
  return {
    id: v.id,
    product_id: v.product_id,
    size: v.size || '',
    label: v.label || '',
    value: v.value || '',
    sale_rate: v.sale_rate || defaultSaleRate || 0,
    position: v.position || 0,
    item_code: v.item_code || '',
    stock_quantity: Math.max(0, stockQty),
    updated_at: new Date().toISOString()
  };
}

// ── Supabase Network Operations ──────────────────────────────────────────────

/**
 * Uploads an array of records to a Supabase table in chunks of CHUNK_SIZE
 */
async function batchUpsert(tableName, records, onProgress = null) {
  const total = records.length;
  for (let i = 0; i < total; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase.from(tableName).upsert(chunk);
    if (error) {
      console.error(`[CLOUD-SYNC] Error upserting to ${tableName} (chunk ${i}-${i + CHUNK_SIZE}):`, error.message);
    }
    if (onProgress) {
      onProgress(Math.min(i + CHUNK_SIZE, total), total, tableName);
    }
  }
}

/**
 * Uploads a local photo to Supabase Storage and returns its public URL
 */
async function uploadProductPhoto(productId, localFilePath) {
  try {
    if (!localFilePath) return null;

    if (typeof localFilePath === 'string' && (localFilePath.startsWith('http://') || localFilePath.startsWith('https://'))) {
      return localFilePath;
    }

    if (!fs.existsSync(localFilePath)) {
      const baseName = path.basename(localFilePath);
      const sharedPhotosDir = path.join(process.env.ALLUSERSPROFILE || 'C:\\ProgramData', 'al-touheed-garments', 'photos');
      const altUserDataDir = path.join(process.env.APPDATA || '', 'al-touheed-garments', 'photos');
      const sharedCandidate = path.join(sharedPhotosDir, baseName);
      const userCandidate = path.join(altUserDataDir, baseName);

      if (fs.existsSync(sharedCandidate)) {
        localFilePath = sharedCandidate;
      } else if (fs.existsSync(userCandidate)) {
        localFilePath = userCandidate;
      } else {
        console.warn(`[CLOUD-SYNC] Photo file not found at: ${localFilePath}`);
        return null;
      }
    }

    const fileExt = path.extname(localFilePath) || '.png';
    const fileName = `product_${productId}_${Date.now()}${fileExt}`;
    const fileBuffer = fs.readFileSync(localFilePath);

    const mimeTypes = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp'
    };
    const contentType = mimeTypes[fileExt.toLowerCase()] || 'image/jpeg';

    let lastError = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const { error: uploadError } = await supabase.storage
          .from(BUCKET_NAME)
          .upload(fileName, fileBuffer, {
            contentType,
            upsert: true
          });

        if (uploadError) {
          lastError = uploadError.message;
          console.warn(`[CLOUD-SYNC] Upload attempt ${attempt} failed for ${productId}:`, uploadError.message);
          if (attempt < 3) await new Promise(r => setTimeout(r, 600));
          continue;
        }

        const { data } = supabase.storage.from(BUCKET_NAME).getPublicUrl(fileName);
        const pubUrl = data ? data.publicUrl : null;
        if (pubUrl) {
          console.log(`[CLOUD-SYNC] Uploaded image for product ${productId}: ${pubUrl}`);
        }
        return pubUrl;
      } catch (networkErr) {
        lastError = networkErr.message;
        console.warn(`[CLOUD-SYNC] Network error on attempt ${attempt} for ${productId}:`, networkErr.message);
        if (attempt < 3) await new Promise(r => setTimeout(r, 600));
      }
    }

    console.warn(`[CLOUD-SYNC] Failed image upload for product ${productId} after 3 attempts:`, lastError);
    return null;
  } catch (err) {
    console.error(`[CLOUD-SYNC] Error uploading image for product ${productId}:`, err);
    return null;
  }
}

/**
 * Syncs a single product and its variants to Supabase
 */
async function syncSingleProduct(db, productId) {
  try {
    const numId = parseInt(productId, 10);
    if (!numId || isNaN(numId)) return false;

    const pStmt = db.prepare('SELECT * FROM products WHERE id = ? LIMIT 1');
    pStmt.bind([numId]);
    if (!pStmt.step()) {
      pStmt.free();
      return false;
    }
    const p = pStmt.getAsObject();
    pStmt.free();

    // Upload main photo if available
    let mainImageUrl = null;
    if (p.photo_path) {
      mainImageUrl = await uploadProductPhoto(p.id, p.photo_path);
    }

    // Upload variant photos if available
    const vStmt = db.prepare('SELECT * FROM product_variants WHERE product_id = ?');
    vStmt.bind([numId]);
    const variants = [];
    while (vStmt.step()) {
      variants.push(vStmt.getAsObject());
    }
    vStmt.free();
    const variantImageUrls = {};

    for (const v of variants) {
      if (v.photo_path) {
        const vKey = `${p.id}_v_${v.label || v.id}`;
        const vUrl = await uploadProductPhoto(vKey, v.photo_path);
        if (vUrl) {
          variantImageUrls[v.label || v.size] = vUrl;
        }
      }
    }

    // If main photo wasn't provided, fallback to variant A or first variant photo
    if (!mainImageUrl && (variantImageUrls['A'] || Object.values(variantImageUrls)[0])) {
      mainImageUrl = variantImageUrls['A'] || Object.values(variantImageUrls)[0];
    }

    // Determine final cloud image_url
    const isLive = Boolean(p.is_live);
    let cloudImageUrl = mainImageUrl;
    const hasVariantImages = Object.keys(variantImageUrls).length > 0;
    const hasCustomItemName = Boolean(p.item_name && p.item_name.trim());

    if (hasVariantImages || hasCustomItemName || p.is_live !== undefined) {
      cloudImageUrl = JSON.stringify({
        name: hasCustomItemName ? p.item_name.trim() : null,
        main: mainImageUrl,
        variants: variantImageUrls,
        is_live: isLive
      });
    }

    // 1. Upsert Product
    const { error: pError } = await supabase.from('products').upsert(toCloudProduct(p, cloudImageUrl));
    if (pError) {
      console.error(`[CLOUD-SYNC] Error upserting product ${productId}:`, pError.message);
      return false;
    }

    // 2. Upsert Variants with live calculated stock
    const stockMap = getLiveStockMap(db);
    if (variants.length) {
      await supabase.from('product_variants').delete().eq('product_id', numId);
      const cloudVariants = variants.map(v => toCloudVariant(v, stockMap.get(v.item_code), p.sale_rate));
      const { error: vError } = await supabase.from('product_variants').upsert(cloudVariants);
      if (vError) {
        console.error(`[CLOUD-SYNC] Error upserting variants for product ${numId}:`, vError.message);
      }
    }

    console.log(`[CLOUD-SYNC] Synced product ${p.item_no} (ID: ${productId}) to cloud with customName=${hasCustomItemName}, variantPhotos=${Object.keys(variantImageUrls).length}`);
    return true;
  } catch (err) {
    console.error(`[CLOUD-SYNC] syncSingleProduct failed for ID ${productId}:`, err);
    return false;
  }
}

/**
 * Ultra-fast targeted stock sync for specific items or products
 * Calculates exact available stock in SQLite in ~1ms and pushes to Supabase in ~100-300ms.
 * Does NOT do any photo uploads or full-database group-by queries.
 */
async function syncStockInstant(db, { itemCodes = [], productIds = [] } = {}) {
  try {
    const t0 = Date.now();
    const codesToSync = new Set();

    // 1. Collect direct item codes
    if (Array.isArray(itemCodes)) {
      itemCodes.forEach(c => {
        if (c && typeof c === 'string' && c.trim()) {
          codesToSync.add(c.trim().toUpperCase());
        }
      });
    }

    // 2. If productIds passed, resolve all variant item codes for those products
    if (Array.isArray(productIds) && productIds.length > 0) {
      const validProductIds = productIds.map(p => parseInt(p, 10)).filter(p => !isNaN(p) && p > 0);
      if (validProductIds.length > 0) {
        const placeholders = validProductIds.map(() => '?').join(',');
        const vStmt = db.prepare(`SELECT item_code FROM product_variants WHERE product_id IN (${placeholders})`);
        vStmt.bind(validProductIds);
        while (vStmt.step()) {
          const row = vStmt.getAsObject();
          if (row.item_code) {
            codesToSync.add(String(row.item_code).trim().toUpperCase());
          }
        }
        vStmt.free();
      }
    }

    const uniqueCodes = Array.from(codesToSync);
    if (uniqueCodes.length === 0) return true;

    // 3. Fast targeted calculation in SQLite using indexed IN clauses
    const placeholders = uniqueCodes.map(() => '?').join(',');
    const queryAggregate = (table, col, qtyCol, extraWhere = '') => {
      try {
        const q = `SELECT UPPER(${col}) as code, SUM(${qtyCol}) as total FROM ${table} WHERE UPPER(${col}) IN (${placeholders}) ${extraWhere} GROUP BY UPPER(${col})`;
        const stmt = db.prepare(q);
        stmt.bind(uniqueCodes);
        const res = {};
        while (stmt.step()) {
          const row = stmt.getAsObject();
          res[row.code] = parseInt(row.total, 10) || 0;
        }
        stmt.free();
        return res;
      } catch (err) {
        return {};
      }
    };

    const purchases = queryAggregate('purchase_items pi INNER JOIN purchases pu ON pi.purchase_id = pu.id', 'pi.item_code', 'pi.quantity', 'AND pu.is_posted = 1');
    const pReturns = queryAggregate('purchase_return_items', 'item_code', 'quantity');
    const sales = queryAggregate('sale_items', 'item_code', 'quantity');
    const sReturns = queryAggregate('sales_return_items', 'item_code', 'quantity');
    const adjustments = queryAggregate('stock_adjustments', 'item_code', 'adjustment_qty');

    // 4. Concurrently update product_variants in Supabase
    const nowIso = new Date().toISOString();
    const updatePromises = uniqueCodes.map(async (code) => {
      const pur = purchases[code] || 0;
      const pret = pReturns[code] || 0;
      const sld = sales[code] || 0;
      const sret = sReturns[code] || 0;
      const adj = adjustments[code] || 0;
      const liveStock = Math.max(0, pur - pret - sld + sret + adj);

      return supabase
        .from('product_variants')
        .update({
          stock_quantity: liveStock,
          updated_at: nowIso
        })
        .ilike('item_code', code);
    });

    await Promise.all(updatePromises);
    const duration = Date.now() - t0;
    console.log(`[CLOUD-SYNC] ⚡ Instant stock synced for ${uniqueCodes.length} items (${uniqueCodes.slice(0, 5).join(', ')}${uniqueCodes.length > 5 ? '...' : ''}) to Supabase in ${duration}ms`);
    return true;
  } catch (err) {
    console.error('[CLOUD-SYNC] Error in syncStockInstant:', err.message);
    return false;
  }
}

/**
 * Bulk sync all products & variants from local SQLite to Supabase
 */
async function syncAllProductsToCloud(db, onProgress = null) {
  try {
    console.log('[CLOUD-SYNC] Starting bulk upload to Supabase...');

    // 1. Fetch & Sync Products
    const products = parseRows(db.exec('SELECT * FROM products'));
    if (!products.length) {
      console.log('[CLOUD-SYNC] No products found in local database.');
      return { success: true, count: 0 };
    }

    console.log(`[CLOUD-SYNC] Uploading ${products.length} products...`);
    const cloudProducts = products.map(p => toCloudProduct(p));
    await batchUpsert('products', cloudProducts, onProgress);

    // 2. Fetch & Sync Variants (Joining products to prevent orphan foreign key errors)
    const stockMap = getLiveStockMap(db);
    const variants = parseRows(db.exec(`
      SELECT pv.* 
      FROM product_variants pv 
      INNER JOIN products p ON pv.product_id = p.id
    `));

    console.log(`[CLOUD-SYNC] Uploading ${variants.length} variants with calculated stock...`);
    const cloudVariants = variants.map(v => toCloudVariant(v, stockMap.get(v.item_code)));
    await batchUpsert('product_variants', cloudVariants, onProgress);

    console.log(`[CLOUD-SYNC] Bulk sync complete! Total products: ${products.length}, variants: ${variants.length}`);
    return { success: true, count: products.length, productsCount: products.length, variantsCount: variants.length };
  } catch (err) {
    console.error('[CLOUD-SYNC] Bulk sync failed:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Ensures sales table has required columns for web orders tracking
 */
function ensureSalesColumns(db) {
  try {
    const res = db.exec("PRAGMA table_info(sales);");
    if (res && res.length && res[0].values) {
      const colNames = res[0].values.map(r => r[1]);
      if (!colNames.includes('created_by_name')) {
        db.run('ALTER TABLE sales ADD COLUMN created_by_name TEXT;');
      }
      if (!colNames.includes('web_order_number')) {
        db.run('ALTER TABLE sales ADD COLUMN web_order_number TEXT;');
      }
      if (!colNames.includes('receipt_url')) {
        db.run('ALTER TABLE sales ADD COLUMN receipt_url TEXT;');
      }
    }
  } catch (err) {
    console.warn('[CLOUD-SYNC] ensureSalesColumns warning:', err.message);
  }
}

/**
 * Converts an incoming web order into a completed Sales record and deducts stock in SQLite:
 * - Creates invoice with user = `${customer_name} Online`
 * - Sets payment method in format readable by NewSale page
 * - Inserts items into `sale_items` which automatically deducts inventory across POS & stock reports
 */
function processWebOrderToSale(db, order) {
  if (!order || !order.order_number) return null;

  ensureSalesColumns(db);

  // 1. Prevent duplicate invoices
  try {
    const checkStmt = db.prepare('SELECT id, invoice_no FROM sales WHERE web_order_number = ? OR notes LIKE ? LIMIT 1');
    checkStmt.bind([order.order_number, `%${order.order_number}%`]);
    const exists = checkStmt.step();
    checkStmt.free();
    if (exists) {
      return null;
    }
  } catch (e) {
    // Continue
  }

  // 2. Allocate next sequential invoice number
  const maxRes = db.exec("SELECT MAX(CAST(invoice_no AS INTEGER)) FROM sales WHERE invoice_no GLOB '[0-9]*'");
  let nextInv = (maxRes.length && maxRes[0].values[0][0]) ? maxRes[0].values[0][0] + 1 : 1;
  const invoiceTakenStmt = db.prepare('SELECT 1 FROM sales WHERE TRIM(invoice_no) = ? LIMIT 1');
  while (true) {
    invoiceTakenStmt.bind([String(nextInv)]);
    const isTaken = invoiceTakenStmt.step();
    invoiceTakenStmt.reset();
    if (!isTaken) break;
    nextInv++;
  }
  invoiceTakenStmt.free();
  const invoiceNo = String(nextInv);

  // 3. Customer name & user column representation (e.g. "Muhammad Ali Online")
  const customerName = (order.customer_name || 'Online Customer').trim();
  const customerPhone = (order.customer_phone || '').trim();
  const createdByName = `${customerName} Online`;

  // 4. Parse items
  const items = Array.isArray(order.items)
    ? order.items
    : (typeof order.items === 'string' ? JSON.parse(order.items || '[]') : []);

  const totalQuantity = items.reduce((sum, it) => sum + (parseInt(it.quantity) || 1), 0);
  const itemsSubtotal = items.reduce((sum, it) => sum + ((Math.round(parseFloat(it.price) || 0)) * (parseInt(it.quantity) || 1)), 0);
  const totalAmount = Math.round(
    parseFloat(order.total_amount) || itemsSubtotal
  );
  // Delivery / shipping fee is the difference between total amount and items subtotal
  const miscCharges = Math.max(0, totalAmount - itemsSubtotal);
  const discountAmount = Math.max(0, itemsSubtotal + miscCharges - totalAmount);

  // 5. Payment method formatting (User requested: specify payment method in new sale page)
  let pmLabel = 'Online Payment';
  const rawPm = (order.payment_method || '').toLowerCase();
  if (rawPm.includes('bank') || rawPm.includes('raast') || rawPm.includes('transfer')) {
    const refMatch = (order.payment_method || '').match(/Ref:\s*([^)]+)/i);
    const ref = refMatch ? refMatch[1].trim() : (order.transaction_ref || '');
    pmLabel = ref ? `Bank Transfer (Ref: ${ref})` : 'Bank Transfer';
  } else if (rawPm.includes('card')) {
    pmLabel = 'Card Payment';
  } else if (rawPm.includes('jazzcash')) {
    pmLabel = 'JazzCash';
  } else if (rawPm.includes('easypais')) {
    pmLabel = 'EasyPaisa';
  } else if (rawPm.includes('online')) {
    pmLabel = 'Online Payment';
  } else if (order.payment_method) {
    pmLabel = order.payment_method;
  }
  const formattedPaymentMethod = `${pmLabel}: ${totalAmount}`;

  // Extract receipt URL if uploaded during checkout or sent via WhatsApp
  let receiptUrl = (order.receipt_url || order.stripe_payment_id || '').trim();
  if (!receiptUrl && order.payment_method) {
    const rMatch = order.payment_method.match(/Receipt:\s*([^\s|]+)/i);
    if (rMatch) receiptUrl = rMatch[1].trim();
  }

  const todayDate = new Date();
  const offset = todayDate.getTimezoneOffset();
  const localDate = new Date(todayDate.getTime() - (offset * 60 * 1000));
  const saleDate = localDate.toISOString().slice(0, 10);
  const receiptSuffix = receiptUrl ? ` | Receipt: ${receiptUrl}` : '';
  const notes = `Online Web Order #${order.order_number} | Delivery: ${order.shipping_address || ''}, ${order.city || 'Pakistan'}${order.customer_email ? ` | Email: ${order.customer_email}` : ''}${order.payment_status ? ` | Payment Status: ${order.payment_status}` : ''}${receiptSuffix}`;

  // 6. Insert Sale into SQLite
  db.run(`
    INSERT INTO sales (
      sale_date, invoice_no, customer_name, customer_phone, total_amount, 
      total_quantity, payment_method, notes, discount, misc_charges, 
      user_id, created_by_name, web_order_number, receipt_url, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, datetime('now', 'localtime'))
  `, [
    saleDate,
    invoiceNo,
    customerName,
    customerPhone,
    itemsSubtotal,
    totalQuantity,
    formattedPaymentMethod,
    notes,
    discountAmount,
    miscCharges,
    createdByName,
    order.order_number,
    receiptUrl || null
  ]);

  const idRes = db.exec('SELECT last_insert_rowid() as id');
  const saleId = idRes[0].values[0][0];

  // Ensure sale_items has photo_path column for storing item thumbnails
  const siCols = db.exec("PRAGMA table_info(sale_items);");
  const siHasPhoto = Array.isArray(siCols) && siCols.length > 0 && siCols[0].values.some(r => r[1] === 'photo_path');
  if (!siHasPhoto) {
    try { db.run("ALTER TABLE sale_items ADD COLUMN photo_path TEXT;"); } catch (e) {}
  }

  // 7. Insert items into sale_items (AUTOMATICALLY DEDUCTS LIVE STOCK)
  const insertItem = db.prepare(`
    INSERT INTO sale_items (sale_id, product_id, item_code, item_description, quantity, sale_rate, purchase_rate, amount, profit, photo_path)
    VALUES ($sale_id, $product_id, $item_code, $desc, $qty, $sale_rate, $purchase_rate, $amount, $profit, $photo_path)
  `);

  const affectedProductIds = new Set();

  for (const it of items) {
    let productId = it.id || null;
    let purchaseRate = 0;
    let itemDesc = it.name ? `${it.name}${it.size ? ` (${it.size})` : ''}` : (it.variant || '');
    let itemCode = (it.item_code || '').trim();
    const qty = parseInt(it.quantity) || 1;
    const saleRate = Math.round(parseFloat(it.price) || 0);

    // Fallback: If itemCode is missing, resolve by numeric product ID + size
    if (!itemCode && productId) {
      const numericId = parseInt(String(productId).replace(/\D/g, ''), 10);
      if (numericId) {
        productId = numericId;
        const sizeToMatch = (it.size || '').trim();
        if (sizeToMatch) {
          const vFind = db.prepare('SELECT item_code, value FROM product_variants WHERE product_id = ? AND UPPER(size) = UPPER(?) LIMIT 1');
          vFind.bind([numericId, sizeToMatch]);
          if (vFind.step()) {
            const vRow = vFind.getAsObject();
            itemCode = vRow.item_code || '';
            if (vRow.value && !itemDesc) itemDesc = vRow.value;
          }
          vFind.free();
        }
        if (!itemCode) {
          const vFirst = db.prepare('SELECT item_code, value FROM product_variants WHERE product_id = ? LIMIT 1');
          vFirst.bind([numericId]);
          if (vFirst.step()) {
            const vRow = vFirst.getAsObject();
            itemCode = vRow.item_code || '';
            if (vRow.value && !itemDesc) itemDesc = vRow.value;
          }
          vFirst.free();
        }
      }
    }

    if (itemCode) {
      const variantStmt = db.prepare(`
        SELECT pv.product_id, pv.value, p.purchase_rate, p.description, p.item_no
        FROM product_variants pv
        JOIN products p ON pv.product_id = p.id
        WHERE pv.item_code = ? LIMIT 1
      `);
      variantStmt.bind([itemCode]);
      if (variantStmt.step()) {
        const row = variantStmt.getAsObject();
        productId = row.product_id;
        purchaseRate = row.purchase_rate || 0;
        if (!itemDesc) itemDesc = `${row.description || row.item_no} - ${row.value || ''}`;
      }
      variantStmt.free();
    } else if (productId && !isNaN(parseInt(productId, 10))) {
      const prodNum = parseInt(productId, 10);
      const prodStmt = db.prepare('SELECT purchase_rate, description, item_no FROM products WHERE id = ? LIMIT 1');
      prodStmt.bind([prodNum]);
      if (prodStmt.step()) {
        const row = prodStmt.getAsObject();
        purchaseRate = row.purchase_rate || 0;
        productId = prodNum;
        if (!itemDesc) itemDesc = row.description || row.item_no;
      }
      prodStmt.free();
    }

    const validNumId = parseInt(productId, 10);
    if (!isNaN(validNumId) && validNumId > 0) {
      affectedProductIds.add(validNumId);
      productId = validNumId;
    } else {
      productId = null;
    }

    const amount = qty * saleRate;
    const profit = qty * (saleRate - purchaseRate);

    const itemPhoto = it.image || it.imageUrl || it.photo_path || (itemDesc.toLowerCase().includes('boy') ? '/boy_kurta.jpg' : (itemDesc.toLowerCase().includes('girl') ? '/girl_dress.jpg' : null));

    insertItem.run({
      $sale_id: saleId,
      $product_id: productId,
      $item_code: itemCode,
      $desc: itemDesc,
      $qty: qty,
      $sale_rate: saleRate,
      $purchase_rate: purchaseRate,
      $amount: amount,
      $profit: profit,
      $photo_path: itemPhoto
    });
  }
  insertItem.free();

  console.log(`[CLOUD-SYNC] ✅ Web order ${order.order_number} converted to Sale Invoice #${invoiceNo} (User: "${createdByName}", Payment: "${formattedPaymentMethod}", Stock deducted for ${items.length} items)`);

  return {
    saleId,
    invoiceNo,
    customerName,
    createdByName,
    paymentMethod: formattedPaymentMethod,
    totalAmount,
    totalQuantity,
    affectedProductIds: Array.from(affectedProductIds)
  };
}

/**
 * Fetches pending web orders from Supabase and imports any un-imported orders into local sales
 */
async function syncPendingWebOrders(db) {
  try {
    const { data: orders, error } = await supabase
      .from('web_orders')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      console.warn('[CLOUD-SYNC] Error fetching web_orders:', error.message);
      return [];
    }

    if (!orders || orders.length === 0) return [];

    const imported = [];
    for (const order of orders) {
      const result = processWebOrderToSale(db, order);
      if (result) imported.push(result);
    }
    return imported;
  } catch (err) {
    console.warn('[CLOUD-SYNC] syncPendingWebOrders failed:', err.message);
    return [];
  }
}

/**
 * Listens for new incoming web orders from the website in real-time
 */
let realtimeChannel = null;
function startRealtimeOrderListener(db, onNewOrderReceived) {
  const client = getSupabaseClient();
  if (!client) {
    console.warn('[CLOUD-SYNC] Cannot start realtime listener: Supabase client not configured');
    return null;
  }

  if (realtimeChannel) {
    try {
      client.removeChannel(realtimeChannel);
    } catch (_) {}
  }

  realtimeChannel = client
    .channel('web_orders_live')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'web_orders' },
      (payload) => {
        console.log('[CLOUD-SYNC] 🔔 New web order received!', payload.new);
        if (onNewOrderReceived) {
          onNewOrderReceived(payload.new);
        }
      }
    )
    .subscribe((status) => {
      console.log(`[CLOUD-SYNC] Web orders realtime subscription: ${status}`);
    });

  return realtimeChannel;
}

/**
 * Tests live connection to Supabase using provided or stored credentials
 */
async function testCloudConnection(customConfig) {
  const config = customConfig || getCloudConfig();
  if (!config.supabaseUrl || !config.supabaseServiceKey) {
    return { success: false, error: 'Supabase URL and Service Role Key are required.' };
  }

  const startTime = Date.now();
  try {
    const testClient = createClient(config.supabaseUrl, config.supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: nodeFetch },
      realtime: { transport: WebSocket }
    });

    // 1. Test database query on products table
    const { data, error } = await testClient.from('products').select('id').limit(1);
    if (error) {
      return { success: false, error: `Database error: ${error.message}` };
    }

    // 2. Test web_orders table
    let webOrdersOk = false;
    try {
      const { error: oErr } = await testClient.from('web_orders').select('id').limit(1);
      webOrdersOk = !oErr;
    } catch (_) {}

    // 3. Test storage bucket
    let bucketFound = false;
    try {
      const { data: buckets } = await testClient.storage.listBuckets();
      bucketFound = Array.isArray(buckets) && buckets.some(b => b.name === BUCKET_NAME);
    } catch (_) {}

    const latency = Date.now() - startTime;
    return {
      success: true,
      latency,
      message: `Connection verified in ${latency}ms!`,
      details: {
        productsTable: true,
        webOrdersTable: webOrdersOk,
        storageBucket: bucketFound ? 'Found' : 'Missing or restricted'
      }
    };
  } catch (err) {
    return { success: false, error: `Connection failed: ${err.message}` };
  }
}

/**
 * Re-applies active credentials and restarts the realtime listener
 */
function reloadCloudSettings(db, onNewOrderReceived) {
  if (realtimeChannel && currentClient) {
    try {
      currentClient.removeChannel(realtimeChannel);
    } catch (_) {}
    realtimeChannel = null;
  }
  currentClient = null;
  currentClientUrl = null;
  currentClientKey = null;

  if (db && onNewOrderReceived) {
    startRealtimeOrderListener(db, onNewOrderReceived);
  }
}

/**
 * Fetches receipt screenshot URL for a web order from SQLite or Supabase
 */
async function fetchWebOrderReceipt(db, webOrderNumber, saleId) {
  try {
    // 1. Check local SQLite first
    if (saleId && db) {
      try {
        const res = db.exec(`SELECT receipt_url, notes, payment_method FROM sales WHERE id = ${parseInt(saleId, 10)}`);
        if (res.length && res[0].values.length) {
          const [rUrl, notes, pm] = res[0].values[0];
          if (rUrl && rUrl.trim()) return { success: true, receiptUrl: rUrl.trim() };
          if (notes) {
            const m = notes.match(/Receipt:\s*([^\s|]+)/i);
            if (m) return { success: true, receiptUrl: m[1].trim() };
          }
          if (pm) {
            const m = pm.match(/Receipt:\s*([^\s|]+)/i);
            if (m) return { success: true, receiptUrl: m[1].trim() };
          }
        }
      } catch (_) {}
    }

    // 2. Fetch from Supabase
    const client = getSupabaseClient();
    if (!client) {
      return { success: false, error: 'Supabase client not configured' };
    }

    let query = client.from('web_orders').select('*');
    if (webOrderNumber) {
      query = query.eq('order_number', webOrderNumber);
    }
    const { data, error } = await query.limit(1);

    if (error || !data || data.length === 0) {
      return { success: false, error: error ? error.message : 'Order not found in cloud' };
    }

    const cloudOrder = data[0];
    let cloudReceiptUrl = (cloudOrder.receipt_url || cloudOrder.stripe_payment_id || '').trim();
    if (!cloudReceiptUrl && cloudOrder.payment_method) {
      const m = cloudOrder.payment_method.match(/Receipt:\s*([^\s|]+)/i);
      if (m) cloudReceiptUrl = m[1].trim();
    }

    if (cloudReceiptUrl) {
      if (db) {
        try {
          if (saleId) {
            db.run(`UPDATE sales SET receipt_url = ? WHERE id = ?`, [cloudReceiptUrl, parseInt(saleId, 10)]);
          } else if (webOrderNumber) {
            db.run(`UPDATE sales SET receipt_url = ? WHERE web_order_number = ?`, [cloudReceiptUrl, webOrderNumber]);
          }
        } catch (_) {}
      }
      return { success: true, receiptUrl: cloudReceiptUrl };
    }

    return { success: false, error: 'No receipt screenshot found for this order.' };
  } catch (err) {
    console.error('[CLOUD-SYNC] fetchWebOrderReceipt error:', err);
    return { success: false, error: err.message };
  }
}

module.exports = {
  supabase,
  getCloudConfig,
  DEFAULT_CLOUD_SETTINGS,
  testCloudConnection,
  reloadCloudSettings,
  uploadProductPhoto,
  syncSingleProduct,
  syncStockInstant,
  syncAllProductsToCloud,
  startRealtimeOrderListener,
  processWebOrderToSale,
  syncPendingWebOrders,
  fetchWebOrderReceipt
};

