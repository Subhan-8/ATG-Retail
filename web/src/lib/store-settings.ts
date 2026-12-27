import type { CityDeliveryRule } from '@/lib/delivery';

/**
 * Fetches store settings from the API (populated by the desktop app via Supabase).
 * Falls back to hardcoded defaults if the API is unavailable.
 * Used server-side in layout/page components for delivery & payment config.
 */

export interface StoreSettings {
  delivery_charges: number;
  free_delivery_threshold: number;
  /** Per-city delivery offers from the desktop app (see lib/delivery.ts) */
  city_delivery_rules: CityDeliveryRule[];
  bank_name: string;
  account_title: string;
  account_number: string;
  iban: string;
  raast_id: string;
  branch_name: string;
  whatsapp_number: string;
  payment_instructions: string;
  store_name: string;
  store_address: string;
  store_phone: string;
  store_email: string;
  store_instagram: string;
  store_facebook: string;
  coming_soon_mode: boolean;
}

// Bank and contact details are intentionally blank: they must come from the desktop app's
// Store Settings. Never put example numbers here — the site would show them to paying customers.
export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  delivery_charges: 250,
  free_delivery_threshold: 3000,
  city_delivery_rules: [],
  bank_name: '',
  account_title: '',
  account_number: '',
  iban: '',
  raast_id: '',
  branch_name: '',
  whatsapp_number: '',
  payment_instructions:
    'Transfer the payable amount to our bank account and send the payment screenshot with your Order ID via WhatsApp to confirm your order.',
  store_name: 'Al-Touheed Garments',
  store_address: '',
  store_phone: '',
  store_email: '',
  store_instagram: '',
  store_facebook: '',
  coming_soon_mode: false,
};

let _cached: StoreSettings | null = null;
let _cachedAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Fetches store settings, with a 5-minute in-process cache to avoid hammering Supabase.
 * Works both server-side (Node.js fetch) and client-side.
 */
export async function getStoreSettings(): Promise<StoreSettings> {
  const now = Date.now();
  if (_cached && now - _cachedAt < CACHE_TTL_MS) return _cached;

  try {
    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL ||
      (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');
    const res = await fetch(`${baseUrl}/api/store-settings`, {
      next: { revalidate: 300 }, // Next.js ISR-style 5-min revalidate
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const settings: StoreSettings = { ...DEFAULT_STORE_SETTINGS, ...data };
    _cached = settings;
    _cachedAt = now;
    return settings;
  } catch (err) {
    console.warn('[store-settings] Could not fetch, using defaults:', err);
    return DEFAULT_STORE_SETTINGS;
  }
}

/**
 * Uncached server-side check for temporary Coming Soon / maintenance mode.
 * Reads directly from Supabase so toggling the switch in the desktop app
 * takes effect on the very next page load without waiting for a cache TTL.
 */
export async function getComingSoonState(): Promise<{ enabled: boolean; storeName: string }> {
  const fallback = { enabled: false, storeName: DEFAULT_STORE_SETTINGS.store_name };
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) return fallback;

  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/store_settings?select=coming_soon_mode,store_name&id=eq.1&limit=1`,
      {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        cache: 'no-store',
      }
    );
    if (!res.ok) return fallback;
    const rows = await res.json();
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) return fallback;
    return {
      enabled: Boolean(row.coming_soon_mode),
      storeName: row.store_name || DEFAULT_STORE_SETTINGS.store_name,
    };
  } catch {
    return fallback;
  }
}
