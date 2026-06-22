const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

async function runInspection() {
    const SQL = await initSqlJs();
    const programDataPath = path.join(process.env.ALLUSERSPROFILE || 'C:\\ProgramData', 'al-touheed-garments', 'altouheed.db');
    const appDataPath = path.join(process.env.APPDATA, 'al-touheed-garments', 'altouheed.db');

    console.log("=== COMPREHENSIVE DB INSPECTION ===");

    if (fs.existsSync(programDataPath)) {
        console.log("\n--- Checking ProgramData DB ---");
        const db = new SQL.Database(fs.readFileSync(programDataPath));
        inspectDB(db);
    } else {
        console.log("\nProgramData DB not found!");
    }

    if (fs.existsSync(appDataPath)) {
        console.log("\n--- Checking AppData DB ---");
        const db = new SQL.Database(fs.readFileSync(appDataPath));
        inspectDB(db);
    } else {
        console.log("\nAppData DB not found!");
    }
}

function inspectDB(db) {
    // 1. Check Table Counts
    const tables = ['products', 'product_variants', 'sales', 'sale_items', 'purchases', 'purchase_items', 'sales_returns', 'sales_return_items', 'purchase_returns', 'purchase_return_items', 'users'];
    console.log("Table row counts:");
    for (const t of tables) {
        try {
            const count = db.exec(`SELECT COUNT(*) FROM ${t}`);
            console.log(`- ${t}: ${count[0].values[0][0]}`);
        } catch (e) {
            console.log(`- ${t}: ERROR (${e.message})`);
        }
    }

    // 2. Check for missing item_code in transaction tables
    const txTables = ['purchase_items', 'sale_items', 'purchase_return_items', 'sales_return_items'];
    console.log("\nMissing item_code in transaction tables:");
    for (const t of txTables) {
        try {
            const count = db.exec(`SELECT COUNT(*) FROM ${t} WHERE item_code IS NULL OR item_code = ''`);
            console.log(`- ${t}: ${count[0].values[0][0]} rows`);
        } catch (e) {
            console.log(`- ${t}: ERROR (${e.message})`);
        }
    }

    // 3. Check for orphan item_codes in transaction tables (item_code not in product_variants)
    console.log("\nOrphan item_codes in transaction tables:");
    for (const t of txTables) {
        try {
            const count = db.exec(`
                SELECT COUNT(DISTINCT item_code) 
                FROM ${t} 
                WHERE item_code IS NOT NULL 
                  AND item_code != '' 
                  AND item_code != 'N'
                  AND item_code NOT IN (SELECT item_code FROM product_variants WHERE item_code IS NOT NULL)
            `);
            console.log(`- ${t}: ${count[0].values[0][0]} distinct orphan item_codes`);
            if (count[0].values[0][0] > 0) {
                const list = db.exec(`
                    SELECT DISTINCT item_code, item_description 
                    FROM ${t} 
                    WHERE item_code IS NOT NULL 
                      AND item_code != '' 
                      AND item_code != 'N'
                      AND item_code NOT IN (SELECT item_code FROM product_variants WHERE item_code IS NOT NULL)
                    LIMIT 5
                `);
                console.log("  Sample orphans:", list[0].values);
            }
        } catch (e) {
            console.log(`- ${t}: ERROR (${e.message})`);
        }
    }

    // 4. Check for is_posted column in sales_returns
    try {
        const columns = db.exec("PRAGMA table_info(sales_returns);");
        const hasIsPosted = columns[0].values.some(row => row[1] === 'is_posted');
        console.log(`\nsales_returns has is_posted: ${hasIsPosted}`);
    } catch (e) {
        console.log(`\nChecking sales_returns columns failed: ${e.message}`);
    }
}

runInspection().catch(console.error);
