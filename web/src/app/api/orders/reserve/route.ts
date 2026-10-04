import { NextResponse, after } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { allocateOrderNumber } from '@/lib/order-number';
import { chargeColumns, locationColumns, parseDeliveryLocation, writeWithLocation } from '@/lib/delivery-location';
import { alertChannels, alertOrderFromRow, getNotifySettings, sendShopAlert, siteOrigin, webAlertsColumn } from '@/lib/shop-alerts';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      orderNumber: requestedOrderNumber,
      customerName,
      customerPhone,
      customerEmail,
      shippingAddress,
      city,
      items,
      totalAmount,
      expiresAt,
    } = body;
    const deliveryLocation = parseDeliveryLocation(body.deliveryLocation);
    const charges = chargeColumns(body); // delivery_fee / discount_amount (city offers)

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: 'Missing required reservation fields or empty items' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();

    // Check if this order already has a reservation. Only numbers we issued count: a
    // number the browser made up is ignored and a fresh one is allocated below.
    const { data: existingOrder } = requestedOrderNumber
      ? await supabase
          .from('web_orders')
          .select('id, order_status')
          .eq('order_number', requestedOrderNumber)
          .maybeSingle()
      : { data: null };

    const reservationExpiry = expiresAt || new Date(Date.now() + 20 * 60 * 1000).toISOString();

    // Already holding stock for this order (e.g. checkout page reloaded): the stock was
    // deducted the first time, so do not deduct it again.
    if (existingOrder?.order_status === 'reserved') {
      return NextResponse.json({ success: true, orderNumber: requestedOrderNumber, expiresAt: reservationExpiry, alreadyReserved: true });
    }

    // 1. Verify item availability before holding
    for (const item of items) {
      const itemCode = (
        item.item_code ||
        item.itemCode ||
        item.sku ||
        ''
      ).trim();
      const qty = parseInt(item.quantity, 10) || 1;

      if (itemCode) {
        const { data: v } = await supabase
          .from('product_variants')
          .select('id, stock_quantity')
          .ilike('item_code', itemCode)
          .maybeSingle();

        // Missing = taken off the website (e.g. a variant without its own photo): not for sale online
        if (!v || (v.stock_quantity || 0) < qty) {
          return NextResponse.json(
            { error: `${item.name || 'An item in your bag'} is no longer available in the quantity you chose. Please update your bag.` },
            { status: 409 }
          );
        }
      }
    }


    // Allocated only after the stock check passed, so a refused checkout does not use up a number
    const orderNumber: string = existingOrder ? requestedOrderNumber : await allocateOrderNumber(supabase);

    // Alerts to the shop are sent from here (works with the desktop app off); the desktop skips
    // the channels recorded in web_alerts
    const alerts = alertChannels(await getNotifySettings(supabase));
    const extraColumns = { ...charges, ...webAlertsColumn(alerts) };

    const orderPayload = {
      order_number: orderNumber,
      customer_name: customerName || 'Customer',
      customer_phone: customerPhone || '',
      customer_email: customerEmail || null,
      shipping_address: shippingAddress || 'Pending address',
      city: city || 'Lahore',
      items: items,
      total_amount: totalAmount || 0,
      payment_method: 'bank_transfer',
      payment_status: 'checkout_initiated',
      order_status: 'reserved',
      stripe_payment_id: null,
      created_at: new Date().toISOString(),
    };

    if (existingOrder) {
      // Update existing reservation
      const { error: updateErr } = await writeWithLocation(orderPayload, deliveryLocation, (row) =>
        supabase.from('web_orders').update(row).eq('id', existingOrder.id),
        extraColumns
      );

      if (updateErr) {
        console.error('[API/RESERVE] Update error:', updateErr);
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }
    } else {
      // Insert new reservation (Triggers Supabase Realtime to Desktop POS!)
      const { error: insertErr } = await writeWithLocation(orderPayload, deliveryLocation, (row) =>
        supabase.from('web_orders').insert(row),
        extraColumns
      );

      if (insertErr) {
        console.error('[API/RESERVE] Insert error:', insertErr);
        return NextResponse.json({ error: insertErr.message }, { status: 500 });
      }
    }

    // 3. Immediately decrement temporary stock in Supabase so other buyers cannot add it
    for (const item of items) {
      const itemCode = (
        item.item_code ||
        item.itemCode ||
        item.sku ||
        ''
      ).trim();
      const qty = parseInt(item.quantity, 10) || 1;

      if (itemCode) {
        try {
          const { data: v } = await supabase
            .from('product_variants')
            .select('id, stock_quantity')
            .ilike('item_code', itemCode)
            .maybeSingle();

          if (v && v.stock_quantity !== undefined) {
            const updatedStock = Math.max(0, (v.stock_quantity || 0) - qty);
            await supabase
              .from('product_variants')
              .update({
                stock_quantity: updatedStock,
                updated_at: new Date().toISOString(),
              })
              .eq('id', v.id);
          }
        } catch (stockErr) {
          console.warn('[API/RESERVE] Stock deduction warning:', stockErr);
        }
      }
    }

    console.log(`[API/RESERVE] ✅ Reserved stock for Order #${orderNumber} for 20 minutes.`);

    if (alerts.length) {
      const alertRow = { ...orderPayload, ...charges, ...locationColumns(deliveryLocation), payment_method: 'Bank transfer (not paid yet)' };
      const origin = siteOrigin(request);
      after(() => sendShopAlert(supabase, 'hold', alertOrderFromRow(alertRow, { expiresAt: reservationExpiry }), origin));
    }

    return NextResponse.json({
      success: true,
      orderNumber,
      expiresAt: reservationExpiry,
    });
  } catch (err: any) {
    console.error('[API/RESERVE] Server error:', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
