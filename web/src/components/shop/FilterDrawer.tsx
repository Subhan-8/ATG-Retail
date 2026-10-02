'use client';

import React from 'react';
import { Drawer } from '@/components/ui/Drawer';
import { FilterState } from '@/types';
import { formatPrice } from '@/lib/utils';

interface FilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  filters: FilterState;
  onFilterChange: (filters: FilterState) => void;
  onReset: () => void;
  totalResults: number;
  availableCategories?: string[];
  availableSizes?: string[];
  availableGenders?: { label: string; value: string }[];
  /** Summer / Winter / Full sleeves present in current stock */
  availableStyles?: { label: string; value: string }[];
}

const MAX_PRICE = 15000;

export function FilterDrawer({
  isOpen,
  onClose,
  filters,
  onFilterChange,
  onReset,
  totalResults,
  availableSizes = [],
  availableStyles = [],
  availableGenders = [
    { label: 'Boys', value: 'boys' },
    { label: 'Girls', value: 'girls' },
    { label: 'Baby', value: 'baby' },
  ],
}: FilterDrawerProps) {
  const toggle = (key: 'gender' | 'size' | 'style', val: string) => {
    const current = filters[key] || [];
    onFilterChange({ ...filters, [key]: current.includes(val) ? current.filter((x) => x !== val) : [...current, val] });
  };

  const chip = (active: boolean) =>
    `h-10 min-w-11 px-4 rounded-lg border text-[14px] font-semibold transition-[background-color,border-color,color] duration-200 ${
      active ? 'bg-ink text-white border-ink' : 'border-line-strong hover:border-ink'
    }`;

  return (
    <Drawer isOpen={isOpen} onClose={onClose} title="Filter" position="bottom" className="max-w-lg mx-auto">
      <div className="px-5 pt-5 pb-28 space-y-7">
        <fieldset>
          <legend className="text-[15px] font-semibold mb-3">Department</legend>
          <div className="flex flex-wrap gap-2">
            {availableGenders
              .filter((g) => g.value !== 'unisex')
              .map((g) => {
                const active = filters.gender.includes(g.value);
                return (
                  <button key={g.value} type="button" aria-pressed={active} onClick={() => toggle('gender', g.value)} className={chip(active)}>
                    {g.label}
                  </button>
                );
              })}
          </div>
        </fieldset>

        {availableStyles.length > 0 && (
          <fieldset>
            <legend className="text-[15px] font-semibold mb-3">Category</legend>
            <div className="flex flex-wrap gap-2">
              {availableStyles.map((st) => {
                const active = filters.style.includes(st.value);
                return (
                  <button key={st.value} type="button" aria-pressed={active} onClick={() => toggle('style', st.value)} className={chip(active)}>
                    {st.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        {availableSizes.length > 0 && (
          <fieldset>
            <legend className="text-[15px] font-semibold mb-3">Size</legend>
            <div className="flex flex-wrap gap-2">
              {availableSizes.map((sz) => {
                const active = filters.size.includes(sz);
                return (
                  <button key={sz} type="button" aria-pressed={active} onClick={() => toggle('size', sz)} className={chip(active)}>
                    {sz}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        <fieldset>
          <div className="flex items-baseline justify-between mb-3">
            <legend className="text-[15px] font-semibold">Price</legend>
            <span className="text-[14px] font-semibold tabular-nums">
              {filters.maxPrice >= MAX_PRICE ? 'Any price' : `Up to ${formatPrice(filters.maxPrice)}`}
            </span>
          </div>
          <input
            type="range"
            min={500}
            max={MAX_PRICE}
            step={250}
            value={Math.min(filters.maxPrice, MAX_PRICE)}
            onChange={(e) => onFilterChange({ ...filters, maxPrice: Number(e.target.value) })}
            className="w-full accent-ink h-11"
            aria-label="Maximum price"
          />
        </fieldset>
      </div>

      {/* Sticky actions */}
      <div className="sticky bottom-0 bg-canvas border-t border-line px-5 py-3 pb-safe flex gap-3">
        <button type="button" onClick={onReset} className="h-12 px-5 rounded-lg border border-line-strong text-[15px] font-semibold">
          Clear
        </button>
        <button type="button" onClick={onClose} className="flex-1 h-12 rounded-lg bg-ink text-white text-[15px] font-semibold">
          Show {totalResults} {totalResults === 1 ? 'item' : 'items'}
        </button>
      </div>
    </Drawer>
  );
}
