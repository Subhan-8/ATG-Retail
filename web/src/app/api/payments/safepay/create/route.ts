import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { DEFAULT_STORE_SETTINGS } from '@/lib/store-settings';
import { adjustCloudStock, expireReservedOrder, type OrderLineItem } from '@/lib/order-holds';
import { allocateOrderNumber } from '@/lib/order-number';
import { parseDeliveryLocation, writeWithLocation } from '@/lib/delivery-location';
import { CARD_PAYMENTS_ENABLED } from '@/lib/payment-config';
import { buildSafepayCheckoutUrl, createSafepayTracker, getSafepayConfig } from '@/lib/safepay';

export const dynamic = 'force-dynamic';

const HOLD_MINUTES = 20;
const EXPRESS_DELIVERY_FEE = 450; // must match the checkout page

interface CreateBody {
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string | null;
  shippingAddress?: string;
  city?: string;
  deliveryMethod?: 'standard' | 'express';
  deliveryLocation?: { lat: number; lng: number } | null;
  items?: OrderLineItem[];
  clientTotal?: number;
  /** A bank-transfer hold this checkout placed earlier; released so it doesn't block our own stock check */
  releaseHoldOrderNumber?: string | null;
}

/**
 * Starts a card payment: prices the cart on the server, holds the stock for 20 min
 * (order_status 'reserved', same as bank transfer, so the desktop POS holds it too),
 * creates a Safepay tracker and returns the hosted checkout URL.
 * The order only becomes 'paid' in /return or /webhook after Safepay confirms it.
 */
export async function POST(request: Request) {
  const config = getSafepayConfig();
  if (!CARD_PAYMENTS_ENABLED || !config.isConfigured) {
    return NextResponse.json(
      { error: 'Card payments are not available right now. Please choose Bank Transfer.' },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json()) as CreateBody;
    const items = Array.isArray(body.items) ? body.items : [];
    if (items.length === 0) {
      return NextResponse.json({ error: 'Your bag is empty.' }, { status: 400 });
    }
    if (!body.customerName || !body.customerPhone || !body.shippingAddress) {
      return NextResponse.json({ error: 'Missing customer or delivery details.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    if (body.releaseHoldOrderNumber) {
      await expireReservedOrder(supabase, body.releaseHoldOrderNumber);
    }

    // 1. Price and stock-check every line from the database — never trust client prices
    const pricedItems: OrderLineItem[] = [];
    let subtotal = 0;
    for (const item of items) {
      const code = String(item.item_code || '').trim();
      const qty = parseInt(String(item.quantity), 10) || 0;
      if (!code || qty <= 0) {
        return NextResponse.json({ error: `Invalid item in bag: ${item.name || code}` }, { status: 400 });
      }

      const { data: v } = await supabase
        .from('product_variants')
        .select('id, item_code, sale_rate, stock_quantity, products(sale_rate)')
        .ilike('item_code', code)
        .maybeSingle();

      const product = Array.isArray(v?.products) ? v?.products[0] : v?.products;
      const price = Math.round(Number(v?.sale_rate) || Number(product?.sale_rate) || 0);
      if (!v || price <= 0) {
        return NextResponse.json({ error: `${item.name || code} is no longer available.` }, { status: 409 });
      }
      if ((v.stock_quantity || 0) < qty) {
        return NextResponse.json(
          { error: `${item.name || 'An item in your bag'} is no longer available in the quantity you chose. Please update your bag.` },
          { status: 409 }
        );
      }

      subtotal += price * qty;
      pricedItems.push({ ...item, item_code: v.item_code || code, price, quantity: qty });
    }

    const { data: settings } = await supabase
      .from('store_settings')
      .select('delivery_charges, free_delivery_threshold')
      .eq('id', 1)
      .maybeSingle();
    const deliveryCharges = Number(settings?.delivery_charges ?? DEFAULT_STORE_SETTINGS.delivery_charges);
    const freeThreshold = Number(settings?.free_delivery_threshold ?? DEFAULT_STORE_SETTINGS.free_delivery_threshold);
    const shipping =
      body.deliveryMethod === 'express' ? EXPRESS_DELIVERY_FEE : subtotal >= freeThreshold ? 0 : deliveryCharges;
    const total = subtotal + shipping;

    if (typeof body.clientTotal === 'number' && Math.round(body.clientTotal) !== total) {
      return NextResponse.json(
        { error: `Prices were updated — your new total is Rs. ${total.toLocaleString()}. Please review and try again.`, total },
        { status: 409 }
      );
    }

    // 2. Safepay tracker first: if Safepay is down we have nothing to undo (and no order number is used up)
    const tracker = await createSafepayTracker(total);

    // 3. Next sequential order number (ATG-1, ATG-2, …)
    const orderNumber = await allocateOrderNumber(supabase);

    // 4. Record the order as a hold (desktop POS reserves the stock on this event)
    const { error: insertErr } = await writeWithLocation({
      order_number: orderNumber,
      customer_name: body.customerName,
      customer_phone: body.customerPhone,
      customer_email: body.customerEmail || null,
      shipping_address: body.shippingAddress,
      city: body.city || 'Lahore',
      items: pricedItems,
      total_amount: total,
      payment_method: 'Card (Safepay)',
      payment_status: 'checkout_initiated',
      order_status: 'reserved',
      stripe_payment_id: null,
      payment_tracker: tracker,
      created_at: new Date().toISOString(),
    }, parseDeliveryLocation(body.deliveryLocation), (row) => supabase.from('web_orders').insert(row));
    if (insertErr) {
      console.error('[SAFEPAY/CREATE] Insert error:', insertErr);
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    await adjustCloudStock(supabase, pricedItems, -1);

    const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || new URL(request.url).origin;
    const url = buildSafepayCheckoutUrl({
      token: tracker,
      orderId: orderNumber,
      redirectUrl: `${origin}/api/payments/safepay/return`,
      cancelUrl: `${origin}/api/payments/safepay/cancel?order=${encodeURIComponent(orderNumber)}`,
    });

    console.log(`[SAFEPAY/CREATE] Order #${orderNumber} Rs.${total} → tracker ${tracker} (${config.env})`);

    return NextResponse.json({
      success: true,
      url,
      orderNumber,
      total,
      expiresAt: new Date(Date.now() + HOLD_MINUTES * 60 * 1000).toISOString(),
    });
  } catch (err) {
    console.error('[SAFEPAY/CREATE] Error:', err);
    const message = err instanceof Error ? err.message : 'Server error';
    return NextResponse.json({ error: `Could not start card payment: ${message}` }, { status: 502 });
  }
}
