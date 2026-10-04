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
const { sendShopWhatsapp, rs } = require('./shop-alerts');
const nodemailer = require('nodemailer');
const { generateOrderCode } = require('./order-code');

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
// Active web checkout holds. expires_at is stored as a UTC ISO string, so it must be
// compared with UTC now — datetime('now', 'localtime') would make every hold look expired in PKT.
const ACTIVE_RESERVATION_WHERE = "status = 'active' AND datetime(expires_at) > datetime('now')";

/**
 * Delivery pin the customer confirmed on the checkout map.
 * Stored in web_orders.delivery_lat/lng, or — before supabase/migrations/delivery_location.sql
 * was run — appended to shipping_address as " | Location: <maps link>".
 * @returns {{ address: string, locationUrl: string }}
 */
function webOrderLocation(order) {
  let address = String(order.shipping_address || '');
  let locationUrl = '';
  const inAddress = address.match(/\s*\|\s*Location:\s*(\S+)/i);
  if (inAddress) {
    locationUrl = inAddress[1];
    address = address.replace(inAddress[0], '').trim();
  }
  const lat = Number(order.delivery_lat);
  const lng = Number(order.delivery_lng);
  if (order.delivery_lat != null && order.delivery_lng != null && Number.isFinite(lat) && Number.isFinite(lng)) {
    locationUrl = `https://maps.google.com/?q=${lat},${lng}`;
  }
  return { address, locationUrl };
}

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
  const reserved = fetchAggregate(`SELECT item_code, SUM(quantity) FROM stock_reservations WHERE ${ACTIVE_RESERVATION_WHERE} GROUP BY item_code`);

  return {
    get(itemCode) {
      if (!itemCode) return 0;
      const code = String(itemCode).toUpperCase();
      const pur = purchases[code] || 0;
      const pret = pReturns[code] || 0;
      const sret = sReturns[code] || 0;
      const sld = sales[code] || 0;
      const adj = adjustments[code] || 0;
      const res = reserved[code] || 0;
      return pur - pret - sld + sret + adj - res;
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
    sale_rate: p.web_price || p.sale_rate || 0,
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
    sale_rate: v.web_price || v.sale_rate || defaultSaleRate || 0,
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

    // Only variants with their OWN photo go to the website; a product with none is hidden there
    // (the website applies the same rule in mapSupabaseToProduct).
    const photoVariants = variants.filter((v) => variantImageUrls[v.label || v.size]);
    const published = Boolean(p.is_live) && photoVariants.length > 0;

    // Determine final cloud image_url
    const isLive = published;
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

    // 2. Replace the website's variants with only the ones that have their own photo
    const stockMap = getLiveStockMap(db);
    await supabase.from('product_variants').delete().eq('product_id', numId);
    if (published) {
      const cloudVariants = photoVariants.map(v => toCloudVariant(v, stockMap.get(v.item_code), p.sale_rate));
      const { error: vError } = await supabase.from('product_variants').upsert(cloudVariants);
      if (vError) {
        console.error(`[CLOUD-SYNC] Error upserting variants for product ${numId}:`, vError.message);
      }
    }

    console.log(`[CLOUD-SYNC] Synced product ${p.item_no} (ID: ${productId}): ${published ? `on website with ${photoVariants.length}/${variants.length} variants (photo'd only)` : p.is_live ? 'HIDDEN on website — no variant has its own photo' : 'not live'}`);
    return { ok: true, published, isLive: Boolean(p.is_live), variants: variants.length, photoVariants: photoVariants.length };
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
    const reserved = queryAggregate('stock_reservations', 'item_code', 'quantity', `AND ${ACTIVE_RESERVATION_WHERE}`);

    // 4. Concurrently update product_variants in Supabase
    const nowIso = new Date().toISOString();
    const updatePromises = uniqueCodes.map(async (code) => {
      const pur = purchases[code] || 0;
      const pret = pReturns[code] || 0;
      const sld = sales[code] || 0;
      const sret = sReturns[code] || 0;
      const adj = adjustments[code] || 0;
      const res = reserved[code] || 0;
      const liveStock = Math.max(0, pur - pret - sld + sret + adj - res);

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

    // 1. Products that aren't live: hidden on the website, without variants. (This used to re-send
    // every product without its photos, which wiped the photos of live items on the website.)
    const liveProducts = products.filter((p) => p.is_live);
    const hiddenProducts = products.filter((p) => !p.is_live);
    console.log(`[CLOUD-SYNC] Bulk sync: ${liveProducts.length} live, ${hiddenProducts.length} hidden products...`);
    const hiddenRows = hiddenProducts.map((p) => toCloudProduct(p, JSON.stringify({
      name: p.item_name && p.item_name.trim() ? p.item_name.trim() : null,
      main: null,
      variants: {},
      is_live: false,
    })));
    await batchUpsert('products', hiddenRows, onProgress);
    const hiddenIds = hiddenProducts.map((p) => p.id);
    for (let i = 0; i < hiddenIds.length; i += 200) {
      const { error } = await supabase.from('product_variants').delete().in('product_id', hiddenIds.slice(i, i + 200));
      if (error) console.warn('[CLOUD-SYNC] Could not remove variants of hidden products:', error.message);
    }

    // 2. Live products: the full per-product sync (photos uploaded; only variants with their own photo)
    let published = 0;
    let variantsCount = 0;
    const notShown = [];
    for (let i = 0; i < liveProducts.length; i++) {
      const res = await syncSingleProduct(db, liveProducts[i].id);
      if (res && res.published) {
        published++;
        variantsCount += res.photoVariants;
      } else {
        notShown.push(liveProducts[i].item_no);
      }
      if (onProgress) onProgress(i + 1, liveProducts.length, 'products');
    }

    console.log(`[CLOUD-SYNC] Bulk sync complete! On website: ${published} products / ${variantsCount} variants. Live but hidden (no variant photos): ${notShown.join(', ') || 'none'}`);
    return {
      success: true,
      count: published,
      productsCount: published,
      variantsCount,
      hiddenLiveItems: notShown,
    };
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
 * Sends automated notification email when customer initiates bank transfer checkout (20-min hold)
 */
async function sendCheckoutReservationEmail(order, expiresAt) {
  try {
    const emailSettings = store.get('emailSettings');
    if (!emailSettings || !emailSettings.smtpUser || !emailSettings.smtpPass) {
      console.warn('[CLOUD-SYNC] Email not sent: emailSettings not configured in store');
      return false;
    }

    const transporter = nodemailer.createTransport({
      host: emailSettings.smtpHost,
      port: parseInt(emailSettings.smtpPort || '587', 10),
      secure: Boolean(emailSettings.smtpSecure),
      auth: {
        user: emailSettings.smtpUser,
        pass: emailSettings.smtpPass
      }
    });

    const items = Array.isArray(order.items)
      ? order.items
      : (typeof order.items === 'string' ? JSON.parse(order.items || '[]') : []);

    const expiryTimeStr = new Date(expiresAt).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });

    const itemsRowsHtml = items.map((it) => `
      <tr style="border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 8px; width: 60px;">${/^https?:\/\//.test(it.image || '') ? `<a href="${it.image}"><img src="${it.image}" width="52" height="64" alt="" style="display: block; width: 52px; height: 64px; object-fit: cover; border-radius: 6px; border: 1px solid #e2e8f0;"></a>` : ''}</td>
        <td style="padding: 10px 8px; font-size: 13px; font-weight: bold; color: #0284c7;">${it.item_code || it.itemCode || '—'}</td>
        <td style="padding: 10px 8px; font-size: 13px; color: #1e293b;">${it.name || it.item_description || 'Product'}</td>
        <td style="padding: 10px 8px; font-size: 13px; text-align: center; color: #475569;">${it.size || '—'}</td>
        <td style="padding: 10px 8px; font-size: 13px; text-align: center; font-weight: bold;">${it.quantity || 1}</td>
        <td style="padding: 10px 8px; font-size: 13px; text-align: right; color: #0f172a;">PKR ${Math.round(parseFloat(it.price || it.sale_rate || 0)).toLocaleString()}</td>
        <td style="padding: 10px 8px; font-size: 13px; text-align: right; font-weight: bold; color: #0f172a;">PKR ${Math.round((parseFloat(it.price || it.sale_rate || 0)) * (parseInt(it.quantity) || 1)).toLocaleString()}</td>
      </tr>
    `).join('');

    const recipient = emailSettings.recipientEmail || emailSettings.smtpUser;

    await transporter.sendMail({
      from: `"${emailSettings.senderName || 'Al-Touheed Garments'}" <${emailSettings.smtpUser}>`,
      to: recipient,
      subject: `⏳ Online Checkout Started: Stock Reserved for 20 Mins (${order.order_number})`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 620px; margin: 0 auto; padding: 24px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px;">
          <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #f1f5f9; padding-bottom: 16px; margin-bottom: 20px;">
            <div>
              <h2 style="margin: 0; color: #0f172a; font-size: 20px;">Al-Touheed Garments</h2>
              <span style="font-size: 12px; color: #64748b;">Online Store Order Management</span>
            </div>
            <span style="background: #fef3c7; color: #92400e; font-weight: bold; font-size: 12px; padding: 4px 10px; border-radius: 99px; border: 1px solid #fde68a;">
              ⏳ 20-Min Stock Hold
            </span>
          </div>

          <div style="background: #fffbeb; border: 1.5px solid #fde68a; border-radius: 10px; padding: 14px; margin-bottom: 20px;">
            <p style="margin: 0 0 6px 0; color: #92400e; font-weight: bold; font-size: 14px;">
              ⚠️ Customer has proceeded to Bank Transfer Payment!
            </p>
            <p style="margin: 0; font-size: 13px; color: #78350f; line-height: 1.5;">
              Customer <strong>${order.customer_name}</strong> is currently on the website checkout page.
              The item(s) below have been <strong>temporarily removed from available stock in the POS</strong> for 20 minutes so they cannot be sold in-store while payment is underway.
            </p>
            <div style="margin-top: 10px; font-size: 13px; font-weight: bold; color: #b45309;">
              ⏰ Reservation Expires At: ${expiryTimeStr} (PKT)
            </div>
          </div>

          <div style="margin-bottom: 20px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px;">
            <div style="font-size: 12px; font-weight: bold; text-transform: uppercase; color: #64748b; margin-bottom: 8px;">Customer Information</div>
            <div style="font-size: 13px; color: #1e293b; line-height: 1.6;">
              <div><strong>Name:</strong> ${order.customer_name}</div>
              <div><strong>Phone:</strong> <a href="tel:${order.customer_phone}" style="color: #0284c7; text-decoration: none;">${order.customer_phone}</a></div>
              ${order.customer_email ? `<div><strong>Email:</strong> ${order.customer_email}</div>` : ''}
              <div><strong>Delivery Address:</strong> ${webOrderLocation(order).address || '—'}, ${order.city || 'Pakistan'}</div>
              ${webOrderLocation(order).locationUrl ? `<div><strong>Location Pin:</strong> <a href="${webOrderLocation(order).locationUrl}" style="color: #0284c7;">Open in Google Maps</a></div>` : ''}
              <div><strong>Order Number:</strong> <span style="font-family: monospace; font-weight: bold;">${order.order_number}</span></div>
            </div>
          </div>

          <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
            <thead>
              <tr style="background: #f1f5f9; text-align: left;">
                <th style="padding: 8px; font-size: 12px; color: #475569;"></th>
                <th style="padding: 8px; font-size: 12px; color: #475569;">Code</th>
                <th style="padding: 8px; font-size: 12px; color: #475569;">Item</th>
                <th style="padding: 8px; font-size: 12px; text-align: center; color: #475569;">Size</th>
                <th style="padding: 8px; font-size: 12px; text-align: center; color: #475569;">Qty</th>
                <th style="padding: 8px; font-size: 12px; text-align: right; color: #475569;">Price</th>
                <th style="padding: 8px; font-size: 12px; text-align: right; color: #475569;">Total</th>
              </tr>
            </thead>
            <tbody>
              ${itemsRowsHtml}
            </tbody>
          </table>

          <div style="text-align: right; margin-bottom: 24px; padding-top: 10px; border-top: 2px solid #e2e8f0;">
            <span style="font-size: 15px; color: #64748b; font-weight: 600;">Total Amount: </span>
            <span style="font-size: 20px; color: #0f172a; font-weight: 800;">PKR ${Math.round(parseFloat(order.total_amount || 0)).toLocaleString()}</span>
          </div>

          <div style="border-top: 1px solid #e2e8f0; padding-top: 14px; font-size: 12px; color: #94a3b8; text-align: center;">
            Al-Touheed Garments Automated Cloud Inventory Guard &bull; POS &amp; Web Sync
          </div>
        </div>
      `
    });

    console.log(`[CLOUD-SYNC] 📧 Reservation alert email sent successfully to ${recipient} for Order ${order.order_number}`);
    return true;
  } catch (err) {
    console.error('[CLOUD-SYNC] Failed to send reservation email:', err.message);
    return false;
  }
}

/**
 * Sends notification email when a 20-minute reservation expires and stock is returned
 */
async function sendCheckoutExpiredEmail(order) {
  try {
    const emailSettings = store.get('emailSettings');
    if (!emailSettings || !emailSettings.smtpUser || !emailSettings.smtpPass) return false;

    const transporter = nodemailer.createTransport({
      host: emailSettings.smtpHost,
      port: parseInt(emailSettings.smtpPort || '587', 10),
      secure: Boolean(emailSettings.smtpSecure),
      auth: { user: emailSettings.smtpUser, pass: emailSettings.smtpPass }
    });

    const recipient = emailSettings.recipientEmail || emailSettings.smtpUser;
    await transporter.sendMail({
      from: `"${emailSettings.senderName || 'Al-Touheed Garments'}" <${emailSettings.smtpUser}>`,
      to: recipient,
      subject: `⏰ 20-Min Reservation Expired: Stock Restored (${order.order_number})`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 580px; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h3 style="color: #b91c1c; margin-top: 0;">⏰ Online Checkout Reservation Expired</h3>
          <p style="font-size: 13px; color: #334155;">
            Customer <strong>${order.customer_name || 'Customer'}</strong> did not complete payment or upload a screenshot within the 20-minute reservation window for Order <strong>#${order.order_number}</strong>.
          </p>
          <div style="background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; padding: 12px; border-radius: 8px; font-size: 13px; font-weight: bold;">
            ✅ The reserved item(s) have been automatically released and returned to store inventory.
          </div>
          <p style="font-size: 12px; color: #64748b; margin-top: 15px;">
            The items can now be sold again in both the physical store POS and online store.
          </p>
        </div>
      `
    });
    console.log(`[CLOUD-SYNC] 📧 Expiry notification email sent for Order ${order.order_number}`);
    return true;
  } catch (err) {
    console.warn('[CLOUD-SYNC] Failed to send expiry notification email:', err.message);
    return false;
  }
}

/**
 * Handles incoming temporary stock reservations (20-minute hold)
 */
function handleStockReservation(db, order) {
  try {
    if (!order || !order.order_number) return null;

    // Already handled this checkout? Either the hold is active, or it was recorded after this
    // reserve began and has since ended — e.g. the 30s re-sync read 'reserved' from the cloud
    // just before the expiry check updated it. Re-creating it would re-hold released stock and
    // re-send the alerts. A retry after expiry re-reserves with a newer created_at, so it passes.
    const lastStmt = db.prepare('SELECT status, created_at FROM stock_reservations WHERE web_order_number = ? ORDER BY id DESC LIMIT 1');
    lastStmt.bind([order.order_number]);
    const last = lastStmt.step() ? lastStmt.getAsObject() : null;
    lastStmt.free();

    if (last && last.status === 'active') {
      return { alreadyActive: true, orderNumber: order.order_number };
    }
    if (last) {
      const reservedAt = Date.parse(order.created_at || '');
      const recordedAt = new Date(String(last.created_at || '').replace(' ', 'T')).getTime();
      if (!Number.isFinite(reservedAt) || !(recordedAt < reservedAt - 2 * 60 * 1000)) {
        return { alreadyHandled: true, orderNumber: order.order_number };
      }
    }

    const items = Array.isArray(order.items)
      ? order.items
      : (typeof order.items === 'string' ? JSON.parse(order.items || '[]') : []);

    const expiresAt = new Date(Date.now() + 20 * 60 * 1000).toISOString();

    const insertStmt = db.prepare(`
      INSERT INTO stock_reservations (
        web_order_number, customer_name, customer_phone, customer_email,
        item_code, quantity, size, expires_at, status, created_at
      )
      VALUES ($order_no, $name, $phone, $email, $code, $qty, $size, $expires, 'active', datetime('now', 'localtime'))
    `);

    for (const it of items) {
      const code = (it.item_code || it.itemCode || it.sku || '').trim().toUpperCase();
      if (code) {
        insertStmt.bind({
          $order_no: order.order_number,
          $name: order.customer_name || 'Customer',
          $phone: order.customer_phone || '',
          $email: order.customer_email || null,
          $code: code,
          $qty: parseInt(it.quantity, 10) || 1,
          $size: it.size || '',
          $expires: expiresAt
        });
        insertStmt.step();
        insertStmt.reset();
      }
    }
    insertStmt.free();

    console.log(`[CLOUD-SYNC] ⏳ Recorded 20-min stock reservation in POS for Order #${order.order_number}`);

    // Alert the shop: email + WhatsApp — except channels the website already covered
    // (web_orders.web_alerts, set when the website sends these itself; see web/src/lib/shop-alerts.ts)
    const byWebsite = String(order.web_alerts || '').split(',');
    if (!byWebsite.includes('email')) {
      sendCheckoutReservationEmail(order, expiresAt).catch(e => {
        console.warn('[CLOUD-SYNC] Error sending reservation email:', e.message);
      });
    }
    if (!byWebsite.includes('whatsapp')) {
      const heldUntil = new Date(expiresAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
      const heldItems = items
        .map((it) => `• ${(it.item_code || it.itemCode || '').trim()} ${it.name || ''}${it.size ? ` (${it.size})` : ''} × ${parseInt(it.quantity, 10) || 1}`)
        .join('\n');
      sendShopWhatsapp(store,
        `⏳ *Checkout started — ${order.order_number}*\n` +
        `${order.customer_name || 'A customer'}${order.customer_phone ? ` (${order.customer_phone})` : ''} is paying ${rs(order.total_amount)} by ${/card|safepay/i.test(order.payment_method || '') ? 'card' : 'bank transfer'}.\n\n` +
        `Held for 20 min (until ${heldUntil}):\n${heldItems}`,
        `checkout started ${order.order_number}`);
    }

    return { reserved: true, orderNumber: order.order_number, expiresAt };
  } catch (err) {
    console.error('[CLOUD-SYNC] handleStockReservation error:', err);
    return null;
  }
}

/**
 * Marks a stock reservation expired in SQLite
 */
function handleStockReservationExpiry(db, order) {
  try {
    if (!order || !order.order_number) return null;
    db.run("UPDATE stock_reservations SET status = 'expired' WHERE web_order_number = ? AND status = 'active'", [order.order_number]);
    // Alert only on the actual active → expired change (checkExpiredReservations covers the other way)
    if (db.getRowsModified() > 0) {
      console.log(`[CLOUD-SYNC] ⏰ Marked stock reservation expired for Order #${order.order_number}`);
      notifyCheckoutEnded(order);
    }
    return { expired: true, orderNumber: order.order_number };
  } catch (err) {
    console.error('[CLOUD-SYNC] handleStockReservationExpiry error:', err);
    return null;
  }
}

/** Shop alert (email + WhatsApp) when a checkout hold ends without an order being placed */
function notifyCheckoutEnded(order) {
  sendCheckoutExpiredEmail(order).catch(() => {});
  sendShopWhatsapp(store,
    `⏰ *Checkout ended — ${order.order_number}*\n` +
    `${order.customer_name || 'The customer'} didn't place the order within 20 minutes. The held items are back in stock.`,
    `checkout ended ${order.order_number}`);
}

/**
 * Periodically checks for expired stock reservations in SQLite and syncs with Supabase
 */
async function checkExpiredReservations(db) {
  try {
    const expiredRes = db.exec(`
      SELECT DISTINCT web_order_number, customer_name, customer_email, expires_at
      FROM stock_reservations
      WHERE status = 'active' AND datetime(expires_at) <= datetime('now')
    `);

    if (!expiredRes || expiredRes.length === 0 || expiredRes[0].values.length === 0) {
      return [];
    }

    const client = getSupabaseClient();
    const expiredOrders = [];

    for (const row of expiredRes[0].values) {
      const orderNumber = row[0];
      const customerName = row[1];
      const customerEmail = row[2];

      // Mark expired in SQLite (several rows can share an order: handle it once)
      db.run("UPDATE stock_reservations SET status = 'expired' WHERE web_order_number = ? AND status = 'active'", [orderNumber]);
      if (db.getRowsModified() === 0) continue;
      expiredOrders.push(orderNumber);

      // Verify and restore in Supabase if still reserved
      if (!client) notifyCheckoutEnded({ order_number: orderNumber, customer_name: customerName, customer_email: customerEmail });
      if (client) {
        try {
          const { data: sOrder, error: fetchErr } = await client
            .from('web_orders')
            .select('*')
            .eq('order_number', orderNumber)
            .maybeSingle();

          if (fetchErr) {
            console.warn('[CLOUD-SYNC] Could not check expired order online:', orderNumber, fetchErr.message);
          } else if (!sOrder || ['expired', 'cancelled'].includes(sOrder.order_status)) {
            // Already released online (or gone): only the alert is left to do
            notifyCheckoutEnded({ order_number: orderNumber, customer_name: customerName, customer_email: customerEmail });
          } else if (sOrder.order_status === 'reserved') {
            await client
              .from('web_orders')
              .update({ order_status: 'expired', payment_status: 'expired' })
              .eq('id', sOrder.id);

            // Restore product_variants stock
            const items = Array.isArray(sOrder.items)
              ? sOrder.items
              : (typeof sOrder.items === 'string' ? JSON.parse(sOrder.items || '[]') : []);

            for (const item of items) {
              const itemCode = (item.item_code || item.itemCode || item.sku || '').trim();
              const qty = parseInt(item.quantity, 10) || 1;
              if (itemCode) {
                const { data: v } = await client
                  .from('product_variants')
                  .select('id, stock_quantity')
                  .ilike('item_code', itemCode)
                  .maybeSingle();

                if (v && v.stock_quantity !== undefined) {
                  await client
                    .from('product_variants')
                    .update({
                      stock_quantity: (v.stock_quantity || 0) + qty,
                      updated_at: new Date().toISOString()
                    })
                    .eq('id', v.id);
                }
              }
            }

            notifyCheckoutEnded({ ...sOrder, customer_name: sOrder.customer_name || customerName });
          }
        } catch (sErr) {
          console.warn('[CLOUD-SYNC] Error checking Supabase for expired order:', orderNumber, sErr.message);
        }
      }
    }

    return expiredOrders;
  } catch (err) {
    console.warn('[CLOUD-SYNC] checkExpiredReservations failed:', err.message);
    return [];
  }
}

/**
 * Records an incoming web order on the desktop as a PENDING web order (sales row with
 * web_status = 'pending', shown on the Web Orders page, not in Sales History or reports):
 * - Numbered by its website order number (ATG-12), so it never uses up a sale invoice number
 * - Payment method in the format readable by the reports parsers
 * - Items go into `sale_items`, which holds their stock until the shop confirms or cancels
 *   (cancel removes them → stock returns; see ipc/handlers/web-orders.js)
 */
function processWebOrderToSale(db, order) {
  if (!order || !order.order_number) return null;

  ensureSalesColumns(db);

  // If order is currently in a 20-min temporary reservation hold, route to reservation handler
  if (order.order_status === 'reserved' || order.payment_status === 'checkout_initiated') {
    return handleStockReservation(db, order);
  }

  // If order reservation expired or was cancelled, mark expired
  if (order.order_status === 'expired' || order.order_status === 'cancelled') {
    return handleStockReservationExpiry(db, order);
  }

  // If order was previously in temporary reservation, mark it confirmed
  try {
    db.run("UPDATE stock_reservations SET status = 'confirmed' WHERE web_order_number = ?", [order.order_number]);
  } catch (_) {}

  // 1. Prevent duplicate invoices
  try {
    // Legacy sales only carry the order number inside notes ("Online Web Order #ATG-12 | …").
    // LIKE alone would also match longer numbers (ATG-1 inside ATG-133158), so confirm the
    // match ends at a non-digit before treating the order as already imported.
    const exactInNotes = new RegExp(`#${order.order_number.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![0-9A-Za-z])`);
    const checkStmt = db.prepare('SELECT web_order_number, notes FROM sales WHERE web_order_number = ? OR notes LIKE ?');
    checkStmt.bind([order.order_number, `%${order.order_number}%`]);
    let exists = false;
    while (!exists && checkStmt.step()) {
      const row = checkStmt.getAsObject();
      exists = row.web_order_number === order.order_number || exactInNotes.test(row.notes || '');
    }
    checkStmt.free();
    if (exists) {
      return null;
    }
  } catch (e) {
    // Continue
  }

  // 2. Web orders keep their own numbering (ATG-12). Sale invoice numbers are only taken by
  // in-store sales; get-next-sale-invoice ignores non-numeric invoice_no values.
  const invoiceNo = String(order.order_number).trim();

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
  // Delivery fee and city-offer discount as sent by the website (supabase/migrations/city_delivery.sql);
  // older orders / no migration: delivery is the difference between total and items subtotal
  let miscCharges = Math.max(0, totalAmount - itemsSubtotal);
  let discountAmount = Math.max(0, itemsSubtotal + miscCharges - totalAmount);
  if (order.delivery_fee != null || order.discount_amount != null) {
    const fee = Math.max(0, Math.round(parseFloat(order.delivery_fee) || 0));
    const disc = Math.max(0, Math.round(parseFloat(order.discount_amount) || 0));
    if (itemsSubtotal + fee - disc === totalAmount) {
      miscCharges = fee;
      discountAmount = disc;
    }
  }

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
  const { address: deliveryAddress, locationUrl } = webOrderLocation(order);
  const locationSuffix = locationUrl ? ` | Location: ${locationUrl}` : '';
  const notes = `Online Web Order #${order.order_number} | Delivery: ${deliveryAddress}, ${order.city || 'Pakistan'}${locationSuffix}${order.customer_email ? ` | Email: ${order.customer_email}` : ''}${order.payment_status ? ` | Payment Status: ${order.payment_status}` : ''}${receiptSuffix}`;
  const webDetails = {
    address: deliveryAddress,
    city: order.city || '',
    locationUrl: locationUrl || '',
    email: (order.customer_email || '').trim(),
    paymentMethod: order.payment_method || '',
    paymentStatus: order.payment_status || '',
    receiptUrl: receiptUrl || '',
    placedAt: order.created_at || '',
  };

  // 6. Insert Sale into SQLite
  db.run(`
    INSERT INTO sales (
      sale_date, invoice_no, customer_name, customer_phone, total_amount, 
      total_quantity, payment_method, notes, discount, misc_charges, 
      user_id, created_by_name, web_order_number, receipt_url, web_status, web_details, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 'pending', ?, datetime('now', 'localtime'))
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
    receiptUrl || null,
    JSON.stringify(webDetails)
  ]);

  const idRes = db.exec('SELECT last_insert_rowid() as id');
  const saleId = idRes[0].values[0][0];

  // Confirmation code: day + the order's number (ATG-12 → 12) + month, digits scrambled with the
  // shop secret. Saved now, sent to the customer only when the shop confirms the order.
  // A failure here must never block importing the order.
  let orderCode = null;
  let invoiceDateTime = null;
  try {
    invoiceDateTime = db.exec(`SELECT created_at FROM sales WHERE id = ${parseInt(saleId, 10)}`)[0].values[0][0];
    orderCode = generateOrderCode(db, invoiceNo.replace(/\D/g, ''), invoiceDateTime);
    db.run('UPDATE sales SET order_code = ? WHERE id = ?', [orderCode, saleId]);
    // Keep a copy on the cloud order too (needs supabase/migrations/order_confirmation_code.sql)
    supabase.from('web_orders').update({ confirmation_code: orderCode }).eq('order_number', order.order_number)
      .then((res) => { if (res && res.error) console.warn('[CLOUD-SYNC] Could not store confirmation code online:', res.error.message); })
      .catch(() => {});
  } catch (codeErr) {
    console.error('[CLOUD-SYNC] Could not generate order confirmation code:', codeErr.message);
  }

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

  console.log(`[CLOUD-SYNC] ✅ Web order ${order.order_number} received — pending confirmation (Payment: "${formattedPaymentMethod}", stock held for ${items.length} items)`);

  return {
    saleId,
    invoiceNo,
    invoiceDateTime,
    orderCode,
    orderNumber: order.order_number,
    customerEmail: (order.customer_email || '').trim(),
    customerPhone,
    customerName,
    createdByName,
    paymentMethod: formattedPaymentMethod,
    totalAmount,
    totalQuantity,
    affectedProductIds: Array.from(affectedProductIds),
    // Alert channels the website already used for this order (skip them on the desktop)
    webAlerts: String(order.web_alerts || '').split(',').filter(Boolean)
  };
}

/**
 * Mirrors the shop's decision on the website order (Web Orders page → Confirm / Cancel).
 * order_status 'confirmed' | 'cancelled'. Never throws: the local change is what counts.
 */
async function updateCloudOrderStatus(orderNumber, fields) {
  try {
    const client = getSupabaseClient();
    if (!client || !orderNumber) return false;
    const { error } = await client.from('web_orders').update(fields).eq('order_number', orderNumber);
    if (error) {
      console.warn(`[CLOUD-SYNC] Could not update web order ${orderNumber} online:`, error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[CLOUD-SYNC] Could not update web order ${orderNumber} online:`, err.message);
    return false;
  }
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
      { event: '*', schema: 'public', table: 'web_orders' },
      (payload) => {
        const orderData = payload.new || payload.old;
        console.log('[CLOUD-SYNC] 🔔 Web orders realtime event:', payload.eventType, orderData?.order_number, orderData?.order_status);
        if (onNewOrderReceived && payload.new) {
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
  updateCloudOrderStatus,
  webOrderLocation,
  fetchWebOrderReceipt,
  handleStockReservation,
  handleStockReservationExpiry,
  checkExpiredReservations,
  sendCheckoutReservationEmail
};

