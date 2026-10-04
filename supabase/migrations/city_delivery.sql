-- Migration: delivery offers by city
-- Run this once in your Supabase SQL Editor (Dashboard -> SQL Editor). Safe to re-run.
--
-- Desktop app → Store Settings → Delivery → "City offers" (e.g. free delivery in Lahore, a
-- different free-delivery amount or a discount for another city). The website applies a
-- city's offer only when the customer selects that city at checkout.
-- Until this is run, the website uses the single delivery charge / free-delivery amount.

ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS city_delivery_rules JSONB NOT NULL DEFAULT '[]'::jsonb;

-- The delivery charge and discount each website order was placed with (shown on the desktop)
ALTER TABLE public.web_orders ADD COLUMN IF NOT EXISTS delivery_fee    NUMERIC;
ALTER TABLE public.web_orders ADD COLUMN IF NOT EXISTS discount_amount NUMERIC;
