'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Heart, Trash2, ShoppingBag, ArrowRight } from 'lucide-react';
import { useWishlistStore, useCartStore } from '@/store';
import { formatPrice } from '@/lib/utils';
import { MOCK_PRODUCTS } from '@/lib/mock-data';

export default function WishlistPage() {
  const { items, removeItem, clearWishlist } = useWishlistStore();
  const { addItem } = useCartStore();

  const handleMoveToBag = (productId: string, name: string) => {
    const fullProduct = MOCK_PRODUCTS.find((p) => p.id === productId);
    if (fullProduct) {
      const defaultSize = fullProduct.sizes[0] || 'Standard';
      const defaultVariant = fullProduct.variants[0];
      addItem(fullProduct, defaultSize, defaultVariant?.label || 'Standard', 1, defaultVariant);
      removeItem(productId);
    }
  };

  return (
    <div className="bg-[#FAF8F5] min-h-screen py-6 sm:py-10 pb-28 md:pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-1.5 text-xs text-stone-500 mb-4">
          <Link href="/" className="hover:text-stone-900 transition-colors">
            Home
          </Link>
          <span>/</span>
          <span className="text-stone-900 font-medium">Saved Pieces</span>
        </nav>

        <div className="flex items-baseline justify-between mb-6 pb-4 border-b border-stone-200">
          <div>
            <h1 className="text-2xl sm:text-3xl font-serif text-stone-900 tracking-tight">
              Your Saved Wishlist
            </h1>
            <p className="text-xs sm:text-sm text-stone-500 mt-1">
              Curate your favorite heirlooms and timeless silhouettes.
            </p>
          </div>
          {items.length > 0 && (
            <button
              onClick={clearWishlist}
              className="text-xs text-stone-500 hover:text-rose-600 transition-colors"
            >
              Clear all
            </button>
          )}
        </div>

        {items.length === 0 ? (
          /* Empty Wishlist State */
          <div className="bg-white rounded-3xl border border-stone-200 p-8 sm:p-14 text-center max-w-lg mx-auto shadow-xs my-8">
            <div className="w-16 h-16 rounded-full bg-stone-100 flex items-center justify-center mx-auto mb-4 text-stone-400">
              <Heart size={28} />
            </div>
            <h2 className="text-xl font-serif text-stone-900 font-medium">
              Your wishlist is waiting for something special
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-2 max-w-xs mx-auto leading-relaxed">
              Save pieces you love as you explore our bespoke linen kurtas and heirloom dresses.
            </p>
            <div className="mt-6">
              <Link
                href="/shop"
                className="inline-flex items-center justify-center px-6 py-3 rounded-xl bg-stone-900 text-white text-xs font-semibold uppercase tracking-wider hover:bg-stone-800 transition-colors"
              >
                <span>Explore Collection</span>
                <ArrowRight size={14} className="ml-2" />
              </Link>
            </div>
          </div>
        ) : (
          /* Wishlist Grid */
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
            {items.map((item) => (
              <div
                key={item.productId}
                className="bg-white rounded-2xl border border-stone-200 overflow-hidden shadow-xs flex flex-col group"
              >
                {/* Image */}
                <div className="relative aspect-[3/4] w-full bg-[#F8F6F2] overflow-hidden p-2">
                  <Link href={`/product/${item.slug}`} className="block relative w-full h-full">
                    <Image
                      src={item.image}
                      alt={item.name}
                      fill
                      className="object-contain group-hover:scale-105 transition-transform duration-300"
                    />
                  </Link>

                  <button
                    onClick={() => removeItem(item.productId)}
                    className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/90 backdrop-blur-xs flex items-center justify-center text-stone-500 hover:text-rose-600 transition-colors shadow-sm"
                    aria-label="Remove from wishlist"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>

                {/* Info */}
                <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold block">
                      {item.category}
                    </span>
                    <Link
                      href={`/product/${item.slug}`}
                      className="text-xs sm:text-sm font-semibold text-stone-900 hover:text-amber-800 transition-colors line-clamp-1 mt-0.5"
                    >
                      {item.name}
                    </Link>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="text-xs sm:text-sm font-bold text-stone-900">
                        {formatPrice(item.price)}
                      </span>
                      {item.compareAtPrice && item.compareAtPrice > item.price && (
                        <span className="text-[10px] sm:text-xs text-stone-400 line-through">
                          {formatPrice(item.compareAtPrice)}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={() => handleMoveToBag(item.productId, item.name)}
                    className="w-full py-2.5 px-3 rounded-xl bg-stone-900 text-white text-[11px] font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 hover:bg-stone-800 transition-colors cursor-pointer"
                  >
                    <ShoppingBag size={13} />
                    <span>Move to Bag</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
