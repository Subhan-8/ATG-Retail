import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * GET /api/geocode?address=...&city=...
 * → { lat, lng, precision: 'address' | 'area' | 'city' } or { precision: 'none' }
 *
 * Free geocoding via OpenStreetMap Nominatim. Its usage policy requires an identifying
 * User-Agent, at most 1 request per second and no search-as-you-type, so lookups go through
 * this route (one per checkout), are spaced out, and are cached.
 */

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const USER_AGENT = `ATG-Kids-Storefront/1.0 (${process.env.NEXT_PUBLIC_SITE_URL || 'https://atg-brown.vercel.app'})`;

type Hit = { lat: number; lng: number; precision: 'address' | 'area' | 'city' } | { precision: 'none' };

const cache = new Map<string, Hit>();
const CACHE_MAX = 500;
let lastCall = 0;

async function search(q: string): Promise<{ lat: number; lng: number } | null> {
  // Respect Nominatim's 1 request/second limit
  const wait = lastCall + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();

  const url = `${NOMINATIM}?${new URLSearchParams({ q, format: 'jsonv2', limit: '1', countrycodes: 'pk' })}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const rows = (await res.json()) as { lat: string; lon: string }[];
  if (!rows?.length) return null;
  const lat = Number(rows[0].lat);
  const lng = Number(rows[0].lon);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

/** "House 12, Street 4, Block C, Model Town" → "Block C, Model Town" (house/street numbers rarely exist in OSM) */
function areaOnly(address: string): string {
  return address
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p && !/^(house|h\.?\s?no|plot|flat|apartment|apt|street|st\.?|gali|lane)\b/i.test(p) && !/^\d+[a-z]?$/i.test(p))
    .join(', ');
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const address = (searchParams.get('address') || '').trim().slice(0, 200);
  const rawCity = (searchParams.get('city') || '').trim().slice(0, 80);
  // The checkout's "Other City" choice is not a place name
  const city = rawCity.toLowerCase() === 'other' ? '' : rawCity;
  if (!address && !city) return NextResponse.json({ precision: 'none' });

  const key = `${address.toLowerCase()}|${city.toLowerCase()}`;
  const cached = cache.get(key);
  if (cached) return NextResponse.json(cached);

  let hit: Hit = { precision: 'none' };
  try {
    const attempts: { q: string; precision: 'address' | 'area' | 'city' }[] = [];
    if (address) attempts.push({ q: [address, city, 'Pakistan'].filter(Boolean).join(', '), precision: 'address' });
    const area = areaOnly(address);
    if (area && area !== address) attempts.push({ q: [area, city, 'Pakistan'].filter(Boolean).join(', '), precision: 'area' });
    if (city) attempts.push({ q: `${city}, Pakistan`, precision: 'city' });

    for (const a of attempts) {
      const found = await search(a.q);
      if (found) {
        hit = { ...found, precision: a.precision };
        break;
      }
    }
  } catch (err) {
    console.warn('[GEOCODE] Lookup failed:', err instanceof Error ? err.message : err);
  }

  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, hit);
  return NextResponse.json(hit);
}
