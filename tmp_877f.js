const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');
const os = require('os');
initSqlJs().then(function(SQL) {
  const dbData = fs.readFileSync(path.join(process.env.APPDATA, 'al-touheed-garments', 'altouheed.db'));
  const db = new SQL.Database(dbData);
  const mismatches = db.exec(`
    SELECT pi.item_code, pi.rate as invoice_rate, p.purchase_rate as catalog_rate, pi.quantity, (p.purchase_rate - pi.rate) * pi.quantity as diff
    FROM purchase_items pi
    LEFT JOIN product_variants v ON pi.item_code = v.item_code
    LEFT JOIN products p ON v.product_id = p.id OR pi.item_code = p.item_no
    WHERE pi.rate != p.purchase_rate AND pi.item_code = '877F'
  `);
  if (mismatches.length > 0) {
      fs.writeFileSync('tmp_877f.txt', JSON.stringify(mismatches[0].values, null, 2));
  }
}).catch(console.error);
