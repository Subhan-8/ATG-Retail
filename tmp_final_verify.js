const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');

async function verify() {
    const userDataPath = "C:\\Users\\ST\\AppData\\Roaming\\al-touheed-garments";
    const dbPath = path.join(userDataPath, 'altouheed.db');
    
    if (!fs.existsSync(dbPath)) {
        console.error("Database not found");
        return;
    }

    const SQL = await initSqlJs();
    const buffer = fs.readFileSync(dbPath);
    const db = new SQL.Database(buffer);

    console.log("--- Workflow & Data Verification ---");
    
    // Check for recent alphanumeric items
    const products = db.exec("SELECT id, item_no, description, category, size_range FROM products WHERE item_no GLOB '*[A-Z]*' ORDER BY id DESC LIMIT 5");
    if (products.length > 0 && products[0].values.length > 0) {
        console.log("Recent Alphanumeric Products:");
        for (const row of products[0].values) {
            console.log(`- ID: ${row[0]}, ItemNo: ${row[1]}, Desc: ${row[2]}, Cat: ${row[3]}, Range: ${row[4]}`);
            
            // Check variants for this product
            const variants = db.exec(`SELECT value, item_code FROM product_variants WHERE product_id = ${row[0]}`);
            if (variants.length > 0) {
                console.log(`  Variants for ${row[1]}:`, variants[0].values.map(v => v[0]));
            }
        }
    } else {
        console.log("No alphanumeric items found yet. Please save one in the app to fully verify.");
    }
}

verify().catch(console.error);
