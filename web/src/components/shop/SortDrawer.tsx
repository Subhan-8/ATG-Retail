'use client';

import React from 'react';
import { Check } from 'lucide-react';
import { Drawer } from '@/components/ui/Drawer';
import { SortOption } from '@/types';

interface SortDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentSort: SortOption;
  onSortChange: (sort: SortOption) => void;
}

// Only sorts backed by real data (no ratings or sales counts exist yet)
export const SORT_OPTIONS: { label: string; value: SortOption }[] = [
  { label: 'Newest', value: 'newest' },
  { label: 'Price: low to high', value: 'price-asc' },
  { label: 'Price: high to low', value: 'price-desc' },
];

export function SortDrawer({ isOpen, onClose, currentSort, onSortChange }: SortDrawerProps) {
  return (
    <Drawer isOpen={isOpen} onClose={onClose} title="Sort by" position="bottom" className="max-w-md mx-auto">
      <ul className="py-2">
        {SORT_OPTIONS.map((opt) => {
          const selected = currentSort === opt.value;
          return (
            <li key={opt.value}>
              <button
                onClick={() => {
                  onSortChange(opt.value);
                  onClose();
                }}
                aria-pressed={selected}
                className={`w-full h-14 px-5 flex items-center justify-between text-[15px] ${selected ? 'font-semibold' : 'text-ink-soft'}`}
              >
                {opt.label}
                {selected && <Check size={18} />}
              </button>
            </li>
          );
        })}
      </ul>
    </Drawer>
  );
}
