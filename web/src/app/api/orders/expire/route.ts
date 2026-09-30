import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { orderNumber } = body;

    if (!orderNumber) {
      return NextResponse.json({ error: 'orderNumber is required' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    const { data: order, error: findErr } = await supabase
      .from('web_orders')
      .select('*')
      .eq('order_number', orderNumber)
      .maybeSingle();

    if (findErr || !order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    // Only restore stock if the order was in 'reserved' status (not already confirmed or expired)
    if (order.order_status === 'reserved') {
      await supabase
        .from('web_orders')
        .update({
          order_status: 'expired',
          payment_status: 'expired',
        })
        .eq('id', order.id);

      // Restore items back to Supabase inventory
      const items = Array.isArray(order.items)
        ? order.items
        : (typeof order.items === 'string' ? JSON.parse(order.items || '[]') : []);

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
              await supabase
                .from('product_variants')
                .update({
                  stock_quantity: (v.stock_quantity || 0) + qty,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', v.id);
            }
          } catch (restoreErr) {
            console.warn('[API/EXPIRE] Stock restoration error for', itemCode, restoreErr);
          }
        }
      }

      console.log(`[API/EXPIRE] ⏰ Order #${orderNumber} reservation expired. Restored stock.`);
      return NextResponse.json({ success: true, expired: true });
    }

    return NextResponse.json({ success: true, expired: false, currentStatus: order.order_status });
  } catch (err: any) {
    console.error('[API/EXPIRE] Error expiring order:', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
