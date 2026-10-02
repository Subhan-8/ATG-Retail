'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Plus, Check } from 'lucide-react';
import { Product } from '@/types';
import { Badge } from '@/components/ui/Badge';
import { WishlistButton } from '@/components/common/WishlistButton';
import { RatingStars } from '@/components/common/RatingStars';
import { useCartStore } from '@/store';
import { formatPrice } from '@/lib/utils';
import { useLiveProduct } from '@/lib/use-live-product';

interface ProductCardProps {
  product: Product;
  priority?: boolean;
}

export function ProductCard({ product: initialProduct, priority = false }: ProductCardProps) {
  const product = useLiveProduct(initialProduct);
  const { addItem } = useCartStore();
  const [quickSizeOpen, setQuickSizeOpen] = useState(false);
  const [addedAnimation, setAddedAnimation] = useState(false);

  const totalStock = product.variants.reduce((sum, v) => sum + (v.stock || 0), 0);
  const isOutOfStock = !product.inStock || totalStock === 0;
  const isLowStock = totalStock > 0 && totalStock <= 3;

  const handleQuickAdd = (e: React.MouseEvent, size: string, variant?: import('@/types').ProductVariant) => {
    e.preventDefault();
    e.stopPropagation();
    addItem(product, size, variant?.label || 'Standard', 1, variant);
    setQuickSizeOpen(false);
    setAddedAnimation(true);
    setTimeout(() => setAddedAnimation(false), 1500);
  };

  // Sold out since the page was rendered (in-store sale or online hold): drop it from listings live
  if (isOutOfStock) return null;

  return (
    <div className="group relative bg-white rounded-2xl overflow-hidden border border-[#EBE6DE] hover:border-slate-300 hover:shadow-md transition-all duration-300 flex flex-col">
      {/* Image Container: 3:4 Aspect Ratio, object-contain prevents cutting off garment edges */}
      <div className="relative w-full aspect-[3/4] bg-[#F7F5F0] overflow-hidden block">
        <Link href={`/product/${product.slug}`} className="absolute inset-0 block p-2" aria-label={product.name}>
          <Image
            src={product.images[0] || '/placeholder-clothing.svg'}
            alt={product.name}
            fill
            priority={priority}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className="object-contain object-center group-hover:scale-105 transition-transform duration-500 ease-out"
          />
        </Link>

        {/* Top Badges */}
        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 items-start z-10 pointer-events-none">
          {product.itemNo && (
            <span className="text-[10px] bg-slate-900/90 text-white font-mono font-bold px-1.5 py-0.5 rounded shadow-xs tracking-wider">
              #{product.itemNo}
            </span>
          )}
          {product.discount && product.discount > 0 ? (
            <Badge variant="sale">-{product.discount}%</Badge>
          ) : product.isNew ? (
            <Badge variant="new">NEW</Badge>
          ) : null}

          {isOutOfStock ? (
            <Badge variant="sold-out">SOLD OUT</Badge>
          ) : isLowStock ? (
            <Badge variant="low-stock">ONLY {totalStock} LEFT</Badge>
          ) : null}
        </div>

        {/* Wishlist Button */}
        <div className="absolute top-2.5 right-2.5 z-10">
          <WishlistButton product={product} />
        </div>

        {/* Quick Size Sheet Trigger on Desktop & Mobile */}
        {!isOutOfStock && (
          <div className="absolute bottom-2.5 right-2.5 z-10">
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setQuickSizeOpen(!quickSizeOpen);
              }}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/95 backdrop-blur-xs text-slate-800 flex items-center justify-center shadow-md hover:bg-slate-900 hover:text-white active:scale-90 transition-all cursor-pointer"
              aria-label="Quick select size"
            >
              {addedAnimation ? <Check size={16} className="text-[#388E3C]" /> : <Plus size={16} strokeWidth={2.2} />}
            </button>
          </div>
        )}

        {/* Quick Size Flyout Overlay with Respective Variants */}
        {quickSizeOpen && (
          <div
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            className="absolute inset-x-2 bottom-2 bg-white/98 backdrop-blur-md rounded-xl p-3 shadow-xl z-20 animate-scale-in max-h-56 overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-2">
              <p className="text-[11px] font-bold text-slate-800 uppercase tracking-wider">
                Select Size & Variant:
              </p>
              <button
                onClick={() => setQuickSizeOpen(false)}
                className="text-[11px] text-slate-400 hover:text-slate-800"
              >
                ✕
              </button>
            </div>
            <div className="space-y-2">
              {product.sizes.map((sz) => {
                const sizeVariants = product.variants.filter((v) => v.size.toLowerCase() === sz.toLowerCase());
                return (
                  <div key={sz} className="border-b border-slate-100 last:border-b-0 pb-1.5 last:pb-0">
                    <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                      Size {sz}
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {sizeVariants.length > 0 ? (
                        sizeVariants.map((v) => (
                          <button
                            key={v.id}
                            disabled={v.stock <= 0}
                            onClick={(e) => handleQuickAdd(e, sz, v)}
                            className="py-1 px-2 text-center text-xs font-semibold rounded-md border border-[#E5E0D8] bg-white hover:bg-slate-900 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                          >
                            {v.label ? `Var ${v.label}` : sz}
                            {v.itemCode && (
                              <span className="text-[9px] opacity-70 ml-1 font-mono">({v.itemCode})</span>
                            )}
                          </button>
                        ))
                      ) : (
                        <button
                          onClick={(e) => handleQuickAdd(e, sz)}
                          className="py-1 px-2 text-center text-xs font-semibold rounded-md border border-[#E5E0D8] bg-white hover:bg-slate-900 hover:text-white transition-colors cursor-pointer"
                        >
                          {sz}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Card Info Details */}
      <div className="p-3 sm:p-4 flex flex-col flex-1 justify-between">
        <div>
          {/* Category & Item Code indicators (Color dots removed as ATG uses variant codes) */}
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] tracking-wider uppercase font-semibold text-[#B36B4F]">
              {product.posCategory || product.category}
            </span>
            {product.itemNo && (
              <span className="text-[10px] font-mono font-medium text-slate-500">
                Code: {product.itemNo}
              </span>
            )}
          </div>

          {/* Product Name */}
          <Link href={`/product/${product.slug}`} className="block group-hover:text-slate-700 transition-colors">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900 line-clamp-2 leading-snug">
              {product.name}
            </h3>
          </Link>

          {/* Rating */}
          {product.reviewCount > 0 && (
            <div className="mt-1.5 flex items-center gap-1.5">
              <RatingStars rating={product.rating} count={product.reviewCount} size={11} />
            </div>
          )}
        </div>

        {/* Price Row */}
        <div className="mt-3 pt-2 border-t border-slate-100 flex items-baseline justify-between">
          <div className="flex items-baseline gap-2">
            <span className="text-sm sm:text-base font-bold text-slate-900">
              {formatPrice(product.price)}
            </span>
            {product.compareAtPrice && product.compareAtPrice > product.price && (
              <span className="text-[11px] sm:text-xs text-slate-400 line-through">
                {formatPrice(product.compareAtPrice)}
              </span>
            )}
          </div>

          {/* Sizes Pill Peek */}
          <span className="hidden sm:inline-block text-[10px] text-slate-400 font-medium">
            {product.sizes[0]} - {product.sizes[product.sizes.length - 1]}
          </span>
        </div>
      </div>
    </div>
  );
}
