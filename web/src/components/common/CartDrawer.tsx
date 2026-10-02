'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Minus, Plus, Trash2, ShoppingBag, ArrowRight } from 'lucide-react';
import { useCartStore } from '@/store';
import { Drawer } from '@/components/ui/Drawer';
import { Button } from '@/components/ui/Button';
import { formatPrice } from '@/lib/utils';
import { DEFAULT_STORE_SETTINGS, type StoreSettings } from '@/lib/store-settings';

export function CartDrawer() {
  const {
    items,
    isOpen,
    closeCart,
    updateQuantity,
    removeItem,
    getSubtotal,
    getTotal,
    getFreeShippingRemaining,
    getItemCount,
  } = useCartStore();

  const subtotal = getSubtotal();
  const [ss, setSs] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  useEffect(() => {
    fetch('/api/store-settings').then(r => r.json()).then(d => setSs({ ...DEFAULT_STORE_SETTINGS, ...d })).catch(() => {});
  }, []);

  const FREE_SHIPPING_THRESHOLD = ss.free_delivery_threshold;
  const DELIVERY_CHARGE = ss.delivery_charges;
  const total = getTotal();
  const freeShippingLeft = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);
  const progressPercent = Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100));

  const shippingCost = subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0 ? 0 : DELIVERY_CHARGE;

  return (
    <Drawer
      isOpen={isOpen}
      onClose={closeCart}
      title="Shopping Bag"
      subtitle={items.length > 0 ? `${getItemCount()} ${getItemCount() === 1 ? 'piece' : 'pieces'} selected` : undefined}
      position="right"
      className="max-w-md w-full"
    >
      <div className="flex flex-col h-full">
        {/* Free Shipping Tracker */}
        <div className="bg-[#F8F6F0] px-5 py-3 border-b border-[#EFEBE4]">
          <p className="text-xs text-slate-700 font-medium mb-1.5 text-center">
            {freeShippingLeft === 0 ? (
              <span className="text-[#388E3C] font-semibold">🎉 You unlocked Complimentary Express Delivery!</span>
            ) : (
              <>Add <strong className="text-slate-900">{formatPrice(freeShippingLeft)}</strong> more for free delivery</>
            )}
          </p>
          <div className="w-full h-1.5 bg-[#EAE4D8] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#B36B4F] rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Cart Items List */}
        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-16 h-16 rounded-full bg-[#F3EFE8] flex items-center justify-center text-slate-400 mb-4">
              <ShoppingBag size={28} strokeWidth={1.5} />
            </div>
            <h4 className="text-base font-semibold text-slate-900 mb-1">Your bag is empty</h4>
            <p className="text-xs text-slate-500 max-w-xs mb-6">
              Explore our new season collection of breathable linens, heirloom frocks, and organic essentials.
            </p>
            <Button
              variant="primary"
              size="md"
              onClick={closeCart}
              className="w-full max-w-xs"
            >
              Start Exploring
            </Button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex gap-3.5 pb-4 border-b border-slate-100 last:border-b-0"
              >
                {/* Thumbnail */}
                <div className="relative w-20 h-26 bg-[#F8F6F2] rounded-xl overflow-hidden shrink-0 border border-slate-200">
                  <Image
                    src={item.image}
                    alt={item.name}
                    fill
                    sizes="80px"
                    className="object-contain p-1"
                  />
                </div>

                {/* Details */}
                <div className="flex-1 flex flex-col justify-between min-w-0">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/product/${item.slug}`}
                        onClick={closeCart}
                        className="text-sm font-semibold text-slate-900 hover:underline line-clamp-1"
                      >
                        {item.name}
                      </Link>
                      <button
                        onClick={() => removeItem(item.id)}
                        className="text-slate-400 hover:text-red-500 transition-colors p-1 cursor-pointer"
                        aria-label="Remove item"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap text-xs text-slate-500 mt-0.5">
                      <span>Size: <strong>{item.size}</strong></span>
                      {item.variantLabel && item.variantLabel !== 'Standard' && (
                        <>
                          <span>•</span>
                          <span>Var: <strong>{item.variantLabel}</strong></span>
                        </>
                      )}
                      {item.itemCode && (
                        <>
                          <span>•</span>
                          <span className="font-mono text-[10px] bg-slate-100 px-1 py-0.5 rounded text-slate-700">#{item.itemCode}</span>
                        </>
                      )}
                    </div>

                    <div className="text-sm font-bold text-slate-900 mt-1">
                      {formatPrice(item.price)}
                    </div>
                  </div>

                  {/* Quantity Stepper */}
                  <div className="flex items-center justify-between mt-2">
                    <div className="flex items-center border border-[#E5E0D8] rounded-full px-2 py-0.5 bg-white">
                      <button
                        onClick={() => updateQuantity(item.id, -1)}
                        className="w-6 h-6 flex items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus size={13} />
                      </button>
                      <span className="w-6 text-center text-xs font-semibold text-slate-900">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => updateQuantity(item.id, 1)}
                        className="w-6 h-6 flex items-center justify-center text-slate-600 hover:text-slate-900 cursor-pointer"
                        aria-label="Increase quantity"
                      >
                        <Plus size={13} />
                      </button>
                    </div>

                    <span className="text-xs font-semibold text-slate-700">
                      {formatPrice(item.price * item.quantity)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Footer & Checkout Action */}
        {items.length > 0 && (
          <div className="p-5 border-t border-[#EFEBE4] bg-[#FAF8F5] space-y-3">
            <div className="space-y-1.5 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-semibold text-slate-900">{formatPrice(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Estimated Delivery</span>
                <span>{shippingCost === 0 ? <strong className="text-[#388E3C]">FREE</strong> : formatPrice(shippingCost)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-slate-900 pt-2 border-t border-[#EAE4DC]">
                <span>Estimated Total</span>
                <span>{formatPrice(total)}</span>
              </div>
            </div>

            <div className="pt-1 space-y-2">
              <Link href="/checkout" onClick={closeCart} className="block w-full">
                <Button variant="primary" size="lg" className="w-full gap-2">
                  Proceed to Checkout
                  <ArrowRight size={16} />
                </Button>
              </Link>

              <Link href="/cart" onClick={closeCart} className="block w-full text-center">
                <button className="text-xs font-medium text-slate-500 hover:text-slate-800 underline cursor-pointer py-1">
                  View Full Cart & Order Summary
                </button>
              </Link>

              <div className="text-center pt-0.5">
                <span className="text-[10px] text-slate-400 font-medium">
                  Lifetime Returns Guarantee • Free Delivery Min. Rs. 3,000
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </Drawer>
  );
}
