/**
 * Delivery pin chosen by the customer at checkout (LocationPicker).
 * Saved on web_orders.delivery_lat / delivery_lng (supabase/migrations/delivery_location.sql).
 * The desktop app reads it and shows an "Open in Maps" button + QR on the packing slip.
 */

export interface DeliveryLocation {
  lat: number;
  lng: number;
}

// Generous box around Pakistan: rejects junk and (0,0) without blocking border areas
const BOUNDS = { minLat: 23, maxLat: 37.5, minLng: 60, maxLng: 78 };

export function parseDeliveryLocation(value: unknown): DeliveryLocation | null {
  if (!value || typeof value !== 'object') return null;
  const lat = Number((value as Record<string, unknown>).lat);
  const lng = Number((value as Record<string, unknown>).lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
}

export const mapsLink = (loc: DeliveryLocation) => `https://maps.google.com/?q=${loc.lat},${loc.lng}`;

/** Columns added to a web_orders insert/update when the customer pinned a location */
export function locationColumns(loc: DeliveryLocation | null) {
  return loc ? { delivery_lat: loc.lat, delivery_lng: loc.lng } : {};
}

/**
 * Runs a web_orders insert/update with the optional newer columns: the pin (delivery_lat/lng)
 * plus any `extra` ones (delivery_fee, discount_amount). If a migration hasn't been run yet
 * (PostgREST: unknown column), retries with only the base payload and keeps the pin in
 * shipping_address instead ("… | Location: <maps link>"), which the desktop also understands.
 * Without delivery_fee/discount_amount the desktop works the breakdown out from the totals.
 */
export async function writeWithLocation<
  P extends { shipping_address?: string },
  R extends { error: { code?: string; message?: string } | null },
>(
  payload: P,
  loc: DeliveryLocation | null,
  write: (row: P & Record<string, unknown>) => PromiseLike<R>,
  extra: Record<string, unknown> = {}
): Promise<R> {
  const result = await write({ ...payload, ...locationColumns(loc), ...extra });
  const missingColumn =
    result.error && (result.error.code === 'PGRST204' || /delivery_(lat|lng|fee)|discount_amount/i.test(result.error.message || ''));
  if (!missingColumn || (!loc && Object.keys(extra).length === 0)) return result;

  console.warn('[ORDERS] web_orders is missing newer columns — run supabase/migrations/delivery_location.sql and city_delivery.sql. Saving without them.');
  return write(loc ? { ...payload, shipping_address: `${payload.shipping_address || ''} | Location: ${mapsLink(loc)}` } : payload);
}

/** Delivery fee + discount sent by the checkout, as web_orders columns (whole rupees, never negative) */
export function chargeColumns(body: { deliveryFee?: unknown; discountAmount?: unknown }) {
  const clean = (v: unknown) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  const cols: Record<string, number> = {};
  const fee = clean(body.deliveryFee);
  const discount = clean(body.discountAmount);
  if (fee !== null) cols.delivery_fee = fee;
  if (discount !== null) cols.discount_amount = discount;
  return cols;
}
