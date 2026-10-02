import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { markCardOrderPaid } from '@/lib/order-holds';
import { verifySafepayWebhook } from '@/lib/safepay';

export const dynamic = 'force-dynamic';

/** Pulls the tracker token out of the webhook data, whichever shape Safepay sends. */
function trackerFrom(data: Record<string, unknown>): string {
  const t = data.tracker;
  if (typeof t === 'string') return t;
  if (t && typeof t === 'object' && typeof (t as { token?: unknown }).token === 'string') {
    return (t as { token: string }).token;
  }
  return typeof data.token === 'string' ? data.token : '';
}

/**
 * Safepay webhook (Dashboard → Developers → Endpoints → this URL).
 * Backup confirmation for when the customer closes the tab before the redirect back.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || !body.data) {
    return NextResponse.json({ error: 'Bad payload' }, { status: 400 });
  }

  if (!verifySafepayWebhook(body.data, request.headers.get('x-sfpy-signature'))) {
    console.warn('[SAFEPAY/WEBHOOK] Rejected: bad signature');
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  const type = String(body.type || '');
  const data = body.data as Record<string, unknown>;
  const tracker = trackerFrom(data);
  console.log(`[SAFEPAY/WEBHOOK] ${type} tracker=${tracker || '(none)'}`);

  if (type === 'payment.succeeded' && tracker) {
    const reference = typeof data.reference === 'string' ? data.reference : null;
    const result = await markCardOrderPaid(getSupabaseAdmin(), tracker, reference);
    if (!result) console.warn('[SAFEPAY/WEBHOOK] No order for tracker', tracker);
  }

  // Always 200 once verified so Safepay stops retrying
  return NextResponse.json({ received: true });
}
