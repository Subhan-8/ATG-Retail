import crypto from 'crypto';

/**
 * Safepay hosted checkout (server-side only — never import from a client component).
 *
 * Mirrors the official @sfpy/node-sdk v3 (payments.create, checkout.create,
 * verify.signature, verify.webhook) without its axios/ts-node dependencies.
 *
 * Env vars (dashboard → Developers → API keys / Endpoints):
 *   SAFEPAY_ENV              sandbox | production
 *   SAFEPAY_API_KEY          public client key ("sec_…")
 *   SAFEPAY_SHARED_SECRET    signs the redirect back to us (HMAC-SHA256 of the tracker)
 *   SAFEPAY_WEBHOOK_SECRET   signs webhook bodies (HMAC-SHA512)
 *   SAFEPAY_SECRET_KEY       optional: merchant secret used to look up tracker status
 */

type SafepayEnv = 'sandbox' | 'production';

const API_URL: Record<SafepayEnv, string> = {
  sandbox: 'https://sandbox.api.getsafepay.com',
  production: 'https://api.getsafepay.com',
};

const CHECKOUT_URL: Record<SafepayEnv, string> = {
  sandbox: 'https://sandbox.api.getsafepay.com/checkout/pay',
  production: 'https://getsafepay.com/checkout/pay',
};

/** Tracker state meaning "paid" (https://safepay-docs.netlify.app/concepts/tracker-states/) */
export const TRACKER_PAID = 'TRACKER_ENDED';

export function getSafepayConfig() {
  const rawEnv = process.env.SAFEPAY_ENV || process.env.NEXT_PUBLIC_CARD_GATEWAY_ENV || 'sandbox';
  const env: SafepayEnv = rawEnv === 'production' ? 'production' : 'sandbox';
  const apiKey = process.env.SAFEPAY_API_KEY || process.env.NEXT_PUBLIC_CARD_PUBLIC_KEY || '';
  const sharedSecret = process.env.SAFEPAY_SHARED_SECRET || '';
  const webhookSecret = process.env.SAFEPAY_WEBHOOK_SECRET || '';
  const secretKey = process.env.SAFEPAY_SECRET_KEY || '';
  return {
    env,
    apiKey,
    sharedSecret,
    webhookSecret,
    secretKey,
    // The redirect signature is what proves a payment, so the shared secret is mandatory
    isConfigured: Boolean(apiKey && sharedSecret),
  };
}

/** Creates a payment tracker. `amount` is in rupees (Safepay v1 init takes major units). */
export async function createSafepayTracker(amount: number): Promise<string> {
  const { env, apiKey } = getSafepayConfig();
  const res = await fetch(`${API_URL[env]}/order/v1/init`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount, client: apiKey, currency: 'PKR', environment: env }),
    cache: 'no-store',
  });
  const json = await res.json().catch(() => null);
  const token: string | undefined = json?.data?.token;
  if (!res.ok || !token) {
    const reason = json?.status?.errors?.join?.(', ') || json?.status?.message || `HTTP ${res.status}`;
    throw new Error(`Safepay init failed: ${reason}`);
  }
  return token;
}

export function buildSafepayCheckoutUrl(opts: {
  token: string;
  orderId: string;
  redirectUrl: string;
  cancelUrl: string;
}): string {
  const { env } = getSafepayConfig();
  const params = new URLSearchParams({
    beacon: opts.token,
    cancel_url: opts.cancelUrl,
    env,
    order_id: opts.orderId,
    redirect_url: opts.redirectUrl,
    source: 'custom',
    webhooks: 'true',
  });
  return `${CHECKOUT_URL[env]}?${params.toString()}`;
}

function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/** Redirect back from Safepay: sig = HMAC-SHA256(sharedSecret, tracker). */
export function verifySafepayRedirect(tracker: string, sig: string): boolean {
  const { sharedSecret } = getSafepayConfig();
  if (!sharedSecret || !tracker || !sig) return false;
  const expected = crypto.createHmac('sha256', sharedSecret).update(tracker).digest('hex');
  return safeEqualHex(expected, sig);
}

/** Webhook: x-sfpy-signature = HMAC-SHA512(webhookSecret, JSON.stringify(body.data)). */
export function verifySafepayWebhook(data: unknown, signature: string | null): boolean {
  const { webhookSecret } = getSafepayConfig();
  if (!webhookSecret || !signature) return false;
  const expected = crypto
    .createHmac('sha512', webhookSecret)
    .update(Buffer.from(JSON.stringify(data)))
    .digest('hex');
  return safeEqualHex(expected, signature);
}

/**
 * Looks up a tracker's state (e.g. TRACKER_ENDED). Returns null when SAFEPAY_SECRET_KEY
 * is not set or the lookup fails — callers then rely on the signed redirect alone.
 */
export async function fetchSafepayTrackerState(tracker: string): Promise<string | null> {
  const { env, secretKey } = getSafepayConfig();
  if (!secretKey) return null;
  try {
    const res = await fetch(`${API_URL[env]}/reporter/api/v1/payments/${encodeURIComponent(tracker)}`, {
      headers: { 'X-SFPY-MERCHANT-SECRET': secretKey },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    return typeof json?.data?.state === 'string' ? json.data.state : null;
  } catch {
    return null;
  }
}
