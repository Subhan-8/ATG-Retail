'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  X,
  ChevronLeft,
  ArrowRight,
  RotateCcw,
  Baby,
  Shirt,
  HeartHandshake,
  CheckCircle2,
  PackageCheck,
} from 'lucide-react';
import { useAutoSearchStore } from '@/store';
import {
  AUTO_SEARCH_TIMER_SECONDS,
  getAgeGroupsForGender,
  findAgeGroup,
  matchesAutoSearch,
  NEWBORN_CONFIG,
} from '@/config/auto-search';
import { Product } from '@/types';
import { formatPrice } from '@/lib/utils';

export function AutoSearchModal() {
  const router = useRouter();
  const {
    isOpen,
    step,
    selectedGender,
    selectedAgeId,
    selectedSizes,
    openAutoSearch,
    closeAutoSearch,
    selectGender,
    selectAge,
    goToStep,
    reset,
  } = useAutoSearchStore();

  const [productsList, setProductsList] = useState<Product[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(false);

  // --------------------------------------------------------------------------
  // 1. AUTO-START TIMER (After 30 seconds on the website)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Check if auto-search has already auto-popped in this browser session
    const hasAutoStarted = sessionStorage.getItem('atg_auto_search_started');
    if (hasAutoStarted) return;

    const timer = setTimeout(() => {
      // Don't interrupt if user is in checkout
      if (window.location.pathname.startsWith('/checkout')) return;

      sessionStorage.setItem('atg_auto_search_started', 'true');
      openAutoSearch();
    }, AUTO_SEARCH_TIMER_SECONDS * 1000);

    return () => clearTimeout(timer);
  }, [openAutoSearch]);

  // --------------------------------------------------------------------------
  // 2. FETCH PRODUCTS WHEN MODAL OPENS
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (isOpen && productsList.length === 0) {
      setIsLoadingProducts(true);
      fetch('/api/products?limit=1500')
        .then((res) => res.json())
        .then((data) => {
          if (data.products && Array.isArray(data.products)) {
            setProductsList(data.products);
          }
        })
        .catch((err) => console.error('AutoSearch: Error loading products', err))
        .finally(() => setIsLoadingProducts(false));
    }
  }, [isOpen, productsList.length]);

  // Lock body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // --------------------------------------------------------------------------
  // 3. MATCHING PRODUCTS COMPUTATION
  // --------------------------------------------------------------------------
  const matchingProducts = useMemo(() => {
    if (!selectedGender) return [];

    return productsList.filter((product) =>
      matchesAutoSearch(product, selectedGender, selectedSizes)
    );
  }, [productsList, selectedGender, selectedSizes]);

  // Age group details for display
  const currentAgeGroup = useMemo(() => {
    if (!selectedGender || !selectedAgeId) return null;
    return findAgeGroup(selectedGender, selectedAgeId);
  }, [selectedGender, selectedAgeId]);

  // --------------------------------------------------------------------------
  // 4. ACTION HANDLERS
  // --------------------------------------------------------------------------
  const handleViewInCatalog = () => {
    closeAutoSearch();
    const params = new URLSearchParams();

    if (selectedGender === 'boy') params.set('gender', 'boys');
    else if (selectedGender === 'girl') params.set('gender', 'girls');
    else if (selectedGender === 'newborn') params.set('gender', 'baby');

    if (selectedSizes.length > 0) {
      params.set('sizes', selectedSizes.join(','));
    }

    router.push(`/shop?${params.toString()}`);
  };

  const handleSelectProduct = (slug: string) => {
    closeAutoSearch();
    router.push(`/product/${slug}`);
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={closeAutoSearch}
          className="fixed inset-0 bg-black/60 backdrop-blur-xs"
          aria-hidden="true"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 12 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 bg-canvas w-full max-w-2xl rounded-2xl sm:rounded-3xl shadow-2xl border border-line flex flex-col max-h-[90vh] overflow-hidden"
          role="dialog"
          aria-modal="true"
        >
          {/* Header */}
          <div className="px-5 py-4 border-b border-line flex items-center justify-between bg-surface/60">
            <div className="flex items-center gap-2.5">
              {step !== 'gender' && (
                <button
                  type="button"
                  onClick={() => goToStep(step === 'results' && selectedGender !== 'newborn' ? 'age' : 'gender')}
                  className="w-8 h-8 rounded-full border border-line flex items-center justify-center text-ink-soft hover:bg-white hover:text-ink transition-colors cursor-pointer"
                  aria-label="Back"
                >
                  <ChevronLeft size={17} />
                </button>
              )}
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-ink text-white text-[11px] font-semibold tracking-wider uppercase">
                <Sparkles size={12} className="text-amber-300" />
                <span>Auto Search</span>
              </div>
            </div>

            {/* Step indicator */}
            <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-muted">
              <span className={step === 'gender' ? 'text-ink font-semibold' : ''}>1. Gender</span>
              {selectedGender !== 'newborn' && (
                <>
                  <span>›</span>
                  <span className={step === 'age' ? 'text-ink font-semibold' : ''}>2. Age & Size</span>
                </>
              )}
              <span>›</span>
              <span className={step === 'results' ? 'text-ink font-semibold' : ''}>
                {selectedGender === 'newborn' ? '2. Items' : '3. Items'}
              </span>
            </div>

            <button
              type="button"
              onClick={closeAutoSearch}
              className="w-9 h-9 rounded-full flex items-center justify-center text-ink-soft hover:bg-neutral-200 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X size={19} />
            </button>
          </div>

          {/* Modal Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-7 overscroll-contain">
            {/* --------------------------------------------------------------- */}
            {/* STEP 1: GENDER SELECTION (Boy / Girl / Newborn)                  */}
            {/* --------------------------------------------------------------- */}
            {step === 'gender' && (
              <div className="animate-fade-in space-y-6">
                <div className="text-center max-w-md mx-auto">
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                    Who are you shopping for?
                  </h2>
                  <p className="mt-2 text-sm text-muted">
                    Select a category to automatically find matching sizes in stock.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2">
                  {/* Boy Card */}
                  <button
                    type="button"
                    onClick={() => selectGender('boy')}
                    className="group relative flex flex-col items-center text-center p-6 rounded-2xl border-2 border-line hover:border-ink hover:shadow-md bg-white transition-all cursor-pointer"
                  >
                    <div className="w-16 h-16 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                      <Shirt size={30} strokeWidth={1.8} />
                    </div>
                    <h3 className="text-lg font-bold text-ink">Boy</h3>
                    <p className="text-xs text-muted mt-1 leading-relaxed">
                      Kurtas, suits, shirts, bottoms & sets
                    </p>
                    <span className="mt-4 text-xs font-semibold text-sky-700 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                      Next: Choose age <ArrowRight size={13} />
                    </span>
                  </button>

                  {/* Girl Card */}
                  <button
                    type="button"
                    onClick={() => selectGender('girl')}
                    className="group relative flex flex-col items-center text-center p-6 rounded-2xl border-2 border-line hover:border-ink hover:shadow-md bg-white transition-all cursor-pointer"
                  >
                    <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                      <HeartHandshake size={30} strokeWidth={1.8} />
                    </div>
                    <h3 className="text-lg font-bold text-ink">Girl</h3>
                    <p className="text-xs text-muted mt-1 leading-relaxed">
                      Frocks, dresses, shirts & festive wear
                    </p>
                    <span className="mt-4 text-xs font-semibold text-rose-600 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                      Next: Choose age <ArrowRight size={13} />
                    </span>
                  </button>

                  {/* Newborn Card */}
                  <button
                    type="button"
                    onClick={() => selectGender('newborn')}
                    className="group relative flex flex-col items-center text-center p-6 rounded-2xl border-2 border-line hover:border-ink hover:shadow-md bg-white transition-all cursor-pointer"
                  >
                    <div className="w-16 h-16 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                      <Baby size={30} strokeWidth={1.8} />
                    </div>
                    <h3 className="text-lg font-bold text-ink">Newborn</h3>
                    <p className="text-xs text-muted mt-1 leading-relaxed">
                      Rompers, baby sets & 0–6M essentials
                    </p>
                    <span className="mt-4 text-xs font-semibold text-amber-700 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                      Show items directly <ArrowRight size={13} />
                    </span>
                  </button>
                </div>

                <div className="bg-surface rounded-xl p-3.5 text-center text-xs text-muted flex items-center justify-center gap-2">
                  <PackageCheck size={16} className="text-ink" />
                  <span>Real-time stock synced directly with our physical store in Jaranwala.</span>
                </div>
              </div>
            )}

            {/* --------------------------------------------------------------- */}
            {/* STEP 2: AGE & SIZE SELECTION (For Boy & Girl)                   */}
            {/* --------------------------------------------------------------- */}
            {step === 'age' && selectedGender && selectedGender !== 'newborn' && (
              <div className="animate-fade-in space-y-5">
                <div className="text-center max-w-md mx-auto">
                  <div className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-surface border border-line mb-2">
                    Shopping for: <span className="capitalize font-bold text-ink">{selectedGender}</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                    What is the child&apos;s age?
                  </h2>
                  <p className="mt-1.5 text-sm text-muted">
                    Select the age to view matching sizes in stock.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 pt-2">
                  {getAgeGroupsForGender(selectedGender).map((age) => (
                    <button
                      key={age.id}
                      type="button"
                      onClick={() => selectAge(age.id, age.sizes)}
                      className="group flex flex-col items-start p-3.5 sm:p-4 rounded-xl border border-line hover:border-ink hover:bg-neutral-50 transition-all text-left cursor-pointer"
                    >
                      <span className="text-sm sm:text-base font-bold text-ink group-hover:text-accent transition-colors">
                        {age.label}
                      </span>
                      {age.subtitle && (
                        <span className="text-[11px] text-muted uppercase tracking-wider font-medium mt-0.5">
                          {age.subtitle}
                        </span>
                      )}
                      <div className="mt-2.5 flex flex-wrap gap-1">
                        {age.sizes.slice(0, 3).map((sz) => (
                          <span
                            key={sz}
                            className="inline-block text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-surface border border-line text-ink-soft"
                          >
                            {sz}
                          </span>
                        ))}
                        {age.sizes.length > 3 && (
                          <span className="text-[10px] text-muted self-center">
                            +{age.sizes.length - 3}
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-line text-xs">
                  <button
                    type="button"
                    onClick={() => goToStep('gender')}
                    className="text-muted hover:text-ink flex items-center gap-1 cursor-pointer font-medium"
                  >
                    <ChevronLeft size={14} /> Back to Gender
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      // Skip size selection and show all for this gender
                      selectAge('all', []);
                    }}
                    className="text-ink font-semibold underline underline-offset-4 cursor-pointer"
                  >
                    Skip & Show All {selectedGender === 'boy' ? 'Boy' : 'Girl'} Items
                  </button>
                </div>
              </div>
            )}

            {/* --------------------------------------------------------------- */}
            {/* STEP 3: RESULTS (Matching items for user preference)            */}
            {/* --------------------------------------------------------------- */}
            {step === 'results' && selectedGender && (
              <div className="animate-fade-in space-y-4">
                {/* Active filter badge summary */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-surface border border-line">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-semibold text-ink">Selected:</span>
                    <span className="px-2.5 py-1 rounded-full bg-ink text-white font-medium capitalize">
                      {selectedGender}
                    </span>
                    {currentAgeGroup ? (
                      <span className="px-2.5 py-1 rounded-full bg-white border border-line font-medium text-ink">
                        Age: {currentAgeGroup.label}
                      </span>
                    ) : selectedGender === 'newborn' ? (
                      <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200 font-medium">
                        {NEWBORN_CONFIG.label} (0–6M)
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-white border border-line font-medium text-ink">
                        All Sizes
                      </span>
                    )}

                    {selectedSizes.length > 0 && (
                      <span className="text-muted text-[11px] hidden sm:inline">
                        (Sizes: {selectedSizes.slice(0, 4).join(', ')}{selectedSizes.length > 4 ? '…' : ''})
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={reset}
                    className="text-xs font-semibold text-ink-soft hover:text-ink flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw size={13} /> Change Filters
                  </button>
                </div>

                {/* Header count */}
                <div className="flex items-center justify-between pt-1">
                  <h3 className="text-base sm:text-lg font-bold text-ink">
                    {isLoadingProducts ? (
                      'Finding matching items…'
                    ) : (
                      <>
                        Found {matchingProducts.length}{' '}
                        {matchingProducts.length === 1 ? 'item' : 'items'} in stock
                      </>
                    )}
                  </h3>
                  {matchingProducts.length > 0 && (
                    <button
                      type="button"
                      onClick={handleViewInCatalog}
                      className="text-xs font-bold text-accent hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      Open in Full Catalog <ArrowRight size={13} />
                    </button>
                  )}
                </div>

                {/* Products Grid */}
                {isLoadingProducts ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 py-6">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="animate-pulse">
                        <div className="aspect-[4/5] bg-surface rounded-xl mb-2" />
                        <div className="h-3 bg-surface rounded w-3/4 mb-1" />
                        <div className="h-3 bg-surface rounded w-1/3" />
                      </div>
                    ))}
                  </div>
                ) : matchingProducts.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[50vh] overflow-y-auto pr-1">
                    {matchingProducts.map((product) => {
                      const image = product.images[0] || '/boy_kurta.jpg';
                      return (
                        <div
                          key={product.id}
                          onClick={() => handleSelectProduct(product.slug)}
                          className="group flex flex-col p-2.5 rounded-xl border border-line hover:border-neutral-800 bg-white hover:shadow-xs transition-all cursor-pointer"
                        >
                          <div className="relative aspect-[4/5] rounded-lg overflow-hidden bg-surface mb-2 border border-neutral-100">
                            <Image
                              src={image}
                              alt={product.name}
                              fill
                              sizes="(max-width: 640px) 50vw, 33vw"
                              className="object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            {product.itemNo && (
                              <span className="absolute top-1.5 left-1.5 text-[9px] font-mono font-bold bg-neutral-900 text-white px-1.5 py-0.5 rounded shadow-xs">
                                #{product.itemNo}
                              </span>
                            )}
                          </div>
                          <h4 className="text-xs font-semibold text-ink line-clamp-1 group-hover:text-accent transition-colors">
                            {product.name}
                          </h4>
                          <div className="mt-1 flex items-baseline justify-between">
                            <span className="text-xs font-bold text-ink">
                              {formatPrice(product.price)}
                            </span>
                            <span className="text-[10px] text-emerald-700 font-semibold flex items-center gap-0.5">
                              <CheckCircle2 size={10} /> In Stock
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {product.sizes.slice(0, 3).map((sz) => (
                              <span
                                key={sz}
                                className={`text-[9px] px-1 py-0.2 rounded font-mono ${
                                  selectedSizes.some((s) => s.toLowerCase() === sz.toLowerCase())
                                    ? 'bg-ink text-white font-bold'
                                    : 'bg-surface text-muted'
                                }`}
                              >
                                {sz}
                              </span>
                            ))}
                            {product.sizes.length > 3 && (
                              <span className="text-[9px] text-muted self-center">
                                +{product.sizes.length - 3}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* Empty state */
                  <div className="text-center py-10 px-4 rounded-2xl bg-surface border border-line">
                    <p className="text-base font-bold text-ink">
                      No matching items currently in stock for this exact size.
                    </p>
                    <p className="text-xs text-muted mt-1.5 max-w-sm mx-auto">
                      Items in our shop sell quickly. Try choosing a neighboring age group or view all items in this department.
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => goToStep('age')}
                        className="px-4 py-2 rounded-lg bg-white border border-line text-xs font-semibold text-ink hover:border-ink cursor-pointer"
                      >
                        Try Another Age
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          closeAutoSearch();
                          const cat =
                            selectedGender === 'boy'
                              ? 'boys'
                              : selectedGender === 'girl'
                              ? 'girls'
                              : 'baby';
                          router.push(`/shop/${cat}`);
                        }}
                        className="px-4 py-2 rounded-lg bg-ink text-white text-xs font-semibold cursor-pointer"
                      >
                        View All {selectedGender === 'boy' ? 'Boys' : selectedGender === 'girl' ? 'Girls' : 'Baby'} Items
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Modal Footer (Sticky Actions on Step 3) */}
          {step === 'results' && (
            <div className="px-5 py-3.5 bg-surface/80 border-t border-line flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={reset}
                className="text-xs font-semibold text-ink-soft hover:text-ink px-2 py-1.5 cursor-pointer"
              >
                Start Over
              </button>
              <button
                type="button"
                onClick={handleViewInCatalog}
                className="flex-1 sm:flex-initial h-11 px-6 rounded-xl bg-ink text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 hover:bg-neutral-800 transition-colors cursor-pointer shadow-xs"
              >
                <span>View in Shop Catalog ({matchingProducts.length})</span>
                <ArrowRight size={15} />
              </button>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
