/**
 * Delivery charges and city offers, set in the desktop app (Store Settings → Delivery) and synced
 * to store_settings: a default rule (delivery_charges / free_delivery_threshold) plus per-city
 * rules (city_delivery_rules). Used by the checkout page AND the server (Safepay pricing), so
 * both always agree. A city's offer applies only when that city is selected at checkout.
 */
import type { StoreSettings } from '@/lib/store-settings';

export const EXPRESS_DELIVERY_FEE = 450;

/** Must match the city <select> at checkout and the desktop's city list (src/components/StoreSettings.jsx) */
export const CHECKOUT_CITIES = [
  'Lahore', 'Karachi', 'Islamabad', 'Rawalpindi', 'Faisalabad',
  'Multan', 'Peshawar', 'Sialkot', 'Gujranwala', 'Quetta',
] as const;
export const OTHER_CITY = 'Other';

export type CityDiscountType = 'none' | 'delivery_rs' | 'order_pct' | 'order_rs';

export interface CityDeliveryRule {
  city: string;
  /** Always free standard delivery in this city */
  free?: boolean;
  /** Overrides the default delivery charge (null = default) */
  charge?: number | null;
  /** Overrides the default free-delivery threshold (null = default) */
  freeAbove?: number | null;
  discountType?: CityDiscountType;
  discountValue?: number | null;
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** Accepts the jsonb array (or a JSON string) from store_settings; drops anything malformed */
export function normalizeCityRules(raw: unknown): CityDeliveryRule[] {
  let list: unknown = raw;
  if (typeof list === 'string') {
    try { list = JSON.parse(list); } catch { return []; }
  }
  if (!Array.isArray(list)) return [];
  return list
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && typeof (r as { city?: unknown }).city === 'string')
    .map((r) => {
      const type = ['delivery_rs', 'order_pct', 'order_rs'].includes(r.discountType as string) ? (r.discountType as CityDiscountType) : 'none';
      let value = num(r.discountValue) ?? 0;
      if (type === 'order_pct') value = Math.min(100, value);
      return {
        city: String(r.city).trim(),
        free: Boolean(r.free),
        charge: num(r.charge),
        freeAbove: num(r.freeAbove),
        discountType: type,
        discountValue: type === 'none' ? 0 : value,
      };
    })
    .filter((r) => r.city);
}

const sameCity = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function ruleForCity(settings: Pick<StoreSettings, 'city_delivery_rules'>, city: string): CityDeliveryRule | null {
  if (!city) return null;
  return normalizeCityRules(settings.city_delivery_rules).find((r) => sameCity(r.city, city)) || null;
}

export interface DeliveryQuote {
  /** Delivery the customer pays */
  delivery: number;
  /** Standard charge before any free delivery / discount (for strike-through) */
  baseDelivery: number;
  /** Why delivery is free, if it is */
  freeReason: 'city' | 'threshold' | null;
  /** Items total at which standard delivery becomes free (null when the city is always free) */
  freeAbove: number | null;
  /** Rs taken off the delivery charge by the city offer */
  deliveryDiscount: number;
  /** Rs taken off the items by the city offer */
  orderDiscount: number;
  /** e.g. "5% off in Karachi" — for the summary line */
  orderDiscountLabel: string | null;
  total: number;
  rule: CityDeliveryRule | null;
}

export function quoteDelivery(
  settings: Pick<StoreSettings, 'delivery_charges' | 'free_delivery_threshold' | 'city_delivery_rules'>,
  city: string,
  subtotal: number,
  method: 'standard' | 'express' = 'standard'
): DeliveryQuote {
  const rule = ruleForCity(settings, city);
  const charge = Math.round(rule?.charge ?? (Number(settings.delivery_charges) || 0));
  const freeAbove = rule?.free ? null : Math.round(rule?.freeAbove ?? (Number(settings.free_delivery_threshold) || 0));
  const value = rule?.discountValue ?? 0;
  const cityName = rule?.city === OTHER_CITY ? 'your city' : rule?.city;

  let orderDiscount = 0;
  let orderDiscountLabel: string | null = null;
  if (rule?.discountType === 'order_pct' && value > 0) {
    orderDiscount = Math.round((subtotal * value) / 100);
    orderDiscountLabel = `${value}% off in ${cityName}`;
  } else if (rule?.discountType === 'order_rs' && value > 0) {
    orderDiscount = Math.min(Math.round(value), subtotal);
    orderDiscountLabel = `Rs ${Math.round(value).toLocaleString()} off in ${cityName}`;
  }

  let delivery: number;
  let freeReason: DeliveryQuote['freeReason'] = null;
  let deliveryDiscount = 0;
  if (method === 'express') {
    delivery = EXPRESS_DELIVERY_FEE;
  } else if (subtotal === 0) {
    delivery = 0;
  } else if (rule?.free) {
    delivery = 0;
    freeReason = 'city';
  } else if (freeAbove !== null && subtotal >= freeAbove) {
    delivery = 0;
    freeReason = 'threshold';
  } else {
    deliveryDiscount = rule?.discountType === 'delivery_rs' ? Math.min(Math.round(value), charge) : 0;
    delivery = charge - deliveryDiscount;
  }

  return {
    delivery,
    baseDelivery: method === 'express' ? EXPRESS_DELIVERY_FEE : charge,
    freeReason,
    freeAbove,
    deliveryDiscount,
    orderDiscount,
    orderDiscountLabel,
    total: Math.max(0, subtotal - orderDiscount) + delivery,
    rule,
  };
}

/** True when some city gets a different deal from the default — cart/bag can only estimate */
export function hasCityOffers(settings: Pick<StoreSettings, 'city_delivery_rules'>): boolean {
  return normalizeCityRules(settings.city_delivery_rules).length > 0;
}
