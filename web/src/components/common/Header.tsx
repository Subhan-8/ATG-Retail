'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Menu,
  Search,
  ShoppingBag,
  Heart,
  User,
  X,
  ChevronRight,
  Phone,
  Sparkles
} from 'lucide-react';
import { useCartStore, useWishlistStore, useSearchStore } from '@/store';
import { CARD_PAYMENTS_ENABLED } from '@/lib/payment-config';
import { Drawer } from '@/components/ui/Drawer';

export function Header() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { getItemCount, openCart } = useCartStore();
  const { items: wishlistItems } = useWishlistStore();
  const { openSearch } = useSearchStore();

  const cartCount = getItemCount();
  const wishlistCount = wishlistItems.length;

  const categories = [
    { name: 'All Pieces', href: '/shop' },
    { name: 'Boys', href: '/shop/boys' },
    { name: 'Girls', href: '/shop/girls' },
    { name: 'Baby & Newborn', href: '/shop/baby' },
    { name: 'Special Offers', href: '/shop/sale', isSale: true },
  ];

  return (
    <>
      {/* Top Announcement Bar */}
      <div className="bg-[#171717] text-[#EDE8E1] text-[11px] sm:text-xs tracking-wider uppercase py-2 px-4 text-center font-medium">
        <div className="max-w-7xl mx-auto flex items-center justify-center gap-2">
          <span>Free Delivery Min Order Rs. 3,000</span>
          <span className="opacity-40">•</span>
          <span>Lifetime Returns</span>
          <span className="hidden sm:inline opacity-40">•</span>
          <span className="hidden sm:inline">{CARD_PAYMENTS_ENABLED ? 'Cards & Direct Bank Transfer' : 'Direct Bank Transfer'}</span>
        </div>
      </div>

      {/* Main Sticky Header */}
      <header className="sticky top-0 z-40 bg-[#FAF8F5]/90 backdrop-blur-md border-b border-[#EBE6DE] transition-all">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 sm:h-20">
            {/* Mobile Menu Button */}
            <div className="flex items-center lg:hidden">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="w-10 h-10 -ml-2 rounded-full flex items-center justify-center text-slate-800 hover:bg-black/5 active:scale-90 transition-all cursor-pointer"
                aria-label="Open navigation menu"
              >
                <Menu size={22} strokeWidth={1.8} />
              </button>
            </div>

            {/* Brand Logo */}
            <div className="flex items-center">
              <Link href="/" className="flex flex-col items-center group">
                <span className="text-[9px] tracking-[0.28em] font-semibold text-[#B36B4F] uppercase">
                  AL-TOUHEED GARMENTS
                </span>
                <span className="text-xl sm:text-2xl font-serif tracking-[0.08em] font-bold text-slate-900 group-hover:text-slate-700 transition-colors flex items-center">
                  ATG<span className="text-xs font-sans tracking-widest font-bold text-[#B36B4F] ml-1 bg-amber-50 px-1.5 py-0.5 rounded-md border border-amber-200">KIDS</span>
                </span>
              </Link>
            </div>

            {/* Desktop Navigation Links */}
            <nav className="hidden lg:flex items-center space-x-8">
              {categories.map((cat) => {
                const isActive = pathname === cat.href;
                return (
                  <Link
                    key={cat.name}
                    href={cat.href}
                    className={`text-sm tracking-wide font-medium transition-colors relative py-1 ${cat.isSale
                      ? 'text-[#B36B4F] font-semibold hover:text-[#9E5B41]'
                      : isActive
                        ? 'text-slate-900 font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                      }`}
                  >
                    {cat.name}
                    {isActive && (
                      <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-900 rounded-full" />
                    )}
                  </Link>
                );
              })}
            </nav>

            {/* Header Right Action Icons */}
            <div className="flex items-center space-x-1 sm:space-x-2">
              {/* Search Trigger Button */}
              <button
                onClick={openSearch}
                className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 hover:text-slate-900 hover:bg-black/5 active:scale-90 transition-all cursor-pointer"
                aria-label="Search items"
              >
                <Search size={20} strokeWidth={1.8} />
              </button>

              {/* Wishlist Link (Desktop) */}
              <Link
                href="/wishlist"
                className="hidden sm:flex relative w-10 h-10 rounded-full items-center justify-center text-slate-700 hover:text-slate-900 hover:bg-black/5 active:scale-90 transition-all"
                aria-label="Wishlist"
              >
                <Heart size={20} strokeWidth={1.8} />
                {wishlistCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-4 h-4 bg-[#B36B4F] text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                    {wishlistCount}
                  </span>
                )}
              </Link>

              {/* Account Link (Desktop) */}
              <Link
                href="/login"
                className="hidden sm:flex w-10 h-10 rounded-full items-center justify-center text-slate-700 hover:text-slate-900 hover:bg-black/5 active:scale-90 transition-all"
                aria-label="Account Login"
              >
                <User size={20} strokeWidth={1.8} />
              </Link>

              {/* Shopping Bag Trigger */}
              <button
                onClick={openCart}
                className="relative w-10 h-10 rounded-full flex items-center justify-center text-slate-900 hover:bg-black/5 active:scale-90 transition-all cursor-pointer"
                aria-label="Open Shopping Bag"
              >
                <ShoppingBag size={20} strokeWidth={1.8} />
                {cartCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-4 h-4 bg-slate-900 text-white text-[10px] font-bold rounded-full flex items-center justify-center animate-scale-in">
                    {cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Horizontal Category Scroll Bar */}
        <div className="lg:hidden border-t border-[#EBE6DE]/70 overflow-x-auto no-scrollbar py-2.5 px-4 bg-[#FAF8F5]">
          <div className="flex items-center space-x-2 w-max">
            {categories.map((cat) => {
              const isActive = pathname === cat.href;
              return (
                <Link
                  key={cat.name}
                  href={cat.href}
                  className={`text-xs px-3.5 py-1.5 rounded-full font-medium transition-all whitespace-nowrap ${cat.isSale
                    ? 'bg-[#B36B4F] text-white'
                    : isActive
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700 border border-[#E5E0D8]'
                    }`}
                >
                  {cat.name}
                </Link>
              );
            })}
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      <Drawer
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title="Navigation"
        position="right"
      >
        <div className="p-6 flex flex-col justify-between h-full">
          <div className="space-y-6">
            <div>
              <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400 mb-3">
                COLLECTIONS
              </p>
              <nav className="space-y-1">
                {categories.map((cat) => (
                  <Link
                    key={cat.name}
                    href={cat.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between py-3 text-base font-medium text-slate-800 border-b border-slate-100 hover:text-slate-900"
                  >
                    <span className={cat.isSale ? 'text-[#B36B4F] font-semibold' : ''}>
                      {cat.name}
                    </span>
                    <ChevronRight size={16} className="text-slate-400" />
                  </Link>
                ))}
              </nav>
            </div>

            <div>
              <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-400 mb-3">
                ACCOUNT & SUPPORT
              </p>
              <div className="space-y-2">
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 py-2.5 text-sm font-medium text-slate-700"
                >
                  <User size={18} className="text-slate-400" />
                  Sign In / Register
                </Link>
                <Link
                  href="/wishlist"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 py-2.5 text-sm font-medium text-slate-700"
                >
                  <Heart size={18} className="text-slate-400" />
                  Saved Wishlist ({wishlistCount})
                </Link>
                <a
                  href="https://wa.me/923001234567"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 py-2.5 text-sm font-medium text-[#25D366]"
                >
                  <Phone size={18} />
                  WhatsApp Helpline
                </a>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-slate-100">
            <div className="bg-[#FAF8F5] p-4 rounded-2xl flex items-center gap-3">
              <Sparkles className="text-[#B36B4F] shrink-0" size={20} />
              <div>
                <p className="text-xs font-semibold text-slate-900">Custom Size Assistance</p>
                <p className="text-[11px] text-slate-500">Need help with size selection? WhatsApp our stylists.</p>
              </div>
            </div>
          </div>
        </div>
      </Drawer>
    </>
  );
}
