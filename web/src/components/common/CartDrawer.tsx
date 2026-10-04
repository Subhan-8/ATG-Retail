'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Minus, Plus, X, ShoppingBag } from 'lucide-react';
import { useCartStore } from '@/store';
import { Drawer } from '@/components/ui/Drawer';
import { formatPrice } from '@/lib/utils';
import { useStoreSettings } from '@/lib/use-store-settings';
import { cartItemOptionText } from '@/lib/cart-display';
import { hasCityOffers } from '@/lib/delivery';

export function CartDrawer() {
  const { items, isOpen, closeCart, updateQuantity, removeItem, getSubtotal, getItemCount } = useCartStore();
  const settings = useStoreSettings();

  const subtotal = getSubtotal();
  const threshold = settings.free_delivery_threshold;
  const freeLeft = Math.max(0, threshold - subtotal);
  const delivery = subtotal === 0 || freeLeft === 0 ? 0 : settings.delivery_charges;
  const count = getItemCount();
  // With city offers (desktop Store Settings) delivery depends on the city chosen at checkout
  const byCity = hasCityOffers(settings);

  return (
    <Drawer
      isOpen={isOpen}
      onClose={closeCart}
      title={count > 0 ? `Your bag (${count})` : 'Your bag'}
      position="right"
    >
      {items.length === 0 ? (
        <div className="h-full flex flex-col items-center justify-center text-center px-8 py-16">
          <ShoppingBag size={32} strokeWidth={1.4} className="text-muted" />
          <p className="mt-4 text-[16px] font-semibold">Your bag is empty</p>
          <p className="mt-1 text-[14px] text-muted">Pieces you add will appear here.</p>
          <Link href="/shop" onClick={closeCart} className="mt-6 h-12 px-6 rounded-lg bg-ink text-white text-[14px] font-semibold inline-flex items-center">
            Start shopping
          </Link>
        </div>
      ) : (
        <div className="flex flex-col min-h-full">
          <p className="px-5 py-3 text-[13px] text-center bg-surface">
            {byCity ? (
              <>Delivery charges depend on your city — shown at checkout</>
            ) : freeLeft === 0 ? (
              <span className="font-medium">Your order qualifies for free delivery</span>
            ) : (
              <>
                Add <strong>{formatPrice(freeLeft)}</strong> more for free delivery
              </>
            )}
          </p>

          <ul className="flex-1 divide-y divide-line px-5">
            {items.map((item) => (
              <li key={item.id} className="py-4 flex gap-3.5">
                <Link href={`/product/${item.slug}`} onClick={closeCart} className="relative w-[72px] h-[90px] rounded-md overflow-hidden bg-surface shrink-0">
                  <Image src={item.image} alt={item.name} fill sizes="72px" className="object-cover" />
                </Link>
                <div className="flex-1 min-w-0 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/product/${item.slug}`} onClick={closeCart} className="text-[14px] leading-snug line-clamp-2">
                      {item.name}
                    </Link>
                    <button onClick={() => removeItem(item.id)} className="-mr-2 -mt-2 w-10 h-10 flex items-center justify-center text-muted shrink-0" aria-label={`Remove ${item.name}`}>
                      <X size={17} strokeWidth={1.6} />
                    </button>
                  </div>
                  <p className="text-[13px] text-muted">{cartItemOptionText(item)}</p>
                  <div className="mt-auto pt-2 flex items-center justify-between">
                    <div className="flex items-center border border-line rounded-lg">
                      <button
                        onClick={() => updateQuantity(item.id, -1)}
                        className="w-9 h-9 flex items-center justify-center"
                        aria-label={item.quantity === 1 ? `Remove ${item.name}` : 'Decrease quantity'}
                      >
                        <Minus size={14} />
                      </button>
                      <span className="w-6 text-center text-[14px] tabular-nums" aria-live="polite">{item.quantity}</span>
                      <button
                        onClick={() => updateQuantity(item.id, 1)}
                        disabled={item.quantity >= item.maxStock}
                        className="w-9 h-9 flex items-center justify-center disabled:opacity-30"
                        aria-label="Increase quantity"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <p className="text-[14px] font-semibold tabular-nums">{formatPrice(item.price * item.quantity)}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <div className="sticky bottom-0 bg-canvas border-t border-line px-5 pt-4 pb-5 pb-safe space-y-1.5 text-[14px]">
            <div className="flex justify-between">
              <span className="text-muted">Subtotal</span>
              <span className="tabular-nums">{formatPrice(subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Delivery</span>
              <span className="tabular-nums">{byCity ? 'At checkout' : delivery === 0 ? 'Free' : formatPrice(delivery)}</span>
            </div>
            <div className="flex justify-between text-[16px] font-semibold pt-1">
              <span>{byCity ? 'Total before delivery' : 'Total'}</span>
              <span className="tabular-nums">{formatPrice(subtotal + (byCity ? 0 : delivery))}</span>
            </div>
            <Link
              href="/checkout"
              onClick={closeCart}
              className="mt-3 h-12 w-full rounded-lg bg-ink text-white text-[15px] font-semibold flex items-center justify-center"
            >
              Checkout
            </Link>
            <Link href="/cart" onClick={closeCart} className="block text-center text-[13px] text-ink-soft underline underline-offset-4 py-2">
              View bag
            </Link>
          </div>
        </div>
      )}
    </Drawer>
  );
}
