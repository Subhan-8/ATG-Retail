'use client';

import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Product } from '@/types';
import { ProductCard } from './ProductCard';

interface ProductCarouselProps {
  products: Product[];
  title?: string;
  subtitle?: string;
  viewAllHref?: string;
}

export function ProductCarousel({ products, title, subtitle, viewAllHref }: ProductCarouselProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const scroll = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      const scrollAmount = direction === 'left' ? -320 : 320;
      scrollRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  return (
    <div className="w-full">
      {/* Header with Title & Navigation Arrows */}
      {(title || subtitle) && (
        <div className="flex items-end justify-between mb-4 sm:mb-6">
          <div>
            {subtitle && (
              <span className="text-[10px] tracking-[0.2em] font-semibold text-accent uppercase">
                {subtitle}
              </span>
            )}
            {title && (
              <h2 className="text-xl sm:text-2xl font-bold text-neutral-900 mt-0.5">
                {title}
              </h2>
            )}
          </div>

          <div className="flex items-center gap-2">
            {viewAllHref && (
              <a
                href={viewAllHref}
                className="text-xs font-semibold text-neutral-700 hover:text-neutral-900 underline mr-2 hidden sm:inline-block"
              >
                View Collection
              </a>
            )}
            <button
              onClick={() => scroll('left')}
              className="w-8 h-8 rounded-full border border-neutral-200 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-100 active:scale-90 transition-all cursor-pointer"
              aria-label="Scroll left"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              onClick={() => scroll('right')}
              className="w-8 h-8 rounded-full border border-neutral-200 bg-white flex items-center justify-center text-neutral-700 hover:bg-neutral-100 active:scale-90 transition-all cursor-pointer"
              aria-label="Scroll right"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* Horizontal Touch Scroll Container */}
      <div
        ref={scrollRef}
        className="flex gap-3 sm:gap-5 overflow-x-auto no-scrollbar scroll-smooth snap-x snap-mandatory -mx-4 px-4 sm:mx-0 sm:px-0 pb-2"
      >
        {products.map((product) => (
          <div
            key={product.id}
            className="w-[185px] sm:w-[240px] shrink-0 snap-start"
          >
            <ProductCard product={product} />
          </div>
        ))}
      </div>
    </div>
  );
}
