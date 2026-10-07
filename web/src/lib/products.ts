import { Product, ProductVariant } from '@/types';
import { getSupabaseAdmin } from '@/lib/supabase';
import { visibleImages } from '@/lib/product-images';

export interface SupabaseRawProduct {
  id: number;
  item_no: string;
  sku: string;
  description: string;
  item_name?: string | null;
  sale_rate: number;
  category: string;
  sizing: string;
  packing_quantity: number;
  size_range: string;
  photo_path: string | null;
  image_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupabaseRawVariant {
  id: number;
  product_id: number;
  size: string;
  label: string;
  value: string;
  sale_rate: number;
  position: number;
  item_code: string;
  stock_quantity: number;
  updated_at: string;
}

/**
 * Maps raw Supabase database rows into the clean ATG Kids Product interface
 */
export function mapSupabaseToProduct(
  raw: SupabaseRawProduct,
  variants: SupabaseRawVariant[] = []
): Product {
  const catLower = (raw.category || '').toLowerCase();
  const descLower = (raw.description || '').toLowerCase();

  let gender: 'boys' | 'girls' | 'baby' | 'unisex' = 'boys';
  let category: 'boys' | 'girls' | 'baby' | 'sale' = 'boys';

  if (catLower.includes('girl') || descLower.includes('girl') || descLower.includes('frock')) {
    gender = 'girls';
    category = 'girls';
  } else if (catLower.includes('baby') || catLower.includes('newborn') || descLower.includes('romper')) {
    gender = 'baby';
    category = 'baby';
  } else {
    gender = 'boys';
    category = 'boys';
  }

  // Parse image_url payload (could be plain string URL or structured JSON with name, main, variants, is_live)
  let customItemName: string | null = null;
  let mainImageUrl: string | null = null;
  let variantImages: Record<string, string> = {};
  // Extra photos / videos added in the desktop app (New Item → "More photos & videos")
  let gallery: { type?: string; url?: string }[] = [];
  let isLive = false; // Items are NOT live by default unless explicitly published

  if (raw.image_url) {
    const trimmed = raw.image_url.trim();
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (typeof parsed === 'object' && parsed !== null) {
          customItemName = parsed.name || null;
          mainImageUrl = parsed.main || null;
          variantImages = parsed.variants || {};
          gallery = Array.isArray(parsed.gallery) ? parsed.gallery : [];
          if (parsed.is_live !== undefined) {
            isLive = Boolean(parsed.is_live);
          }
        }
      } catch {
        mainImageUrl = raw.image_url;
      }
    } else {
      mainImageUrl = raw.image_url;
    }
  }

  if (!mainImageUrl && raw.photo_path && (raw.photo_path.startsWith('http://') || raw.photo_path.startsWith('https://'))) {
    mainImageUrl = raw.photo_path;
  }

  if (!mainImageUrl && Object.values(variantImages).length > 0) {
    mainImageUrl = variantImages['A'] || Object.values(variantImages)[0];
  }

  const isPhotoUrl = (u: unknown): u is string =>
    typeof u === 'string' && /^https?:\/\//.test(u) && !u.includes('banner') && !u.includes('unsplash');
  const collectedImages: string[] = [];
  if (mainImageUrl && !mainImageUrl.includes('banner') && !mainImageUrl.includes('unsplash')) {
    collectedImages.push(mainImageUrl);
  }
  // Gallery photos follow the main photo; videos are shown after all photos
  gallery.forEach((g) => {
    if (g.type !== 'video' && isPhotoUrl(g.url) && !collectedImages.includes(g.url)) collectedImages.push(g.url);
  });
  const videos = gallery
    .filter((g) => g.type === 'video' && typeof g.url === 'string' && /^https?:\/\//.test(g.url))
    .map((g) => g.url as string);
  Object.values(variantImages).forEach((vUrl) => {
    if (vUrl && !vUrl.includes('banner') && !vUrl.includes('unsplash') && !collectedImages.includes(vUrl)) {
      collectedImages.push(vUrl);
    }
  });

  // A variant's OWN photo (not the main photo it falls back to). Used to hide photos of
  // designs that have sold out, and to let a gallery swipe select the design it shows.
  const ownImage = (v: SupabaseRawVariant): string | null => variantImages[v.label] || variantImages[v.size] || null;

  // Only real photos uploaded for this piece — strictly no mock banners or stock photos —
  // and none that belong only to sold-out designs
  const images = visibleImages(
    collectedImages,
    variants.map((v) => ({ imageUrl: ownImage(v), stock: v.stock_quantity || 0 }))
  );

  // Clean name: If custom item name was typed in Item Entry, use it. Otherwise, display as it currently does.
  const customTitle = (customItemName || raw.item_name || '').trim();
  const rawTitle = (raw.description || raw.item_no || 'ATG Handcrafted Classic').trim();
  const formattedName = customTitle.length > 0
    ? customTitle
    : (rawTitle.length > 3 ? rawTitle : `ATG ${raw.category || 'Kids'} Piece (${raw.item_no})`);

  // Clean slug
  const slug = `${formattedName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${raw.id}`;

  // Only in-stock variants WITH THEIR OWN PHOTO are offered (the desktop also only pushes those,
  // see syncSingleProduct in electron/cloud-sync.js)
  const inStockRawVariants = variants.filter((v) => (v.stock_quantity || 0) > 0 && ownImage(v));

  // Map and deduplicate in-stock variants
  const seenKeys = new Set<string>();
  const mappedVariants: ProductVariant[] = [];
  for (const v of inStockRawVariants) {
    const key = `${v.label || ''}-${v.size || ''}-${v.item_code || ''}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    const itemCode = (v.item_code || (raw.item_no ? `${raw.item_no}${v.label || ''}` : '')).trim().toUpperCase();
    mappedVariants.push({
      id: `v-${v.id}`,
      size: (v.size || 'Standard').trim(),
      label: (v.label || '').trim(),
      stock: Math.max(0, v.stock_quantity),
      salePrice: v.sale_rate || raw.sale_rate || 2500,
      sku: itemCode || raw.item_no || '',
      itemCode: itemCode || raw.item_no || '',
      imageUrl: ownImage(v),
    });
  }

  // Sort in-stock variants from smallest size to largest size
  mappedVariants.sort((a, b) => {
    const weightDiff = getSizeWeight(a.size) - getSizeWeight(b.size);
    if (weightDiff !== 0) return weightDiff;
    const priceDiff = a.salePrice - b.salePrice;
    if (priceDiff !== 0) return priceDiff;
    return a.label.localeCompare(b.label);
  });

  // Only show sizes that are currently in stock
  const sizes = Array.from(new Set(mappedVariants.map((v) => v.size)));

  const totalStock = mappedVariants.reduce((sum, v) => sum + v.stock, 0);

  // Price must show the price of the smallest in-stock size (not average price)
  const smallestInStockVariant = mappedVariants[0];
  const displayPrice = smallestInStockVariant ? smallestInStockVariant.salePrice : (raw.sale_rate || 1450);
  // "New" = listed in the last 30 days (no invented badges, discounts or fabric claims —
  // the shop has no "was" prices, so none are shown)
  const createdMs = Date.parse(raw.created_at || '');
  const isRecent = Number.isFinite(createdMs) && Date.now() - createdMs < 30 * 24 * 60 * 60 * 1000;

  return {
    id: `atg-sp-${raw.id}`,
    name: formattedName,
    slug,
    description: '',
    category,
    gender,
    ageRange: raw.size_range || '',
    price: displayPrice,
    rating: 0,
    reviewCount: 0,
    inStock: totalStock > 0 && mappedVariants.length > 0,
    isNew: isRecent,
    isFeatured: false,
    images,
    videos,
    colors: [],
    sizes,
    variants: mappedVariants,
    material: '',
    careInstructions: [],
    features: [],
    createdAt: raw.created_at || new Date().toISOString(),
    isLivePos: false, // Standard e-commerce product display
    isLive,
    itemNo: raw.item_no,
    sku: raw.sku,
    posCategory: raw.category,
  };
}

/**
 * Helper to calculate weight for sorting clothing sizes ascending
 */
export function getSizeWeight(sizeStr: string): number {
  if (!sizeStr) return 999;
  const s = sizeStr.trim().toLowerCase();
  if (s === 'zero' || s === '0') return 0;
  if (s === 'nb' || s === 'newborn') return 0.5;
  if (s === 'xs') return 40;
  if (s === 's') return 41;
  if (s === 'm') return 42;
  if (s === 'l') return 43;
  if (s === 'xl') return 44;
  if (s === 'xxl' || s === '2xl') return 45;
  if (s === '3xl') return 46;
  const num = parseFloat(s);
  if (!isNaN(num)) return num;
  return 500;
}

/**
 * Fetches only synced products from Supabase (strictly no dummy items)
 */
export async function getLiveProducts(limit = 1500): Promise<Product[]> {
  try {
    const supabase = getSupabaseAdmin();

    let rawProducts: (SupabaseRawProduct & { product_variants?: SupabaseRawVariant[] })[] = [];

    if (limit > 1000) {
      // Supabase PostgREST default max-rows is 1,000. Fetch batches in parallel.
      const [batch1, batch2] = await Promise.all([
        supabase
          .from('products')
          .select('*, product_variants(*)')
          .order('id', { ascending: false })
          .range(0, 999),
        supabase
          .from('products')
          .select('*, product_variants(*)')
          .order('id', { ascending: false })
          .range(1000, 1999),
      ]);

      const list1 = batch1.data || [];
      const list2 = batch2.data || [];
      rawProducts = [...list1, ...list2];
    } else {
      const { data, error } = await supabase
        .from('products')
        .select('*, product_variants(*)')
        .order('id', { ascending: false })
        .limit(limit);

      if (!error && data) {
        rawProducts = data;
      }
    }

    if (!rawProducts || rawProducts.length === 0) {
      console.warn('[SUPABASE] No products found in database');
      return [];
    }

    // Only pieces published from the desktop (is_live) with real images and in-stock photo'd variants
    const liveProducts = rawProducts
      .map((p) => mapSupabaseToProduct(p, p.product_variants || []))
      .filter((p) => p.isLive && p.images.length > 0 && p.inStock && p.variants.length > 0);

    return liveProducts;
  } catch (err) {
    console.error('[SUPABASE] Failed to fetch live products:', err);
    return [];
  }
}

/**
 * Fetches a single product by slug from Supabase
 */
export async function getLiveProductBySlug(slug: string): Promise<Product | null> {
  try {
    const idMatch = slug.match(/-(\d+)$/);
    if (!idMatch) return null;

    const productId = parseInt(idMatch[1], 10);
    const supabase = getSupabaseAdmin();

    const { data: productRow, error } = await supabase
      .from('products')
      .select('*')
      .eq('id', productId)
      .single();

    if (error || !productRow) return null;

    const { data: variants } = await supabase
      .from('product_variants')
      .select('*')
      .eq('product_id', productId);

    const mapped = mapSupabaseToProduct(productRow, variants || []);
    // Taken offline in the desktop app (or never published): not on the website
    return mapped.isLive ? mapped : null;
  } catch (err) {
    console.error('[SUPABASE] Error fetching product by slug:', err);
    return null;
  }
}
