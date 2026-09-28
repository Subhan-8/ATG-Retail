'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { SlidersHorizontal, ArrowUpDown, X, Sparkles, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { Product, FilterState, SortOption } from '@/types';
import { MOCK_PRODUCTS, CATEGORIES } from '@/lib/mock-data';
import { ProductCard } from '@/components/product/ProductCard';
import { FilterDrawer } from '@/components/shop/FilterDrawer';
import { SortDrawer } from '@/components/shop/SortDrawer';
import { formatPrice } from '@/lib/utils';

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
  color: [],
  minPrice: 0,
  maxPrice: 6000,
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
    return initialProducts && initialProducts.length > 0 ? initialProducts : MOCK_PRODUCTS;
  });
  const [sourceFilter, setSourceFilter] = useState<'all' | 'pos' | 'lookbook'>('all');
  const [isLoading, setIsLoading] = useState(!initialProducts || initialProducts.length === 0);
  const [searchQuery, setSearchQuery] = useState('');

  // Check URL query parameters (e.g. ?q=1000 or ?search=877F) on mount
  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('q') || params.get('search') || params.get('code') || '';
      if (q) setSearchQuery(q);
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

  const [filters, setFilters] = useState<FilterState>(() => {
    if (initialCategory && initialCategory !== 'all') {
      if (initialCategory === 'sale') {
        return { ...DEFAULT_FILTERS, onSaleOnly: true };
      }
      return { ...DEFAULT_FILTERS, category: [initialCategory] };
    }
    return DEFAULT_FILTERS;
  });

  const [sortOption, setSortOption] = useState<SortOption>('featured');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isSortOpen, setIsSortOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(24);

  // Reset to page 1 whenever filters, sorting, search, or source change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [filters, sortOption, sourceFilter, initialCategory, searchQuery]);

  // Active filter count calculation
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.category.length > 0 && !initialCategory) count += filters.category.length;
    if (filters.gender.length > 0) count += filters.gender.length;
    if (filters.ageRange.length > 0) count += filters.ageRange.length;
    if (filters.size.length > 0) count += filters.size.length;
    if (filters.inStockOnly) count += 1;
    if (filters.onSaleOnly && initialCategory !== 'sale') count += 1;
    if (filters.maxPrice < 6000) count += 1;
    if (sourceFilter !== 'all') count += 1;
    if (searchQuery.trim()) count += 1;
    return count;
  }, [filters, initialCategory, sourceFilter, searchQuery]);

  // Filter & sort logic
  const filteredProducts = useMemo(() => {
    return productsList.filter((product) => {
      // Inventory source filter
      if (sourceFilter === 'pos' && !product.isLivePos) return false;
      if (sourceFilter === 'lookbook' && product.isLivePos) return false;

      // Search query filter (matches item_no, variant item_code, sku, label, name, description, category)
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const itemNo = (product.itemNo || '').toLowerCase();
        const sku = (product.sku || '').toLowerCase();
        const itemNoMatch = itemNo.includes(q);
        const skuMatch = sku.includes(q);
        const variantMatch = product.variants?.some((v) => {
          const vCode = (v.itemCode || v.sku || '').toLowerCase();
          const vLabel = (v.label || '').toLowerCase();
          return vCode.includes(q) || (q.length === 1 && vLabel === q);
        });
        const nameMatch = product.name.toLowerCase().includes(q);
        const descMatch = product.description.toLowerCase().includes(q);
        const catMatch = (product.posCategory || product.category || '').toLowerCase().includes(q);

        if (!itemNoMatch && !skuMatch && !variantMatch && !nameMatch && !descMatch && !catMatch) {
          return false;
        }
      }

      // Category filter
      if (initialCategory === 'sale' || filters.onSaleOnly) {
        if (!product.compareAtPrice || product.compareAtPrice <= product.price) return false;
      } else if (filters.category.length > 0) {
        if (!filters.category.includes(product.category)) return false;
      }

      // Gender
      if (filters.gender.length > 0 && !filters.gender.includes(product.gender)) {
        return false;
      }

      // Age range
      if (filters.ageRange.length > 0 && !filters.ageRange.includes(product.ageRange)) {
        return false;
      }

      // Sizes
      if (filters.size.length > 0) {
        const hasSize = product.sizes.some((s) => filters.size.includes(s));
        if (!hasSize) return false;
      }

      // In stock
      if (filters.inStockOnly && !product.inStock) {
        return false;
      }

      // Price range
      if (product.price > filters.maxPrice) {
        return false;
      }

      return true;
    }).sort((a, b) => {
      // Prioritize exact item code / variant code match at top
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const aExact =
          (a.itemNo || '').toLowerCase() === q ||
          a.variants?.some((v) => (v.itemCode || '').toLowerCase() === q);
        const bExact =
          (b.itemNo || '').toLowerCase() === q ||
          b.variants?.some((v) => (v.itemCode || '').toLowerCase() === q);
        if (aExact && !bExact) return -1;
        if (!aExact && bExact) return 1;
      }

      switch (sortOption) {
        case 'newest':
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        case 'price-asc':
          return a.price - b.price;
        case 'price-desc':
          return b.price - a.price;
        case 'rating':
          return b.rating - a.rating;
        case 'best-selling':
          return (b.isBestSeller ? 1 : 0) - (a.isBestSeller ? 1 : 0);
        case 'featured':
        default:
          return (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0);
      }
    });
  }, [filters, sortOption, initialCategory, sourceFilter, productsList, searchQuery]);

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
      if (initialCategory === 'sale') {
        setFilters({ ...DEFAULT_FILTERS, onSaleOnly: true });
      } else {
        setFilters({ ...DEFAULT_FILTERS, category: [initialCategory] });
      }
    } else {
      setFilters(DEFAULT_FILTERS);
    }
  };

  const getSortLabel = (sort: SortOption) => {
    switch (sort) {
      case 'newest':
        return 'Newest';
      case 'price-asc':
        return 'Price: Low';
      case 'price-desc':
        return 'Price: High';
      case 'rating':
        return 'Top Rated';
      case 'best-selling':
        return 'Best Sellers';
      default:
        return 'Featured';
    }
  };

  const categoryChips = [
    { label: 'All Pieces', href: '/shop', active: !initialCategory || initialCategory === 'all' },
    { label: 'Boys', href: '/shop/boys', active: initialCategory === 'boys' },
    { label: 'Girls', href: '/shop/girls', active: initialCategory === 'girls' },
    { label: 'Baby & Newborn', href: '/shop/baby', active: initialCategory === 'baby' },
    { label: 'Seasonal Sale', href: '/shop/sale', active: initialCategory === 'sale' },
  ];

  return (
    <div className="bg-[#FAF8F5] min-h-screen pb-24 md:pb-16">
      {/* Category Hero / Header */}
      <section className="bg-white border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-6">
          {/* Breadcrumb */}
          <nav className="flex items-center gap-1.5 text-xs text-stone-500 mb-3">
            <Link href="/" className="hover:text-stone-900 transition-colors">
              Home
            </Link>
            <span>/</span>
            <Link href="/shop" className="hover:text-stone-900 transition-colors">
              Shop
            </Link>
            {initialCategory && (
              <>
                <span>/</span>
                <span className="text-stone-900 capitalize font-medium">{initialCategory}</span>
              </>
            )}
          </nav>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-serif text-stone-900 tracking-tight">
                {pageTitle || 'The Children’s Collection'}
              </h1>
              <p className="mt-1.5 text-xs sm:text-sm text-stone-600 max-w-xl leading-relaxed">
                {pageDescription ||
                  'Ethically tailored organic cottons, European flax linens, and timeless heirloom silhouettes created for carefree comfort.'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 text-xs text-stone-500 font-medium">
              <div>
                Showing <span className="font-semibold text-stone-900">{filteredProducts.length > 0 ? startIndex + 1 : 0}–{endIndex}</span> of <span className="font-semibold text-stone-900">{filteredProducts.length}</span> pieces
              </div>
              {totalPages > 1 && (
                <div className="hidden sm:inline-flex items-center gap-1.5 text-stone-600 border-l border-stone-200 pl-3">
                  Page <span className="font-semibold text-stone-900">{currentPage}</span> of <span className="font-semibold text-stone-900">{totalPages}</span>
                </div>
              )}
              <div className="inline-flex items-center gap-1.5 bg-stone-100 rounded-lg p-0.5 border border-stone-200">
                <span className="text-[10px] uppercase font-semibold text-stone-500 px-1">Per page:</span>
                {[24, 48].map((sz) => (
                  <button
                    key={sz}
                    onClick={() => {
                      setPageSize(sz);
                      setCurrentPage(1);
                    }}
                    className={`px-2 py-0.5 rounded text-[11px] font-bold transition-all cursor-pointer ${
                      pageSize === sz
                        ? 'bg-stone-900 text-white shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Quick Category Chips (Horizontal Scroll on Mobile) */}
          <div className="mt-5 -mx-4 px-4 sm:mx-0 sm:px-0 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {categoryChips.map((chip) => (
              <Link
                key={chip.label}
                href={chip.href}
                className={`text-xs px-3.5 py-1.5 rounded-full whitespace-nowrap transition-all border ${
                  chip.active
                    ? 'bg-stone-900 text-white border-stone-900 font-medium shadow-xs'
                    : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100 hover:border-stone-300'
                }`}
              >
                {chip.label}
              </Link>
            ))}
          </div>

          {/* Inventory Source Selector (Live Store POS vs Lookbook) */}
          <div className="mt-3 pt-3 border-t border-stone-100 flex items-center gap-2 overflow-x-auto no-scrollbar">
            <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider whitespace-nowrap">
              Show:
            </span>
            <button
              onClick={() => setSourceFilter('all')}
              className={`text-xs px-3 py-1 rounded-full border transition-all whitespace-nowrap cursor-pointer ${
                sourceFilter === 'all'
                  ? 'bg-stone-900 text-white border-stone-900 font-semibold'
                  : 'bg-white text-stone-600 border-stone-200 hover:border-stone-400'
              }`}
            >
              All Pieces ({productsList.length})
            </button>
            <button
              onClick={() => setSourceFilter('pos')}
              className={`text-xs px-3 py-1 rounded-full border transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                sourceFilter === 'pos'
                  ? 'bg-amber-900 text-white border-amber-900 font-semibold shadow-xs'
                  : 'bg-amber-50 text-amber-900 border-amber-200 hover:border-amber-400 font-medium'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Live Store Inventory ({productsList.filter((p) => p.isLivePos).length})
            </button>
            <button
              onClick={() => setSourceFilter('lookbook')}
              className={`text-xs px-3 py-1 rounded-full border transition-all whitespace-nowrap cursor-pointer ${
                sourceFilter === 'lookbook'
                  ? 'bg-stone-900 text-white border-stone-900 font-semibold'
                  : 'bg-white text-stone-600 border-stone-200 hover:border-stone-400'
              }`}
            >
              Editorial Lookbook ({productsList.filter((p) => !p.isLivePos).length})
            </button>
          </div>

          {/* Item Code & Piece Name Search Bar */}
          <div className="mt-4 pt-3 border-t border-stone-100 flex items-center gap-2">
            <div className="relative flex-1 max-w-md">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search item code (e.g. 1000, 1000A, 877) or name..."
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-stone-200 bg-stone-50/70 text-xs sm:text-sm font-medium text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-800 focus:bg-white transition-all shadow-2xs"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 p-0.5 cursor-pointer"
                  aria-label="Clear search query"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            {searchQuery && (
              <span className="text-[11px] text-stone-500 font-medium whitespace-nowrap">
                Found {filteredProducts.length} pieces
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Sticky Mobile Filter & Sort Bar */}
      <div className="sticky top-14 sm:top-16 z-20 bg-white/95 backdrop-blur-md border-b border-stone-200 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
          {/* Mobile Filter Button */}
          <button
            onClick={() => setIsFilterOpen(true)}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-stone-50 border border-stone-200 text-stone-800 text-xs font-semibold hover:bg-stone-100 transition-colors"
          >
            <SlidersHorizontal size={14} className="text-stone-700" />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="w-4 h-4 rounded-full bg-stone-900 text-white text-[10px] flex items-center justify-center font-bold">
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* Sort Button */}
          <button
            onClick={() => setIsSortOpen(true)}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-stone-50 border border-stone-200 text-stone-800 text-xs font-semibold hover:bg-stone-100 transition-colors"
          >
            <ArrowUpDown size={14} className="text-stone-700" />
            <span>Sort: {getSortLabel(sortOption)}</span>
          </button>

          {/* Desktop fast clear if filters active */}
          {activeFilterCount > 0 && (
            <button
              onClick={handleResetFilters}
              className="hidden sm:inline-flex items-center gap-1 text-xs text-stone-500 hover:text-stone-900 transition-colors"
            >
              <X size={13} />
              <span>Clear filters</span>
            </button>
          )}
        </div>

        {/* Active Filter Pills Bar */}
        {activeFilterCount > 0 && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar border-t border-stone-100 bg-stone-50/70">
            <span className="text-[11px] font-medium text-stone-500 whitespace-nowrap mr-1">Active:</span>

            {searchQuery.trim() && (
              <span className="inline-flex items-center gap-1 text-[11px] bg-stone-900 text-white px-2 py-0.5 rounded-full font-medium">
                Search: &ldquo;{searchQuery}&rdquo;
                <button
                  onClick={() => setSearchQuery('')}
                  className="hover:text-amber-200 cursor-pointer"
                >
                  <X size={11} />
                </button>
              </span>
            )}

            {filters.inStockOnly && (
              <span className="inline-flex items-center gap-1 text-[11px] bg-white border border-stone-200 text-stone-800 px-2 py-0.5 rounded-full">
                In Stock
                <button
                  onClick={() => setFilters({ ...filters, inStockOnly: false })}
                  className="hover:text-stone-900"
                >
                  <X size={11} />
                </button>
              </span>
            )}

            {filters.category.map((cat) => (
              <span
                key={cat}
                className="inline-flex items-center gap-1 text-[11px] bg-white border border-stone-200 text-stone-800 px-2 py-0.5 rounded-full capitalize"
              >
                {cat}
                <button
                  onClick={() =>
                    setFilters({
                      ...filters,
                      category: filters.category.filter((c) => c !== cat),
                    })
                  }
                  className="hover:text-stone-900"
                >
                  <X size={11} />
                </button>
              </span>
            ))}

            {filters.size.map((sz) => (
              <span
                key={sz}
                className="inline-flex items-center gap-1 text-[11px] bg-white border border-stone-200 text-stone-800 px-2 py-0.5 rounded-full"
              >
                Size {sz}
                <button
                  onClick={() =>
                    setFilters({
                      ...filters,
                      size: filters.size.filter((s) => s !== sz),
                    })
                  }
                  className="hover:text-stone-900"
                >
                  <X size={11} />
                </button>
              </span>
            ))}

            {filters.maxPrice < 6000 && (
              <span className="inline-flex items-center gap-1 text-[11px] bg-white border border-stone-200 text-stone-800 px-2 py-0.5 rounded-full">
                Under {formatPrice(filters.maxPrice)}
                <button
                  onClick={() => setFilters({ ...filters, maxPrice: 6000 })}
                  className="hover:text-stone-900"
                >
                  <X size={11} />
                </button>
              </span>
            )}

            <button
              onClick={handleResetFilters}
              className="text-[11px] text-amber-800 font-semibold whitespace-nowrap ml-2 hover:underline"
            >
              Reset all
            </button>
          </div>
        )}
      </div>

      {/* Main Catalog Grid */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6" id="catalog-content">
        {filteredProducts.length > 0 ? (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5 md:gap-6">
              {currentPieces.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="mt-12 pt-6 border-t border-stone-200 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="text-xs text-stone-500 order-2 sm:order-1 text-center sm:text-left">
                  Showing <span className="font-semibold text-stone-800">{startIndex + 1}–{endIndex}</span> of <span className="font-semibold text-stone-800">{filteredProducts.length}</span> pieces (Page {currentPage} of {totalPages})
                </div>

                <nav className="flex items-center gap-1 order-1 sm:order-2 flex-wrap justify-center" aria-label="Catalog pagination">
                  <button
                    onClick={() => handlePageChange(currentPage - 1)}
                    disabled={currentPage <= 1}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 hover:border-stone-400 disabled:opacity-30 disabled:pointer-events-none transition-all cursor-pointer mr-1"
                    aria-label="Previous page"
                  >
                    <ChevronLeft size={15} />
                    <span className="hidden sm:inline">Previous</span>
                  </button>

                  {pageNumbers.map((p, idx) => {
                    if (p === '...') {
                      return (
                        <span key={`ellipsis-${idx}`} className="px-2 py-1 text-xs text-stone-400 select-none">
                          •••
                        </span>
                      );
                    }
                    const isCurrent = p === currentPage;
                    return (
                      <button
                        key={p}
                        onClick={() => handlePageChange(Number(p))}
                        className={`w-9 h-9 text-xs font-bold rounded-xl transition-all flex items-center justify-center cursor-pointer ${
                          isCurrent
                            ? 'bg-stone-900 text-white shadow-sm'
                            : 'bg-white text-stone-700 border border-stone-200 hover:border-stone-400 hover:bg-stone-50'
                        }`}
                        aria-current={isCurrent ? 'page' : undefined}
                      >
                        {p}
                      </button>
                    );
                  })}

                  <button
                    onClick={() => handlePageChange(currentPage + 1)}
                    disabled={currentPage >= totalPages}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 hover:border-stone-400 disabled:opacity-30 disabled:pointer-events-none transition-all cursor-pointer ml-1"
                    aria-label="Next page"
                  >
                    <span className="hidden sm:inline">Next</span>
                    <ChevronRight size={15} />
                  </button>
                </nav>
              </div>
            )}
          </>
        ) : (
          <div className="text-center py-20 px-4 bg-white rounded-2xl border border-stone-200 my-8 shadow-xs max-w-lg mx-auto">
            <div className="w-14 h-14 rounded-full bg-stone-100 flex items-center justify-center mx-auto mb-4 text-stone-400">
              <SlidersHorizontal size={24} />
            </div>
            <h3 className="text-lg font-serif text-stone-900 font-medium">No matching designs</h3>
            <p className="text-xs sm:text-sm text-stone-500 mt-1 max-w-xs mx-auto leading-relaxed">
              We couldn't find any pieces matching your chosen criteria. Try adjusting the size or price range.
            </p>
            <button
              onClick={handleResetFilters}
              className="mt-5 inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-colors"
            >
              Reset Filters
            </button>
          </div>
        )}
      </main>

      {/* Filter and Sort Drawers */}
      <FilterDrawer
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        filters={filters}
        onFilterChange={setFilters}
        onReset={handleResetFilters}
        totalResults={filteredProducts.length}
      />

      <SortDrawer
        isOpen={isSortOpen}
        onClose={() => setIsSortOpen(false)}
        currentSort={sortOption}
        onSortChange={setSortOption}
      />
    </div>
  );
}
