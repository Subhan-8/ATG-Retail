import { Product } from '@/types';

export interface SmartSearchResult {
  isMatch: boolean;
  score: number;
  highlightReason?: string;
}

// Words that indicate categories or general clothing without specifying a product type
const GENERIC_STOP_WORDS = new Set([
  'clothes',
  'clothing',
  'wear',
  'dress',
  'dresses',
  'collection',
  'items',
  'piece',
  'pieces',
  'stuff',
  'kapray',
  'kapre',
  'kapra',
  'suit',
  'suits',
]);

const SUMMER_KEYWORDS = new Set([
  'summer',
  'summers',
  'garmi',
  'garmiyan',
  'half',
  'h/s',
  'shorts',
  'short',
  'tee',
  't-shirt',
  'tshirt',
  'sleeveless',
  'cotton',
  'lawn',
  'linen',
  'light',
]);

const WINTER_KEYWORDS = new Set([
  'winter',
  'winters',
  'sardi',
  'sardiyan',
  'warm',
  'wtr',
  'jacket',
  'jackets',
  'hoodie',
  'hoodies',
  'sweater',
  'sweaters',
  'sweatshirt',
  'fleece',
  'full',
  'f/s',
  'coat',
  'wool',
  'thermal',
  'zipper',
]);

const BOYS_KEYWORDS = new Set(['boy', 'boys', 'larka', 'beta', 'baba']);
const GIRLS_KEYWORDS = new Set(['girl', 'girls', 'larki', 'beti', 'babi']);
const BABY_KEYWORDS = new Set(['baby', 'babies', 'newborn', 'infant', 'bachay', 'bachi', 'romper']);

/**
 * Intelligent clothing search matcher:
 * Recognizes seasonal terms (summer/winter), gender queries, clothing items, and direct item codes.
 */
export function matchesSmartSearch(product: Product, rawQuery: string): SmartSearchResult {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return { isMatch: true, score: 0 };
  }

  // 1. DIRECT CODE MATCHES (Highest Priority POS & SKU searches)
  const itemNo = (product.itemNo || '').toLowerCase();
  const sku = (product.sku || '').toLowerCase();

  // Exact Item No
  if (itemNo === query) {
    return { isMatch: true, score: 200, highlightReason: `Item #${product.itemNo}` };
  }

  // Exact Variant Code (e.g. 4470A, 4470-A)
  const matchingVariant = product.variants?.find((v) => {
    const vCode = (v.itemCode || v.sku || '').toLowerCase();
    const vLabel = (v.label || '').toLowerCase();
    return vCode === query || (query.length === 1 && vLabel === query);
  });

  if (matchingVariant) {
    return {
      isMatch: true,
      score: 220,
      highlightReason: `Variant ${matchingVariant.itemCode || matchingVariant.label}`,
    };
  }

  // Starts with Item No
  if (itemNo && (itemNo.startsWith(query) || query.startsWith(itemNo))) {
    return { isMatch: true, score: 150, highlightReason: `Item #${product.itemNo}` };
  }

  // 2. TOKEN & INTENT ANALYSIS
  // Split query into words while cleaning punctuation
  const tokens = query
    .split(/[\s,+/_-]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  let hasSummerIntent = false;
  let hasWinterIntent = false;
  let hasBoysIntent = false;
  let hasGirlsIntent = false;
  let hasBabyIntent = false;
  const specificTokens: string[] = [];

  for (const token of tokens) {
    if (SUMMER_KEYWORDS.has(token)) {
      hasSummerIntent = true;
    } else if (WINTER_KEYWORDS.has(token)) {
      hasWinterIntent = true;
    } else if (BOYS_KEYWORDS.has(token)) {
      hasBoysIntent = true;
    } else if (GIRLS_KEYWORDS.has(token)) {
      hasGirlsIntent = true;
    } else if (BABY_KEYWORDS.has(token)) {
      hasBabyIntent = true;
    }

    if (!GENERIC_STOP_WORDS.has(token)) {
      specificTokens.push(token);
    }
  }

  // Extract searchable text from product
  const cat = (product.posCategory || product.category || '').toLowerCase();
  const name = product.name.toLowerCase();
  const desc = product.description.toLowerCase();
  const gender = product.gender.toLowerCase();
  const sizes = (product.sizes || []).map((s) => s.toLowerCase());

  let totalScore = 0;
  let matchedAllIntents = true;

  // 3. EVALUATE GENDER INTENT
  if (hasBoysIntent) {
    const isBoy = gender === 'boys' || cat.includes('boy') || name.includes('boy') || cat.includes('kurta');
    if (!isBoy) matchedAllIntents = false;
    else totalScore += 40;
  }
  if (hasGirlsIntent) {
    const isGirl = gender === 'girls' || cat.includes('girl') || name.includes('girl') || desc.includes('frock');
    if (!isGirl) matchedAllIntents = false;
    else totalScore += 40;
  }
  if (hasBabyIntent) {
    const isBaby = gender === 'baby' || cat.includes('baby') || name.includes('baby') || desc.includes('romper');
    if (!isBaby) matchedAllIntents = false;
    else totalScore += 40;
  }

  // 4. EVALUATE SEASONAL INTENT (Summer vs Winter queries like "summer clothes")
  if (hasSummerIntent) {
    // Summer piece indicator:
    // - posCategory has "H/S" (Half Sleeve)
    // - name/description has "shorts", "shirt", "t-shirt", "summer", "half", "lawn", "cotton"
    // - OR item is NOT an explicit heavy winter piece (WTR)
    const isSummerPiece =
      cat.includes('h/s') ||
      cat.includes('summer') ||
      name.includes('shorts') ||
      name.includes('half') ||
      name.includes('t-shirt') ||
      name.includes('shirt') ||
      desc.includes('shorts') ||
      desc.includes('summer') ||
      desc.includes('cotton') ||
      (!cat.includes('wtr') && !name.includes('jacket') && !name.includes('hoodie'));

    if (isSummerPiece) {
      totalScore += 50;
    } else {
      matchedAllIntents = false;
    }
  }

  if (hasWinterIntent) {
    // Winter piece indicator:
    // - posCategory has "WTR" (Winter) or "F/S" (Full Sleeve)
    // - name/description has "winter", "jacket", "hoodie", "sweater", "fleece", "warm", "coat"
    const isWinterPiece =
      cat.includes('wtr') ||
      cat.includes('winter') ||
      cat.includes('f/s') ||
      name.includes('winter') ||
      name.includes('jacket') ||
      name.includes('hoodie') ||
      name.includes('sweater') ||
      name.includes('coat') ||
      desc.includes('winter') ||
      desc.includes('jacket') ||
      desc.includes('warm') ||
      desc.includes('fleece');

    if (isWinterPiece) {
      totalScore += 50;
    } else {
      matchedAllIntents = false;
    }
  }

  // 5. EVALUATE SPECIFIC REMAINING TOKENS
  // If specific tokens exist (e.g. "shorts", "kurta", "zain", "linen", "4470"), check matches
  const nonIntentTokens = specificTokens.filter(
    (t) =>
      !SUMMER_KEYWORDS.has(t) &&
      !WINTER_KEYWORDS.has(t) &&
      !BOYS_KEYWORDS.has(t) &&
      !GIRLS_KEYWORDS.has(t) &&
      !BABY_KEYWORDS.has(t)
  );

  for (const token of nonIntentTokens) {
    const inName = name.includes(token);
    const inCat = cat.includes(token);
    const inDesc = desc.includes(token);
    const inItemNo = itemNo.includes(token);
    const inSku = sku.includes(token);
    const inSizes = sizes.some((s) => s === token || s.includes(token));

    if (inName) totalScore += 35;
    else if (inCat) totalScore += 25;
    else if (inItemNo || inSku) totalScore += 45;
    else if (inDesc) totalScore += 15;
    else if (inSizes) totalScore += 20;
    else {
      // Token didn't match anywhere
      matchedAllIntents = false;
    }
  }

  // If query only consisted of intents (e.g. "summer clothes", "boys winter", "winter wear")
  // and all intents matched, it is a valid match!
  if (matchedAllIntents && (hasSummerIntent || hasWinterIntent || hasBoysIntent || hasGirlsIntent || hasBabyIntent || nonIntentTokens.length > 0)) {
    return {
      isMatch: true,
      score: totalScore + 10,
    };
  }

  // Fallback direct substring check for entire query
  if (name.includes(query) || cat.includes(query) || desc.includes(query)) {
    return {
      isMatch: true,
      score: 30,
    };
  }

  return { isMatch: false, score: 0 };
}
