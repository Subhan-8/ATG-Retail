import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { expireReservedOrder } from '@/lib/order-holds';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { orderNumber } = body;

    if (!orderNumber) {
      return NextResponse.json({ error: 'orderNumber is required' }, { status: 400 });
    }

    const result = await expireReservedOrder(getSupabaseAdmin(), orderNumber);

    if (!result.found) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    if (result.expired) {
      console.log(`[API/EXPIRE] ⏰ Order #${orderNumber} reservation expired. Restored stock.`);
      return NextResponse.json({ success: true, expired: true });
    }

    return NextResponse.json({ success: true, expired: false, currentStatus: result.currentStatus });
  } catch (err) {
    console.error('[API/EXPIRE] Error expiring order:', err);
    const message = err instanceof Error ? err.message : 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
