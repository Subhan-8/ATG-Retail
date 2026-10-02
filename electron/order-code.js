/**
 * Order confirmation codes for website orders.
 *
 * Current format: day (2) + the FULL invoice number + month (2), shuffled into a secret
 * per-shop order. Length grows with the invoice: invoice 53 on 02 Oct → 02·53·10 → 6 digits,
 * invoice 1234 → 8 digits. Every code is unique because invoice numbers are unique.
 * The code is saved on the sale (sales.order_code); Verify Code matches it against that saved
 * value first, which is what makes a mistyped or made-up code fail.
 *
 * Legacy format — 20 digits (invoice + YYYYMMDDHHmm + 2 check digits, shuffled) issued before
 * the switch to 6 digits. Still decoded so codes customers already received keep working.
 *
 * The secret lives in the database (app_settings), so it is carried by USB backups and
 * restores — if it were lost, issued codes could no longer be decoded.
 */

const crypto = require('crypto');

const DAY_MONTH_DIGITS = 4; // day (2) + month (2) around the invoice number
const SECRET_KEY = 'order_code_secret';

// Legacy 20-digit layout
const LEGACY_INVOICE_DIGITS = 6;
const LEGACY_STAMP_DIGITS = 12;
const LEGACY_CHECK_DIGITS = 2;
const LEGACY_DIGITS = LEGACY_INVOICE_DIGITS + LEGACY_STAMP_DIGITS + LEGACY_CHECK_DIGITS;

function getOrderCodeSecret(db) {
  const stmt = db.prepare('SELECT value FROM app_settings WHERE key = ?');
  stmt.bind([SECRET_KEY]);
  const existing = stmt.step() ? stmt.getAsObject().value : null;
  stmt.free();
  if (existing) return existing;

  const secret = crypto.randomBytes(32).toString('hex');
  db.run('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)', [SECRET_KEY, secret]);
  return secret;
}

/** Deterministic Fisher-Yates shuffle of positions 0..length-1, keyed by the secret. */
function permutation(secret, length, salt) {
  const perm = Array.from({ length }, (_, i) => i);
  for (let i = length - 1; i > 0; i--) {
    const h = crypto.createHmac('sha256', secret).update(`${salt}:${i}`).digest();
    const j = h.readUInt32BE(0) % (i + 1);
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  return perm;
}

const scramble = (plain, perm) => perm.map((src) => plain[src]).join('');
const unscramble = (digits, perm) => {
  const out = new Array(perm.length);
  perm.forEach((src, i) => { out[src] = digits[i]; });
  return out.join('');
};

/** "2026-10-02 14:30:55" | Date → "202610021430" (local time, to the minute) */
function toStamp(dateTime) {
  if (typeof dateTime === 'string') {
    const m = dateTime.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (m) return m.slice(1).join('');
  }
  const d = dateTime instanceof Date ? dateTime : new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}`;
}

/**
 * @param {object} db         sql.js database (or the dbProxy)
 * @param {string|number} invoiceNo  numeric invoice number
 * @param {string|Date} dateTime     invoice time, e.g. sales.created_at
 * @returns {string} 4 + invoice-length digits, e.g. "132050" for invoice 53
 */
function generateOrderCode(db, invoiceNo, dateTime) {
  const inv = String(invoiceNo).trim();
  if (!/^\d+$/.test(inv)) throw new Error(`Invoice number "${inv}" cannot be encoded (must be numeric)`);
  const stamp = toStamp(dateTime); // YYYYMMDDHHmm
  const month = stamp.slice(4, 6);
  const day = stamp.slice(6, 8);
  const invoice = String(parseInt(inv, 10)); // full number, no leading zeros
  const plain = day + invoice + month;
  // The shuffle order depends on the length, so a code of any length can be reversed
  return scramble(plain, permutation(getOrderCodeSecret(db), plain.length, `inv${plain.length}`));
}

function decodeLegacy(secret, digits) {
  const perm = permutation(secret, LEGACY_DIGITS, 'perm');
  const plain = unscramble(digits, perm);
  const data = plain.slice(0, LEGACY_INVOICE_DIGITS + LEGACY_STAMP_DIGITS);
  const h = crypto.createHmac('sha256', secret).update(`check:${data}`).digest();
  const check = String(h.readUInt32BE(0) % 10 ** LEGACY_CHECK_DIGITS).padStart(LEGACY_CHECK_DIGITS, '0');
  if (check !== plain.slice(LEGACY_INVOICE_DIGITS + LEGACY_STAMP_DIGITS)) {
    return { valid: false, error: 'This code is not valid for this shop (mistyped or not issued by us).' };
  }
  const s = data.slice(LEGACY_INVOICE_DIGITS);
  return {
    valid: true,
    format: 'long',
    invoiceNo: String(parseInt(data.slice(0, LEGACY_INVOICE_DIGITS), 10)),
    dateTime: `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)} ${s.slice(8, 10)}:${s.slice(10, 12)}`,
  };
}

/**
 * Reverses a code → { valid, format: 'short', day, month, invoiceNo }.
 * 20-digit legacy codes (with valid check digits) → { valid, format: 'long', invoiceNo, dateTime }.
 */
function decodeOrderCode(db, code) {
  const digits = String(code || '').replace(/\D/g, '');
  const secret = getOrderCodeSecret(db);

  if (digits.length === LEGACY_DIGITS) {
    const legacy = decodeLegacy(secret, digits);
    if (legacy.valid) return legacy; // otherwise it may be a current code for a 16-digit invoice
  }
  if (digits.length < DAY_MONTH_DIGITS + 1) {
    return { valid: false, error: 'A confirmation code has at least 5 digits.' };
  }

  const plain = unscramble(digits, permutation(secret, digits.length, `inv${digits.length}`));
  const day = parseInt(plain.slice(0, 2), 10);
  const month = parseInt(plain.slice(-2), 10);
  const invoiceDigits = plain.slice(2, -2);
  if (day < 1 || day > 31 || month < 1 || month > 12 || invoiceDigits.startsWith('0')) {
    return { valid: false, error: 'This code is not valid for this shop (mistyped or not issued by us).' };
  }
  return { valid: true, format: 'short', day, month, invoiceNo: invoiceDigits };
}

module.exports = { generateOrderCode, decodeOrderCode };
