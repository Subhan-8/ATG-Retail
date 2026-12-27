// Compresses images already in Supabase Storage, in place (same URLs). Safe to run again.
// Each original is first saved to ./storage-backup on this PC.
// PowerShell:
//   $env:SUPABASE_URL="..."; $env:SUPABASE_SERVICE_KEY="..."; node scripts/compress-existing.js
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const WebSocket = require('ws');
const { compressImage } = require('../electron/image-compress');

const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_KEY first.');
  process.exit(1);
}
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
  auth: { persistSession: false }, realtime: { transport: WebSocket }
});
let saved = 0, changed = 0, failed = 0;

async function walk(bucket, folder) {
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await supabase.storage.from(bucket)
      .list(folder, { limit: 100, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) { console.error(`${bucket}/${folder}: ${error.message}`); failed++; return; }
    for (const item of data) {
      const filePath = folder ? `${folder}/${item.name}` : item.name;
      if (!item.id) { await walk(bucket, filePath); continue; }
      const type = item.metadata?.mimetype;
      if (type !== 'image/jpeg' && type !== 'image/png') continue;
      try {
        const file = await supabase.storage.from(bucket).download(filePath);
        if (file.error) throw new Error(file.error.message);
        const original = Buffer.from(await file.data.arrayBuffer());
        const smaller = await compressImage(original, type);
        if (smaller === original) continue;
        const backup = path.join('storage-backup', bucket, filePath);
        fs.mkdirSync(path.dirname(backup), { recursive: true });
        if (!fs.existsSync(backup)) fs.writeFileSync(backup, original);
        const up = await supabase.storage.from(bucket)
          .upload(filePath, smaller, { contentType: type, upsert: true });
        if (up.error) throw new Error(up.error.message);
        saved += original.length - smaller.length;
        changed++;
        console.log(`${bucket}/${filePath}: ${Math.round(original.length / 1024)} KB -> ${Math.round(smaller.length / 1024)} KB`);
      } catch (err) {
        failed++;
        console.error(`FAILED ${bucket}/${filePath}: ${err.message}`);
      }
    }
    if (data.length < 100) return;
  }
}

(async () => {
  for (const bucket of ['product-images', 'order-receipts']) await walk(bucket, '');
  console.log(`Done. Compressed ${changed}, saved ${(saved / 1048576).toFixed(1)} MB, failed ${failed}.`);
})();
