-- Migration: catalog table for the WhatsApp sales agent (kept in sync by the database itself)
-- Run this once in your Supabase SQL Editor (Dashboard -> SQL Editor). Safe to re-run.
--
-- The agent (D:\projects\MCP\Whatsapp AI) reads a Supabase table by column name. The website's
-- own tables don't fit that: the product name, photos and "live" flag sit inside the
-- products.image_url JSON, and prices are in sale_rate. agent_catalog is a flat copy with the
-- column names the agent recognises, containing exactly what the website sells:
--   * only live products (is_live in the image_url JSON),
--   * only variants with their OWN photo (same rule as the website),
--   * name, link and photos built the same way the website builds them.
--
-- Triggers on products and product_variants refresh the affected row on every write — desktop
-- sync, website checkout holds, stock updates — so the agent's Supabase Realtime subscription
-- sees changes within seconds. A failure here never blocks a product/stock write (it is caught
-- and logged as a warning).
--
-- In the agent: Products → Connect source → Supabase → table "agent_catalog", select "*",
-- the project's anon key. Realtime is enabled for the table below.

-- 1. Safe JSON parse (the image_url column is text)
CREATE OR REPLACE FUNCTION public.atg_try_jsonb(t text) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF t IS NULL OR left(btrim(t), 1) <> '{' THEN
    RETURN NULL;
  END IF;
  RETURN t::jsonb;
EXCEPTION WHEN others THEN
  RETURN NULL;
END $$;

-- 2. The table the agent reads
CREATE TABLE IF NOT EXISTS public.agent_catalog (
  id          BIGINT PRIMARY KEY,               -- products.id
  sku         TEXT,                             -- item no.
  name        TEXT NOT NULL,
  description TEXT,
  category    TEXT,                             -- Summer / Winter / Full sleeves (else the POS category)
  tags        JSONB NOT NULL DEFAULT '[]'::jsonb,  -- e.g. ["Boys","BOY H/S"]
  price       NUMERIC,                          -- lowest in-stock variant price (PKR)
  currency    TEXT NOT NULL DEFAULT 'PKR',
  images      JSONB NOT NULL DEFAULT '[]'::jsonb,  -- photo URLs: main, extra photos, then in-stock variant photos
  videos      JSONB NOT NULL DEFAULT '[]'::jsonb,  -- product video URLs (desktop "More photos & videos")
  variants    JSONB NOT NULL DEFAULT '[]'::jsonb,  -- [{name,size,options:{Design},price,sku,stock,available,image}]
  stock       INTEGER NOT NULL DEFAULT 0,
  available   BOOLEAN NOT NULL DEFAULT FALSE,   -- any variant in stock
  url         TEXT,                             -- product page on the website
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Added after the first version of this file: re-running it adds the column
ALTER TABLE public.agent_catalog ADD COLUMN IF NOT EXISTS videos JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 3. Rebuild one product's row (or remove it when it isn't for sale online)
CREATE OR REPLACE FUNCTION public.refresh_agent_catalog(p_product_id BIGINT) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  -- The live website: used for product links. Change it here if the domain changes.
  site CONSTANT text := 'https://atg-brown.vercel.app';
  p            record;
  meta         jsonb;
  vmap         jsonb;
  live         boolean;
  main_img     text;
  pname        text;
  style        text;
  gender       text;
  v_list       jsonb;
  imgs         jsonb;
  vids         jsonb;
  gal          jsonb;
  min_price    numeric;
  any_price    numeric;
  total_stock  integer;
BEGIN
  SELECT * INTO p FROM products WHERE id = p_product_id;
  IF NOT FOUND THEN
    DELETE FROM agent_catalog WHERE id = p_product_id;
    RETURN;
  END IF;

  meta := atg_try_jsonb(p.image_url);
  live := COALESCE(lower(meta->>'is_live') = 'true', false);
  vmap := CASE WHEN jsonb_typeof(meta->'variants') = 'object' THEN meta->'variants' ELSE '{}'::jsonb END;
  -- Extra photos / videos: [{"type":"image"|"video","url":...}]
  gal  := CASE WHEN jsonb_typeof(meta->'gallery') = 'array' THEN meta->'gallery' ELSE '[]'::jsonb END;

  -- Variants the website sells: only those with their own photo (vmap keyed by label, else size)
  SELECT
    jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'name',      concat_ws(' · ', NULLIF(btrim(v.size), ''), NULLIF(btrim(v.label), '')),
      'size',      NULLIF(btrim(v.size), ''),
      'options',   jsonb_strip_nulls(jsonb_build_object('Design', NULLIF(btrim(v.label), ''))),
      'price',     COALESCE(NULLIF(v.sale_rate, 0), NULLIF(p.sale_rate, 0)),
      'sku',       NULLIF(btrim(v.item_code), ''),
      'stock',     GREATEST(COALESCE(v.stock_quantity, 0), 0),
      'available', COALESCE(v.stock_quantity, 0) > 0,
      'image',     COALESCE(NULLIF(vmap->>v.label, ''), NULLIF(vmap->>v.size, ''))
    )) ORDER BY v.position, v.id),
    MIN(COALESCE(NULLIF(v.sale_rate, 0), NULLIF(p.sale_rate, 0))) FILTER (WHERE COALESCE(v.stock_quantity, 0) > 0),
    MIN(COALESCE(NULLIF(v.sale_rate, 0), NULLIF(p.sale_rate, 0))),
    SUM(GREATEST(COALESCE(v.stock_quantity, 0), 0))
  INTO v_list, min_price, any_price, total_stock
  FROM product_variants v
  WHERE v.product_id = p.id
    AND COALESCE(NULLIF(vmap->>v.label, ''), NULLIF(vmap->>v.size, '')) IS NOT NULL;

  IF NOT live OR v_list IS NULL THEN
    DELETE FROM agent_catalog WHERE id = p.id;
    RETURN;
  END IF;

  -- Main photo: as the website picks it
  main_img := NULLIF(meta->>'main', '');
  IF main_img IS NULL AND p.photo_path ~* '^https?://' THEN
    main_img := p.photo_path;
  END IF;
  IF main_img IS NULL THEN
    main_img := COALESCE(NULLIF(vmap->>'A', ''), (SELECT value FROM jsonb_each_text(vmap) WHERE value <> '' LIMIT 1));
  END IF;
  -- Hide a photo that belongs only to sold-out variants (website: visibleImages)
  IF main_img IS NOT NULL
     AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_list) x WHERE x->>'image' = main_img)
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_list) x WHERE x->>'image' = main_img AND (x->>'available')::boolean) THEN
    main_img := NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(u ORDER BY ord), '[]'::jsonb) INTO imgs
  FROM (
    SELECT DISTINCT ON (u) u, ord
    FROM (
      SELECT main_img AS u, 0::bigint AS ord
      UNION ALL
      SELECT g.value->>'url', g.ordinality
      FROM jsonb_array_elements(gal) WITH ORDINALITY AS g(value, ordinality)
      WHERE COALESCE(g.value->>'type', 'image') <> 'video' AND g.value->>'url' ~* '^https?://'
      UNION ALL
      SELECT x.value->>'image', 1000 + x.ordinality
      FROM jsonb_array_elements(v_list) WITH ORDINALITY AS x(value, ordinality)
      WHERE (x.value->>'available')::boolean
    ) s
    WHERE u IS NOT NULL AND u <> '' AND u !~* '(banner|unsplash)'
    ORDER BY u, ord
  ) d;

  SELECT COALESCE(jsonb_agg(g.value->>'url' ORDER BY g.ordinality), '[]'::jsonb) INTO vids
  FROM jsonb_array_elements(gal) WITH ORDINALITY AS g(value, ordinality)
  WHERE g.value->>'type' = 'video' AND g.value->>'url' ~* '^https?://';

  -- Name: as the website builds it (custom item name, else description / item no.)
  pname := NULLIF(btrim(meta->>'name'), '');
  IF pname IS NULL THEN
    pname := COALESCE(NULLIF(btrim(p.description), ''), NULLIF(btrim(p.item_no), ''), 'ATG Handcrafted Classic');
    IF length(pname) <= 3 THEN
      pname := 'ATG ' || COALESCE(NULLIF(btrim(p.category), ''), 'Kids') || ' Piece (' || COALESCE(p.item_no, '') || ')';
    END IF;
  END IF;

  -- Style from the POS category (web/src/lib/product-style.ts)
  style := CASE
    WHEN p.category ~* '(^|[^A-Z])H\s*/\s*S([^A-Z]|$)' THEN 'Summer'
    WHEN p.category ~* '(^|[^A-Z])WTR([^A-Z]|$)' THEN 'Winter'
    WHEN p.category ~* '(^|[^A-Z])F\s*/\s*S([^A-Z]|$)' THEN 'Full sleeves'
  END;
  -- Department (web/src/lib/products.ts)
  gender := CASE
    WHEN lower(coalesce(p.category, '')) LIKE '%girl%' OR lower(coalesce(p.description, '')) ~ '(girl|frock)' THEN 'Girls'
    WHEN lower(coalesce(p.category, '')) ~ '(baby|newborn)' OR lower(coalesce(p.description, '')) LIKE '%romper%' THEN 'Baby'
    ELSE 'Boys'
  END;

  INSERT INTO agent_catalog AS c (id, sku, name, description, category, tags, price, currency, images, videos, variants, stock, available, url, updated_at)
  VALUES (
    p.id,
    NULLIF(btrim(p.item_no), ''),
    pname,
    NULL,
    COALESCE(style, NULLIF(btrim(p.category), '')),
    -- (the agent merges category into tags, so the style isn't repeated here)
    to_jsonb(array_remove(ARRAY[gender, NULLIF(btrim(p.category), '')], NULL)),
    COALESCE(min_price, any_price),
    'PKR',
    imgs,
    vids,
    v_list,
    COALESCE(total_stock, 0),
    COALESCE(total_stock, 0) > 0,
    site || '/product/' || btrim(regexp_replace(lower(pname), '[^a-z0-9]+', '-', 'g'), '-') || '-' || p.id,
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    sku = EXCLUDED.sku, name = EXCLUDED.name, description = EXCLUDED.description, category = EXCLUDED.category,
    tags = EXCLUDED.tags, price = EXCLUDED.price, currency = EXCLUDED.currency, images = EXCLUDED.images, videos = EXCLUDED.videos,
    variants = EXCLUDED.variants, stock = EXCLUDED.stock, available = EXCLUDED.available, url = EXCLUDED.url,
    updated_at = NOW()
  -- No-op writes (e.g. a bulk re-sync of unchanged products) don't wake the agent up
  WHERE (c.sku, c.name, c.category, c.tags, c.price, c.images, c.videos, c.variants, c.stock, c.available, c.url)
        IS DISTINCT FROM
        (EXCLUDED.sku, EXCLUDED.name, EXCLUDED.category, EXCLUDED.tags, EXCLUDED.price, EXCLUDED.images, EXCLUDED.videos, EXCLUDED.variants, EXCLUDED.stock, EXCLUDED.available, EXCLUDED.url);
END $$;

-- Only the database itself (triggers) and the service role call it
REVOKE EXECUTE ON FUNCTION public.refresh_agent_catalog(BIGINT) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.refresh_agent_catalog(BIGINT) FROM anon, authenticated';
  END IF;
END $$;

-- 4. Triggers: every product / variant write refreshes that product's row
CREATE OR REPLACE FUNCTION public.agent_catalog_on_product() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  BEGIN
    PERFORM refresh_agent_catalog(CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END);
  EXCEPTION WHEN others THEN
    RAISE WARNING 'agent_catalog: refresh failed for product %: %', CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END, SQLERRM;
  END;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.agent_catalog_on_variant() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
      PERFORM refresh_agent_catalog(OLD.product_id);
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') AND (TG_OP = 'INSERT' OR NEW.product_id IS DISTINCT FROM OLD.product_id) THEN
      PERFORM refresh_agent_catalog(NEW.product_id);
    END IF;
  EXCEPTION WHEN others THEN
    RAISE WARNING 'agent_catalog: refresh failed for a variant change: %', SQLERRM;
  END;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS agent_catalog_products ON public.products;
CREATE TRIGGER agent_catalog_products
  AFTER INSERT OR UPDATE OR DELETE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.agent_catalog_on_product();

DROP TRIGGER IF EXISTS agent_catalog_variants ON public.product_variants;
CREATE TRIGGER agent_catalog_variants
  AFTER INSERT OR UPDATE OR DELETE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.agent_catalog_on_variant();

-- 5. Realtime + public read (it is the public catalogue; writes stay service-role only)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'agent_catalog'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_catalog;
  END IF;
END $$;

ALTER TABLE public.agent_catalog ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'agent_catalog' AND policyname = 'public_read_agent_catalog'
  ) THEN
    CREATE POLICY public_read_agent_catalog ON public.agent_catalog FOR SELECT USING (true);
  END IF;
END $$;

-- 6. Fill it now from the current catalogue
SELECT public.refresh_agent_catalog(id) FROM public.products;
