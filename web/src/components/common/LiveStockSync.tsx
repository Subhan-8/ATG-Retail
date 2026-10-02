'use client';

import { useCallback, useEffect } from 'react';
import { createClient } from '@supabase/supabase-js';
import { AlertCircle, X } from 'lucide-react';
import { stockKey, useCartStore, useLiveStockStore } from '@/store';

const POLL_MS = 20_000;
const NOTICE_MS = 9_000;

/**
 * Keeps stock live across the storefront without page reloads:
 *  1. Supabase Realtime: every product_variants UPDATE (desktop POS sale, web order,
 *     checkout hold/expiry) is pushed into useLiveStockStore within ~1s.
 *  2. Polling /api/stock for the codes in the cart (every 20s, on focus, on tab return)
 *     as a fallback for missed events or Realtime not being enabled.
 * Each update also reconciles the cart and raises a notice if a line sold out.
 */
export function LiveStockSync() {
  const cartCodes = useCartStore((s) =>
    Array.from(new Set(s.items.map((i) => stockKey(i.itemCode)).filter(Boolean))).sort().join(',')
  );
  const notices = useCartStore((s) => s.stockNotices);
  const dismissNotice = useCartStore((s) => s.dismissStockNotice);

  const applyStock = useCallback((entries: Record<string, number>) => {
    if (Object.keys(entries).length === 0) return;
    useLiveStockStore.getState().setStock(entries);
    useCartStore.getState().reconcileStock(entries);
  }, []);

  // 1. Realtime push
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) return;

    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const channel = client
      .channel('storefront-live-stock')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'product_variants' },
        (payload) => {
          const row = payload.new as { item_code?: string; stock_quantity?: number };
          const key = stockKey(row.item_code);
          if (!key || typeof row.stock_quantity !== 'number') return;
          applyStock({ [key]: Math.max(0, row.stock_quantity) });
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, [applyStock]);

  // 2. Polling fallback for items in the cart
  useEffect(() => {
    if (!cartCodes) return;
    let cancelled = false;

    const refresh = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const res = await fetch(`/api/stock?codes=${encodeURIComponent(cartCodes)}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data?.stock) applyStock(data.stock);
      } catch {
        /* offline — try again next tick */
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };

    refresh();
    const timer = setInterval(refresh, POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', refresh);
    };
  }, [cartCodes, applyStock]);

  // Auto-dismiss notices
  useEffect(() => {
    if (notices.length === 0) return;
    const timers = notices.map((n) => setTimeout(() => dismissNotice(n.id), NOTICE_MS));
    return () => timers.forEach(clearTimeout);
  }, [notices, dismissNotice]);

  if (notices.length === 0) return null;

  return (
    <div
      className="fixed inset-x-4 bottom-20 lg:bottom-6 lg:left-auto lg:right-6 lg:w-96 z-[100] flex flex-col gap-2"
      role="status"
      aria-live="polite"
    >
      {notices.map((n) => (
        <div
          key={n.id}
          className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-white px-4 py-3 shadow-lg"
        >
          <AlertCircle size={18} className="mt-0.5 shrink-0 text-amber-600" />
          <p className="flex-1 text-xs leading-relaxed text-neutral-800">{n.message}</p>
          <button
            type="button"
            onClick={() => dismissNotice(n.id)}
            className="shrink-0 text-neutral-400 hover:text-neutral-700"
            aria-label="Dismiss"
          >
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
