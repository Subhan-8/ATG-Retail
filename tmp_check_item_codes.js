const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

async function checkItemCodes() {
  const dbPath = path.join(process.env.APPDATA, 'al-touheed-garments', 'altouheed.db');
  if (!fs.existsSync(dbPath)) {
    console.error('DB not found at:', dbPath);
    return;
  }

  const SQL = await initSqlJs();
  const dbData = fs.readFileSync(dbPath);
  const db = new SQL.Database(dbData);

  const tables = ['purchase_items', 'sale_items', 'purchase_return_items', 'sales_return_items'];
  
  for (const table of tables) {
    const result = db.exec(`SELECT COUNT(*) as count FROM ${table} WHERE item_code IS NULL OR item_code = ''`);
    console.log(`Table ${table}: ${result[0].values[0][0]} records with missing item_code`);
  }
}

checkItemCodes().catch(console.error);
