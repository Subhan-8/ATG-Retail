'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  ShoppingBag,
  Trash2,
  Minus,
  Plus,
  ArrowRight,
  ShieldCheck,
  Truck,
  RotateCcw,
  Sparkles,
  Tag,
} from 'lucide-react';
import { useCartStore, FREE_SHIPPING_THRESHOLD } from '@/store';
import { formatPrice } from '@/lib/utils';

export default function CartPage() {
  const router = useRouter();
  const {
    items,
    removeItem,
    updateQuantity,
    getSubtotal,
    getTotal,
    getFreeShippingRemaining,
    clearCart,
  } = useCartStore();

  const [promoCode, setPromoCode] = useState('');
  const [discountPercent, setDiscountPercent] = useState(0);
  const [promoError, setPromoError] = useState('');
  const [promoSuccess, setPromoSuccess] = useState('');

  const subtotal = getSubtotal();
  const freeShippingLeft = getFreeShippingRemaining();
  const shipping = subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0 ? 0 : 250;
  const discountAmount = Math.round((subtotal * discountPercent) / 100);
  const finalTotal = Math.max(0, subtotal - discountAmount + shipping);

  const handleApplyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    setPromoError('');
    setPromoSuccess('');
    const code = promoCode.trim().toUpperCase();

    if (code === 'WELCOME10' || code === 'MINI10') {
      setDiscountPercent(10);
      setPromoSuccess('10% seasonal discount applied!');
    } else if (code === 'VIP15') {
      setDiscountPercent(15);
      setPromoSuccess('15% VIP privileged discount applied!');
    } else {
      setPromoError('Invalid coupon code. Try WELCOME10 for 10% off.');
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
          <span className="text-stone-900 font-medium">Shopping Bag</span>
        </nav>

        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-6">
          <h1 className="text-2xl sm:text-3xl font-serif text-stone-900 tracking-tight">
            Your Shopping Bag
          </h1>
          {items.length > 0 && (
            <button
              onClick={clearCart}
              className="text-xs text-stone-500 hover:text-rose-600 transition-colors self-start sm:self-auto"
            >
              Clear entire bag
            </button>
          )}
        </div>

        {items.length === 0 ? (
          /* Empty Bag State */
          <div className="bg-white rounded-3xl border border-stone-200 p-8 sm:p-14 text-center max-w-lg mx-auto shadow-xs my-8">
            <div className="w-16 h-16 rounded-full bg-stone-100 flex items-center justify-center mx-auto mb-4 text-stone-400">
              <ShoppingBag size={28} />
            </div>
            <h2 className="text-xl font-serif text-stone-900 font-medium">
              Your bag is currently empty
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-2 max-w-xs mx-auto leading-relaxed">
              Explore our new season curations crafted from European flax linen and certified organic cottons.
            </p>
            <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
              <Link
                href="/shop"
                className="inline-flex items-center justify-center px-6 py-3 rounded-xl bg-stone-900 text-white text-xs font-semibold uppercase tracking-wider hover:bg-stone-800 transition-colors"
              >
                Discover All Pieces
              </Link>
              <Link
                href="/shop/sale"
                className="inline-flex items-center justify-center px-6 py-3 rounded-xl bg-stone-100 text-stone-800 text-xs font-semibold uppercase tracking-wider hover:bg-stone-200 transition-colors"
              >
                Seasonal Archive
              </Link>
            </div>
          </div>
        ) : (
          <div className="lg:grid lg:grid-cols-12 lg:gap-10 items-start">
            {/* LEFT: Items List */}
            <div className="lg:col-span-8 space-y-4">
              {/* Free Shipping Alert Bar */}
              <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-xs">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-semibold text-stone-800 flex items-center gap-1.5">
                    <Truck size={15} className="text-amber-800" />
                    {freeShippingLeft === 0 ? (
                      <span className="text-emerald-700 font-bold">
                        🎉 Congratulations! You have unlocked Free Nationwide Delivery!
                      </span>
                    ) : (
                      <span>
                        Add <strong className="text-stone-900">{formatPrice(freeShippingLeft)}</strong> more to unlock Free Delivery
                      </span>
                    )}
                  </span>
                  <span className="text-stone-400 text-[11px]">Threshold: {formatPrice(FREE_SHIPPING_THRESHOLD)}</span>
                </div>
                <div className="w-full bg-stone-100 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-stone-900 rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, (subtotal / FREE_SHIPPING_THRESHOLD) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              {/* Items Card */}
              <div className="bg-white rounded-3xl border border-stone-200 shadow-xs divide-y divide-stone-100 overflow-hidden">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 sm:p-5 flex gap-3.5 sm:gap-5 items-start sm:items-center justify-between"
                  >
                    {/* Image & Main Info */}
                    <div className="flex gap-3.5 sm:gap-4 items-start sm:items-center min-w-0">
                      <Link
                        href={`/product/${item.slug}`}
                        className="relative w-20 h-24 sm:w-24 sm:h-28 rounded-xl overflow-hidden bg-stone-100 border border-stone-200 shrink-0"
                      >
                        <Image
                          src={item.image}
                          alt={item.name}
                          fill
                          className="object-cover"
                        />
                      </Link>

                      <div className="min-w-0 space-y-1">
                        <Link
                          href={`/product/${item.slug}`}
                          className="text-xs sm:text-sm font-semibold text-stone-900 hover:text-amber-800 transition-colors block truncate"
                        >
                          {item.name}
                        </Link>
                        <div className="flex flex-wrap gap-2 text-[11px] text-stone-500">
                          <span className="bg-stone-50 px-2 py-0.5 rounded-md border border-stone-200">
                            Size: {item.size}
                          </span>
                          {item.variantLabel && item.variantLabel !== 'Standard' && (
                            <span className="bg-stone-50 px-2 py-0.5 rounded-md border border-stone-200">
                              Variant: {item.variantLabel}
                            </span>
                          )}
                          {item.itemCode && (
                            <span className="bg-stone-100 font-mono text-stone-700 px-2 py-0.5 rounded-md border border-stone-200">
                              #{item.itemCode}
                            </span>
                          )}
                        </div>
                        <div className="pt-1 flex items-baseline gap-2">
                          <span className="text-xs sm:text-sm font-bold text-stone-900">
                            {formatPrice(item.price)}
                          </span>
                          {item.compareAtPrice && item.compareAtPrice > item.price && (
                            <span className="text-[11px] text-stone-400 line-through">
                              {formatPrice(item.compareAtPrice)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Quantity Controls & Remove */}
                    <div className="flex flex-col sm:flex-row items-end sm:items-center gap-3 shrink-0">
                      <div className="flex items-center border border-stone-200 rounded-xl bg-stone-50 p-0.5">
                        <button
                          onClick={() => updateQuantity(item.id, -1)}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-600 hover:bg-white transition-colors"
                          aria-label="Decrease quantity"
                        >
                          <Minus size={13} />
                        </button>
                        <span className="w-8 text-center text-xs font-bold text-stone-900">
                          {item.quantity}
                        </span>
                        <button
                          onClick={() => updateQuantity(item.id, 1)}
                          disabled={item.quantity >= item.maxStock}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-600 hover:bg-white disabled:opacity-30 transition-colors"
                          aria-label="Increase quantity"
                        >
                          <Plus size={13} />
                        </button>
                      </div>

                      <button
                        onClick={() => removeItem(item.id)}
                        className="p-1.5 text-stone-400 hover:text-rose-600 transition-colors rounded-lg hover:bg-stone-50"
                        title="Remove item"
                        aria-label="Remove item"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Guarantees */}
              <div className="p-4 rounded-2xl bg-stone-100/70 border border-stone-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-stone-600">
                <div className="flex items-center gap-2">
                  <Truck size={16} className="text-stone-800 shrink-0" />
                  <span>Dispatched within 24h via TCS / Trax</span>
                </div>
                <div className="flex items-center gap-2">
                  <RotateCcw size={16} className="text-stone-800 shrink-0" />
                  <span>Lifetime Returns & exchange guarantee</span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck size={16} className="text-stone-800 shrink-0" />
                  <span>100% verified baby-safe garments</span>
                </div>
              </div>
            </div>

            {/* RIGHT: Order Summary */}
            <div className="lg:col-span-4 mt-6 lg:mt-0 space-y-4">
              <div className="bg-white p-5 sm:p-6 rounded-3xl border border-stone-200 shadow-xs space-y-5">
                <h3 className="text-base font-serif text-stone-900 font-semibold">
                  Order Summary
                </h3>

                {/* Promo Code Form */}
                <form onSubmit={handleApplyPromo} className="space-y-1.5">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Coupon code (e.g. WELCOME10)"
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value)}
                      className="flex-1 text-xs px-3.5 py-2.5 rounded-xl border border-stone-200 bg-stone-50 focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-stone-900 uppercase tracking-wider"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-colors cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                  {promoError && (
                    <p className="text-[11px] text-rose-600">{promoError}</p>
                  )}
                  {promoSuccess && (
                    <p className="text-[11px] text-emerald-600 font-medium">
                      ✓ {promoSuccess}
                    </p>
                  )}
                </form>

                {/* Costs breakdown */}
                <div className="space-y-2.5 pt-4 border-t border-stone-100 text-xs text-stone-600">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="font-semibold text-stone-900">{formatPrice(subtotal)}</span>
                  </div>

                  {discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Promo Discount ({discountPercent}%)</span>
                      <span className="font-semibold">-{formatPrice(discountAmount)}</span>
                    </div>
                  )}

                  <div className="flex justify-between">
                    <span>Nationwide Delivery</span>
                    <span className="font-semibold text-stone-900">
                      {shipping === 0 ? (
                        <span className="text-emerald-700 uppercase tracking-wider font-bold">Free</span>
                      ) : (
                        formatPrice(shipping)
                      )}
                    </span>
                  </div>

                  <div className="pt-3 border-t border-stone-200 flex justify-between items-baseline text-sm">
                    <span className="font-semibold text-stone-900">Estimated Total</span>
                    <span className="text-xl font-bold text-stone-900">
                      {formatPrice(finalTotal)}
                    </span>
                  </div>
                  <p className="text-[10px] text-stone-400">
                    Includes all applicable sales taxes. Shipping calculated at checkout.
                  </p>
                </div>

                {/* Checkout CTA Button */}
                <Link
                  href="/checkout"
                  className="w-full py-4 px-6 rounded-xl bg-stone-900 text-white text-xs font-semibold uppercase tracking-wider flex items-center justify-center gap-2 hover:bg-stone-800 transition-all shadow-sm"
                >
                  <span>Proceed to Checkout</span>
                  <ArrowRight size={16} />
                </Link>

                <div className="text-center">
                  <Link
                    href="/shop"
                    className="text-xs text-stone-500 hover:text-stone-900 underline transition-colors"
                  >
                    Continue Shopping
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
