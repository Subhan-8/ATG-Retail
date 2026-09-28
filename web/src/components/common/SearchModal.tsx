'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Search, X, TrendingUp, Clock, ArrowRight } from 'lucide-react';
import { useSearchStore } from '@/store';
import { MOCK_PRODUCTS } from '@/lib/mock-data';
import { formatPrice } from '@/lib/utils';

import { Product } from '@/types';

export function SearchModal() {
  const { isOpen, closeSearch, query, setQuery, recentSearches, addRecentSearch } = useSearchStore();
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const [productsList, setProductsList] = useState<Product[]>(MOCK_PRODUCTS);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQuery(query);
    }, 150);
    return () => clearTimeout(handler);
  }, [query]);

  // Fetch live store POS items when search modal opens
  useEffect(() => {
    if (isOpen) {
      setIsLoading(true);
      fetch('/api/products?limit=1500')
        .then((res) => res.json())
        .then((data) => {
          if (data.products && data.products.length > 0) {
            setProductsList(data.products);
          }
        })
        .catch((err) => console.error('Error fetching products for search:', err))
        .finally(() => setIsLoading(false));
    }
  }, [isOpen]);

  const searchResults = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    if (!q) return [];

    interface SearchMatch {
      product: Product;
      score: number;
      matchingVariant?: import('@/types').ProductVariant;
    }

    const matches: SearchMatch[] = [];

    for (const p of productsList) {
      const itemNo = (p.itemNo || '').toLowerCase();
      const sku = (p.sku || '').toLowerCase();
      const exactItemNo = itemNo === q;
      const startsWithItemNo = itemNo.startsWith(q);
      const containsItemNo = itemNo.includes(q);

      // Check variant codes (e.g. 1000A, 1000B, 877F)
      const matchingVariant = p.variants?.find((v) => {
        const vCode = (v.itemCode || v.sku || '').toLowerCase();
        const vLabel = (v.label || '').toLowerCase();
        return vCode === q || vCode.includes(q) || (q.length === 1 && vLabel === q);
      });

      const exactVariantCode = Boolean(
        matchingVariant &&
          (matchingVariant.itemCode || matchingVariant.sku || '').toLowerCase() === q
      );

      const nameMatch = p.name.toLowerCase().includes(q);
      const descMatch = p.description.toLowerCase().includes(q);
      const catMatch = (p.posCategory || p.category || '').toLowerCase().includes(q);
      const genderMatch = p.gender.toLowerCase().includes(q);

      const isMatch =
        exactItemNo ||
        startsWithItemNo ||
        containsItemNo ||
        exactVariantCode ||
        Boolean(matchingVariant) ||
        sku.includes(q) ||
        nameMatch ||
        descMatch ||
        catMatch ||
        genderMatch;

      if (!isMatch) continue;

      // Score for ranking: exact code match > prefix code match > name match
      let score = 0;
      if (exactVariantCode) score += 100;
      if (exactItemNo) score += 90;
      if (startsWithItemNo) score += 70;
      if (matchingVariant) score += 50;
      if (containsItemNo) score += 40;
      if (nameMatch) score += 30;

      matches.push({ product: p, score, matchingVariant });
    }

    matches.sort((a, b) => b.score - a.score);
    return matches.slice(0, 10);
  }, [debouncedQuery, productsList]);

  const popularSearches = ['1000', 'Kurta', 'Frock', 'Suit', 'Linen'];
  const suggestedCategories = [
    { name: 'Boys Kurta & Sets', href: '/shop/boys' },
    { name: 'Girls Frocks & Suits', href: '/shop/girls' },
    { name: 'Baby Rompers & Gifts', href: '/shop/baby' },
    { name: 'Special Sale Collection', href: '/shop/sale' },
  ];

  if (!isOpen) return null;

  const handleSelectProduct = (name: string) => {
    addRecentSearch(name);
    closeSearch();
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#FAF8F5]/98 backdrop-blur-md animate-fade-in">
      {/* Top Search Input Bar */}
      <div className="border-b border-[#EBE6DE] px-4 sm:px-6 py-4 bg-white/80">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <Search size={22} className="text-slate-400 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by Item Code (e.g. 1000, 1000A, 877), name, kurta, dress..."
            className="w-full text-base sm:text-lg bg-transparent text-slate-900 placeholder:text-slate-400 outline-none font-medium"
            autoFocus
          />
          {query ? (
            <button
              onClick={() => setQuery('')}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Clear input"
            >
              <X size={18} />
            </button>
          ) : null}
          <button
            onClick={closeSearch}
            className="text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-900 px-2 py-1 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>

      {/* Search Body Content */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 max-w-3xl mx-auto w-full">
        {/* Live Search Results */}
        {debouncedQuery.trim() ? (
          <div>
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs uppercase tracking-wider font-semibold text-slate-500">
                Search Results ({searchResults.length})
              </span>
              {searchResults.length > 0 && (
                <Link
                  href={`/shop?q=${encodeURIComponent(debouncedQuery)}`}
                  onClick={() => {
                    addRecentSearch(debouncedQuery);
                    closeSearch();
                  }}
                  className="text-xs font-semibold text-[#B36B4F] flex items-center gap-1 hover:underline"
                >
                  View in Shop Catalog <ArrowRight size={13} />
                </Link>
              )}
            </div>

            {searchResults.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-base font-semibold text-slate-800">No items found for &ldquo;{debouncedQuery}&rdquo;</p>
                <p className="text-xs text-slate-500 mt-1">
                  Try typing the item code saved in the desktop app (e.g. &ldquo;1000&rdquo;, &ldquo;1000A&rdquo;), or keywords like &ldquo;Kurta&rdquo; or &ldquo;Frock&rdquo;.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {searchResults.map(({ product, matchingVariant }) => (
                  <Link
                    key={product.id}
                    href={`/product/${product.slug}`}
                    onClick={() => handleSelectProduct(product.name)}
                    className="flex items-center gap-3 p-2.5 rounded-2xl bg-white border border-[#EBE6DE] hover:border-slate-400 hover:shadow-xs transition-all group"
                  >
                    <div className="relative w-16 h-20 bg-[#F8F6F2] rounded-xl overflow-hidden shrink-0 border border-slate-100 p-1">
                      <Image
                        src={matchingVariant?.imageUrl || product.images[0] || '/boy_kurta.jpg'}
                        alt={product.name}
                        fill
                        sizes="64px"
                        className="object-contain group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] tracking-wider uppercase font-semibold text-[#B36B4F]">
                          {product.posCategory || product.category}
                        </span>
                        {product.itemNo && (
                          <span className="text-[10px] font-mono font-bold bg-slate-900 text-white px-1.5 py-0.5 rounded shadow-xs">
                            #{product.itemNo}
                          </span>
                        )}
                        {matchingVariant && matchingVariant.itemCode && matchingVariant.itemCode !== product.itemNo && (
                          <span className="text-[9px] font-mono font-semibold bg-amber-100 text-amber-900 px-1 py-0.2 rounded border border-amber-200">
                            Var {matchingVariant.label} ({matchingVariant.itemCode})
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                        {product.name}
                      </h4>
                      <p className="text-xs font-bold text-slate-900 mt-0.5">
                        {formatPrice(matchingVariant?.salePrice || product.price)}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Recent & Popular Suggestions */
          <div className="space-y-8">
            {recentSearches.length > 0 && (
              <div>
                <span className="text-xs uppercase tracking-wider font-semibold text-slate-500 flex items-center gap-1.5 mb-3">
                  <Clock size={14} /> Recent Searches
                </span>
                <div className="flex flex-wrap gap-2">
                  {recentSearches.map((term) => (
                    <button
                      key={term}
                      onClick={() => setQuery(term)}
                      className="text-xs px-3.5 py-1.5 rounded-full bg-white border border-[#E5E0D8] text-slate-700 hover:border-slate-800 transition-colors cursor-pointer"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <span className="text-xs uppercase tracking-wider font-semibold text-slate-500 flex items-center gap-1.5 mb-3">
                <TrendingUp size={14} /> Popular Inquiries
              </span>
              <div className="flex flex-wrap gap-2">
                {popularSearches.map((term) => (
                  <button
                    key={term}
                    onClick={() => setQuery(term)}
                    className="text-xs px-3.5 py-1.5 rounded-full bg-white border border-[#E5E0D8] text-slate-700 hover:border-slate-800 transition-colors cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="text-xs uppercase tracking-wider font-semibold text-slate-500 mb-3 block">
                Featured Departments
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {suggestedCategories.map((c) => (
                  <Link
                    key={c.name}
                    href={c.href}
                    onClick={closeSearch}
                    className="p-3.5 rounded-2xl bg-white border border-[#EBE6DE] hover:border-slate-800 transition-all text-xs font-semibold text-slate-800 block text-center"
                  >
                    {c.name}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
