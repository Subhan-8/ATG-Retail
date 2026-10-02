-- Migration: Create store_settings table
-- Run this once in your Supabase SQL Editor (Dashboard -> SQL Editor)

CREATE TABLE IF NOT EXISTS store_settings (
  id                      INTEGER PRIMARY KEY DEFAULT 1,
  delivery_charges        NUMERIC  NOT NULL DEFAULT 250,
  free_delivery_threshold NUMERIC  NOT NULL DEFAULT 3000,
  bank_name               TEXT     NOT NULL DEFAULT 'Meezan Bank Limited',
  account_title           TEXT     NOT NULL DEFAULT 'Al-Touheed Garments',
  account_number          TEXT     NOT NULL DEFAULT '',
  iban                    TEXT     NOT NULL DEFAULT '',
  raast_id                TEXT     NOT NULL DEFAULT '',
  branch_name             TEXT     NOT NULL DEFAULT '',
  whatsapp_number         TEXT     NOT NULL DEFAULT '',
  payment_instructions    TEXT     NOT NULL DEFAULT '',
  store_name              TEXT     NOT NULL DEFAULT 'Al-Touheed Garments',
  store_address           TEXT     NOT NULL DEFAULT '',
  store_phone             TEXT     NOT NULL DEFAULT '',
  store_email             TEXT     NOT NULL DEFAULT '',
  store_instagram         TEXT     NOT NULL DEFAULT '',
  store_facebook          TEXT     NOT NULL DEFAULT '',
  updated_at              TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO store_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE store_settings ENABLE ROW LEVEL SECURITY;

-- Postgres has no CREATE POLICY IF NOT EXISTS; guard it so the file is safe to re-run
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'store_settings' AND policyname = 'allow_public_read'
  ) THEN
    CREATE POLICY allow_public_read ON store_settings FOR SELECT USING (true);
  END IF;
END $$;
