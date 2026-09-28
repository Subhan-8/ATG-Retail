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
}

export function FilterDrawer({
  isOpen,
  onClose,
  filters,
  onFilterChange,
  onReset,
  totalResults,
}: FilterDrawerProps) {
  const categories = [
    { label: 'Boys', value: 'boys' },
    { label: 'Girls', value: 'girls' },
    { label: 'Baby & Newborn', value: 'baby' },
    { label: 'Special Sale', value: 'sale' },
  ];

  const ageRanges = ['0-12M', '1-4Y', '2-5Y', '3-6Y', '4-10Y', '6-14Y'];
  const sizes = ['Newborn', '0-3M', '3-6M', '6-12M', '12-18M', '18-24M', '2-3Y', '3-4Y', '4-5Y', '5-6Y', '6-7Y', '8-9Y', '10-11Y', '12-13Y', '14-15Y'];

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
      title="Filter Pieces"
      subtitle={`${totalResults} matching designs`}
      position="bottom"
      className="max-w-md mx-auto"
    >
      <div className="p-5 space-y-6">
        {/* Availability Toggle */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">In Stock Only</h4>
            <p className="text-xs text-slate-500">Exclude pieces currently awaiting restock</p>
          </div>
          <input
            type="checkbox"
            checked={filters.inStockOnly}
            onChange={(e) => onFilterChange({ ...filters, inStockOnly: e.target.checked })}
            className="w-5 h-5 rounded accent-slate-900 cursor-pointer"
          />
        </div>

        {/* Categories */}
        <div className="space-y-2.5">
          <h4 className="text-xs uppercase tracking-wider font-semibold text-slate-500">
            Department
          </h4>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => {
              const active = filters.category.includes(c.value);
              return (
                <button
                  key={c.value}
                  onClick={() => toggleArrayFilter('category', c.value)}
                  className={`text-xs px-3.5 py-1.5 rounded-full border transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Age Groups */}
        <div className="space-y-2.5">
          <h4 className="text-xs uppercase tracking-wider font-semibold text-slate-500">
            Age Range
          </h4>
          <div className="flex flex-wrap gap-2">
            {ageRanges.map((age) => {
              const active = filters.ageRange.includes(age);
              return (
                <button
                  key={age}
                  onClick={() => toggleArrayFilter('ageRange', age)}
                  className={`text-xs px-3.5 py-1.5 rounded-full border transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {age}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sizes */}
        <div className="space-y-2.5">
          <h4 className="text-xs uppercase tracking-wider font-semibold text-slate-500">
            Size Selection
          </h4>
          <div className="grid grid-cols-4 gap-1.5">
            {sizes.map((s) => {
              const active = filters.size.includes(s);
              return (
                <button
                  key={s}
                  onClick={() => toggleArrayFilter('size', s)}
                  className={`py-2 px-1 text-center text-xs rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </div>

        {/* Price Slider */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <div className="flex justify-between items-center text-xs">
            <span className="font-semibold text-slate-500 uppercase tracking-wider">Maximum Price</span>
            <span className="font-bold text-slate-900">{formatPrice(filters.maxPrice)}</span>
          </div>
          <input
            type="range"
            min="1500"
            max="6000"
            step="100"
            value={filters.maxPrice}
            onChange={(e) => onFilterChange({ ...filters, maxPrice: Number(e.target.value) })}
            className="w-full accent-slate-900 cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>Rs. 1,500</span>
            <span>Rs. 6,000+</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="pt-4 border-t border-slate-200 flex gap-3">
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
