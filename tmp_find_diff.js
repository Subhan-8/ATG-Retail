const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

initSqlJs().then(function(SQL){
  const dbData = fs.readFileSync(path.join(process.env.APPDATA, 'al-touheed-garments', 'altouheed.db'));
  const db = new SQL.Database(dbData);
  const res = db.exec(`
    SELECT p.item_no, p.description, pi.rate as bought_at, p.purchase_rate as current_rate, SUM(pi.quantity) as qty, SUM((p.purchase_rate - pi.rate) * pi.quantity) as diff
    FROM purchase_items pi
    JOIN products p ON pi.product_id = p.id
    JOIN purchases pu ON pu.id = pi.purchase_id
    WHERE pu.is_posted = 1 AND p.purchase_rate != pi.rate
    GROUP BY p.id, pi.rate
  `);
  if (res.length > 0) {
    console.log("Discrepancies found:");
    console.table(res[0].values);
  } else {
    console.log("No differences found.");
  }
}).catch(console.error);
