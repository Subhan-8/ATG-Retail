-- Migration: website order confirmation codes
-- Run this once in your Supabase SQL Editor (Dashboard -> SQL Editor). Safe to re-run.
--
-- When the desktop imports a website order as an invoice it generates a confirmation
-- code (electron/order-code.js), saves it on the sale, and keeps a copy here.

ALTER TABLE public.web_orders ADD COLUMN IF NOT EXISTS confirmation_code TEXT;
