const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

async function run() {
    const SQL = await initSqlJs();
    const dbPaths = [
        path.join(process.env.ALLUSERSPROFILE || 'C:\\ProgramData', 'al-touheed-garments', 'altouheed.db'),
        path.join(process.env.APPDATA, 'al-touheed-garments', 'altouheed.db')
    ];
    
    for (const dbPath of dbPaths) {
        if (!fs.existsSync(dbPath)) {
            console.log("Database not found at:", dbPath);
            continue;
        }

        console.log(`\nProcessing DB: ${dbPath}`);
        const dbData = fs.readFileSync(dbPath);
        const db = new SQL.Database(dbData);

        console.log("--- BEFORE MIGRATION ---");
        let columns = db.exec("PRAGMA table_info(sales_returns);");
        let hasIsPosted = columns[0].values.some(row => row[1] === 'is_posted');
        console.log("Has is_posted column:", hasIsPosted);

        if (!hasIsPosted) {
            console.log("Running migration manually...");
            db.run('ALTER TABLE sales_returns ADD COLUMN is_posted INTEGER DEFAULT 0;');
            
            console.log("--- AFTER MIGRATION ---");
            columns = db.exec("PRAGMA table_info(sales_returns);");
            hasIsPosted = columns[0].values.some(row => row[1] === 'is_posted');
            console.log("Has is_posted column now:", hasIsPosted);

            // Save back to disk
            const data = db.export();
            const buffer = Buffer.from(data);
            fs.writeFileSync(dbPath, buffer);
            console.log("Saved updated database back to:", dbPath);
        } else {
            console.log("Migration already applied.");
        }
    }
}

run().catch(console.error);
