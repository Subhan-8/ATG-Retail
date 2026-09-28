'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, LayoutGrid, Search, Heart, ShoppingBag } from 'lucide-react';
import { useCartStore, useWishlistStore, useSearchStore } from '@/store';
import { cn } from '@/lib/utils';

export function MobileBottomNav() {
  const pathname = usePathname();
  const { getItemCount, openCart } = useCartStore();
  const { items: wishlistItems } = useWishlistStore();
  const { openSearch } = useSearchStore();

  const cartCount = getItemCount();
  const wishlistCount = wishlistItems.length;

  const isHome = pathname === '/';
  const isShop = pathname.startsWith('/shop');
  const isWishlist = pathname === '/wishlist';

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-white/95 backdrop-blur-md border-t border-[#EBE6DE] shadow-lg">
      <div className="grid grid-cols-5 h-16 items-center px-1 max-w-md mx-auto">
        {/* Home */}
        <Link
          href="/"
          className={cn(
            'flex flex-col items-center justify-center h-full space-y-1 transition-colors relative',
            isHome ? 'text-slate-900 font-semibold' : 'text-slate-500 hover:text-slate-800'
          )}
        >
          <Home size={20} strokeWidth={isHome ? 2.3 : 1.8} />
          <span className="text-[10px] tracking-tight">Home</span>
          {isHome && (
            <span className="absolute top-1 w-1 h-1 bg-slate-900 rounded-full" />
          )}
        </Link>

        {/* Shop / Categories */}
        <Link
          href="/shop"
          className={cn(
            'flex flex-col items-center justify-center h-full space-y-1 transition-colors relative',
            isShop ? 'text-slate-900 font-semibold' : 'text-slate-500 hover:text-slate-800'
          )}
        >
          <LayoutGrid size={20} strokeWidth={isShop ? 2.3 : 1.8} />
          <span className="text-[10px] tracking-tight">Shop</span>
          {isShop && (
            <span className="absolute top-1 w-1 h-1 bg-slate-900 rounded-full" />
          )}
        </Link>

        {/* Search */}
        <button
          onClick={openSearch}
          className="flex flex-col items-center justify-center h-full space-y-1 text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
        >
          <Search size={20} strokeWidth={1.8} />
          <span className="text-[10px] tracking-tight">Search</span>
        </button>

        {/* Wishlist */}
        <Link
          href="/wishlist"
          className={cn(
            'flex flex-col items-center justify-center h-full space-y-1 transition-colors relative',
            isWishlist ? 'text-slate-900 font-semibold' : 'text-slate-500 hover:text-slate-800'
          )}
        >
          <div className="relative">
            <Heart size={20} strokeWidth={isWishlist ? 2.3 : 1.8} />
            {wishlistCount > 0 && (
              <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 bg-[#B36B4F] text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                {wishlistCount}
              </span>
            )}
          </div>
          <span className="text-[10px] tracking-tight">Wishlist</span>
          {isWishlist && (
            <span className="absolute top-1 w-1 h-1 bg-slate-900 rounded-full" />
          )}
        </Link>

        {/* Cart */}
        <button
          onClick={openCart}
          className="flex flex-col items-center justify-center h-full space-y-1 text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
        >
          <div className="relative">
            <ShoppingBag size={20} strokeWidth={1.8} />
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 bg-slate-900 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                {cartCount}
              </span>
            )}
          </div>
          <span className="text-[10px] tracking-tight">Bag</span>
        </button>
      </div>
    </nav>
  );
}
