-- Migration: order alerts sent by the website (work even when the desktop app is off)
-- Run this once in your Supabase SQL Editor (Dashboard -> SQL Editor). Safe to re-run.
--
-- The desktop app copies its Email Settings and WhatsApp Settings → "Website alerts (CallMeBot)"
-- into shop_notify_settings. The website reads them to email / WhatsApp the shop when a checkout
-- hold starts and when an order is placed.
--
-- PRIVATE: RLS is on and there are NO policies, so the public (anon) key cannot read this table
-- (it holds the SMTP app password and the CallMeBot key). Only the service role can.

CREATE TABLE IF NOT EXISTS public.shop_notify_settings (
  id               INTEGER PRIMARY KEY DEFAULT 1,
  smtp_host        TEXT,
  smtp_port        INTEGER,
  smtp_secure      BOOLEAN DEFAULT FALSE,
  smtp_user        TEXT,
  smtp_pass        TEXT,
  sender_name      TEXT,
  recipient_email  TEXT,
  callmebot_phone  TEXT,
  callmebot_apikey TEXT,
  shop_name        TEXT,
  updated_at       TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT shop_notify_settings_single_row CHECK (id = 1)
);

ALTER TABLE public.shop_notify_settings ENABLE ROW LEVEL SECURITY;
-- Intentionally no policies.

-- Which alerts the website already sent for an order ('email', 'whatsapp' or 'email,whatsapp').
-- The desktop app skips those so nothing arrives twice.
ALTER TABLE public.web_orders ADD COLUMN IF NOT EXISTS web_alerts TEXT;
