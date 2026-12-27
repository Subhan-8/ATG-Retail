-- Migration: temporary Coming Soon / maintenance mode for the website
-- Run this once in your Supabase SQL Editor (Dashboard -> SQL Editor). Safe to re-run.
--
-- Desktop app -> Store Settings -> Website Status -> "Coming Soon Mode".
-- When enabled, visitors only see the "Coming Soon — Try again later" page and the
-- original website is not rendered until you turn this off and save again.

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS coming_soon_mode BOOLEAN NOT NULL DEFAULT FALSE;
