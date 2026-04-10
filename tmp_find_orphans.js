const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(process.env.APPDATA, 'al-touheed-garments', 'altouheed.db');
console.log("DB Path:", dbPath);

const db = new sqlite3.Database(dbPath, sqlite3.OPEN_READONLY);

db.serialize(() => {
  db.all(`
    SELECT pi.item_code, pi.quantity, pi.item_description
    FROM purchase_items pi
    JOIN purchases pu ON pi.purchase_id = pu.id
    WHERE pu.is_posted = 1
      AND pi.item_code NOT IN (SELECT item_code FROM product_variants WHERE item_code IS NOT NULL)
  `, [], (err, rows) => {
    console.log("Missing pairs:");
    if (err) console.error(err);
    else if (rows.length > 0) console.table(rows);
    else console.log("None found.");
  });

  // Let's also check if any purchase item has product_id that doesn't match the new item_code rules
  db.get(`
    SELECT SUM(quantity) as val FROM purchase_items pi JOIN purchases pu ON pu.id = pi.purchase_id WHERE pu.is_posted=1
  `, [], (err, res) => console.log('Total purchased absolute:', res));
});

db.close();
