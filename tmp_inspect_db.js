const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');
const os = require('os');

initSqlJs().then(function(SQL) {
  const dbPath = path.join(process.env.APPDATA, 'al-touheed-garments', 'altouheed.db');
  const dbData = fs.readFileSync(dbPath);
  const db = new SQL.Database(dbData);

  // Find EXACT mismatch between historical purchase rate and current rate
  const mismatches = db.exec(`
    SELECT 
        pi.item_code, 
        pi.purchase_id,
        pi.rate as historical_rate, 
        p.purchase_rate as current_rate,
        pi.quantity 
    FROM purchase_items pi
    LEFT JOIN product_variants v ON pi.item_code = v.item_code
    LEFT JOIN products p ON v.product_id = p.id OR pi.item_code = p.item_no
    WHERE pi.rate != p.purchase_rate
  `);

  if (mismatches.length > 0) {
    let totalDiff = 0;
    const cols = mismatches[0].columns;
    console.log(cols.join('\t|\t') + '\t|\tDifference');
    console.log('-----------------------------------------------------------------------------------------');
    
    mismatches[0].values.forEach(m => {
        const item_code = m[0];
        const purchase_id = m[1];
        const historical_rate = m[2];
        const current_rate = m[3];
        const quantity = m[4];
        
        if (current_rate !== null) {
            const diff = (current_rate - historical_rate) * quantity;
            totalDiff += diff;
            console.log(`${item_code}\t|\t${purchase_id}\t|\t${historical_rate}\t|\t${current_rate}\t|\t${quantity}\t|\t${diff > 0 ? '+' : ''}${diff}`);
        } else {
            console.log(`${item_code} NOT FOUND in catalog!`);
        }
    });
    
    console.log('\nTotal Difference Caused by Rate Changes:', totalDiff);
  } else {
    console.log('No mismatches found.');
  }

}).catch(console.error);
