-- Migration: live stock on the storefront
-- Run this once in your Supabase SQL Editor (Dashboard -> SQL Editor). Safe to re-run.
--
-- The storefront subscribes to product_variants UPDATEs (LiveStockSync.tsx) so a sale
-- on the desktop POS removes the item from every open browser within ~1 second.

-- 1. Stream product_variants changes over Supabase Realtime
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'product_variants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.product_variants;
  END IF;
END $$;

-- 2. Realtime only delivers rows the browser's anon role may SELECT.
--    Stock levels are public catalogue data, so allow read-only access.
--    Enabling RLS also stops the public anon key from WRITING to this table;
--    the desktop app and the Next.js API routes use the service-role key, which bypasses RLS.
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'product_variants' AND policyname = 'public_read_product_variants'
  ) THEN
    CREATE POLICY public_read_product_variants ON public.product_variants
      FOR SELECT TO anon, authenticated USING (true);
  END IF;
END $$;
