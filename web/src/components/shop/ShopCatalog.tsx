'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { SlidersHorizontal, ArrowUpDown, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { Product, FilterState, SortOption } from '@/types';
import { ProductCard } from '@/components/product/ProductCard';
import { FilterDrawer } from '@/components/shop/FilterDrawer';
import { SortDrawer, SORT_OPTIONS } from '@/components/shop/SortDrawer';
import { matchesSmartSearch } from '@/lib/search';
import { getSizeWeight } from '@/lib/products';
import { STYLE_OPTIONS, productStyle } from '@/lib/product-style';

function getPageNumbers(currentPage: number, totalPages: number): (number | '...')[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  if (currentPage <= 4) {
    return [1, 2, 3, 4, 5, '...', totalPages];
  }
  if (currentPage >= totalPages - 3) {
    return [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  }
  return [1, '...', currentPage - 1, currentPage, currentPage + 1, '...', totalPages];
}

interface ShopCatalogProps {
  initialProducts?: Product[];
  initialCategory?: string;
  pageTitle?: string;
  pageDescription?: string;
  heroImage?: string;
}

const DEFAULT_FILTERS: FilterState = {
  category: [],
  gender: [],
  ageRange: [],
  size: [],
  style: [],
  color: [],
  minPrice: 0,
  maxPrice: 15000,
  inStockOnly: false,
  onSaleOnly: false,
};

export function ShopCatalog({
  initialProducts,
  initialCategory,
  pageTitle,
  pageDescription,
  heroImage,
}: ShopCatalogProps) {
  const [productsList, setProductsList] = useState<Product[]>(() => {
    return initialProducts || [];
  });
  const [isLoading, setIsLoading] = useState(!initialProducts || initialProducts.length === 0);
  const [searchQuery, setSearchQuery] = useState('');

  // Check URL query parameters (e.g. ?q=summer+clothes, ?gender=boys, ?sizes=16,18) on mount
  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('q') || params.get('search') || params.get('code') || '';
      if (q) setSearchQuery(q);

      const genderParam = params.get('gender');
      const sizeParam = params.get('size') || params.get('sizes');
      const catParam = params.get('category');

      if (genderParam || sizeParam || catParam) {
        setFilters((prev) => ({
          ...prev,
          gender: genderParam ? [genderParam.toLowerCase()] : prev.gender,
          size: sizeParam
            ? sizeParam
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : prev.size,
          category: catParam ? [catParam] : prev.category,
        }));
      }
    }
  }, []);

  // Auto-fetch live store products if not passed via props
  React.useEffect(() => {
    if (!initialProducts || initialProducts.length === 0) {
      setIsLoading(true);
      fetch('/api/products?limit=1500')
        .then((res) => res.json())
        .then((data) => {
          if (data.products && data.products.length > 0) {
            setProductsList(data.products);
          }
        })
        .catch((err) => console.error('Error fetching live products:', err))
        .finally(() => setIsLoading(false));
    }
  }, [initialProducts]);

  // Dynamically extract categories fetched from the app
  const availableCategories = useMemo(() => {
    const cats = new Set<string>();
    productsList.forEach((p) => {
      if (p.posCategory) cats.add(p.posCategory);
      else if (p.category) cats.add(p.category);
    });
    return Array.from(cats).sort();
  }, [productsList]);

  // Dynamically extract actual in-stock sizes from variants and size ranges
  const availableSizes = useMemo(() => {
    const sizes = new Set<string>();
    productsList.forEach((p) => {
      (p.variants || []).forEach((v) => {
        if (v.size && (v.stock || 0) > 0) sizes.add(v.size);
      });
      if (sizes.size === 0) {
        (p.sizes || []).forEach((s) => sizes.add(s));
      }
    });
    return Array.from(sizes).sort((a, b) => getSizeWeight(a) - getSizeWeight(b));
  }, [productsList]);

  const availableStyles = useMemo(() => {
    const present = new Set(productsList.map((p) => productStyle(p.posCategory)).filter(Boolean));
    return STYLE_OPTIONS.filter((o) => present.has(o.value)).map(({ value, label }) => ({ value, label }));
  }, [productsList]);

  const availableGenders = useMemo(
    () => [
      { label: 'Boys', value: 'boys' },
      { label: 'Girls', value: 'girls' },
      { label: 'Baby', value: 'baby' },
    ],
    []
  );

  const [filters, setFilters] = useState<FilterState>(() => {
    if (initialCategory && initialCategory !== 'all') {
      return { ...DEFAULT_FILTERS, category: [initialCategory] };
    }
    return DEFAULT_FILTERS;
  });

  const [sortOption, setSortOption] = useState<SortOption>('newest');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isSortOpen, setIsSortOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 24;

  // Reset to page 1 whenever filters, sorting, or search change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [filters, sortOption, initialCategory, searchQuery]);

  // Active filter count calculation
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.category.length > 0 && !initialCategory) count += filters.category.length;
    if (filters.gender.length > 0) count += filters.gender.length;
    if (filters.ageRange.length > 0) count += filters.ageRange.length;
    if (filters.size.length > 0) count += filters.size.length;
    if (filters.style.length > 0) count += filters.style.length;
    if (filters.inStockOnly) count += 1;
    if (filters.maxPrice < 15000) count += 1;
    if (searchQuery.trim()) count += 1;
    return count;
  }, [filters, initialCategory, searchQuery]);

  // Filter & sort logic
  const filteredProducts = useMemo(() => {
    return productsList
      .map((product) => {
        // Smart Search Query Filter (supports "summer clothes", "winter clothes", codes, etc.)
        let searchScore = 0;
        let isSearchMatch = true;
        if (searchQuery.trim()) {
          const res = matchesSmartSearch(product, searchQuery);
          isSearchMatch = res.isMatch;
          searchScore = res.score;
        }

        return { product, isSearchMatch, searchScore };
      })
      .filter(({ product, isSearchMatch }) => {
        if (!isSearchMatch) return false;

        // Category filter (supports categories from the app like "Boy F/S", "Girl WTR")
        if (filters.category.length > 0) {
          const catMatch = filters.category.some((c) => {
            const cLower = c.toLowerCase();
            return (
              (product.posCategory && product.posCategory.toLowerCase() === cLower) ||
              (product.category && product.category.toLowerCase() === cLower)
            );
          });
          if (!catMatch) return false;
        }

        // Gender filter (gender-wise)
        if (filters.gender.length > 0) {
          const genderMatch = filters.gender.some((g) => {
            const gLower = g.toLowerCase();
            const gBase = gLower.replace(/s$/, '');
            return (
              product.gender.toLowerCase() === gLower ||
              (product.posCategory && product.posCategory.toLowerCase().includes(gBase)) ||
              (product.category && product.category.toLowerCase().includes(gBase))
            );
          });
          if (!genderMatch) return false;
        }

        // Age range
        if (filters.ageRange.length > 0 && !filters.ageRange.includes(product.ageRange)) {
          return false;
        }

        // Category (Summer / Winter / Full sleeves)
        if (filters.style.length > 0) {
          const style = productStyle(product.posCategory);
          if (!style || !filters.style.includes(style)) return false;
        }

        // Size filter (size-wise)
        if (filters.size.length > 0) {
          const lowerTargets = filters.size.map((sz) => sz.trim().toLowerCase());
          const hasSize =
            product.sizes.some((s) => lowerTargets.includes(s.trim().toLowerCase())) ||
            product.variants?.some((v) =>
              lowerTargets.includes((v.size || '').trim().toLowerCase()) ||
              lowerTargets.includes((v.label || '').trim().toLowerCase())
            );
          if (!hasSize) return false;
        }

        // In stock only
        if (filters.inStockOnly && !product.inStock) {
          return false;
        }

        // Price range
        if (filters.maxPrice > 0 && product.price > filters.maxPrice) {
          return false;
        }

        return true;
      })
      .sort((a, b) => {
        // Prioritize smart search score
        if (searchQuery.trim() && b.searchScore !== a.searchScore) {
          return b.searchScore - a.searchScore;
        }

        switch (sortOption) {
          case 'newest':
            return new Date(b.product.createdAt).getTime() - new Date(a.product.createdAt).getTime();
          case 'price-asc':
            return a.product.price - b.product.price;
          case 'price-desc':
            return b.product.price - a.product.price;
          case 'rating':
            return b.product.rating - a.product.rating;
          case 'best-selling':
            return (b.product.reviewCount || 0) - (a.product.reviewCount || 0);
          case 'featured':
          default:
            return (b.product.inStock ? 1 : 0) - (a.product.inStock ? 1 : 0);
        }
      })
      .map((item) => item.product);
  }, [productsList, searchQuery, initialCategory, filters, sortOption]);

  // Pagination computations
  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, filteredProducts.length);
  const currentPieces = useMemo(() => {
    return filteredProducts.slice(startIndex, endIndex);
  }, [filteredProducts, startIndex, endIndex]);

  const handlePageChange = (newPage: number) => {
    if (newPage < 1 || newPage > totalPages) return;
    setCurrentPage(newPage);
    const catalogElement = document.getElementById('catalog-content');
    if (catalogElement) {
      catalogElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 200, behavior: 'smooth' });
    }
  };

  const pageNumbers = useMemo(() => {
    return getPageNumbers(currentPage, totalPages);
  }, [currentPage, totalPages]);

  const handleResetFilters = () => {
    setSearchQuery('');
    if (initialCategory && initialCategory !== 'all') {
      setFilters({ ...DEFAULT_FILTERS, category: [initialCategory] });
    } else {
      setFilters(DEFAULT_FILTERS);
    }
  };

  const sortLabel = SORT_OPTIONS.find((o) => o.value === sortOption)?.label || 'Newest';

  const categoryChips = [
    { label: 'Shop all', href: '/shop', active: !initialCategory || initialCategory === 'all' },
    { label: 'Boys', href: '/shop/boys', active: initialCategory === 'boys' },
    { label: 'Girls', href: '/shop/girls', active: initialCategory === 'girls' },
    { label: 'Baby', href: '/shop/baby', active: initialCategory === 'baby' },
  ];

  const chip = 'inline-flex items-center gap-1 h-8 px-3 rounded-full border border-line text-[13px]';

  return (
    <div className="pb-10">
      {/* Heading */}
      <section className="max-w-7xl mx-auto px-4 sm:px-8 pt-5 sm:pt-8">
        <h1 className="text-[24px] sm:text-3xl font-semibold tracking-tight">{pageTitle || 'Shop all'}</h1>
        {pageDescription && <p className="mt-1.5 text-[14px] text-muted max-w-xl">{pageDescription}</p>}

        <nav className="mt-4 -mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 overflow-x-auto no-scrollbar" aria-label="Categories">
          {categoryChips.map((c) => (
            <Link
              key={c.href}
              href={c.href}
              aria-current={c.active ? 'page' : undefined}
              className={`shrink-0 h-9 px-4 rounded-full text-[14px] inline-flex items-center border transition-colors ${
                c.active ? 'bg-ink text-white border-ink' : 'border-line text-ink-soft hover:border-line-strong'
              }`}
            >
              {c.label}
            </Link>
          ))}
        </nav>
      </section>

      {/* Sticky toolbar */}
      <div className="sticky top-14 sm:top-16 z-20 bg-canvas/95 backdrop-blur border-b border-line mt-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-12 flex items-center justify-between gap-3">
          <p className="text-[13px] text-muted" aria-live="polite">
            {isLoading ? 'Loading…' : `${filteredProducts.length} ${filteredProducts.length === 1 ? 'item' : 'items'}`}
          </p>
          <div className="flex items-center gap-1 -mr-2">
            <button onClick={() => setIsFilterOpen(true)} className="h-11 px-2.5 flex items-center gap-1.5 text-[14px] font-medium">
              <SlidersHorizontal size={16} strokeWidth={1.7} /> Filter
              {activeFilterCount > 0 && (
                <span className="min-w-5 h-5 px-1 rounded-full bg-ink text-white text-[11px] flex items-center justify-center">{activeFilterCount}</span>
              )}
            </button>
            <button onClick={() => setIsSortOpen(true)} className="h-11 px-2.5 flex items-center gap-1.5 text-[14px] font-medium">
              <ArrowUpDown size={16} strokeWidth={1.7} /> <span className="hidden sm:inline">Sort: </span>{sortLabel}
            </button>
          </div>
        </div>

        {activeFilterCount > 0 && (
          <div className="max-w-7xl mx-auto px-4 sm:px-8 pb-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
            {searchQuery.trim() && (
              <button onClick={() => setSearchQuery('')} className={chip}>
                &ldquo;{searchQuery}&rdquo; <X size={13} />
              </button>
            )}
            {!initialCategory &&
              filters.category.map((cat) => (
                <button key={cat} onClick={() => setFilters({ ...filters, category: filters.category.filter((c) => c !== cat) })} className={`${chip} capitalize`}>
                  {cat.toLowerCase()} <X size={13} />
                </button>
              ))}
            {filters.gender.map((g) => (
              <button key={g} onClick={() => setFilters({ ...filters, gender: filters.gender.filter((x) => x !== g) })} className={`${chip} capitalize`}>
                {g} <X size={13} />
              </button>
            ))}
            {filters.style.map((st) => (
              <button key={st} onClick={() => setFilters({ ...filters, style: filters.style.filter((x) => x !== st) })} className={chip}>
                {STYLE_OPTIONS.find((o) => o.value === st)?.label || st} <X size={13} />
              </button>
            ))}
            {filters.size.map((sz) => (
              <button key={sz} onClick={() => setFilters({ ...filters, size: filters.size.filter((x) => x !== sz) })} className={chip}>
                Size {sz} <X size={13} />
              </button>
            ))}
            {filters.maxPrice < 15000 && (
              <button onClick={() => setFilters({ ...filters, maxPrice: 15000 })} className={chip}>
                Under Rs {filters.maxPrice.toLocaleString()} <X size={13} />
              </button>
            )}
            <button onClick={handleResetFilters} className="shrink-0 h-8 px-2 text-[13px] underline underline-offset-4">
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* Grid */}
      <div className="max-w-7xl mx-auto px-4 sm:px-8 pt-5" id="catalog-content">
        {isLoading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-7 sm:gap-x-5" aria-hidden="true">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i}>
                <div className="aspect-[4/5] rounded-[var(--radius-card)] bg-surface animate-pulse" />
                <div className="h-3 bg-surface rounded mt-3 w-3/4" />
                <div className="h-3 bg-surface rounded mt-2 w-1/3" />
              </div>
            ))}
          </div>
        ) : filteredProducts.length > 0 ? (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-7 sm:gap-x-5 sm:gap-y-9">
              {currentPieces.map((product, idx) => (
                <ProductCard key={product.id} product={product} priority={idx < 4} index={idx} />
              ))}
            </div>

            {totalPages > 1 && (
              <nav className="mt-12 flex items-center justify-center gap-1" aria-label="Pagination">
                <button
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage <= 1}
                  className="w-11 h-11 flex items-center justify-center rounded-lg disabled:opacity-30"
                  aria-label="Previous page"
                >
                  <ChevronLeft size={18} />
                </button>
                {pageNumbers.map((p, idx) =>
                  p === '...' ? (
                    <span key={`gap-${idx}`} className="w-8 text-center text-muted">…</span>
                  ) : (
                    <button
                      key={p}
                      onClick={() => handlePageChange(Number(p))}
                      aria-current={p === currentPage ? 'page' : undefined}
                      className={`w-11 h-11 rounded-lg text-[14px] ${p === currentPage ? 'bg-ink text-white font-semibold' : 'text-ink-soft hover:bg-surface'}`}
                    >
                      {p}
                    </button>
                  )
                )}
                <button
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage >= totalPages}
                  className="w-11 h-11 flex items-center justify-center rounded-lg disabled:opacity-30"
                  aria-label="Next page"
                >
                  <ChevronRight size={18} />
                </button>
              </nav>
            )}
          </>
        ) : (
          <div className="text-center py-20 max-w-sm mx-auto">
            <h2 className="text-[17px] font-semibold">Nothing matches those filters</h2>
            <p className="text-[14px] text-muted mt-1.5">Try a different size or category, or clear the filters.</p>
            <button onClick={handleResetFilters} className="mt-5 h-11 px-5 rounded-lg bg-ink text-white text-[14px] font-semibold">
              Clear filters
            </button>
          </div>
        )}
      </div>

      <FilterDrawer
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        filters={filters}
        onFilterChange={setFilters}
        onReset={handleResetFilters}
        totalResults={filteredProducts.length}
        availableCategories={availableCategories}
        availableSizes={availableSizes}
        availableStyles={availableStyles}
        availableGenders={availableGenders}
      />

      <SortDrawer isOpen={isSortOpen} onClose={() => setIsSortOpen(false)} currentSort={sortOption} onSortChange={setSortOption} />
    </div>
  );
}
