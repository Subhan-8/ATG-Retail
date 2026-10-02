import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { expireReservedOrder } from '@/lib/order-holds';

export const dynamic = 'force-dynamic';

/** Customer cancelled on Safepay's page: release the 20-min hold and go back to checkout. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const orderNumber = url.searchParams.get('order');
  const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || url.origin;

  if (orderNumber) {
    try {
      // No-op unless the order is still 'reserved' — a paid order is never touched
      await expireReservedOrder(getSupabaseAdmin(), orderNumber);
    } catch (err) {
      console.warn('[SAFEPAY/CANCEL] Could not release hold for', orderNumber, err);
    }
  }

  return NextResponse.redirect(new URL('/checkout?payment=cancelled', origin), 303);
}
