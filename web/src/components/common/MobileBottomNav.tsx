'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, LayoutGrid, Heart, ShoppingBag } from 'lucide-react';
import { useCartStore, useWishlistStore } from '@/store';
import { cn } from '@/lib/utils';
import { useHydrated } from '@/lib/use-hydrated';

// Pages with their own bottom action bar (Add to bag / Checkout / Pay) — two stacked bars
// would eat a third of a small phone screen.
const HIDDEN_ON = ['/product/', '/checkout', '/cart'];

function Count({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span className="absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full bg-ink text-white text-[10px] font-semibold flex items-center justify-center">
      {n}
    </span>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const { getItemCount, openCart } = useCartStore();
  const { items: wishlistItems } = useWishlistStore();
  const hydrated = useHydrated();

  if (HIDDEN_ON.some((p) => pathname.startsWith(p))) return null;

  const cartCount = hydrated ? getItemCount() : 0;
  const wishlistCount = hydrated ? wishlistItems.length : 0;

  const tab = (active: boolean) =>
    cn('flex flex-col items-center justify-center gap-1 h-full text-[11px]', active ? 'text-ink font-semibold' : 'text-muted');

  return (
    <>
      {/* Reserves space so the fixed bar never covers page content */}
      <div className="h-16 lg:hidden pb-safe" aria-hidden="true" />
      <nav
        className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-canvas/95 backdrop-blur border-t border-line pb-safe"
        aria-label="Primary"
      >
        <div className="grid grid-cols-4 h-16 max-w-md mx-auto">
          <Link href="/" className={tab(pathname === '/')}>
            <Home size={21} strokeWidth={pathname === '/' ? 2 : 1.6} />
            Home
          </Link>
          <Link href="/shop" className={tab(pathname.startsWith('/shop'))}>
            <LayoutGrid size={21} strokeWidth={pathname.startsWith('/shop') ? 2 : 1.6} />
            Shop
          </Link>
          <Link href="/wishlist" className={tab(pathname === '/wishlist')}>
            <span className="relative">
              <Heart size={21} strokeWidth={pathname === '/wishlist' ? 2 : 1.6} />
              <Count n={wishlistCount} />
            </span>
            Wishlist
          </Link>
          <button onClick={openCart} className={tab(false)}>
            <span className="relative">
              <ShoppingBag size={21} strokeWidth={1.6} />
              <Count n={cartCount} />
            </span>
            Bag
          </button>
        </div>
      </nav>
    </>
  );
}
