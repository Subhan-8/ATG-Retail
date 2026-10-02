-- Migration: short sequential website order numbers (ATG-1, ATG-2, ATG-3 …)
-- Run this once in your Supabase SQL Editor (Dashboard -> SQL Editor). Safe to re-run.
--
-- The website's API routes call next_web_order_number() whenever a checkout creates an
-- order (bank-transfer hold, card payment, or a direct order). A Postgres sequence hands
-- out each number exactly once, even when several customers check out at the same time.
-- A checkout that is abandoned still keeps its number (its order row is marked expired),
-- so numbers can have small gaps.

CREATE SEQUENCE IF NOT EXISTS public.web_order_number_seq START WITH 1 INCREMENT BY 1 MINVALUE 1;

CREATE OR REPLACE FUNCTION public.next_web_order_number()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  candidate TEXT;
BEGIN
  LOOP
    candidate := 'ATG-' || nextval('public.web_order_number_seq');
    -- Skip any number already used by an older order (e.g. the old random ATG-661000 style)
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.web_orders WHERE order_number = candidate);
  END LOOP;
  RETURN candidate;
END;
$$;

-- Only the server (service role) may draw numbers; browsers cannot burn through the sequence
REVOKE ALL ON FUNCTION public.next_web_order_number() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_web_order_number() TO service_role;
