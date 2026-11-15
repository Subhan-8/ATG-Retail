'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { useAutoSearchStore } from '@/store';

// Don't clutter distraction-free checkout or cart pages
const HIDDEN_ON = ['/checkout', '/cart'];

export function AutoSearchLauncher() {
  const pathname = usePathname();
  const { isOpen, openAutoSearch } = useAutoSearchStore();

  if (isOpen) return null;
  if (HIDDEN_ON.some((path) => pathname.startsWith(path))) return null;

  return (
    <aside aria-label="Auto Search Assistant" className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-30">
      <button
        type="button"
        onClick={openAutoSearch}
        className="group flex items-center gap-2 pl-3.5 pr-4 py-2.5 rounded-full bg-ink text-white text-xs font-semibold shadow-lg hover:shadow-xl hover:scale-105 active:scale-95 transition-all cursor-pointer border border-white/10"
        aria-label="Open Auto Search"
      >
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-400" />
        </span>
        <Sparkles size={14} className="text-amber-300 group-hover:rotate-12 transition-transform" />
        <span>Auto Search</span>
      </button>
    </aside>
  );
}
