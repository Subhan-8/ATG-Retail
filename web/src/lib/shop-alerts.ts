/**
 * Order alerts to the SHOP, sent by the website itself, so they arrive even when the desktop
 * app is off:
 *   'hold'  — a customer started checkout (stock held 20 min)
 *   'order' — an order was placed (bank transfer with screenshot, or card paid)
 *
 * Email (SMTP) carries the variant photos and the payment screenshot as pictures. WhatsApp goes
 * through CallMeBot (free, text only), so the photos are tap-to-open links.
 *
 * Settings come from the desktop app (Email Settings + WhatsApp Settings → "Website alerts"),
 * copied to the private `shop_notify_settings` table (supabase/migrations/shop_notifications.sql),
 * which only the service role can read. Orders record the channels the website covered in
 * web_orders.web_alerts, and the desktop then skips those alerts so nothing arrives twice.
 * Never throws: an alert must not break checkout.
 */
import nodemailer from 'nodemailer';
import type { SupabaseClient } from '@supabase/supabase-js';
import { mapsLink, parseDeliveryLocation, type DeliveryLocation } from '@/lib/delivery-location';

interface NotifySettings {
  smtp_host: string | null;
  smtp_port: number | null;
  smtp_secure: boolean | null;
  smtp_user: string | null;
  smtp_pass: string | null;
  sender_name: string | null;
  recipient_email: string | null;
  callmebot_phone: string | null;
  callmebot_apikey: string | null;
  shop_name: string | null;
}

export type AlertChannel = 'email' | 'whatsapp';

let cached: { at: number; value: NotifySettings | null } | null = null;
const CACHE_MS = 60 * 1000;

export async function getNotifySettings(supabase: SupabaseClient): Promise<NotifySettings | null> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  let value: NotifySettings | null = null;
  try {
    const { data, error } = await supabase.from('shop_notify_settings').select('*').eq('id', 1).maybeSingle();
    if (!error && data) value = data as NotifySettings;
  } catch {
    value = null; // table not created yet → no website alerts; the desktop keeps sending them
  }
  cached = { at: Date.now(), value };
  return value;
}

export function alertChannels(s: NotifySettings | null): AlertChannel[] {
  if (!s) return [];
  const channels: AlertChannel[] = [];
  if (s.smtp_host && s.smtp_user && s.smtp_pass) channels.push('email');
  if (s.callmebot_phone && s.callmebot_apikey) channels.push('whatsapp');
  return channels;
}

/** Column for web_orders telling the desktop which alerts the website already sends */
export const webAlertsColumn = (channels: AlertChannel[]) => (channels.length ? { web_alerts: channels.join(',') } : {});

export interface AlertItem {
  name?: string;
  size?: string;
  variant?: string;
  item_code?: string;
  price?: number | string;
  quantity?: number | string;
  image?: string;
}

export interface AlertOrder {
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  address: string;
  city: string;
  location: DeliveryLocation | null;
  items: AlertItem[];
  deliveryFee: number | null;
  discount: number;
  total: number;
  paymentMethod: string;
  receiptUrl: string | null;
  expiresAt: string | null;
}

/** Builds the alert from a web_orders row (or the payload about to be written as one) */
export function alertOrderFromRow(row: Record<string, unknown>, extra: { expiresAt?: string | null } = {}): AlertOrder {
  let address = String(row.shipping_address || '');
  let location = parseDeliveryLocation({ lat: row.delivery_lat, lng: row.delivery_lng });
  const inAddress = address.match(/\s*\|\s*Location:\s*https:\/\/maps\.google\.com\/\?q=([-\d.]+),([-\d.]+)/);
  if (inAddress) {
    address = address.replace(inAddress[0], '').trim();
    location = location || parseDeliveryLocation({ lat: inAddress[1], lng: inAddress[2] });
  }
  const payment = String(row.payment_method || '');
  const receipt =
    (typeof row.stripe_payment_id === 'string' && row.stripe_payment_id.startsWith('http') ? row.stripe_payment_id : null) ||
    payment.match(/Receipt:\s*(\S+)/i)?.[1] ||
    null;
  const items = Array.isArray(row.items) ? (row.items as AlertItem[]) : [];
  return {
    orderNumber: String(row.order_number || ''),
    customerName: String(row.customer_name || 'Customer'),
    customerPhone: String(row.customer_phone || ''),
    customerEmail: String(row.customer_email || ''),
    address,
    city: String(row.city || ''),
    location,
    items,
    deliveryFee: row.delivery_fee == null ? null : Number(row.delivery_fee),
    discount: Number(row.discount_amount) || 0,
    total: Math.round(Number(row.total_amount) || 0),
    paymentMethod: payment.replace(/\s*\|\s*Receipt:.*$/i, '').trim(),
    receiptUrl: receipt,
    expiresAt: extra.expiresAt || null,
  };
}

const rs = (n: number) => `Rs ${Math.round(n).toLocaleString('en-US')}`;
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
const pkTime = (iso: string | null, withDate = false) => {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleString('en-GB', {
    timeZone: 'Asia/Karachi',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    ...(withDate ? { day: '2-digit', month: 'short' } : {}),
  });
};
const absolute = (url: string | undefined, origin: string) =>
  !url ? '' : url.startsWith('http') ? url : url.startsWith('/') ? `${origin}${url}` : '';
const itemOptions = (it: AlertItem) => [it.size, it.variant && it.variant !== 'Standard' ? it.variant : ''].filter(Boolean).join(', ');
const itemsSubtotal = (items: AlertItem[]) =>
  items.reduce((sum, it) => sum + Math.round(Number(it.price) || 0) * (parseInt(String(it.quantity), 10) || 1), 0);

function emailHtml(kind: 'hold' | 'order', o: AlertOrder, origin: string): string {
  const subtotal = itemsSubtotal(o.items);
  const delivery = o.deliveryFee ?? Math.max(0, o.total - subtotal + o.discount);
  const rows = o.items
    .map((it) => {
      const img = absolute(it.image, origin);
      const qty = parseInt(String(it.quantity), 10) || 1;
      const price = Math.round(Number(it.price) || 0);
      return `
        <tr style="border-bottom:1px solid #e5e7eb;">
          <td style="padding:8px;width:72px;">${img ? `<a href="${esc(img)}"><img src="${esc(img)}" width="64" height="80" alt="" style="display:block;width:64px;height:80px;object-fit:cover;border-radius:6px;border:1px solid #e5e7eb;"></a>` : ''}</td>
          <td style="padding:8px;font-size:13px;">
            <div style="font-weight:bold;">${esc(it.name || 'Item')}</div>
            <div style="color:#64748b;">${esc(itemOptions(it))}${it.item_code ? ` · <span style="font-family:Consolas,monospace;">${esc(it.item_code)}</span>` : ''}</div>
          </td>
          <td style="padding:8px;text-align:center;font-weight:bold;">× ${qty}</td>
          <td style="padding:8px;text-align:right;font-weight:bold;white-space:nowrap;">${rs(price * qty)}</td>
        </tr>`;
    })
    .join('');
  const line = (label: string, value: string) =>
    value ? `<tr><td style="padding:4px 14px 4px 0;color:#64748b;vertical-align:top;white-space:nowrap;">${label}</td><td style="padding:4px 0;">${value}</td></tr>` : '';
  const heading =
    kind === 'hold'
      ? `⏳ Checkout started — ${esc(o.orderNumber)}`
      : `🛒 New web order — ${esc(o.orderNumber)}`;
  const intro =
    kind === 'hold'
      ? `${esc(o.customerName)} is paying now. These items are held for 20 minutes${o.expiresAt ? ` (until ${esc(pkTime(o.expiresAt))})` : ''}.`
      : 'Check the payment, then Confirm or Cancel it on the Web Orders page of the desktop app. Its stock is held until then.';

  return `
  <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;padding:22px;border:1px solid #e5e7eb;border-radius:12px;color:#0f172a;font-size:14px;">
    <h2 style="margin:0 0 4px;font-size:20px;">${heading}</h2>
    <div style="color:#64748b;font-size:13px;margin-bottom:16px;">${intro}</div>

    <table style="width:100%;border-collapse:collapse;">${rows}</table>
    <table style="margin:10px 0 18px auto;border-collapse:collapse;font-size:14px;">
      ${line('Items', rs(subtotal))}
      ${line('Delivery', delivery ? rs(delivery) : 'Free')}
      ${o.discount ? line('Discount', `− ${rs(o.discount)}`) : ''}
      <tr><td style="padding:6px 14px 0 0;font-weight:bold;">Total</td><td style="padding:6px 0 0;font-size:18px;font-weight:bold;">${rs(o.total)}</td></tr>
    </table>

    <div style="background:#f8fafc;border:1px solid #e5e7eb;border-radius:10px;padding:12px 14px;margin-bottom:16px;">
      <table style="border-collapse:collapse;">
        ${line('Customer', `<strong>${esc(o.customerName)}</strong>`)}
        ${line('Phone', o.customerPhone ? `<a href="tel:${esc(o.customerPhone)}">${esc(o.customerPhone)}</a>` : '')}
        ${line('Email', esc(o.customerEmail))}
        ${line('Address', esc([o.address, o.city].filter(Boolean).join(', ')))}
        ${line('Location pin', o.location ? `<a href="${esc(mapsLink(o.location))}" style="font-weight:bold;">📍 Open in Google Maps</a>` : '<span style="color:#94a3b8;">Not pinned</span>')}
        ${line('Payment', esc(o.paymentMethod || (kind === 'hold' ? 'Bank transfer (not paid yet)' : '—')))}
        ${line('Placed', esc(pkTime(null, true)))}
      </table>
    </div>

    ${o.receiptUrl ? `
    <div style="margin-bottom:8px;font-weight:bold;">Payment screenshot</div>
    <a href="${esc(o.receiptUrl)}"><img src="${esc(o.receiptUrl)}" alt="Payment screenshot" style="display:block;max-width:320px;width:100%;border:1px solid #e5e7eb;border-radius:8px;"></a>
    <div style="font-size:12px;color:#64748b;margin-top:4px;"><a href="${esc(o.receiptUrl)}">Open full size</a></div>` : ''}
  </div>`;
}

function whatsappText(kind: 'hold' | 'order', o: AlertOrder, origin: string): string {
  const lines: string[] = [];
  if (kind === 'hold') {
    lines.push(`⏳ *Checkout started — ${o.orderNumber}*`);
    lines.push(`${o.customerName}${o.customerPhone ? ` · ${o.customerPhone}` : ''} is paying ${rs(o.total)}${o.expiresAt ? ` · held until ${pkTime(o.expiresAt)}` : ''}.`);
  } else {
    lines.push(`🛒 *NEW WEB ORDER — ${o.orderNumber}*`);
    lines.push('Confirm or cancel it on the Web Orders page.');
    lines.push('');
    lines.push(`${o.customerName}${o.customerPhone ? ` · ${o.customerPhone}` : ''}`);
    if (o.customerEmail) lines.push(o.customerEmail);
  }
  lines.push(`📍 ${[o.address, o.city].filter(Boolean).join(', ') || '—'}`);
  if (o.location) lines.push(`Map: ${mapsLink(o.location)}`);
  lines.push('');
  for (const it of o.items) {
    const qty = parseInt(String(it.quantity), 10) || 1;
    const opts = itemOptions(it);
    lines.push(`• ${it.item_code ? `${it.item_code} ` : ''}${it.name || 'Item'}${opts ? ` (${opts})` : ''} × ${qty} = ${rs((Math.round(Number(it.price) || 0)) * qty)}`);
    const img = absolute(it.image, origin);
    if (img) lines.push(`  Photo: ${img}`);
  }
  if (kind === 'order') {
    const subtotal = itemsSubtotal(o.items);
    const delivery = o.deliveryFee ?? Math.max(0, o.total - subtotal + o.discount);
    lines.push(delivery ? `Delivery: ${rs(delivery)}` : 'Delivery: Free');
    if (o.discount) lines.push(`Discount: −${rs(o.discount)}`);
    lines.push(`*Total: ${rs(o.total)}*`);
    lines.push('');
    lines.push(`Payment: ${o.paymentMethod || '—'}`);
    if (o.receiptUrl) lines.push(`Screenshot: ${o.receiptUrl}`);
  }
  const text = lines.join('\n');
  // CallMeBot takes the text in the URL: keep it a sensible length
  return text.length > 1800 ? `${text.slice(0, 1780)}\n…(see email)` : text;
}

async function sendEmail(s: NotifySettings, kind: 'hold' | 'order', o: AlertOrder, origin: string): Promise<string> {
  const transporter = nodemailer.createTransport({
    host: s.smtp_host as string,
    port: Number(s.smtp_port) || 587,
    secure: Boolean(s.smtp_secure),
    auth: { user: s.smtp_user as string, pass: s.smtp_pass as string },
  });
  const shop = s.sender_name || s.shop_name || 'Al-Touheed Garments';
  await transporter.sendMail({
    from: `"${shop}" <${s.smtp_user}>`,
    to: s.recipient_email || (s.smtp_user as string),
    subject:
      kind === 'hold'
        ? `⏳ Checkout started: ${o.orderNumber} — ${o.customerName} — ${rs(o.total)} (stock held 20 min)`
        : `🛒 New web order ${o.orderNumber} — ${o.customerName} — ${rs(o.total)} (awaiting confirmation)`,
    html: emailHtml(kind, o, origin),
  });
  return 'sent';
}

async function sendWhatsapp(s: NotifySettings, kind: 'hold' | 'order', o: AlertOrder, origin: string): Promise<string> {
  let phone = String(s.callmebot_phone || '').replace(/[^\d+]/g, '');
  if (phone.startsWith('0')) phone = `+92${phone.slice(1)}`;
  if (!phone.startsWith('+')) phone = `+${phone}`;
  const url = `https://api.callmebot.com/whatsapp.php?${new URLSearchParams({
    phone,
    text: whatsappText(kind, o, origin),
    apikey: String(s.callmebot_apikey),
  })}`;
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  const body = await res.text().catch(() => '');
  if (!res.ok || /APIKey is invalid|not allowed|ERROR:/i.test(body.slice(0, 600))) {
    throw new Error(`CallMeBot ${res.status}: ${body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)}`);
  }
  return 'sent';
}

/** Sends the alert on every configured channel. Call it inside `after()` so checkout isn't slowed. */
export async function sendShopAlert(supabase: SupabaseClient, kind: 'hold' | 'order', order: AlertOrder, origin: string) {
  const settings = await getNotifySettings(supabase);
  const channels = alertChannels(settings);
  if (!settings || channels.length === 0 || !order.orderNumber) return;
  const results = await Promise.allSettled([
    channels.includes('email') ? sendEmail(settings, kind, order, origin) : Promise.resolve('off'),
    channels.includes('whatsapp') ? sendWhatsapp(settings, kind, order, origin) : Promise.resolve('off'),
  ]);
  const [email, whatsapp] = results.map((r) => (r.status === 'fulfilled' ? r.value : `failed: ${(r.reason as Error)?.message}`));
  console.log(`[SHOP-ALERT] ${kind} ${order.orderNumber} → email: ${email}, whatsapp: ${whatsapp}`);
}

/** Absolute site origin for photo links (relative /images become full URLs) */
export function siteOrigin(request: Request): string {
  return process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || new URL(request.url).origin;
}
