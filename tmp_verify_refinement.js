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

    console.log("--- Refinement Verification ---");
    
    // 1. Check if '446A0208' exists in products table as item_no
    const product = db.exec("SELECT id, item_no, description, category, size_range FROM products WHERE item_no = '446A0208'");
    if (product.length > 0 && product[0].values.length > 0) {
        console.log("Found Legacy Product:", product[0].values[0]);
        const productId = product[0].values[0][0];
        
        // 2. Check variant description
        const variant = db.exec(`SELECT value, item_code FROM product_variants WHERE product_id = ${productId}`);
        if (variant.length > 0 && variant[0].values.length > 0) {
            console.log("Variant Data:", variant[0].values[0]);
        }
    } else {
        console.log("Product '446A0208' not found - this is expected if user hasn't saved one yet since my fix.");
    }

    // 3. Check for any alphanumeric item_no
    const alpha = db.exec("SELECT item_no FROM products WHERE item_no GLOB '*[A-Z]*' LIMIT 3");
    if (alpha.length > 0) {
        console.log("Alphanumeric item_nos in DB:", alpha[0].values);
    }
}

verify().catch(console.error);
