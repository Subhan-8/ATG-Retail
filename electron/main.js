const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');

let mainWindow;
let db;

// Initialize Database
async function initDatabase() {
  const SQL = await initSqlJs();
  const dbPath = path.join(app.getPath('userData'), 'altouheed.db');
  
  let buffer;
  if (fs.existsSync(dbPath)) {
    buffer = fs.readFileSync(dbPath);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }
  
  // Create tables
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
  const hasSku = Array.isArray(columns) && columns.length > 0 && columns[0].values.some((row) => row[1] === 'sku');
  if (!hasSku) {
    db.run('ALTER TABLE products ADD COLUMN sku TEXT;');
  }

  // Add category column
  const hasCategory = Array.isArray(columns) && columns.length > 0 && columns[0].values.some((row) => row[1] === 'category');
  if (!hasCategory) {
    db.run('ALTER TABLE products ADD COLUMN category TEXT;');
  }

  // Add size_range column
  const hasSizeRange = Array.isArray(columns) && columns.length > 0 && columns[0].values.some((row) => row[1] === 'size_range');
  if (!hasSizeRange) {
    db.run('ALTER TABLE products ADD COLUMN size_range TEXT;');
  }

  // Add photo_path column
  const hasPhotoPath = Array.isArray(columns) && columns.length > 0 && columns[0].values.some((row) => row[1] === 'photo_path');
  if (!hasPhotoPath) {
    db.run('ALTER TABLE products ADD COLUMN photo_path TEXT;');
  }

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
  const variantHasSaleRate = Array.isArray(variantColumns) && variantColumns.length > 0 && variantColumns[0].values.some((row) => row[1] === 'sale_rate');
  if (!variantHasSaleRate) {
    db.run('ALTER TABLE product_variants ADD COLUMN sale_rate REAL;');
  }
  
  // Save database
  saveDatabase();
}

function saveDatabase() {
  const dbPath = path.join(app.getPath('userData'), 'altouheed.db');
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(dbPath, buffer);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  // Load the app
  const isDev = !app.isPackaged || process.env.NODE_ENV === 'development';
  
  if (isDev) {
    // Try to load from localhost, with retry
    const loadURL = () => {
      mainWindow.loadURL('http://localhost:5173/').catch(err => {
        console.error('Failed to load dev server:', err);
        setTimeout(loadURL, 1000);
      });
    };
    loadURL();
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(async () => {
  await initDatabase();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    saveDatabase();
    db.close();
    app.quit();
  }
});

// IPC Handlers
ipcMain.handle('get-next-item-no', async () => {
  const result = db.exec('SELECT MAX(CAST(SUBSTR(item_no, 5) AS INTEGER)) as max_no FROM products');
  let maxNo = 0;
  if (result.length > 0 && result[0].values.length > 0) {
    maxNo = result[0].values[0][0] || 0;
  }
  const nextNo = maxNo + 1;
  return `ITEM${String(nextNo).padStart(4, '0')}`;
});

ipcMain.handle('save-product', async (event, productData) => {
  try {
    const { description, purchaseRate, saleRates, sizing, packingQuantity, variants, itemNo: providedItemNo, category, sizeRange } = productData;
    
    // Use provided item number or generate new one
    let itemNo = providedItemNo;
    if (!itemNo) {
      const result = db.exec('SELECT MAX(CAST(SUBSTR(item_no, 5) AS INTEGER)) as max_no FROM products');
      let maxNo = 0;
      if (result.length > 0 && result[0].values.length > 0) {
        maxNo = result[0].values[0][0] || 0;
      }
      const nextNo = maxNo + 1;
      itemNo = `ITEM${String(nextNo).padStart(4, '0')}`;
    }
    
    // Insert product
    // SKU is now Item Number + Description as requested
    const sku = `${itemNo}-${description}`.toUpperCase();

    // Aggregate sale_rate as average of provided sale rates (Integer)
    const avgRate = Object.values(saleRates).reduce((acc, val) => acc + (parseFloat(val) || 0), 0) / (Object.keys(saleRates).length || 1);
    const saleRate = Math.round(avgRate);
    const roundedPurchaseRate = Math.round(purchaseRate);

    db.run(`
      INSERT INTO products (item_no, sku, description, purchase_rate, sale_rate, sizing, packing_quantity, category, size_range, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `, [itemNo, sku, description, roundedPurchaseRate, saleRate, sizing, packingQuantity, category || 'Uncategorized', sizeRange || '']);
    
    // Get the last inserted ID
    const idResult = db.exec('SELECT last_insert_rowid() as id');
    const productId = idResult[0].values[0][0];
    
    // Insert variants with per-size sale rates
    variants.forEach((variant, index) => {
      db.run(`
        INSERT INTO product_variants (product_id, size, label, value, sale_rate, position)
        VALUES (?, ?, ?, ?, ?, ?)
      `, [productId, variant.size, variant.label, variant.value || '', Math.round(parseFloat(variant.saleRate) || 0), index]);
    });
    
    saveDatabase();
    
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

ipcMain.handle('get-product-variants', async (event, productId) => {
  try {
    const stmt = db.prepare('SELECT * FROM product_variants WHERE product_id = $id ORDER BY position ASC');
    const result = [];
    stmt.bind({$id: productId});
    while(stmt.step()) {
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
    const photosDir = path.join(app.getPath('userData'), 'photos');
    if (!fs.existsSync(photosDir)) {
      fs.mkdirSync(photosDir, { recursive: true });
    }

    const fileName = `product_${productId}_${Date.now()}.png`;
    const filePath = path.join(photosDir, fileName);
    
    // photoData is base64 string
    const buffer = Buffer.from(photoData.split(',')[1], 'base64');
    fs.writeFileSync(filePath, buffer);

    // Update product with photo path
    db.run('UPDATE products SET photo_path = ? WHERE id = ?', [filePath, productId]);
    saveDatabase();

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
