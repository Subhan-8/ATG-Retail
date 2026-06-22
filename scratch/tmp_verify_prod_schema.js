const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

initSqlJs().then(function(SQL) {
  const dbPath = path.join(process.env.ALLUSERSPROFILE || 'C:\\ProgramData', 'al-touheed-garments', 'altouheed.db');
  if (!fs.existsSync(dbPath)) {
    console.error("ProgramData DB not found!");
    return;
  }
  const dbData = fs.readFileSync(dbPath);
  const db = new SQL.Database(dbData);

  // Check columns of sales_returns
  const srCols = db.exec("PRAGMA table_info(sales_returns);");
  if (srCols.length > 0 && srCols[0].values) {
    console.log("sales_returns columns:");
    srCols[0].values.forEach(c => console.log(`- ${c[1]} (${c[2]})`));
  } else {
    console.log("No sales_returns table info found.");
  }

  // Check columns of product_variants
  const pvCols = db.exec("PRAGMA table_info(product_variants);");
  if (pvCols.length > 0 && pvCols[0].values) {
    console.log("\nproduct_variants columns:");
    pvCols[0].values.forEach(c => console.log(`- ${c[1]} (${c[2]})`));
  }

  // Check users count and roles
  const usersRes = db.exec("SELECT id, username, role, permissions FROM users;");
  if (usersRes.length > 0 && usersRes[0].values) {
    console.log("\nUsers in DB:");
    usersRes[0].values.forEach(u => console.log(`- ID: ${u[0]}, Username: ${u[1]}, Role: ${u[2]}, Perms: ${u[3]}`));
  }

  // Let's run a test query on sales_returns
  try {
    const res = db.exec("SELECT COUNT(*) FROM sales_returns;");
    console.log("\nTotal sales returns:", res[0].values[0][0]);
  } catch (e) {
    console.error("Error querying sales_returns:", e.message);
  }

}).catch(console.error);
