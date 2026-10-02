'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Product } from '@/types';
import { WishlistButton } from '@/components/common/WishlistButton';
import { formatPrice } from '@/lib/utils';
import { useLiveProduct } from '@/lib/use-live-product';
import { useReveal } from '@/lib/use-reveal';

interface ProductCardProps {
  product: Product;
  priority?: boolean;
  /** Position in the grid, used to stagger the scroll-in animation */
  index?: number;
}

export function ProductCard({ product: initialProduct, priority = false, index = 0 }: ProductCardProps) {
  const product = useLiveProduct(initialProduct);
  const revealRef = useReveal<HTMLAnchorElement>((index % 4) * 70);

  const inStockVariants = product.variants.filter((v) => (v.stock || 0) > 0);
  const totalStock = inStockVariants.reduce((sum, v) => sum + v.stock, 0);

  // Sold out since the page was rendered (in-store sale or online hold): drop it from listings live
  if (!product.inStock || totalStock === 0) return null;

  const sizes = Array.from(new Set(inStockVariants.map((v) => v.size)));
  const prices = inStockVariants.map((v) => v.salePrice).filter(Boolean);
  const minPrice = prices.length ? Math.min(...prices) : product.price;
  const hasRange = prices.length > 1 && Math.max(...prices) > minPrice;

  return (
    <Link ref={revealRef} href={`/product/${product.slug}`} className="group block" aria-label={`${product.name}, ${formatPrice(minPrice)}`}>
      <div className="relative aspect-[4/5] rounded-[var(--radius-card)] overflow-hidden bg-surface">
        <Image
          src={product.images[0] || '/placeholder-clothing.svg'}
          alt={product.name}
          fill
          priority={priority}
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
          className="object-contain transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
        {product.isNew && (
          <span className="absolute top-2 left-2 bg-canvas text-ink text-[10px] font-semibold uppercase tracking-wider px-2 py-1 rounded-full">
            New
          </span>
        )}
        <div className="absolute top-1 right-1">
          <WishlistButton product={product} />
        </div>
      </div>

      <div className="pt-2.5 pb-1 space-y-1">
        <h3 className="text-[13px] sm:text-sm leading-snug line-clamp-2 text-ink">{product.name}</h3>
        <p className="text-[13px] sm:text-sm font-semibold">
          {hasRange && <span className="font-normal text-muted">From </span>}
          {formatPrice(minPrice)}
        </p>
        <p className="text-[12px] text-muted truncate">Sizes {sizes.join(', ')}</p>
      </div>
    </Link>
  );
}
