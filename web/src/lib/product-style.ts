/**
 * Season / sleeve style derived from the category set in the desktop app.
 * Categories look like "BOY H/S", "GIRL WTR", "BOY F/S":
 *   H/S → Summer, WTR → Winter, F/S → Full sleeves.
 */
export const STYLE_OPTIONS = [
  { value: 'summer', label: 'Summer', pattern: /(^|[^A-Z])H\s*\/\s*S([^A-Z]|$)/i },
  { value: 'winter', label: 'Winter', pattern: /(^|[^A-Z])WTR([^A-Z]|$)/i },
  { value: 'full-sleeves', label: 'Full sleeves', pattern: /(^|[^A-Z])F\s*\/\s*S([^A-Z]|$)/i },
] as const;

export type ProductStyle = (typeof STYLE_OPTIONS)[number]['value'];

export function productStyle(posCategory?: string | null): ProductStyle | null {
  if (!posCategory) return null;
  return STYLE_OPTIONS.find((o) => o.pattern.test(posCategory))?.value ?? null;
}

export function productStyleLabel(posCategory?: string | null): string | null {
  const style = productStyle(posCategory);
  return STYLE_OPTIONS.find((o) => o.value === style)?.label ?? null;
}
