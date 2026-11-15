/**
 * ============================================================================
 * AUTO SEARCH CONFIGURATION — SIZES & AGE MAPPINGS
 * ============================================================================
 * 
 * WHERE TO EDIT YOUR SIZES:
 * You can customize the age groups and the exact sizes linked to each age below.
 * 
 * 1. BOY SIZES: Edit `BOY_AGE_GROUPS` array below.
 * 2. GIRL SIZES: Edit `GIRL_AGE_GROUPS` array below.
 * 3. NEWBORN SIZES: Edit `NEWBORN_CONFIG` below.
 * 4. AUTO START TIMER: Edit `AUTO_SEARCH_TIMER_SECONDS` (default is 30 seconds).
 * 
 * HOW SIZES ARE MATCHED:
 * - Enter your size numbers or labels in the `sizes` array for each age.
 * - Examples of sizes: ['16', '18'], ['20', '22'], ['2-3Y', '24'], ['S', 'M'], ['Zero', '0'].
 * - The search checks against both individual product sizes and variant sizes/labels.
 * - Matching is case-insensitive (e.g. '2-3y' matches '2-3Y', 's' matches 'S').
 * ============================================================================
 */

export interface AgeGroupConfig {
  /** Unique identifier for the age group */
  id: string;
  /** Label displayed to the customer (e.g. "0 - 1 Year", "2 - 3 Years") */
  label: string;
  /** Subtitle or hint shown on the button (e.g. "Toddler", "Junior") */
  subtitle?: string;
  /**
   * 👉 THE SIZES FOR THIS AGE:
   * Put all size values you use in your inventory for this age group.
   * E.g. ['16', '18'], ['20', '22', '24'], ['S', 'M'], ['2-3Y'], etc.
   */
  sizes: string[];
}

/**
 * ⏱️ AUTO-START TIMER DELAY (IN SECONDS)
 * The Auto Search modal will automatically open after the user has been on the site
 * for this number of seconds.
 */
export const AUTO_SEARCH_TIMER_SECONDS = 30;

/**
 * 👦 BOY AGE & SIZE SETTINGS
 * Edit, add, or adjust sizes for each age group of boys below.
 */
export const BOY_AGE_GROUPS: AgeGroupConfig[] = [
  {
    id: 'boy-0-1y',
    label: '0 - 1 Year',
    subtitle: 'Infant',
    sizes: ['Zero', '0', '1', '14', '16', '0-1Y', '0-12M', '6-12M'],
  },
  {
    id: 'boy-1-2y',
    label: '1 - 2 Years',
    subtitle: 'Toddler',
    sizes: ['1', '2', '16', '18', '1-2', '1-2Y', '12-18M', '18-24M'],
  },
  {
    id: 'boy-2-3y',
    label: '2 - 3 Years',
    subtitle: 'Toddler',
    sizes: ['2', '3', '18', '20', '2-3', '2-3Y'],
  },
  {
    id: 'boy-3-4y',
    label: '3 - 4 Years',
    subtitle: 'Preschool',
    sizes: ['20', '22', '3-4', '3-4Y', 'S'],
  },
  {
    id: 'boy-4-5y',
    label: '4 - 5 Years',
    subtitle: 'Preschool',
    sizes: ['22', '24', '4-5', '4-5Y', 'M'],
  },
  {
    id: 'boy-5-6y',
    label: '5 - 6 Years',
    subtitle: 'Early School',
    sizes: ['24', '26', '5-6', '5-6Y', 'M'],
  },
  {
    id: 'boy-7-8y',
    label: '7 - 8 Years',
    subtitle: 'Junior',
    sizes: ['26', '28', '7-8', '7-8Y', 'L'],
  },
  {
    id: 'boy-9-10y',
    label: '9 - 10 Years',
    subtitle: 'Pre-teen',
    sizes: ['28', '30', '9-10', '9-10Y', 'XL'],
  },
  {
    id: 'boy-11-12y',
    label: '11 - 12 Years',
    subtitle: 'Teen',
    sizes: ['30', '32', '34', '11-12Y', '12-13Y', 'XXL'],
  },
];

/**
 * 👧 GIRL AGE & SIZE SETTINGS
 * Edit, add, or adjust sizes for each age group of girls below.
 */
export const GIRL_AGE_GROUPS: AgeGroupConfig[] = [
  {
    id: 'girl-0-1y',
    label: '0 - 1 Year',
    subtitle: 'Infant',
    sizes: ['Zero', '0', '1', '14', '16', '0-1Y', '0-12M', '6-12M'],
  },
  {
    id: 'girl-1-2y',
    label: '1 - 2 Years',
    subtitle: 'Toddler',
    sizes: ['1', '2', '16', '18', '1-2', '1-2Y', '12-18M', '18-24M'],
  },
  {
    id: 'girl-2-3y',
    label: '2 - 3 Years',
    subtitle: 'Toddler',
    sizes: ['2', '3', '18', '20', '2-3', '2-3Y'],
  },
  {
    id: 'girl-3-4y',
    label: '3 - 4 Years',
    subtitle: 'Preschool',
    sizes: ['20', '22', '3-4', '3-4Y', 'S'],
  },
  {
    id: 'girl-4-5y',
    label: '4 - 5 Years',
    subtitle: 'Preschool',
    sizes: ['22', '24', '4-5', '4-5Y', 'M'],
  },
  {
    id: 'girl-5-6y',
    label: '5 - 6 Years',
    subtitle: 'Early School',
    sizes: ['24', '26', '5-6', '5-6Y', 'M'],
  },
  {
    id: 'girl-7-8y',
    label: '7 - 8 Years',
    subtitle: 'Junior',
    sizes: ['26', '28', '7-8', '7-8Y', 'L'],
  },
  {
    id: 'girl-9-10y',
    label: '9 - 10 Years',
    subtitle: 'Pre-teen',
    sizes: ['28', '30', '32', '9-10', '9-10Y', 'XL'],
  },
  {
    id: 'girl-11-12y',
    label: '11 - 12 Years',
    subtitle: 'Teen',
    sizes: ['30', '32', '34', '11-12Y', '12-13Y', 'XXL'],
  },
];

/**
 * 👶 NEWBORN SETTINGS (No age asked)
 * When newborn is selected, these sizes and category keywords are matched.
 */
export const NEWBORN_CONFIG = {
  label: 'Newborn',
  subtitle: '0 – 6 Months & Baby Essentials',
  sizes: ['0', 'Zero', 'NB', 'Newborn', '0-3M', '3-6M', '0-6M', 'New Born'],
  categories: ['baby', 'new born', 'newborn', 'romper', 'infant'],
};

/**
 * Helper to fetch age groups for a chosen gender
 */
export function getAgeGroupsForGender(gender: 'boy' | 'girl' | 'newborn'): AgeGroupConfig[] {
  if (gender === 'boy') return BOY_AGE_GROUPS;
  if (gender === 'girl') return GIRL_AGE_GROUPS;
  return []; // Newborn skips age selection
}

/**
 * Helper to find an age group by ID
 */
export function findAgeGroup(gender: 'boy' | 'girl' | 'newborn', ageId: string): AgeGroupConfig | undefined {
  const groups = getAgeGroupsForGender(gender);
  return groups.find((g) => g.id === ageId);
}

/**
 * Helper to get the sizes array for a given selection
 */
export function getSizesForSelection(
  gender: 'boy' | 'girl' | 'newborn',
  ageId?: string | null
): string[] {
  if (gender === 'newborn') {
    return NEWBORN_CONFIG.sizes;
  }
  if (!ageId) return [];
  const group = findAgeGroup(gender, ageId);
  return group ? group.sizes : [];
}

/**
 * Helper to normalize string for comparison
 */
function normalize(str?: string | null): string {
  return (str || '').trim().toLowerCase();
}

/**
 * Checks if a product matches the selected gender and sizes.
 */
export function matchesAutoSearch(
  product: {
    category?: string;
    gender?: string;
    posCategory?: string;
    sizes?: string[];
    variants?: { size?: string; label?: string; stock?: number }[];
    ageRange?: string;
    inStock?: boolean;
  },
  gender: 'boy' | 'girl' | 'newborn',
  targetSizes: string[] = []
): boolean {
  const pGender = normalize(product.gender);
  const pCat = normalize(product.category);
  const pPosCat = normalize(product.posCategory);

  // 1. Gender / Category Check
  let genderMatch = false;
  if (gender === 'boy') {
    genderMatch =
      pGender === 'boys' ||
      pGender === 'boy' ||
      pCat === 'boys' ||
      pCat === 'boy' ||
      pPosCat.includes('boy') ||
      pPosCat.includes('kurta');
  } else if (gender === 'girl') {
    genderMatch =
      pGender === 'girls' ||
      pGender === 'girl' ||
      pCat === 'girls' ||
      pCat === 'girl' ||
      pPosCat.includes('girl') ||
      pPosCat.includes('frock');
  } else if (gender === 'newborn') {
    genderMatch =
      pGender === 'baby' ||
      pCat === 'baby' ||
      pPosCat.includes('baby') ||
      pPosCat.includes('new born') ||
      pPosCat.includes('newborn') ||
      pPosCat.includes('romper');
  }

  if (!genderMatch) return false;

  // For newborn: if targetSizes is empty, any newborn item matches
  if (gender === 'newborn' && targetSizes.length === 0) {
    return true;
  }

  // 2. Size Check
  if (targetSizes.length === 0) {
    return true;
  }

  const normalizedTargets = targetSizes.map((s) => normalize(s));

  // Check product.sizes
  const inProductSizes = (product.sizes || []).some((s) =>
    normalizedTargets.includes(normalize(s))
  );
  if (inProductSizes) return true;

  // Check product.variants
  const inVariants = (product.variants || []).some((v) => {
    const vSize = normalize(v.size);
    const vLabel = normalize(v.label);
    return normalizedTargets.includes(vSize) || normalizedTargets.includes(vLabel);
  });
  if (inVariants) return true;

  // Check ageRange
  if (product.ageRange) {
    const pAge = normalize(product.ageRange);
    if (normalizedTargets.some((t) => pAge.includes(t) || t.includes(pAge))) {
      return true;
    }
  }

  // Also for newborn, if it's explicitly in newborn category, count it
  if (gender === 'newborn') {
    if (pPosCat.includes('new born') || pPosCat.includes('newborn') || pCat === 'baby') {
      return true;
    }
  }

  return false;
}
