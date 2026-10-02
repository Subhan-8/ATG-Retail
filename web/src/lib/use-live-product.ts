'use client';

import { useMemo } from 'react';
import { Product } from '@/types';
import { stockKey, useLiveStockStore } from '@/store';
import { visibleImages } from '@/lib/product-images';

/**
 * Overlays live stock (from LiveStockSync) onto a server-rendered product.
 * Sold-out variants are kept with stock 0 (and their own photos are removed);
 * `inStock` is recomputed so listings can hide products that sold out after render.
 */
export function useLiveProduct(product: Product): Product {
  const stock = useLiveStockStore((s) => s.stock);

  return useMemo(() => {
    let changed = false;
    const variants = product.variants.map((v) => {
      const live = stock[stockKey(v.itemCode || v.sku)];
      if (typeof live !== 'number' || live === v.stock) return v;
      changed = true;
      return { ...v, stock: live };
    });
    if (!changed) return product;
    // A design that just sold out also loses its photos
    return { ...product, variants, images: visibleImages(product.images, variants), inStock: variants.some((v) => v.stock > 0) };
  }, [product, stock]);
}
