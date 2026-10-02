/**
 * Hides photos of designs that have sold out.
 *
 * A photo is kept when no variant owns it (main / general photos) or when at least one
 * in-stock variant owns it. A photo owned only by sold-out variants is dropped.
 * "Owns" means the variant's own uploaded photo (ProductVariant.imageUrl), never the main
 * photo a variant falls back to — otherwise one sold-out design could remove the main shot.
 */
export function visibleImages(
  images: string[],
  variants: { imageUrl?: string | null; stock: number }[]
): string[] {
  const kept = images.filter((src) => {
    const owners = variants.filter((v) => v.imageUrl === src);
    return owners.length === 0 || owners.some((v) => v.stock > 0);
  });
  // Keep at least one photo (the product itself is hidden once fully sold out)
  return kept.length > 0 ? kept : images.slice(0, 1);
}
