-- Migration: delivery location pin on website orders
-- Run this once in your Supabase SQL Editor (Dashboard -> SQL Editor). Safe to re-run.
--
-- At checkout the customer confirms their delivery spot on a map. The desktop app shows it
-- as an "Open in Maps" button and a QR code on the packing slip.
-- Until this is run, orders still go through and the pin is kept inside shipping_address.

ALTER TABLE public.web_orders ADD COLUMN IF NOT EXISTS delivery_lat DOUBLE PRECISION;
ALTER TABLE public.web_orders ADD COLUMN IF NOT EXISTS delivery_lng DOUBLE PRECISION;
