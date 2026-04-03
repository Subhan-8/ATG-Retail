const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');

async function verify() {
    const userDataPath = "C:\\Users\\ST\\AppData\\Roaming\\al-touheed-garments"; // Standard Electron path for this app name
    const dbPath = path.join(userDataPath, 'altouheed.db');
    
    if (!fs.existsSync(dbPath)) {
        console.error("Database not found at:", dbPath);
        return;
    }

    const SQL = await initSqlJs();
    const buffer = fs.readFileSync(dbPath);
    const db = new SQL.Database(buffer);

    console.log("--- Database Verification ---");
    
    // Check column
    const columns = db.exec("PRAGMA table_info(product_variants);");
    const hasItemCode = columns[0].values.some(row => row[1] === 'item_code');
    console.log("Has item_code column:", hasItemCode);

    if (hasItemCode) {
        // Check migration data
        const sample = db.exec("SELECT item_code FROM product_variants LIMIT 5;");
        if (sample.length > 0) {
            console.log("Sample item_codes:", sample[0].values.flat());
        } else {
            console.log("No variants found to verify migration.");
        }
    }
}

verify().catch(console.error);
