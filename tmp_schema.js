const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');
const os = require('os');
initSqlJs().then(function(SQL) {
  const dbData = fs.readFileSync(path.join(process.env.APPDATA, 'al-touheed-garments', 'altouheed.db'));
  const db = new SQL.Database(dbData);
  
  let out = '';
  const productsResult = db.exec("PRAGMA table_info('products')");
  if (productsResult.length > 0) out += 'PRODUCTS: ' + productsResult[0].values.map(r => r[1]).join(', ') + '\n';
  
  const purchaseItemsResult = db.exec("PRAGMA table_info('purchase_items')");
  if (purchaseItemsResult.length > 0) out += 'PURCHASE_ITEMS: ' + purchaseItemsResult[0].values.map(r => r[1]).join(', ') + '\n';

  fs.writeFileSync('tmp_schema_output.txt', out);
}).catch(console.error);
