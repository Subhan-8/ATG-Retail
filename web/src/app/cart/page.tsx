'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Minus, Plus, X, ShoppingBag, Truck, RotateCcw } from 'lucide-react';
import { useCartStore } from '@/store';
import { formatPrice } from '@/lib/utils';
import { useStoreSettings } from '@/lib/use-store-settings';
import { cartItemOptionText } from '@/lib/cart-display';
import { useHydrated } from '@/lib/use-hydrated';
import { hasCityOffers } from '@/lib/delivery';

export default function CartPage() {
  const { items, removeItem, updateQuantity, getSubtotal, getItemCount } = useCartStore();
  const settings = useStoreSettings();

  const subtotal = getSubtotal();
  const freeLeft = Math.max(0, settings.free_delivery_threshold - subtotal);
  const delivery = subtotal === 0 || freeLeft === 0 ? 0 : settings.delivery_charges;
  // With city offers (desktop Store Settings) delivery depends on the city chosen at checkout
  const byCity = hasCityOffers(settings);
  const total = subtotal + (byCity ? 0 : delivery);
  const count = getItemCount();
  const hydrated = useHydrated();

  // The bag is restored from localStorage in the browser — don't flash "empty" before that
  if (!hydrated) return <div className="min-h-[60vh]" aria-busy="true" />;

  if (items.length === 0) {
    return (
      <div className="max-w-md mx-auto px-6 py-20 text-center">
        <ShoppingBag size={34} strokeWidth={1.4} className="mx-auto text-muted" />
        <h1 className="mt-4 text-[20px] font-semibold">Your bag is empty</h1>
        <p className="mt-1.5 text-[15px] text-muted">Pieces you add to your bag will appear here.</p>
        <Link href="/shop" className="mt-7 h-12 px-7 rounded-lg bg-ink text-white text-[15px] font-semibold inline-flex items-center">
          Start shopping
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 pt-5 sm:pt-10 pb-32 lg:pb-16">
      <h1 className="text-[24px] sm:text-3xl font-semibold tracking-tight">
        Your bag <span className="text-muted font-normal">({count})</span>
      </h1>

      <div className="mt-6 lg:grid lg:grid-cols-12 lg:gap-12 lg:items-start">
        <ul className="lg:col-span-7 divide-y divide-line border-y border-line">
          {items.map((item) => (
            <li key={item.id} className="py-5 flex gap-4">
              <Link href={`/product/${item.slug}`} className="relative w-[88px] sm:w-[110px] aspect-[4/5] rounded-md overflow-hidden bg-surface shrink-0">
                <Image src={item.image} alt={item.name} fill sizes="110px" className="object-cover" />
              </Link>
              <div className="flex-1 min-w-0 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/product/${item.slug}`} className="text-[15px] leading-snug line-clamp-2">
                      {item.name}
                    </Link>
                    <p className="text-[13px] text-muted mt-0.5">{cartItemOptionText(item)}</p>
                    <p className="text-[13px] text-muted">{formatPrice(item.price)} each</p>
                  </div>
                  <button onClick={() => removeItem(item.id)} className="-mr-2 -mt-2 w-11 h-11 flex items-center justify-center text-muted shrink-0" aria-label={`Remove ${item.name}`}>
                    <X size={18} strokeWidth={1.6} />
                  </button>
                </div>
                <div className="mt-auto pt-3 flex items-center justify-between">
                  <div className="flex items-center border border-line rounded-lg">
                    <button onClick={() => updateQuantity(item.id, -1)} className="w-10 h-10 flex items-center justify-center" aria-label={item.quantity === 1 ? `Remove ${item.name}` : 'Decrease quantity'}>
                      <Minus size={15} />
                    </button>
                    <span className="w-7 text-center text-[15px] tabular-nums" aria-live="polite">{item.quantity}</span>
                    <button
                      onClick={() => updateQuantity(item.id, 1)}
                      disabled={item.quantity >= item.maxStock}
                      className="w-10 h-10 flex items-center justify-center disabled:opacity-30"
                      aria-label="Increase quantity"
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                  <p className="text-[15px] font-semibold tabular-nums">{formatPrice(item.price * item.quantity)}</p>
                </div>
                {item.quantity >= item.maxStock && <p className="text-[12px] text-accent mt-1.5">That&apos;s all we have in stock</p>}
              </div>
            </li>
          ))}
        </ul>

        {/* Summary */}
        <aside className="lg:col-span-5 mt-8 lg:mt-0 lg:sticky lg:top-24 rounded-[var(--radius-card)] bg-surface p-5 sm:p-6 text-[15px]">
          <h2 className="text-[17px] font-semibold mb-4">Order summary</h2>
          <dl className="space-y-2">
            <div className="flex justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd className="tabular-nums">{formatPrice(subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Delivery</dt>
              <dd className="tabular-nums">{byCity ? 'At checkout' : delivery === 0 ? 'Free' : formatPrice(delivery)}</dd>
            </div>
            <div className="flex justify-between text-[17px] font-semibold pt-3 mt-1 border-t border-line">
              <dt>{byCity ? 'Total before delivery' : 'Total'}</dt>
              <dd className="tabular-nums">{formatPrice(total)}</dd>
            </div>
          </dl>
          {byCity ? (
            <p className="mt-3 text-[13px] text-muted">Delivery charges depend on your city — you’ll see them at checkout.</p>
          ) : freeLeft > 0 && (
            <p className="mt-3 text-[13px] text-muted">Add {formatPrice(freeLeft)} more for free delivery.</p>
          )}
          <Link href="/checkout" className="hidden lg:flex mt-5 h-12 rounded-lg bg-ink text-white text-[15px] font-semibold items-center justify-center">
            Checkout
          </Link>
          <ul className="mt-5 space-y-2.5 text-[13px] text-ink-soft">
            <li className="flex gap-2.5"><Truck size={17} strokeWidth={1.6} className="shrink-0" /> Delivery across Pakistan</li>
            <li className="flex gap-2.5"><RotateCcw size={17} strokeWidth={1.6} className="shrink-0" /> Lifetime returns and size exchanges</li>
          </ul>
        </aside>
      </div>

      {/* Mobile checkout bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-canvas border-t border-line pb-safe">
        <div className="px-4 h-[68px] flex items-center gap-4">
          <div className="min-w-0">
            <p className="text-[12px] text-muted leading-tight">Total</p>
            <p className="text-[17px] font-semibold tabular-nums leading-tight">{formatPrice(total)}</p>
          </div>
          <Link href="/checkout" className="flex-1 h-12 rounded-lg bg-ink text-white text-[15px] font-semibold flex items-center justify-center">
            Checkout
          </Link>
        </div>
      </div>
    </div>
  );
}
