const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

async function inspect() {
    const SQL = await initSqlJs();
    // Try standard electron path
    const dbPath = path.join(process.env.APPDATA, 'Al-Touheed Garments', 'altouheed.db');

    if (!fs.existsSync(dbPath)) {
        console.log('Database not found at:', dbPath);
        return;
    }

    const buffer = fs.readFileSync(dbPath);
    const db = new SQL.Database(buffer);

    console.log("Checking products table columns...");
    try {
        const res = db.exec("PRAGMA table_info(products)");
        if (res.length > 0 && res[0].values) {
            console.log("Columns:", res[0].values.map(v => v[1]));
        } else {
            console.log("No columns found or table does not exist.");
        }
    } catch (e) {
        console.log("Error:", e.message);
    }
}

inspect();
