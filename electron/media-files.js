/**
 * Product photo / video files on disk (C:\ProgramData\al-touheed-garments\photos).
 *
 * Files are named by a hash of their CONTENT, so saving the same photo again (every edit
 * re-sends the photos the form loaded) reuses the existing file instead of writing a copy.
 *   main photo     photos/product_<productId>_<hash>.<ext>
 *   variant photo  photos/variant_<productId>_<label>_<hash>.<ext>
 *   gallery media  photos/media/<productId>_<hash>.<ext>     (product_media table)
 *
 * Gallery media is shown in the app through the atg-media:// protocol (registered in main.js),
 * which only serves files from photos/media.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LIMITS = {
  image: 15 * 1024 * 1024,
  // Supabase Storage's default upload limit on the free plan is 50 MB per file
  video: 50 * 1024 * 1024,
};
const EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
};
const MIME_BY_EXT = Object.fromEntries(Object.entries(EXT_BY_MIME).map(([m, e]) => [e, m]));
MIME_BY_EXT['.jpeg'] = 'image/jpeg';
const KIND_BY_EXT = (ext) => (MIME_BY_EXT[ext] || '').split('/')[0] || null;

const photosDir = (sharedDataDir) => path.join(sharedDataDir, 'photos');
const mediaDir = (sharedDataDir) => path.join(sharedDataDir, 'photos', 'media');

const hashOf = (buffer) => crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 16);

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** The real image type from the first bytes (the app has always labelled photos image/png) */
function sniffImageMime(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 12 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buf.length >= 4 && buf.slice(0, 4).toString('ascii') === 'GIF8') return 'image/gif';
  return null;
}

/** "data:image/jpeg;base64,..." → { buffer, mime } (null if it isn't a data URL) */
function decodeDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null;
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return null;
  const declared = (dataUrl.slice(5, comma).split(';')[0] || '').toLowerCase();
  const buffer = Buffer.from(dataUrl.slice(comma + 1), 'base64');
  const mime = declared.startsWith('image/') || !declared ? sniffImageMime(buffer) || declared : declared;
  return { buffer, mime };
}

/**
 * Writes a photo sent as a data URL under a content-hash name and returns its path.
 * The same photo always maps to the same file, so re-saving a form never duplicates it.
 */
function writeImageDataUrl(dir, prefix, dataUrl) {
  const decoded = decodeDataUrl(dataUrl);
  if (!decoded || !decoded.buffer.length) return null;
  ensureDir(dir);
  const ext = EXT_BY_MIME[decoded.mime] && decoded.mime.startsWith('image/') ? EXT_BY_MIME[decoded.mime] : '.png';
  const filePath = path.join(dir, `${prefix}_${hashOf(decoded.buffer)}${ext}`);
  if (!fs.existsSync(filePath)) fs.writeFileSync(filePath, decoded.buffer);
  return filePath;
}

/**
 * Brings a new gallery photo/video into photos/media.
 * Source is either `sourcePath` (a file on THIS PC — server mode) or `data` (a data URL — sent by
 * a client PC, whose paths mean nothing on the server). Returns { fileName, kind }.
 */
function importMediaFile(sharedDataDir, productId, { sourcePath, data, name }) {
  let buffer;
  let ext;
  if (data) {
    const decoded = decodeDataUrl(data);
    if (!decoded) throw new Error('Unreadable file data');
    buffer = decoded.buffer;
    ext = EXT_BY_MIME[decoded.mime] || path.extname(name || '').toLowerCase();
  } else if (sourcePath && fs.existsSync(sourcePath)) {
    ext = path.extname(sourcePath).toLowerCase();
    const size = fs.statSync(sourcePath).size;
    const kindForSize = KIND_BY_EXT(ext);
    if (kindForSize && size > LIMITS[kindForSize]) throw new Error(tooBig(kindForSize));
    buffer = fs.readFileSync(sourcePath);
  } else {
    throw new Error('File not found');
  }
  const kind = KIND_BY_EXT(ext);
  if (!kind) throw new Error('Only JPG, PNG, WEBP or GIF photos and MP4, MOV or WEBM videos are supported');
  if (buffer.length > LIMITS[kind]) throw new Error(tooBig(kind));
  if (ext === '.jpeg') ext = '.jpg';

  const fileName = `${productId}_${hashOf(buffer)}${ext}`;
  const target = path.join(ensureDir(mediaDir(sharedDataDir)), fileName);
  if (!fs.existsSync(target)) fs.writeFileSync(target, buffer);
  return { fileName, kind };
}

const tooBig = (kind) => (kind === 'video' ? 'Video is larger than 50 MB — trim it or export at a lower quality' : 'Photo is larger than 15 MB');

/** URL the app window uses to show a gallery file (served by the atg-media protocol) */
const mediaUrl = (fileName) => `atg-media://local/${encodeURIComponent(fileName)}`;

/** atg-media://local/<name> → absolute path inside photos/media, or null for anything else */
function resolveMediaRequest(url, sharedDataDir) {
  try {
    const u = new URL(url);
    if (u.host !== 'local') return null;
    const name = decodeURIComponent(u.pathname.replace(/^\/+/, ''));
    if (!name || name.includes('/') || name.includes('\\') || name.includes('..')) return null;
    const root = mediaDir(sharedDataDir);
    const full = path.join(root, name);
    return path.dirname(full) === root ? full : null;
  } catch (_) {
    return null;
  }
}

module.exports = {
  LIMITS,
  MIME_BY_EXT,
  photosDir,
  mediaDir,
  hashOf,
  decodeDataUrl,
  sniffImageMime,
  writeImageDataUrl,
  importMediaFile,
  mediaUrl,
  resolveMediaRequest,
};
