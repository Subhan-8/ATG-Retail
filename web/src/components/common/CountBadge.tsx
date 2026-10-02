'use client';

import React, { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

/**
 * Small count bubble (bag / wishlist). Pops when the count goes up after the page has
 * loaded — not when a saved bag is restored on page load.
 */
export function CountBadge({ n, ready, className }: { n: number; ready: boolean; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef<number | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (prev.current !== null && n > prev.current && ref.current) {
      const el = ref.current;
      el.classList.remove('animate-pop');
      void el.offsetWidth; // restart the animation
      el.classList.add('animate-pop');
    }
    prev.current = n;
  }, [n, ready]);

  if (n <= 0) return null;
  return (
    <span
      ref={ref}
      className={cn(
        'absolute min-w-4 h-4 px-1 rounded-full bg-ink text-white text-[10px] font-semibold flex items-center justify-center',
        className
      )}
    >
      {n}
    </span>
  );
}
