-- Migration: Safepay card payments
-- Run this once in your Supabase SQL Editor (Dashboard -> SQL Editor). Safe to re-run.
--
-- Card orders are created as order_status = 'reserved' (stock held, same as bank transfer)
-- with the Safepay tracker stored here. /api/payments/safepay/return and /webhook find the
-- order by this tracker and flip it to payment_status = 'paid' once Safepay confirms it.
-- stripe_payment_id is NOT reused: the desktop app reads that column as a receipt URL.

ALTER TABLE public.web_orders ADD COLUMN IF NOT EXISTS payment_tracker   TEXT;
ALTER TABLE public.web_orders ADD COLUMN IF NOT EXISTS payment_reference TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS web_orders_payment_tracker_key
  ON public.web_orders (payment_tracker)
  WHERE payment_tracker IS NOT NULL;
