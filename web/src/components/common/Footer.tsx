'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ShieldCheck, Truck, RotateCcw, HeartHandshake, Check } from 'lucide-react';
import { CARD_PAYMENTS_ENABLED } from '@/lib/payment-config';

export function Footer() {
  const [subscribed, setSubscribed] = useState(false);
  const [email, setEmail] = useState('');
  return (
    <footer className="bg-[#171717] text-[#EDE8E1] pt-14 pb-24 lg:pb-14 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Brand Assurances Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 pb-12 border-b border-slate-800">
          <div className="flex flex-col items-center text-center p-3">
            <Truck size={24} className="text-[#D9A036] mb-2.5" />
            <h4 className="text-xs uppercase tracking-wider font-semibold text-white">Free Delivery</h4>
            <p className="text-[11px] text-slate-400 mt-1">Min. order Rs. 3,000 nationwide</p>
          </div>
          <div className="flex flex-col items-center text-center p-3">
            <RotateCcw size={24} className="text-[#D9A036] mb-2.5" />
            <h4 className="text-xs uppercase tracking-wider font-semibold text-white">Lifetime Returns</h4>
            <p className="text-[11px] text-slate-400 mt-1">Hassle-free size swaps & returns</p>
          </div>
          <div className="flex flex-col items-center text-center p-3">
            <ShieldCheck size={24} className="text-[#D9A036] mb-2.5" />
            <h4 className="text-xs uppercase tracking-wider font-semibold text-white">{CARD_PAYMENTS_ENABLED ? 'Card & Bank Transfer' : 'Bank Transfer'}</h4>
            <p className="text-[11px] text-slate-400 mt-1">100% secure direct payments</p>
          </div>
          <div className="flex flex-col items-center text-center p-3">
            <HeartHandshake size={24} className="text-[#D9A036] mb-2.5" />
            <h4 className="text-xs uppercase tracking-wider font-semibold text-white">Heirloom Quality</h4>
            <p className="text-[11px] text-slate-400 mt-1">Skin-friendly organic cottons</p>
          </div>
        </div>

        {/* Main Footer Links */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-10 py-12 border-b border-slate-800 text-xs">
          {/* Brand Info */}
          <div className="md:col-span-2 space-y-4">
            <span className="text-[10px] tracking-[0.25em] font-semibold text-[#D4A373] uppercase">
              AL-TOUHEED GARMENTS
            </span>
            <h3 className="font-serif text-2xl font-bold tracking-wider text-white">
              ATG <span className="text-sm font-sans tracking-widest text-[#D4A373]">KIDS</span>
            </h3>
            <p className="text-slate-400 text-xs leading-relaxed max-w-sm">
              Rooted in the bespoke craftsmanship of Al-Touheed Garments, creating heirloom children’s clothing with breathable organic flax linens, hand-smocked details, and festive tailoring designed for joyful childhood memories.
            </p>
            <div className="pt-2">
              <span className="text-[11px] font-semibold text-slate-300 block mb-1">Store Helpline:</span>
              <a href="https://wa.me/923001234567" className="text-sm font-semibold text-[#25D366] hover:underline">
                +92 300 123 4567 (WhatsApp Available)
              </a>
            </div>
          </div>

          {/* Department Links */}
          <div className="space-y-3">
            <h4 className="text-xs uppercase tracking-wider font-semibold text-white">Collections</h4>
            <ul className="space-y-2 text-slate-400">
              <li><Link href="/shop/boys" className="hover:text-white transition-colors">Boys Kurtas & Sets</Link></li>
              <li><Link href="/shop/girls" className="hover:text-white transition-colors">Girls Frocks & Dresses</Link></li>
              <li><Link href="/shop/baby" className="hover:text-white transition-colors">Newborn & Infant Sets</Link></li>
              <li><Link href="/shop/sale" className="text-[#D4A373] hover:text-white transition-colors">Special Offers</Link></li>
              <li><Link href="/shop" className="hover:text-white transition-colors">View All Collections</Link></li>
            </ul>
          </div>

          {/* Customer Care */}
          <div className="space-y-3">
            <h4 className="text-xs uppercase tracking-wider font-semibold text-white">Customer Care</h4>
            <ul className="space-y-2 text-slate-400">
              <li><Link href="/shop" className="hover:text-white transition-colors">Size Guide & Measuring Chart</Link></li>
              <li><Link href="/cart" className="hover:text-white transition-colors">Order Tracking</Link></li>
              <li><Link href="/shop" className="hover:text-white transition-colors">Lifetime Returns & Shipping Policy</Link></li>
              <li><Link href="/wishlist" className="hover:text-white transition-colors">Saved Wishlist</Link></li>
              <li><Link href="/login" className="hover:text-white transition-colors">My Account</Link></li>
            </ul>
          </div>

          {/* Newsletter Form */}
          <div className="space-y-3">
            <h4 className="text-xs uppercase tracking-wider font-semibold text-white">The Atelier Letter</h4>
            <p className="text-slate-400 text-xs leading-relaxed">
              Subscribe for early access to seasonal capsule drops and private festive previews.
            </p>
            {subscribed ? (
              <div className="p-3 bg-stone-800 rounded-2xl border border-stone-700 text-xs text-stone-200 flex items-center gap-2">
                <Check size={16} className="text-emerald-400 shrink-0" />
                <span>Welcome to our inner circle. We have sent a welcome gift to your inbox.</span>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (email) setSubscribed(true);
                }}
                className="space-y-2"
              >
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter parent email address"
                  required
                  className="w-full px-3.5 py-2.5 rounded-full bg-slate-800 border border-slate-700 text-xs text-white placeholder:text-slate-500 outline-none focus:border-slate-500"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 px-4 rounded-full bg-[#FAF8F5] text-slate-900 text-xs font-semibold hover:bg-white transition-colors cursor-pointer"
                >
                  Join the Circle
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Bottom Copyright */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between text-[11px] text-slate-400 gap-4">
          <p>© {new Date().getFullYear()} ATG Kids • Al-Touheed Garments. All rights reserved.</p>
          <div className="flex gap-4">
            <Link href="/shop" className="hover:text-white">Privacy Policy</Link>
            <Link href="/shop" className="hover:text-white">Terms of Service</Link>
            <Link href="/shop" className="hover:text-white">Store Locator</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
