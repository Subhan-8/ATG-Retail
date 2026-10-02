'use client';

import React from 'react';
import { Drawer } from '@/components/ui/Drawer';
import { Button } from '@/components/ui/Button';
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
}

export function FilterDrawer({
  isOpen,
  onClose,
  filters,
  onFilterChange,
  onReset,
  totalResults,
  availableCategories = [],
  availableSizes = [],
  availableGenders = [
    { label: 'Boys', value: 'boys' },
    { label: 'Girls', value: 'girls' },
    { label: 'Baby & Newborn', value: 'baby' },
    { label: 'Unisex', value: 'unisex' },
  ],
}: FilterDrawerProps) {
  const toggleArrayFilter = (key: keyof FilterState, val: string) => {
    const current = (filters[key] as string[]) || [];
    const updated = current.includes(val)
      ? current.filter((x) => x !== val)
      : [...current, val];
    onFilterChange({ ...filters, [key]: updated });
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title="Filter Collection"
      subtitle={`${totalResults} matching items`}
      position="bottom"
      className="max-w-md mx-auto"
    >
      <div className="p-5 space-y-6">
        {/* Availability Toggle */}
        <div className="flex items-center justify-between pb-4 border-b border-neutral-200">
          <div>
            <h4 className="text-sm font-semibold text-neutral-900">In Stock Only</h4>
            <p className="text-xs text-neutral-500">Show only pieces ready for immediate delivery</p>
          </div>
          <input
            type="checkbox"
            checked={filters.inStockOnly}
            onChange={(e) => onFilterChange({ ...filters, inStockOnly: e.target.checked })}
            className="w-5 h-5 rounded accent-ink cursor-pointer"
          />
        </div>

        {/* 1. GENDER FILTER (GENDER-WISE) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs uppercase tracking-wider font-bold text-neutral-700">
              Gender
            </h4>
            {filters.gender.length > 0 && (
              <button
                onClick={() => onFilterChange({ ...filters, gender: [] })}
                className="text-[11px] text-accent hover:underline"
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {availableGenders.map((g) => {
              const active = filters.gender.includes(g.value);
              return (
                <button
                  key={g.value}
                  onClick={() => toggleArrayFilter('gender', g.value)}
                  className={`text-xs px-3.5 py-1.5 rounded-full border transition-all cursor-pointer ${
                    active
                      ? 'bg-neutral-900 text-white border-neutral-900 font-semibold shadow-xs'
                      : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400'
                  }`}
                >
                  {g.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. CATEGORIES FILTER (CATEGORY-WISE, FETCHED FROM APP) */}
        {availableCategories.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-neutral-100">
            <div className="flex items-center justify-between">
              <h4 className="text-xs uppercase tracking-wider font-bold text-neutral-700">
                Categories (App)
              </h4>
              {filters.category.length > 0 && (
                <button
                  onClick={() => onFilterChange({ ...filters, category: [] })}
                  className="text-[11px] text-accent hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto pr-1">
              {availableCategories.map((cat) => {
                const active = filters.category.includes(cat);
                return (
                  <button
                    key={cat}
                    onClick={() => toggleArrayFilter('category', cat)}
                    className={`text-xs px-3.5 py-1.5 rounded-full border transition-all cursor-pointer ${
                      active
                        ? 'bg-ink text-white border-ink font-semibold shadow-xs'
                        : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. SIZE FILTER (SIZE-WISE) */}
        {availableSizes.length > 0 && (
          <div className="space-y-2.5 pt-2 border-t border-neutral-100">
            <div className="flex items-center justify-between">
              <h4 className="text-xs uppercase tracking-wider font-bold text-neutral-700">
                Size
              </h4>
              {filters.size.length > 0 && (
                <button
                  onClick={() => onFilterChange({ ...filters, size: [] })}
                  className="text-[11px] text-accent hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2 max-h-40 overflow-y-auto pr-1">
              {availableSizes.map((s) => {
                const active = filters.size.includes(s);
                return (
                  <button
                    key={s}
                    onClick={() => toggleArrayFilter('size', s)}
                    className={`py-2 px-1 text-center text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                      active
                        ? 'bg-neutral-900 text-white border-neutral-900 font-bold shadow-xs'
                        : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400'
                    }`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 4. Price Slider */}
        <div className="space-y-2.5 pt-2 border-t border-neutral-100">
          <div className="flex justify-between items-center text-xs">
            <span className="font-semibold text-neutral-700 uppercase tracking-wider">Maximum Price</span>
            <span className="font-bold text-neutral-900">{formatPrice(filters.maxPrice)}</span>
          </div>
          <input
            type="range"
            min="1000"
            max="15000"
            step="200"
            value={filters.maxPrice}
            onChange={(e) => onFilterChange({ ...filters, maxPrice: Number(e.target.value) })}
            className="w-full accent-ink cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-neutral-400">
            <span>Rs. 1,000</span>
            <span>Rs. 15,000</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="pt-4 border-t border-neutral-200 flex gap-3">
          <Button variant="outline" size="md" onClick={onReset} className="flex-1">
            Reset Filters
          </Button>
          <Button variant="primary" size="md" onClick={onClose} className="flex-1">
            Apply ({totalResults})
          </Button>
        </div>
      </div>
    </Drawer>
  );
}
