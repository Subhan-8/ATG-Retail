import type { CartItem } from '@/types';

/** "Size M · Design C" — the shopper-facing description of a cart line's option. */
export function cartItemOptionText(item: Pick<CartItem, 'size' | 'variantLabel' | 'color'>): string {
  // Older saved bags stored "Variant C" / "Standard"; normalise to the current wording
  const raw = (item.variantLabel || item.color || '').replace(/^(variant|design)\s+/i, '').trim();
  const design = raw && raw.toLowerCase() !== 'standard' ? `Design ${raw}` : '';
  return [item.size && `Size ${item.size}`, design].filter(Boolean).join(' · ');
}
