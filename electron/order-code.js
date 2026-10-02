/**
 * Order confirmation codes for website orders.
 *
 * A code holds the exact invoice number and invoice date/time, with the digits
 * scrambled by a secret per-shop permutation, plus 2 secret check digits so a
 * typed or forged code is rejected:
 *
 *   invoice (6 digits, zero-padded) + YYYYMMDDHHmm (12) + check (2) = 20 digits
 *   → permuted → "4810-2207-6391-0052-1826"
 *
 * Only this shop's secret can unscramble it (decodeOrderCode). The secret lives in
 * the database (app_settings), so it is carried by USB backups and restores — if it
 * were lost, previously issued codes could no longer be verified.
 */

const crypto = require('crypto');

const INVOICE_DIGITS = 6;
const STAMP_DIGITS = 12; // YYYYMMDDHHmm
const CHECK_DIGITS = 2;
const CODE_DIGITS = INVOICE_DIGITS + STAMP_DIGITS + CHECK_DIGITS;
const SECRET_KEY = 'order_code_secret';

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

/** Deterministic Fisher-Yates shuffle of positions 0..CODE_DIGITS-1, keyed by the secret. */
function permutation(secret) {
  const perm = Array.from({ length: CODE_DIGITS }, (_, i) => i);
  for (let i = CODE_DIGITS - 1; i > 0; i--) {
    const h = crypto.createHmac('sha256', secret).update(`perm:${i}`).digest();
    const j = h.readUInt32BE(0) % (i + 1);
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  return perm;
}

function checkDigits(secret, data) {
  const h = crypto.createHmac('sha256', secret).update(`check:${data}`).digest();
  return String(h.readUInt32BE(0) % 10 ** CHECK_DIGITS).padStart(CHECK_DIGITS, '0');
}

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
 * @param {string|number} invoiceNo  numeric invoice number (≤ 999999)
 * @param {string|Date} dateTime     invoice time, e.g. sales.created_at
 * @returns {string} "XXXX-XXXX-XXXX-XXXX-XXXX"
 */
function generateOrderCode(db, invoiceNo, dateTime) {
  const inv = String(invoiceNo).trim();
  if (!/^\d+$/.test(inv) || inv.length > INVOICE_DIGITS) {
    throw new Error(`Invoice number "${inv}" cannot be encoded (must be numeric, up to ${INVOICE_DIGITS} digits)`);
  }
  const secret = getOrderCodeSecret(db);
  const data = inv.padStart(INVOICE_DIGITS, '0') + toStamp(dateTime);
  const full = data + checkDigits(secret, data);
  const perm = permutation(secret);
  const scrambled = perm.map((src) => full[src]).join('');
  return scrambled.match(/.{1,4}/g).join('-');
}

/**
 * Reverses a code. Returns { valid: false, error } for a wrong/mistyped/forged code.
 */
function decodeOrderCode(db, code) {
  const digits = String(code || '').replace(/\D/g, '');
  if (digits.length !== CODE_DIGITS) {
    return { valid: false, error: `A confirmation code has ${CODE_DIGITS} digits (got ${digits.length}).` };
  }
  const secret = getOrderCodeSecret(db);
  const perm = permutation(secret);
  const full = new Array(CODE_DIGITS);
  perm.forEach((src, i) => { full[src] = digits[i]; });
  const plain = full.join('');
  const data = plain.slice(0, INVOICE_DIGITS + STAMP_DIGITS);
  if (checkDigits(secret, data) !== plain.slice(INVOICE_DIGITS + STAMP_DIGITS)) {
    return { valid: false, error: 'This code is not valid for this shop (mistyped or not issued by us).' };
  }
  const invoiceNo = String(parseInt(data.slice(0, INVOICE_DIGITS), 10));
  const s = data.slice(INVOICE_DIGITS);
  const dateTime = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)} ${s.slice(8, 10)}:${s.slice(10, 12)}`;
  return { valid: true, invoiceNo, dateTime };
}

module.exports = { generateOrderCode, decodeOrderCode, CODE_DIGITS };
