import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { markCardOrderPaid } from '@/lib/order-holds';
import { fetchSafepayTrackerState, TRACKER_PAID, verifySafepayRedirect } from '@/lib/safepay';

export const dynamic = 'force-dynamic';

interface ReturnFields {
  tracker: string;
  sig: string;
  reference: string;
}

/** Safepay POSTs a form (tracker, sig, reference, order_id); accept JSON or query params too. */
async function readFields(request: Request): Promise<ReturnFields> {
  let source: Record<string, unknown> = {};
  if (request.method === 'POST') {
    const type = request.headers.get('content-type') || '';
    if (type.includes('application/json')) {
      source = await request.json().catch(() => ({}));
    } else {
      const form = await request.formData().catch(() => null);
      if (form) source = Object.fromEntries(form.entries());
    }
  } else {
    source = Object.fromEntries(new URL(request.url).searchParams.entries());
  }
  const pick = (...keys: string[]) => {
    for (const k of keys) if (typeof source[k] === 'string' && source[k]) return String(source[k]);
    return '';
  };
  return {
    tracker: pick('tracker', 'Tracker'),
    sig: pick('sig', 'signature', 'Signature'),
    reference: pick('reference', 'Reference'),
  };
}

function redirectTo(request: Request, path: string) {
  const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') || new URL(request.url).origin;
  // 303 so the browser follows Safepay's POST with a GET
  return NextResponse.redirect(new URL(path, origin), 303);
}

async function handle(request: Request) {
  const { tracker, sig, reference } = await readFields(request);

  if (!verifySafepayRedirect(tracker, sig)) {
    console.warn('[SAFEPAY/RETURN] Invalid or missing signature for tracker', tracker || '(none)');
    return redirectTo(request, '/checkout?payment=failed');
  }

  // The signature proves Safepay sent the customer back for this tracker. If the merchant
  // secret is configured, also confirm the tracker is actually paid.
  const state = await fetchSafepayTrackerState(tracker);
  if (state && state !== TRACKER_PAID) {
    console.warn(`[SAFEPAY/RETURN] Tracker ${tracker} is ${state}, not paid`);
    return redirectTo(request, '/checkout?payment=failed');
  }

  const result = await markCardOrderPaid(getSupabaseAdmin(), tracker, reference || null);
  if (!result) {
    console.error('[SAFEPAY/RETURN] No order found for tracker', tracker);
    return redirectTo(request, '/checkout?payment=failed');
  }

  console.log(`[SAFEPAY/RETURN] ✅ Order #${result.orderNumber} paid (ref ${reference || 'n/a'})`);
  return redirectTo(request, `/checkout/success?order=${encodeURIComponent(result.orderNumber)}`);
}

export async function POST(request: Request) {
  return handle(request);
}

export async function GET(request: Request) {
  return handle(request);
}
