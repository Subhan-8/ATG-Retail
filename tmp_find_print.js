const fs = require('fs');
const lines = fs.readFileSync('electron/main.js', 'utf8').split('\n');
const printLines = lines.map((l, i) => i + ': ' + l).filter(l => l.toLowerCase().includes('print'));
fs.writeFileSync('tmp_print_lines.txt', printLines.join('\n'));
