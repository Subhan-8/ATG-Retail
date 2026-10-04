import type { SupabaseClient } from '@supabase/supabase-js';
import { after } from 'next/server';
import { alertOrderFromRow, sendShopAlert } from '@/lib/shop-alerts';

/** Line item as stored in web_orders.items */
export interface OrderLineItem {
  id?: string;
  name?: string;
  size?: string;
  variant?: string;
  item_code?: string;
  itemCode?: string;
  sku?: string;
  price?: number;
  quantity?: number | string;
  image?: string;
}

export function parseOrderItems(items: unknown): OrderLineItem[] {
  if (Array.isArray(items)) return items as OrderLineItem[];
  if (typeof items === 'string') {
    try {
      const parsed = JSON.parse(items || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export const lineItemCode = (item: OrderLineItem) =>
  String(item.item_code || item.itemCode || item.sku || '').trim();

export const lineItemQty = (item: OrderLineItem) => parseInt(String(item.quantity), 10) || 1;

/**
 * Adds (direction = +1) or removes (direction = -1) the items' quantities from
 * Supabase product_variants.stock_quantity. Same semantics as the reserve/expire routes.
 */
export async function adjustCloudStock(
  supabase: SupabaseClient,
  items: OrderLineItem[],
  direction: 1 | -1
): Promise<void> {
  for (const item of items) {
    const itemCode = lineItemCode(item);
    if (!itemCode) continue;
    try {
      const { data: v } = await supabase
        .from('product_variants')
        .select('id, stock_quantity')
        .ilike('item_code', itemCode)
        .maybeSingle();

      if (v && v.stock_quantity !== undefined) {
        await supabase
          .from('product_variants')
          .update({
            stock_quantity: Math.max(0, (v.stock_quantity || 0) + direction * lineItemQty(item)),
            updated_at: new Date().toISOString(),
          })
          .eq('id', v.id);
      }
    } catch (err) {
      console.warn('[ORDER-HOLDS] Stock adjustment failed for', itemCode, err);
    }
  }
}

/**
 * Expires a `reserved` web order and puts its items back into cloud stock.
 * No-op (returns the current status) if the order is no longer reserved, so it is
 * safe to call from the client timer, the Safepay cancel URL, and the desktop at once.
 */
export async function expireReservedOrder(
  supabase: SupabaseClient,
  orderNumber: string
): Promise<{ found: boolean; expired: boolean; currentStatus?: string }> {
  const { data: order } = await supabase
    .from('web_orders')
    .select('id, order_status, items')
    .eq('order_number', orderNumber)
    .maybeSingle();

  if (!order) return { found: false, expired: false };
  if (order.order_status !== 'reserved') {
    return { found: true, expired: false, currentStatus: order.order_status };
  }

  // Conditional update: only the first caller to flip reserved → expired restores stock
  const { data: flipped } = await supabase
    .from('web_orders')
    .update({ order_status: 'expired', payment_status: 'expired' })
    .eq('id', order.id)
    .eq('order_status', 'reserved')
    .select('id');

  if (!flipped || flipped.length === 0) {
    return { found: true, expired: false, currentStatus: 'expired' };
  }

  await adjustCloudStock(supabase, parseOrderItems(order.items), 1);
  return { found: true, expired: true };
}

/**
 * Confirms a Safepay-paid order: reserved → pending / paid. The desktop POS then
 * imports it as a sale (via Realtime / its 30s poll). Idempotent: the redirect and
 * the webhook can both call it. If the 20-min hold had already expired (stock put
 * back), the stock is taken again — the customer has paid, so the order must stand.
 */
export async function markCardOrderPaid(
  supabase: SupabaseClient,
  tracker: string,
  reference?: string | null
): Promise<{ orderNumber: string; alreadyPaid: boolean } | null> {
  const { data: order } = await supabase
    .from('web_orders')
    .select('*')
    .eq('payment_tracker', tracker)
    .maybeSingle();

  if (!order) return null;
  if (order.payment_status === 'paid') {
    return { orderNumber: order.order_number, alreadyPaid: true };
  }
  const holdWasReleased = order.order_status === 'expired';

  const { data: updated } = await supabase
    .from('web_orders')
    .update({
      order_status: 'pending',
      payment_status: 'paid',
      payment_method: reference ? `Card (Safepay Ref: ${reference})` : 'Card (Safepay)',
      payment_reference: reference || null,
    })
    .eq('id', order.id)
    .neq('payment_status', 'paid')
    .select('id');

  if (updated && updated.length > 0 && holdWasReleased) {
    await adjustCloudStock(supabase, parseOrderItems(order.items), -1);
  }

  // Only the call that actually marked it paid alerts the shop (redirect and webhook both land here)
  if (updated && updated.length > 0) {
    const paidRow = {
      ...order,
      payment_method: reference ? `Card (Safepay Ref: ${reference}) — paid` : 'Card (Safepay) — paid',
    };
    const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || '';
    after(() => sendShopAlert(supabase, 'order', alertOrderFromRow(paidRow), origin));
  }

  return { orderNumber: order.order_number, alreadyPaid: false };
}
