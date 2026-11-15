'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, Search, ShoppingBag, Heart, ChevronRight, MessageCircle, Sparkles } from 'lucide-react';
import { useCartStore, useWishlistStore, useSearchStore, useAutoSearchStore } from '@/store';
import { Drawer } from '@/components/ui/Drawer';
import { formatPrice } from '@/lib/utils';
import { useStoreSettings, whatsappDigits } from '@/lib/use-store-settings';
import { useHydrated } from '@/lib/use-hydrated';
import { CountBadge } from '@/components/common/CountBadge';

export const NAV_CATEGORIES = [
  { name: 'Shop all', href: '/shop' },
  { name: 'Boys', href: '/shop/boys' },
  { name: 'Girls', href: '/shop/girls' },
  { name: 'Baby', href: '/shop/baby' },
];

export function Logo({ className = '' }: { className?: string }) {
  return (
    <Link href="/" aria-label="ATG Kids — home" className={`inline-flex items-baseline gap-1.5 select-none ${className}`}>
      <span className="text-[19px] sm:text-[21px] font-bold tracking-[-0.04em] leading-none">ATG</span>
      <span className="text-[10px] sm:text-[11px] font-medium tracking-[0.32em] uppercase leading-none text-ink-soft">
        Kids
      </span>
    </Link>
  );
}

export function Header() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const { getItemCount, openCart } = useCartStore();
  const { items: wishlistItems } = useWishlistStore();
  const { openSearch } = useSearchStore();
  const { openAutoSearch } = useAutoSearchStore();
  const settings = useStoreSettings();
  const hydrated = useHydrated();

  // Bag/wishlist live in localStorage: show counts only after hydration (server renders 0)
  const cartCount = hydrated ? getItemCount() : 0;
  const wishlistCount = hydrated ? wishlistItems.length : 0;
  const whatsapp = whatsappDigits(settings.whatsapp_number);
  const isActive = (href: string) => (href === '/shop' ? pathname === '/shop' : pathname.startsWith(href));

  return (
    <>
      {/* One-line announcement */}
      <div className="bg-ink text-white text-[12px] leading-none h-8 flex items-center justify-center px-4">
        <p className="truncate">
          Free delivery on orders over {formatPrice(settings.free_delivery_threshold)}
          <span className="hidden sm:inline"> · Lifetime returns</span>
        </p>
      </div>

      <header className="sticky top-0 z-40 bg-canvas/95 backdrop-blur supports-[backdrop-filter]:bg-canvas/85 border-b border-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 grid grid-cols-[1fr_auto_1fr] items-center">
          {/* Left: menu (mobile) / nav (desktop) */}
          <div className="flex items-center">
            <button
              onClick={() => setMenuOpen(true)}
              className="lg:hidden -ml-2 w-11 h-11 flex items-center justify-center"
              aria-label="Open menu"
            >
              <Menu size={22} strokeWidth={1.6} />
            </button>
            <nav className="hidden lg:flex items-center gap-7" aria-label="Main">
              {NAV_CATEGORIES.map((cat) => (
                <Link
                  key={cat.href}
                  href={cat.href}
                  className={`text-[13px] font-medium transition-colors ${
                    isActive(cat.href) ? 'text-ink' : 'text-ink-soft hover:text-ink'
                  }`}
                >
                  {cat.name}
                </Link>
              ))}
            </nav>
          </div>

          <Logo />

          {/* Right: actions */}
          <div className="flex items-center justify-end -mr-2 gap-1 sm:gap-2">
            <button
              onClick={openAutoSearch}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold bg-surface border border-line hover:border-ink hover:bg-neutral-100 transition-colors cursor-pointer"
              aria-label="Auto Search by Gender and Age"
            >
              <Sparkles size={13} className="text-amber-600" />
              <span>Auto Search</span>
            </button>
            <button
              onClick={openAutoSearch}
              className="sm:hidden w-10 h-10 flex items-center justify-center text-ink-soft hover:text-ink cursor-pointer"
              aria-label="Auto Search"
              title="Auto Search"
            >
              <Sparkles size={19} className="text-amber-600" strokeWidth={1.8} />
            </button>
            <button onClick={openSearch} className="w-10 sm:w-11 h-10 sm:h-11 flex items-center justify-center" aria-label="Search">
              <Search size={20} strokeWidth={1.6} />
            </button>
            <Link href="/wishlist" className="hidden sm:flex relative w-11 h-11 items-center justify-center" aria-label="Wishlist">
              <Heart size={20} strokeWidth={1.6} />
              <CountBadge n={wishlistCount} ready={hydrated} className="top-2 right-1.5" />
            </Link>
            <button onClick={openCart} className="relative w-10 sm:w-11 h-10 sm:h-11 flex items-center justify-center" aria-label={`Bag, ${cartCount} items`}>
              <ShoppingBag size={20} strokeWidth={1.6} />
              <CountBadge n={cartCount} ready={hydrated} className="top-2 right-1.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile menu */}
      <Drawer isOpen={menuOpen} onClose={() => setMenuOpen(false)} title="Menu" position="left">
        <div className="flex flex-col h-full">
          {/* Quick Auto Search Banner in Mobile Menu */}
          <div className="px-5 pt-3 pb-2 border-b border-line">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                openAutoSearch();
              }}
              className="w-full flex items-center justify-between p-3.5 rounded-xl bg-ink text-white text-sm font-semibold cursor-pointer shadow-xs active:scale-98 transition-transform"
            >
              <span className="flex items-center gap-2">
                <Sparkles size={16} className="text-amber-300" />
                Auto Search
              </span>
              <span className="text-[11px] text-white/75 font-normal">Find by Age & Size →</span>
            </button>
          </div>
          <nav className="px-5 py-2" aria-label="Categories">
            {NAV_CATEGORIES.map((cat) => (
              <Link
                key={cat.href}
                href={cat.href}
                onClick={() => setMenuOpen(false)}
                className="flex items-center justify-between py-4 text-[17px] font-medium border-b border-line"
              >
                {cat.name}
                <ChevronRight size={18} className="text-muted" />
              </Link>
            ))}
          </nav>

          <div className="px-5 py-4 space-y-1 text-[15px]">
            <Link href="/wishlist" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 py-3 text-ink-soft">
              <Heart size={19} strokeWidth={1.6} /> Wishlist{wishlistCount > 0 ? ` (${wishlistCount})` : ''}
            </Link>
            {whatsapp && (
              <a
                href={`https://wa.me/${whatsapp}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 py-3 text-ink-soft"
              >
                <MessageCircle size={19} strokeWidth={1.6} /> Chat with us on WhatsApp
              </a>
            )}
          </div>
        </div>
      </Drawer>
    </>
  );
}
