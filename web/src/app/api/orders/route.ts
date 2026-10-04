import { NextResponse, after } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { allocateOrderNumber } from '@/lib/order-number';
import { chargeColumns, parseDeliveryLocation, writeWithLocation } from '@/lib/delivery-location';
import { alertChannels, alertOrderFromRow, getNotifySettings, sendShopAlert, siteOrigin, webAlertsColumn } from '@/lib/shop-alerts';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      orderNumber,
      customerName,
      customerPhone,
      customerEmail,
      shippingAddress,
      city,
      items,
      totalAmount,
      paymentMethod,
      transactionRef,
      receiptUrl,
    } = body;
    const deliveryLocation = parseDeliveryLocation(body.deliveryLocation);
    const charges = chargeColumns(body); // delivery_fee / discount_amount (city offers)

    if (!customerName || !customerPhone || !shippingAddress || !totalAmount) {
      return NextResponse.json(
        { error: 'Missing required order fields' },
        { status: 400 }
      );
    }

    // Card orders are created by /api/payments/safepay/create and only marked paid after
    // Safepay confirms them. Accepting them here would let anyone place a "paid" order.
    if (paymentMethod !== 'bank_transfer') {
      return NextResponse.json(
        { error: 'Card payments must go through the secure card checkout.' },
        { status: 400 }
      );
    }

    // Require payment screenshot for bank transfer orders
    if (paymentMethod === 'bank_transfer' && !receiptUrl) {
      return NextResponse.json(
        { error: 'Payment screenshot/receipt is strictly required to confirm Bank Transfer orders.' },
        { status: 400 }
      );
    }

    const receiptSuffix = receiptUrl ? ` | Receipt: ${receiptUrl}` : '';
    const refSuffix = transactionRef ? ` (Ref: ${transactionRef})` : '';
    const formattedPaymentMethod = paymentMethod === 'bank_transfer'
      ? `Bank Transfer${refSuffix}${receiptSuffix}`
      : (paymentMethod || 'card');

    const supabase = getSupabaseAdmin();

    // Check if order was already held via 20-min temporary reservation
    const { data: existingReserved } = orderNumber
      ? await supabase
          .from('web_orders')
          .select('id, order_status')
          .eq('order_number', orderNumber)
          .maybeSingle()
      : { data: null };

    const isExistingReservation = existingReserved && existingReserved.order_status === 'reserved';
    // Keep the number issued for the hold; otherwise issue the next one (ATG-1, ATG-2, …)
    const targetOrderNumber: string = isExistingReservation ? orderNumber : await allocateOrderNumber(supabase);

    const orderData = {
      order_number: targetOrderNumber,
      customer_name: customerName,
      customer_phone: customerPhone,
      customer_email: customerEmail || null,
      shipping_address: shippingAddress,
      city: city || 'Lahore',
      items: items || [],
      total_amount: totalAmount,
      payment_method: formattedPaymentMethod,
      payment_status: paymentMethod === 'bank_transfer' ? 'pending_verification' : 'paid',
      stripe_payment_id: receiptUrl || null,
      order_status: 'pending',
      created_at: new Date().toISOString(),
    };

    // Alerts to the shop are sent from here (works with the desktop app off); the desktop skips
    // the channels recorded in web_alerts
    const alerts = alertChannels(await getNotifySettings(supabase));
    const extraColumns = { ...charges, ...webAlertsColumn(alerts) };

    let data;
    if (isExistingReservation) {
      const { data: updated, error } = await writeWithLocation(orderData, deliveryLocation, (row) =>
        supabase.from('web_orders').update(row).eq('id', existingReserved.id).select().single(),
        extraColumns
      );

      if (error) {
        console.error('[SUPABASE] Error updating reserved web_order:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      data = updated;
    } else {
      const { data: inserted, error } = await writeWithLocation(orderData, deliveryLocation, (row) =>
        supabase.from('web_orders').insert(row).select().single(),
        extraColumns
      );

      if (error) {
        console.error('[SUPABASE] Error inserting web_order:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      data = inserted;
    }

    // Immediately and automatically deduct stock for ordered items in Supabase (only if not already held in reservation)
    if (!isExistingReservation && Array.isArray(items) && items.length > 0) {
      for (const item of items) {
        const itemCode = (
          item.item_code ||
          item.itemCode ||
          item.sku ||
          item.variant?.itemCode ||
          item.variant?.sku ||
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
          } catch (syncErr) {
            console.warn('[API/ORDERS] Failed instant stock deduction for', itemCode, syncErr);
          }
        } else if (item.productId || item.id) {
          // Fallback by numeric product ID + size
          try {
            const rawId = String(item.productId || item.id).replace(/\D/g, '');
            const numId = parseInt(rawId, 10);
            const sizeStr = (item.size || '').trim();
            if (numId && sizeStr) {
              const { data: vList } = await supabase
                .from('product_variants')
                .select('id, stock_quantity')
                .eq('product_id', numId)
                .ilike('size', sizeStr)
                .limit(1);

              if (vList && vList[0]) {
                const targetV = vList[0];
                const updatedStock = Math.max(0, (targetV.stock_quantity || 0) - qty);
                await supabase
                  .from('product_variants')
                  .update({
                    stock_quantity: updatedStock,
                    updated_at: new Date().toISOString(),
                  })
                  .eq('id', targetV.id);
              }
            }
          } catch (fallbackErr) {
            console.warn('[API/ORDERS] Fallback stock deduction error:', fallbackErr);
          }
        }
      }
    }

    if (alerts.length && data) {
      const origin = siteOrigin(request);
      after(() => sendShopAlert(supabase, 'order', alertOrderFromRow(data), origin));
    }

    return NextResponse.json({
      success: true,
      order: data,
    });
  } catch (err: any) {
    console.error('[API] /api/orders error:', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
