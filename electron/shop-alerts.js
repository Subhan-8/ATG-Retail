/**
 * WhatsApp alerts to the SHOP for website orders: the same moments as the shop emails
 * (checkout started, checkout ended without an order, new order, order confirmed).
 *
 * Recipients: WhatsApp Settings → "Web order alerts to" (whatsappSettings.orderAlertNumbers,
 * comma/space separated). Sent through whichever WhatsApp connection is set up (WhatsApp Web
 * on the server PC, or the Meta Cloud API), independent of the "automatic invoices" toggle.
 * Never throws: an alert must not break order handling.
 */
const nodeFetch = require('node-fetch');
const { sendMessageDirect } = require('./whatsapp-bridge');

function alertNumbers(settings) {
  return String(settings.orderAlertNumbers || '')
    .split(/[,;\s]+/)
    .map((n) => n.replace(/[^0-9+]/g, ''))
    .filter((n) => n.replace(/\D/g, '').length >= 10);
}

async function sendOne(settings, to, text) {
  if (settings.mode === 'web') {
    await sendMessageDirect(to, text);
    return;
  }
  if (!settings.phoneNumberId || !settings.accessToken) throw new Error('WhatsApp not configured');
  let num = to.replace(/\D/g, '');
  if (num.startsWith('0')) num = '92' + num.substring(1);
  const res = await nodeFetch(`https://graph.facebook.com/v18.0/${settings.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${settings.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: num, type: 'text', text: { body: text } }),
  });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json?.error?.message || `HTTP ${res.status}`);
  }
}

/** @returns {Promise<string>} 'sent' | reason it wasn't */
async function sendShopWhatsapp(store, text, label = 'alert') {
  return 'skipped (handled by Supabase agent)';
}

const rs = (n) => `Rs ${Math.round(Number(n) || 0).toLocaleString()}`;

module.exports = { sendShopWhatsapp, alertNumbers, rs };
