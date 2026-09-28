'use client';

import React from 'react';
import { Drawer } from '@/components/ui/Drawer';
import { Check } from 'lucide-react';
import { SortOption } from '@/types';

interface SortDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentSort: SortOption;
  onSortChange: (sort: SortOption) => void;
}

export function SortDrawer({ isOpen, onClose, currentSort, onSortChange }: SortDrawerProps) {
  const options: { label: string; value: SortOption }[] = [
    { label: 'Featured Curations', value: 'featured' },
    { label: 'Newest Arrivals', value: 'newest' },
    { label: 'Price: Low to High', value: 'price-asc' },
    { label: 'Price: High to Low', value: 'price-desc' },
    { label: 'Best Selling Pieces', value: 'best-selling' },
    { label: 'Highest Rated', value: 'rating' },
  ];

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title="Sort Pieces"
      position="bottom"
      className="max-w-md mx-auto"
    >
      <div className="p-4 space-y-1">
        {options.map((opt) => {
          const selected = currentSort === opt.value;
          return (
            <button
              key={opt.value}
              onClick={() => {
                onSortChange(opt.value);
                onClose();
              }}
              className={`w-full py-3.5 px-4 rounded-xl flex items-center justify-between text-sm transition-colors cursor-pointer ${
                selected ? 'bg-[#FAF8F5] text-slate-900 font-bold' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span>{opt.label}</span>
              {selected && <Check size={18} className="text-slate-900" />}
            </button>
          );
        })}
      </div>
    </Drawer>
  );
}
