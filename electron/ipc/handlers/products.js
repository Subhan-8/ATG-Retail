const fs = require('fs');
const path = require('path');
const { app, shell, BrowserWindow } = require('electron');
const { writeImageDataUrl, importMediaFile, mediaDir, mediaUrl, sniffImageMime } = require('../../media-files');
const { removeCloudMedia, queueCloudWork } = require('../../cloud-sync');

module.exports = function registerProductHandlers(ipcMain, db, saveDatabase, sharedDataDir, syncSingleProduct) {
  // Update item handler
  ipcMain.handle('update-item', async (event, itemData) => {
    try {
      // Calculate average sale rate and web price
      const saleRates = itemData.saleRates || {};
      const avgRate = Object.values(saleRates).reduce((acc, val) => acc + (parseFloat(val) || 0), 0) / (Object.keys(saleRates).length || 1);
      const calculatedSaleRate = Math.round(avgRate);
  
      const webRates = itemData.webRates || itemData.saleRates || {};
      const avgWebRate = Object.values(webRates).reduce((acc, val) => acc + (parseFloat(val) || 0), 0) / (Object.keys(webRates).length || 1);
      const calculatedWebPrice = Math.round(avgWebRate || calculatedSaleRate);
  
      const photosDir = path.join(sharedDataDir, 'photos');
      if (!fs.existsSync(photosDir)) {
        fs.mkdirSync(photosDir, { recursive: true });
      }
  
      let mainPhotoPath = itemData.photoPath || null;
      // Content-hash names: re-saving the photo the form loaded reuses the same file
      const writtenMain = writeImageDataUrl(photosDir, `product_${itemData.id}`, itemData.photoPreview);
      if (writtenMain) mainPhotoPath = writtenMain;
  
      // 1. Update main product details
      const isLiveVal = itemData.isLive !== undefined ? (itemData.isLive ? 1 : 0) : 0;
      const stmt = db.prepare(`
        UPDATE products 
        SET item_no = @itemNo,
            item_name = @itemName,
            description = @description, 
            purchase_rate = @purchaseRate, 
            sale_rate = @saleRate, 
            web_price = @webPrice,
            sizing = @sizing, 
            packing_quantity = @packingQuantity,
            category = @category,
            size_range = @sizeRange,
            photo_path = @photoPath,
            is_live = @isLive,
            updated_at = datetime('now')
        WHERE id = @id
      `);
  
      stmt.run({
        '@itemNo': itemData.itemNo, // Allow updating item_no if it changed
        '@itemName': itemData.itemName ? itemData.itemName.trim() : null,
        '@description': itemData.description,
        '@purchaseRate': itemData.purchaseRate,
        '@saleRate': calculatedSaleRate,
        '@webPrice': calculatedWebPrice,
        '@sizing': itemData.sizing,
        '@packingQuantity': itemData.packingQuantity,
        '@category': itemData.category,
        '@sizeRange': itemData.sizeRange,
        '@photoPath': mainPhotoPath,
        '@isLive': isLiveVal,
        '@id': itemData.id
      });
  
      // 2. Update variants (Strategy: Delete and Re-insert to handle sizing changes)
      // First delete existing variants
      db.run('DELETE FROM product_variants WHERE product_id = ?', [itemData.id]);
  
      let firstVariantPhotoPath = null;
  
      // Then insert new ones
      if (itemData.variants && itemData.variants.length > 0) {
        const variantStmt = db.prepare(`
          INSERT INTO product_variants (product_id, size, label, value, sale_rate, web_price, position, item_code, photo_path)
          VALUES (@productId, @size, @label, @value, @saleRate, @webPrice, @position, @itemCode, @photoPath)
        `);
  
        itemData.variants.forEach((variant, index) => {
          let vPhotoPath = variant.photoPath || null;
          const vPhotoData = variant.photoPreview || (itemData.variantPhotos && itemData.variantPhotos[variant.label]);
  
          const writtenVariant = writeImageDataUrl(photosDir, `variant_${itemData.id}_${variant.label || index}`, vPhotoData);
          if (writtenVariant) vPhotoPath = writtenVariant;
  
          if (!firstVariantPhotoPath && vPhotoPath) {
            firstVariantPhotoPath = vPhotoPath;
          }
  
          const vWebPrice = Math.round(parseFloat(variant.webPrice) || parseFloat(variant.saleRate) || calculatedWebPrice);
  
          variantStmt.run({
            '@productId': itemData.id,
            '@size': variant.size,
            '@label': variant.label,
            '@value': variant.value,
            '@saleRate': variant.saleRate,
            '@webPrice': vWebPrice,
            '@position': index,
            '@itemCode': variant.itemCode || (itemData.itemNo + variant.label),
            '@photoPath': vPhotoPath
          });
        });
        variantStmt.free();
      }
  
      // If product has no main photo, use the first variant photo as cover
      if (!mainPhotoPath && firstVariantPhotoPath) {
        db.run('UPDATE products SET photo_path = ? WHERE id = ?', [firstVariantPhotoPath, itemData.id]);
      }
  
      saveDatabase();
      // Sync update to Supabase cloud in the background
      syncSingleProduct(db, itemData.id).catch(e => console.error('[CLOUD-SYNC] Failed to sync updated item:', e));
  
      return { success: true };
    } catch (err) {
      console.error('Error updating item:', err);
      return { success: false, error: err.message };
    }
  });
  
  // Get product details (variants + photo + is_live) for editing
  ipcMain.handle('get-product-details', async (event, productId) => {
    try {
      // 1. Fetch variants
      const stmt = db.prepare('SELECT * FROM product_variants WHERE product_id = $id ORDER BY position');
      stmt.bind({ $id: productId });
      const variants = [];
      while (stmt.step()) {
        const v = stmt.getAsObject();
        if (v.photo_path && fs.existsSync(v.photo_path)) {
          try {
            const buffer = fs.readFileSync(v.photo_path);
            v.photo = `data:image/png;base64,${buffer.toString('base64')}`;
          } catch (e) {
            console.error('Error reading variant photo:', e);
          }
        }
        variants.push(v);
      }
      stmt.free();
  
      // 2. Fetch product info & photo path
      const pStmt = db.prepare('SELECT photo_path, item_name, is_live FROM products WHERE id = $id');
      pStmt.bind({ $id: productId });
      let image = null;
      let itemName = null;
      let isLive = false;
      if (pStmt.step()) {
        const row = pStmt.getAsObject();
        itemName = row.item_name || null;
        isLive = Boolean(row.is_live);
        if (row.photo_path && fs.existsSync(row.photo_path)) {
          try {
            const buffer = fs.readFileSync(row.photo_path);
            image = `data:image/png;base64,${buffer.toString('base64')}`;
          } catch (e) {
            console.error('Error reading product photo:', e);
          }
        }
      }
      pStmt.free();
  
      return { variants, image, itemName, isLive };
    } catch (error) {
      console.error('Error fetching product details:', error);
      return { variants: [], image: null, itemName: null, isLive: false, error: error.message };
    }
  });
  
  // Make product live / toggle live on website
  ipcMain.handle('make-product-live', async (event, { productId, isLive, itemName, photoPreview, variantPhotos }) => {
    try {
      const isLiveVal = isLive ? 1 : 0;
      const photosDir = path.join(sharedDataDir, 'photos');
      if (!fs.existsSync(photosDir)) {
        fs.mkdirSync(photosDir, { recursive: true });
      }
  
      let mainPhotoPath = null;
      if (photoPreview && typeof photoPreview === 'string') {
        if (photoPreview.startsWith('data:')) {
          mainPhotoPath = writeImageDataUrl(photosDir, `product_${productId}`, photoPreview);
          if (mainPhotoPath) db.run("UPDATE products SET photo_path = ? WHERE id = ?", [mainPhotoPath, productId]);
        } else if (fs.existsSync(photoPreview) || photoPreview.startsWith('http://') || photoPreview.startsWith('https://')) {
          mainPhotoPath = photoPreview;
          db.run("UPDATE products SET photo_path = ? WHERE id = ?", [mainPhotoPath, productId]);
        }
      }
  
      if (variantPhotos && typeof variantPhotos === 'object') {
        let firstVPhoto = null;
        for (const [letter, vData] of Object.entries(variantPhotos)) {
          const vBase64 = typeof vData === 'string' ? vData : (vData?.preview || vData?.path);
          if (vBase64 && typeof vBase64 === 'string') {
            if (vBase64.startsWith('data:')) {
              const vFilePath = writeImageDataUrl(photosDir, `variant_${productId}_${letter}`, vBase64);
              if (vFilePath) {
                db.run("UPDATE product_variants SET photo_path = ? WHERE product_id = ? AND label = ?", [vFilePath, productId, letter]);
                if (!firstVPhoto) firstVPhoto = vFilePath;
              }
            } else if (fs.existsSync(vBase64) || vBase64.startsWith('http://') || vBase64.startsWith('https://')) {
              db.run("UPDATE product_variants SET photo_path = ? WHERE product_id = ? AND label = ?", [vBase64, productId, letter]);
              if (!firstVPhoto) firstVPhoto = vBase64;
            }
          }
        }
        if (!mainPhotoPath && firstVPhoto) {
          db.run("UPDATE products SET photo_path = ? WHERE id = ?", [firstVPhoto, productId]);
        }
      }
  
      if (itemName !== undefined) {
        db.run("UPDATE products SET item_name = ? WHERE id = ?", [itemName ? itemName.trim() : null, productId]);
      }
  
      db.run("UPDATE products SET is_live = ?, updated_at = datetime('now') WHERE id = ?", [isLiveVal, productId]);
      saveDatabase();
      // web: { published, photoVariants, variants } — live items show only variants with their own photo
      const web = await syncSingleProduct(db, productId);
      return { success: true, isLive: Boolean(isLiveVal), web: web || null };
    } catch (err) {
      console.error('Error making product live:', err);
      return { success: false, error: err.message };
    }
  });
  
  // Print barcode handler - use PDF to avoid Windows print dialog crash
  ipcMain.handle('print-barcodes-pdf', async (event) => {
    try {
      const mainWindow = BrowserWindow.fromWebContents(event.sender);
      if (mainWindow && !mainWindow.isDestroyed()) {
        // Generate PDF instead of showing print dialog
        const data = await mainWindow.webContents.printToPDF({
          printBackground: true,
          marginsType: 1, // No margins
          pageSize: 'A4',
          landscape: false
        });
  
        // Save PDF to temp location
        const tempPath = path.join(app.getPath('temp'), `barcodes_${Date.now()}.pdf`);
        fs.writeFileSync(tempPath, data);
  
        // Open PDF in Chrome
        const { exec } = require('child_process');
        const chromePaths = [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe')
        ];
  
        let chromeFound = false;
        for (const chromePath of chromePaths) {
          if (fs.existsSync(chromePath)) {
            exec(`"${chromePath}" "${tempPath}"`);
            chromeFound = true;
            break;
          }
        }
  
        // Fallback to default if Chrome not found
        if (!chromeFound) {
          require('electron').shell.openPath(tempPath);
        }
  
        return { success: true };
      }
      return { success: false, error: 'No window found' };
    } catch (error) {
      console.error('Print error:', error);
      return { success: false, error: error.message };
    }
  });
  
  // IPC Handlers
  ipcMain.handle('get-next-item-no', async () => {
    try {
      if (!db) {
        console.error('Database not initialized');
        return '1';
      }
      // Select max item_no treating it as integer for numeric sorting
      const result = db.exec('SELECT MAX(CAST(item_no AS INTEGER)) as max_no FROM products WHERE item_no GLOB \'[0-9]*\'');
      let maxNo = 0;
      if (result.length > 0 && result[0].values.length > 0) {
        maxNo = result[0].values[0][0] || 0;
      }
      const nextNo = maxNo + 1;
      return String(nextNo);
    } catch (error) {
      console.error('Error generating next item no:', error);
      return 'Error';
    }
  });
  
  ipcMain.handle('save-product', async (event, productData) => {
    try {
      const {
        description,
        itemName,
        isLive,
        purchaseRate,
        saleRates,
        sizing,
        packingQuantity,
        variants,
        itemNo: providedItemNo,
        category,
        sizeRange,
        variantPhotos,
        photoPreview,
        photoData
      } = productData;
  
      // Use provided item number or generate new one
      let itemNo = providedItemNo;
      if (!itemNo) {
        const result = db.exec('SELECT MAX(CAST(item_no AS INTEGER)) as max_no FROM products WHERE item_no GLOB \'[0-9]*\'');
        let maxNo = 0;
        if (result.length > 0 && result[0].values.length > 0) {
          maxNo = result[0].values[0][0] || 0;
        }
        const nextNo = maxNo + 1;
        itemNo = String(nextNo);
      } else {
        // In Legacy Mode/Manual, providedItemNo is used. 
        // Ensure it's treated as the primary identifier.
        itemNo = String(providedItemNo).toUpperCase();
      }
  
      // Insert product
      // SKU is now Item Number + Description as requested
      const sku = `${itemNo}-${description}`.toUpperCase();
  
      // Aggregate sale_rate as average of provided sale rates (Integer)
      const avgRate = Object.values(saleRates).reduce((acc, val) => acc + (parseFloat(val) || 0), 0) / (Object.keys(saleRates).length || 1);
      const saleRate = Math.round(avgRate);
      const roundedPurchaseRate = Math.round(purchaseRate);
      const isLiveVal = isLive ? 1 : 0;
  
      const webRates = productData.webRates || productData.saleRates || {};
      const avgWebRate = Object.values(webRates).reduce((acc, val) => acc + (parseFloat(val) || 0), 0) / (Object.keys(webRates).length || 1);
      const calculatedWebPrice = Math.round(avgWebRate || saleRate);
  
      const photosDir = path.join(sharedDataDir, 'photos');
      if (!fs.existsSync(photosDir)) {
        fs.mkdirSync(photosDir, { recursive: true });
      }
  
      let mainPhotoPath = null;
      // Written once the product has its id (below)
      const coverPhoto = photoData || photoPreview;
  
      db.run(`
        INSERT INTO products (item_no, sku, description, item_name, is_live, purchase_rate, sale_rate, web_price, sizing, packing_quantity, category, size_range, photo_path, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `, [itemNo, sku, description, itemName ? itemName.trim() : null, isLiveVal, roundedPurchaseRate, saleRate, calculatedWebPrice, sizing, packingQuantity, category || 'Uncategorized', sizeRange || '', mainPhotoPath]);
  
      // Get the last inserted ID
      const idResult = db.exec('SELECT last_insert_rowid() as id');
      const productId = idResult[0].values[0][0];
  
      // Main photo, named after the new product id + its content hash
      mainPhotoPath = writeImageDataUrl(photosDir, `product_${productId}`, coverPhoto);
      if (mainPhotoPath) db.run('UPDATE products SET photo_path = ? WHERE id = ?', [mainPhotoPath, productId]);
  
      let firstVariantPhotoPath = null;
  
      // Insert variants with per-size sale rates and optional variant photos
      variants.forEach((variant, index) => {
        // Use provided itemCode (Legacy Mode) or generate from ItemNo + Label
        const variantItemCode = variant.itemCode || (itemNo + variant.label);
        let variantPhotoPath = null;
        const vPhotoData = variant.photoPreview || (variantPhotos && variantPhotos[variant.label]);
  
        variantPhotoPath = writeImageDataUrl(photosDir, `variant_${productId}_${variant.label || index}`, vPhotoData);
  
        if (!firstVariantPhotoPath && variantPhotoPath) {
          firstVariantPhotoPath = variantPhotoPath;
        }
  
        const vWebPrice = Math.round(parseFloat(variant.webPrice) || parseFloat(variant.saleRate) || calculatedWebPrice);
  
        db.run(`
          INSERT INTO product_variants (product_id, size, label, value, sale_rate, web_price, position, item_code, photo_path)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [productId, variant.size, variant.label, variant.value || '', Math.round(parseFloat(variant.saleRate) || 0), vWebPrice, index, variantItemCode, variantPhotoPath]);
      });
  
      // If no main photo was given, fallback to the first variant photo as cover
      if (!mainPhotoPath && firstVariantPhotoPath) {
        db.run('UPDATE products SET photo_path = ? WHERE id = ?', [firstVariantPhotoPath, productId]);
      }
  
      saveDatabase();
      // Sync new product to Supabase cloud in the background
      syncSingleProduct(db, productId).catch(e => console.error('[CLOUD-SYNC] Failed to sync new product:', e));
  
      return { success: true, itemNo, productId };
    } catch (error) {
      console.error('Error saving product:', error);
      return { success: false, error: error.message };
    }
  });
  
  ipcMain.handle('get-all-products', async () => {
    try {
      const result = db.exec('SELECT * FROM products ORDER BY id DESC');
      if (result.length === 0) return [];
  
      const columns = result[0].columns;
      const values = result[0].values;
  
      const products = values.map(row => {
        const product = {};
        columns.forEach((col, index) => {
          product[col] = row[index];
        });
        return product;
      });
  
      return products;
    } catch (error) {
      console.error('Error fetching products:', error);
      return [];
    }
  });
  
  // For fast initial load
  ipcMain.handle('get-all-products-chunked', async (event, { limit, offset }) => {
    try {
      const result = db.exec(`SELECT * FROM products ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`);
      if (result.length === 0) return { products: [], total: 0 };
  
      const countRes = db.exec('SELECT COUNT(*) FROM products');
      const total = countRes[0].values[0][0];
  
      const columns = result[0].columns;
      const values = result[0].values;
  
      const products = values.map(row => {
        const product = {};
        columns.forEach((col, index) => { product[col] = row[index]; });
        return product;
      });
  
      return { products, total };
    } catch (error) {
      console.error('Error fetching products chunked:', error);
      return { products: [], total: 0 };
    }
  });
  
  ipcMain.handle('get-product-variants', async (event, productId) => {
    try {
      const stmt = db.prepare('SELECT * FROM product_variants WHERE product_id = $id ORDER BY position ASC');
      const result = [];
      stmt.bind({ $id: productId });
      while (stmt.step()) {
        result.push(stmt.getAsObject());
      }
      stmt.free();
      return result;
    } catch (error) {
      console.error('Error fetching variants:', error);
      return [];
    }
  });
  
  // Save product photo
  ipcMain.handle('save-product-photo', async (event, { productId, photoData }) => {
    try {
      const photosDir = path.join(sharedDataDir, 'photos');
      if (!fs.existsSync(photosDir)) {
        fs.mkdirSync(photosDir, { recursive: true });
      }
  
      // photoData is a data URL (or bare base64 from older callers)
      const dataUrl = String(photoData || '').startsWith('data:') ? photoData : `data:image/png;base64,${photoData}`;
      const filePath = writeImageDataUrl(photosDir, `product_${productId}`, dataUrl);
      if (!filePath) return { success: false, error: 'No photo data' };

      // Update product with photo path
      db.run('UPDATE products SET photo_path = ? WHERE id = ?', [filePath, productId]);
      saveDatabase();
  
      // Trigger cloud sync to update Supabase immediately
      syncSingleProduct(db, productId).catch(e => console.error('[CLOUD-SYNC] Failed to sync photo update:', e));
  
      return { success: true, photoPath: filePath };
    } catch (error) {
      console.error('Error saving photo:', error);
      return { success: false, error: error.message };
    }
  });
  
  // ── Gallery: extra photos & videos (New Item → "More photos & videos") ──────────────
  const MAX_GALLERY = 20;

  const listMedia = (productId) => {
    const stmt = db.prepare('SELECT id, kind, file_name, position, cloud_url FROM product_media WHERE product_id = ? ORDER BY position, id');
    stmt.bind([productId]);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    stmt.free();
    return rows;
  };

  // Previews work on client PCs too: photos come back as small data URLs (the files live on
  // the server PC); videos play from the website copy once uploaded, else from this PC's disk.
  ipcMain.handle('get-product-media', async (event, productId) => {
    try {
      const { nativeImage } = require('electron');
      return listMedia(productId).map((m) => {
        const full = path.join(mediaDir(sharedDataDir), m.file_name);
        const onDisk = fs.existsSync(full);
        let preview = null;
        if (m.kind === 'image' && onDisk) {
          try {
            const img = nativeImage.createFromPath(full);
            if (!img.isEmpty()) preview = img.resize({ width: 320 }).toDataURL();
          } catch (_) { /* fall through */ }
          if (!preview) {
            const buf = fs.readFileSync(full);
            preview = `data:${sniffImageMime(buf) || 'image/png'};base64,${buf.toString('base64')}`;
          }
        } else if (m.kind === 'video') {
          preview = m.cloud_url || (onDisk ? mediaUrl(m.file_name) : null);
        }
        return { id: m.id, kind: m.kind, position: m.position, preview, onWebsite: Boolean(m.cloud_url), missing: !onDisk };
      });
    } catch (error) {
      console.error('Error loading product media:', error);
      return [];
    }
  });

  /**
   * Saves the gallery in the given order. Each item is either { id } (keep an existing one),
   * { sourcePath, name } (a file on this PC — server mode) or { data, name } (data URL — a
   * client PC, or anything not on disk). Items not listed are removed (file too, when no
   * other item uses it). Then the product is re-synced so the website shows the new gallery.
   */
  ipcMain.handle('save-product-media', async (event, { productId, items } = {}) => {
    try {
      const pid = parseInt(productId, 10);
      if (!pid) return { success: false, error: 'Missing product' };
      const existing = new Map(listMedia(pid).map((m) => [m.id, m]));
      const kept = new Set();
      const keptFiles = new Set();
      const errors = [];
      let position = 0;

      for (const item of (Array.isArray(items) ? items : []).slice(0, MAX_GALLERY)) {
        if (item && item.id && existing.has(item.id)) {
          db.run('UPDATE product_media SET position = ? WHERE id = ?', [position++, item.id]);
          kept.add(item.id);
          keptFiles.add(existing.get(item.id).file_name);
          continue;
        }
        try {
          const { fileName, kind } = importMediaFile(sharedDataDir, pid, item || {});
          if (keptFiles.has(fileName)) continue; // same photo/video added twice
          db.run('INSERT INTO product_media (product_id, kind, file_name, position) VALUES (?, ?, ?, ?)', [pid, kind, fileName, position++]);
          kept.add(db.exec('SELECT last_insert_rowid()')[0].values[0][0]);
          keptFiles.add(fileName);
        } catch (err) {
          errors.push({ name: (item && item.name) || 'file', error: err.message });
        }
      }

      const removedCloudUrls = [];
      for (const [id, m] of existing) {
        if (kept.has(id)) continue;
        db.run('DELETE FROM product_media WHERE id = ?', [id]);
        if (m.cloud_url) removedCloudUrls.push(m.cloud_url);
        const stillUsed = db.exec('SELECT 1 FROM product_media WHERE file_name = ? LIMIT 1', [m.file_name]);
        if (!stillUsed.length) {
          try { fs.unlinkSync(path.join(mediaDir(sharedDataDir), m.file_name)); } catch (_) { /* already gone */ }
        }
      }

      saveDatabase();
      if (removedCloudUrls.length) {
        removeCloudMedia(removedCloudUrls).catch((e) => {
          console.warn('[CLOUD-SYNC] Could not remove old media — will retry:', e.message);
          queueCloudWork(db, 'media_remove', removedCloudUrls[0], { urls: removedCloudUrls }, e.message);
        });
      }
      syncSingleProduct(db, pid).catch((e) => console.error('[CLOUD-SYNC] Failed to sync product media:', e));
      return { success: true, count: kept.size, errors };
    } catch (error) {
      console.error('Error saving product media:', error);
      return { success: false, error: error.message };
    }
  });

  // Get product photo as base64
  ipcMain.handle('get-product-photo', async (event, productId) => {
    try {
      const result = db.exec('SELECT photo_path FROM products WHERE id = ?', [productId]);
      if (result.length === 0 || !result[0].values[0]) {
        return null;
      }
  
      const photoPath = result[0].values[0][0];
      if (!photoPath || !fs.existsSync(photoPath)) {
        return null;
      }
  
      const buffer = fs.readFileSync(photoPath);
      const base64 = buffer.toString('base64');
      return `data:image/png;base64,${base64}`;
    } catch (error) {
      console.error('Error retrieving photo:', error);
      return null;
    }
  });
  
  
};
