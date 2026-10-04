const fs = require('fs');
const path = require('path');
const { app, shell, BrowserWindow } = require('electron');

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
      if (itemData.photoPreview && typeof itemData.photoPreview === 'string' && itemData.photoPreview.startsWith('data:')) {
        const fileName = `product_${itemData.id}_${Date.now()}.png`;
        const filePath = path.join(photosDir, fileName);
        const buffer = Buffer.from(itemData.photoPreview.split(',')[1], 'base64');
        fs.writeFileSync(filePath, buffer);
        mainPhotoPath = filePath;
      }
  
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
  
          if (vPhotoData && typeof vPhotoData === 'string' && vPhotoData.startsWith('data:')) {
            const vFileName = `variant_${itemData.id}_${variant.label || index}_${Date.now()}.png`;
            const vFilePath = path.join(photosDir, vFileName);
            const buffer = Buffer.from(vPhotoData.split(',')[1], 'base64');
            fs.writeFileSync(vFilePath, buffer);
            vPhotoPath = vFilePath;
          }
  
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
          const fileName = `product_${productId}_${Date.now()}.png`;
          mainPhotoPath = path.join(photosDir, fileName);
          const base64Str = photoPreview.includes(',') ? photoPreview.split(',')[1] : photoPreview;
          fs.writeFileSync(mainPhotoPath, Buffer.from(base64Str, 'base64'));
          db.run("UPDATE products SET photo_path = ? WHERE id = ?", [mainPhotoPath, productId]);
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
              const vFileName = `variant_${productId}_${letter}_${Date.now()}.png`;
              const vFilePath = path.join(photosDir, vFileName);
              const rawBase64 = vBase64.includes(',') ? vBase64.split(',')[1] : vBase64;
              fs.writeFileSync(vFilePath, Buffer.from(rawBase64, 'base64'));
              db.run("UPDATE product_variants SET photo_path = ? WHERE product_id = ? AND label = ?", [vFilePath, productId, letter]);
              if (!firstVPhoto) firstVPhoto = vFilePath;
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
      const coverPhoto = photoData || photoPreview;
      if (coverPhoto && typeof coverPhoto === 'string' && coverPhoto.startsWith('data:')) {
        const fileName = `product_temp_${Date.now()}.png`;
        const filePath = path.join(photosDir, fileName);
        const buffer = Buffer.from(coverPhoto.split(',')[1], 'base64');
        fs.writeFileSync(filePath, buffer);
        mainPhotoPath = filePath;
      }
  
      db.run(`
        INSERT INTO products (item_no, sku, description, item_name, is_live, purchase_rate, sale_rate, web_price, sizing, packing_quantity, category, size_range, photo_path, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `, [itemNo, sku, description, itemName ? itemName.trim() : null, isLiveVal, roundedPurchaseRate, saleRate, calculatedWebPrice, sizing, packingQuantity, category || 'Uncategorized', sizeRange || '', mainPhotoPath]);
  
      // Get the last inserted ID
      const idResult = db.exec('SELECT last_insert_rowid() as id');
      const productId = idResult[0].values[0][0];
  
      // If main photo was temporarily named, rename with actual productId
      if (mainPhotoPath && fs.existsSync(mainPhotoPath)) {
        const finalFileName = `product_${productId}_${Date.now()}.png`;
        const finalFilePath = path.join(photosDir, finalFileName);
        try {
          fs.renameSync(mainPhotoPath, finalFilePath);
          mainPhotoPath = finalFilePath;
          db.run('UPDATE products SET photo_path = ? WHERE id = ?', [mainPhotoPath, productId]);
        } catch (err) {
          console.warn('Could not rename photo, keeping existing path:', err);
        }
      }
  
      let firstVariantPhotoPath = null;
  
      // Insert variants with per-size sale rates and optional variant photos
      variants.forEach((variant, index) => {
        // Use provided itemCode (Legacy Mode) or generate from ItemNo + Label
        const variantItemCode = variant.itemCode || (itemNo + variant.label);
        let variantPhotoPath = null;
        const vPhotoData = variant.photoPreview || (variantPhotos && variantPhotos[variant.label]);
  
        if (vPhotoData && typeof vPhotoData === 'string' && vPhotoData.startsWith('data:')) {
          const vFileName = `variant_${productId}_${variant.label || index}_${Date.now()}.png`;
          const vFilePath = path.join(photosDir, vFileName);
          const buffer = Buffer.from(vPhotoData.split(',')[1], 'base64');
          fs.writeFileSync(vFilePath, buffer);
          variantPhotoPath = vFilePath;
        }
  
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
  
      const fileName = `product_${productId}_${Date.now()}.png`;
      const filePath = path.join(photosDir, fileName);
  
      // photoData is base64 string
      const base64Str = photoData.includes(',') ? photoData.split(',')[1] : photoData;
      const buffer = Buffer.from(base64Str, 'base64');
      fs.writeFileSync(filePath, buffer);
  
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
