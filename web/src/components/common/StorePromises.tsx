'use client';

import React from 'react';
import { Truck, RotateCcw, RefreshCw, Landmark } from 'lucide-react';
import { formatPrice } from '@/lib/utils';
import { CARD_PAYMENTS_ENABLED } from '@/lib/payment-config';
import { useStoreSettings } from '@/lib/use-store-settings';

/** Only promises the shop actually makes — values come from the desktop Store Settings. */
export function StorePromises({ className = '' }: { className?: string }) {
  const s = useStoreSettings();
  const items = [
    { icon: Truck, title: 'Free delivery', text: `On orders over ${formatPrice(s.free_delivery_threshold)}` },
    { icon: RotateCcw, title: 'Lifetime returns', text: 'Returns and size exchanges' },
    { icon: RefreshCw, title: 'Live stock', text: 'Synced with our shop in real time' },
    {
      icon: Landmark,
      title: CARD_PAYMENTS_ENABLED ? 'Card or bank transfer' : 'Bank transfer',
      text: CARD_PAYMENTS_ENABLED ? 'Pay the way you prefer' : 'Any Pakistani bank app or Raast',
    },
  ];

  return (
    <section className={`border-y border-line ${className}`} aria-label="Why shop with us">
      <ul className="max-w-7xl mx-auto px-4 sm:px-8 grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-6 py-8">
        {items.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex gap-3">
            <Icon size={20} strokeWidth={1.6} className="shrink-0 mt-0.5" />
            <div>
              <p className="text-[14px] font-semibold">{title}</p>
              <p className="text-[13px] text-muted leading-snug">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
