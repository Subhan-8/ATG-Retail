'use client';

import React from 'react';
import { Heart } from 'lucide-react';
import { useWishlistStore } from '@/store';
import { Product } from '@/types';
import { cn } from '@/lib/utils';
import { useHydrated } from '@/lib/use-hydrated';

interface WishlistButtonProps {
  product: Product;
  className?: string;
  size?: number;
}

export function WishlistButton({ product, className, size = 18 }: WishlistButtonProps) {
  const { toggleWishlist, isInWishlist } = useWishlistStore();
  const hydrated = useHydrated();
  const active = hydrated && isInWishlist(product.id);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleWishlist(product);
      }}
      aria-label={active ? 'Remove from wishlist' : 'Save to wishlist'}
      aria-pressed={active}
      className={cn('w-11 h-11 flex items-center justify-center', className)}
    >
      <span className="w-8 h-8 rounded-full bg-canvas/90 flex items-center justify-center">
        <Heart size={size - 2} strokeWidth={1.7} className={cn(active ? 'fill-ink text-ink' : 'text-ink-soft')} />
      </span>
    </button>
  );
}
