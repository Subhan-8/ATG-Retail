import { Product, ProductVariant } from '@/types';
import { MOCK_PRODUCTS } from '@/lib/mock-data';
import { getSupabaseAdmin } from '@/lib/supabase';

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

  // Fallback high-fashion editorial imagery based on category
  const fallbackImages =
    gender === 'girls'
      ? ['/atg_girls_banner.jpg', '/girl_dress.jpg']
      : gender === 'baby'
      ? ['/atg_baby_banner.jpg', '/hero_banner.jpg']
      : ['/atg_boys_banner.jpg', '/boy_kurta.jpg'];

  const collectedImages: string[] = [];
  if (mainImageUrl) {
    collectedImages.push(mainImageUrl);
  }
  Object.values(variantImages).forEach((vUrl) => {
    if (vUrl && !collectedImages.includes(vUrl)) {
      collectedImages.push(vUrl);
    }
  });

  const images = collectedImages.length > 0 ? [...collectedImages, ...fallbackImages] : fallbackImages;

  // Clean name: If custom item name was typed in Item Entry, use it. Otherwise, display as it currently does.
  const customTitle = (customItemName || raw.item_name || '').trim();
  const rawTitle = (raw.description || raw.item_no || 'ATG Handcrafted Classic').trim();
  const formattedName = customTitle.length > 0
    ? customTitle
    : (rawTitle.length > 3 ? rawTitle : `ATG ${raw.category || 'Kids'} Piece (${raw.item_no})`);

  // Clean slug
  const slug = `${formattedName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${raw.id}`;

  // Map and deduplicate variants by label / size / item_code
  const seenKeys = new Set<string>();
  const mappedVariants: ProductVariant[] = [];
  for (const v of variants) {
    const key = `${v.label || ''}-${v.size || ''}-${v.item_code || ''}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    const vImg = variantImages[v.label] || variantImages[v.size] || mainImageUrl || null;
    const itemCode = (v.item_code || (raw.item_no ? `${raw.item_no}${v.label || ''}` : '')).trim().toUpperCase();
    mappedVariants.push({
      id: `v-${v.id}`,
      size: (v.size || 'Standard').trim(),
      label: (v.label || '').trim(),
      stock: Math.max(0, v.stock_quantity),
      salePrice: v.sale_rate || raw.sale_rate || 2500,
      sku: itemCode || raw.item_no || '',
      itemCode: itemCode || raw.item_no || '',
      imageUrl: vImg,
    });
  }

  const sizes = mappedVariants.length > 0
    ? Array.from(new Set(mappedVariants.map((v) => v.size)))
    : raw.size_range
    ? raw.size_range.split('-').map((s) => s.trim())
    : ['Standard'];

  const totalStock = mappedVariants.reduce((sum, v) => sum + v.stock, 0);

  return {
    id: `atg-sp-${raw.id}`,
    name: formattedName,
    slug,
    description: `Original garment from Al-Touheed Garments store inventory. Category: ${raw.category || 'Kids Fashion'}, Item Code: ${raw.item_no}, SKU: ${raw.sku}. Tailored for everyday durability and skin-friendly comfort.`,
    category,
    gender,
    ageRange: raw.size_range || '2-8Y',
    price: raw.sale_rate || 1450,
    compareAtPrice: Math.round((raw.sale_rate || 1450) * 1.25),
    discount: 20,
    rating: 4.8,
    reviewCount: 18,
    inStock: totalStock > 0 || mappedVariants.length === 0,
    isNew: true,
    isFeatured: true,
    images,
    colors: [],
    sizes,
    variants: mappedVariants,
    material: 'Breathable Cotton & Linen Fabric',
    careInstructions: [
      'Machine wash gentle cycle cold',
      'Wash inside out with similar colors',
      'Warm iron if needed',
    ],
    features: [
      `Live POS Synchronized Item Code: #${raw.item_no}`,
      `Department: ${raw.category}`,
      'Child-safe tested fabrics',
    ],
    createdAt: raw.created_at || new Date().toISOString(),
    isLivePos: true,
    isLive,
    itemNo: raw.item_no,
    sku: raw.sku,
    posCategory: raw.category,
  };
}

/**
 * Fetches products from Supabase with automatic fallback to curated mock data
 */
export async function getLiveProducts(limit = 1500): Promise<Product[]> {
  try {
    const supabase = getSupabaseAdmin();

    let rawProducts: (SupabaseRawProduct & { product_variants?: SupabaseRawVariant[] })[] = [];

    if (limit > 1000) {
      // Supabase PostgREST default max-rows is 1,000. Fetch batches in parallel to get all 1,363+ items.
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
      console.warn('[SUPABASE] No products found or error, using curated catalog');
      return MOCK_PRODUCTS;
    }

    const liveProducts = rawProducts
      .map((p) => mapSupabaseToProduct(p, p.product_variants || []))
      .filter((p) => p.isLive === true);

    // Merge: Live store inventory + curated editorial designs
    if (liveProducts.length > 0) {
      return [...liveProducts, ...MOCK_PRODUCTS];
    }
    return MOCK_PRODUCTS;
  } catch (err) {
    console.error('[SUPABASE] Failed to fetch live products, falling back to mock:', err);
    return MOCK_PRODUCTS;
  }
}

/**
 * Fetches a single product by slug
 */
export async function getLiveProductBySlug(slug: string): Promise<Product | null> {
  // Check curated catalog first
  const mockFound = MOCK_PRODUCTS.find((p) => p.slug === slug);
  if (mockFound) return mockFound;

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
    if (mapped.isLive !== true) return null;
    return mapped;
  } catch (err) {
    console.error('[SUPABASE] Error fetching product by slug:', err);
    return null;
  }
}
