const fs = require('fs');
const path = require('path');

const programDataPath = path.join(process.env.ALLUSERSPROFILE || 'C:\\ProgramData', 'al-touheed-garments', 'altouheed.db');
const appDataPath = path.join(process.env.APPDATA, 'al-touheed-garments', 'altouheed.db');

console.log("ProgramData DB path exists:", fs.existsSync(programDataPath));
if (fs.existsSync(programDataPath)) {
    console.log("ProgramData DB Size:", fs.statSync(programDataPath).size, "bytes");
    console.log("ProgramData DB Mtime:", fs.statSync(programDataPath).mtime);
}

console.log("AppData DB path exists:", fs.existsSync(appDataPath));
if (fs.existsSync(appDataPath)) {
    console.log("AppData DB Size:", fs.statSync(appDataPath).size, "bytes");
    console.log("AppData DB Mtime:", fs.statSync(appDataPath).mtime);
}
