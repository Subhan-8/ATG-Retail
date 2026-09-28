'use client';

import React from 'react';
import { Heart } from 'lucide-react';
import { useWishlistStore } from '@/store';
import { Product } from '@/types';
import { cn } from '@/lib/utils';

interface WishlistButtonProps {
  product: Product;
  className?: string;
  size?: number;
}

export function WishlistButton({ product, className, size = 18 }: WishlistButtonProps) {
  const { toggleWishlist, isInWishlist } = useWishlistStore();
  const active = isInWishlist(product.id);

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWishlist(product);
  };

  return (
    <button
      onClick={handleClick}
      aria-label={active ? 'Remove from wishlist' : 'Add to wishlist'}
      className={cn(
        'w-9 h-9 rounded-full flex items-center justify-center transition-all duration-200 cursor-pointer active:scale-85 bg-white/90 backdrop-blur-xs shadow-xs hover:bg-white',
        active ? 'text-[#B36B4F]' : 'text-slate-600 hover:text-slate-900',
        className
      )}
    >
      <Heart
        size={size}
        className={cn(
          'transition-all duration-200',
          active && 'fill-[#B36B4F] stroke-[#B36B4F] scale-110'
        )}
      />
    </button>
  );
}
