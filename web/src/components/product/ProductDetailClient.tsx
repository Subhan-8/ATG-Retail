'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Heart,
  Share2,
  Ruler,
  Truck,
  RotateCcw,
  ShieldCheck,
  Check,
  Minus,
  Plus,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Sparkles,
} from 'lucide-react';
import { Product } from '@/types';
import { useCartStore, useWishlistStore } from '@/store';
import { formatPrice } from '@/lib/utils';
import { RatingStars } from '@/components/common/RatingStars';
import { SizeGuideModal } from '@/components/product/SizeGuideModal';
import { ProductCarousel } from '@/components/product/ProductCarousel';
import { MOCK_PRODUCTS, MOCK_REVIEWS } from '@/lib/mock-data';

interface ProductDetailClientProps {
  product: Product;
}

export function ProductDetailClient({ product }: ProductDetailClientProps) {
  const router = useRouter();
  const { addItem, openCart } = useCartStore();
  const { isInWishlist, toggleWishlist } = useWishlistStore();

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [selectedSize, setSelectedSize] = useState(product.sizes[0] || 'Standard');

  // Compute variants belonging specifically to the selected size
  const variantsForSelectedSize = React.useMemo(() => {
    return product.variants.filter(
      (v) => v.size.toLowerCase() === selectedSize.toLowerCase()
    );
  }, [product.variants, selectedSize]);

  // Track selected variant ID within the selected size
  const [selectedVariantId, setSelectedVariantId] = useState<string>(() => {
    const firstForSize = product.variants.find(
      (v) => v.size.toLowerCase() === (product.sizes[0] || 'Standard').toLowerCase()
    );
    return firstForSize?.id || product.variants[0]?.id || '';
  });

  // Keep selected variant synchronized when selected size changes
  useEffect(() => {
    if (variantsForSelectedSize.length > 0) {
      const exists = variantsForSelectedSize.some((v) => v.id === selectedVariantId);
      if (!exists) {
        setSelectedVariantId(variantsForSelectedSize[0].id);
        if (variantsForSelectedSize[0].imageUrl) {
          const idx = product.images.indexOf(variantsForSelectedSize[0].imageUrl);
          if (idx !== -1) setActiveImageIndex(idx);
        }
      }
    }
  }, [selectedSize, variantsForSelectedSize, selectedVariantId, product.images]);

  const [quantity, setQuantity] = useState(1);
  const [isSizeGuideOpen, setIsSizeGuideOpen] = useState(false);
  const [isAddedAnimation, setIsAddedAnimation] = useState(false);
  const [showStickyBar, setShowStickyBar] = useState(false);

  // Accordion states
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    details: true,
    material: false,
    care: false,
    shipping: false,
  });

  const isFavorited = isInWishlist(product.id);

  // Active variant data
  const currentVariant =
    variantsForSelectedSize.find((v) => v.id === selectedVariantId) ||
    variantsForSelectedSize[0] ||
    product.variants[0];

  const currentStock = typeof currentVariant?.stock === 'number'
    ? Math.max(0, currentVariant.stock)
    : (product.isLivePos ? 0 : 10);
  const isOutOfStock = currentStock <= 0;
  const totalProductStock = product.variants.reduce((sum, v) => sum + (v.stock || 0), 0);
  const unitPrice = currentVariant?.salePrice || product.price;

  // Sticky bottom purchase bar observer (throttled to avoid scroll lag)
  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          setShowStickyBar((prev) => {
            const shouldShow = window.scrollY > 550;
            return prev !== shouldShow ? shouldShow : prev;
          });
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const toggleSection = (key: string) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleAddToCart = () => {
    const variantLabel = currentVariant?.label ? `Variant ${currentVariant.label}` : 'Standard';
    addItem(product, selectedSize, variantLabel, quantity, currentVariant);
    setIsAddedAnimation(true);
    setTimeout(() => {
      setIsAddedAnimation(false);
    }, 1800);
  };

  const handleBuyNow = () => {
    const variantLabel = currentVariant?.label ? `Variant ${currentVariant.label}` : 'Standard';
    addItem(product, selectedSize, variantLabel, quantity, currentVariant);
    router.push('/checkout');
  };

  // Filter related products
  const relatedProducts = MOCK_PRODUCTS.filter(
    (p) => p.id !== product.id && (p.category === product.category || p.gender === product.gender)
  ).slice(0, 6);

  // Reviews for this product or general mock reviews
  const productReviews = MOCK_REVIEWS.slice(0, 3);

  return (
    <div className="bg-[#FAF8F5] min-h-screen pb-28 md:pb-20">
      {/* Breadcrumb Navigation */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 pb-2">
        <nav className="flex items-center gap-1.5 text-xs text-stone-500 overflow-x-auto no-scrollbar py-1">
          <Link href="/" className="hover:text-stone-900 transition-colors shrink-0">
            Home
          </Link>
          <span className="shrink-0">/</span>
          <Link href="/shop" className="hover:text-stone-900 transition-colors shrink-0">
            Shop
          </Link>
          <span className="shrink-0">/</span>
          <Link
            href={`/shop/${product.category}`}
            className="hover:text-stone-900 transition-colors capitalize shrink-0"
          >
            {product.category}
          </Link>
          <span className="shrink-0">/</span>
          <span className="text-stone-900 font-medium truncate max-w-[180px] sm:max-w-none">
            {product.name}
          </span>
        </nav>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-2">
        <div className="lg:grid lg:grid-cols-12 lg:gap-10 items-start">
          {/* LEFT: Image Gallery */}
          <div className="lg:col-span-7 space-y-3">
            <div className="relative aspect-[3/4] w-full rounded-2xl sm:rounded-3xl overflow-hidden bg-[#F8F6F2] border border-stone-200 shadow-xs">
              <Image
                src={product.images[activeImageIndex] || product.images[0] || '/boy_kurta.jpg'}
                alt={product.name}
                fill
                priority
                className="object-contain p-2 sm:p-4 object-center transition-all duration-300"
                sizes="(max-width: 768px) 100vw, 55vw"
              />

              {/* Badges Overlay */}
              <div className="absolute top-4 left-4 flex flex-col gap-1.5 z-10">
                {product.discount && product.discount > 0 && (
                  <span className="bg-amber-900 text-white text-[11px] font-semibold px-2.5 py-1 rounded-full uppercase tracking-wider shadow-sm">
                    {product.discount}% OFF
                  </span>
                )}
                {product.isNew && (
                  <span className="bg-stone-900 text-white text-[11px] font-semibold px-2.5 py-1 rounded-full uppercase tracking-wider shadow-sm">
                    New In
                  </span>
                )}
              </div>

              {/* Wishlist Heart Top Right */}
              <button
                onClick={() => toggleWishlist(product)}
                aria-label={isFavorited ? 'Remove from wishlist' : 'Add to wishlist'}
                className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/90 backdrop-blur-md flex items-center justify-center text-stone-700 shadow-md hover:scale-105 active:scale-95 transition-all z-10"
              >
                <Heart
                  size={19}
                  className={isFavorited ? 'fill-rose-500 text-rose-500' : 'text-stone-800'}
                />
              </button>

              {/* Navigation Arrows for Mobile Gallery */}
              {product.images.length > 1 && (
                <>
                  <button
                    onClick={() =>
                      setActiveImageIndex((prev) =>
                        prev === 0 ? product.images.length - 1 : prev - 1
                      )
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/80 backdrop-blur-md flex items-center justify-center text-stone-800 shadow-sm sm:hidden"
                    aria-label="Previous image"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    onClick={() =>
                      setActiveImageIndex((prev) =>
                        prev === product.images.length - 1 ? 0 : prev + 1
                      )
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/80 backdrop-blur-md flex items-center justify-center text-stone-800 shadow-sm sm:hidden"
                    aria-label="Next image"
                  >
                    <ChevronRight size={18} />
                  </button>
                </>
              )}

              {/* Mobile Indicator Dots */}
              {product.images.length > 1 && (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/30 backdrop-blur-xs px-2.5 py-1 rounded-full z-10 sm:hidden">
                  {product.images.map((_, idx) => (
                    <button
                      key={idx}
                      onClick={() => setActiveImageIndex(idx)}
                      className={`h-1.5 rounded-full transition-all ${
                        activeImageIndex === idx ? 'w-4 bg-white' : 'w-1.5 bg-white/60'
                      }`}
                      aria-label={`Go to slide ${idx + 1}`}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Thumbnail Strip (Desktop & Tablet) */}
            {product.images.length > 1 && (
              <div className="hidden sm:flex items-center gap-3 overflow-x-auto pb-2">
                {product.images.map((img, idx) => (
                  <button
                    key={idx}
                    onClick={() => setActiveImageIndex(idx)}
                    className={`relative w-20 h-24 rounded-xl overflow-hidden border-2 transition-all shrink-0 ${
                      activeImageIndex === idx
                        ? 'border-stone-900 shadow-xs'
                        : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                  >
                    <Image
                      src={img}
                      alt={`${product.name} view ${idx + 1}`}
                      fill
                      className="object-cover object-top"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* RIGHT: Product Details & Purchase Form */}
          <div className="lg:col-span-5 mt-6 lg:mt-0 bg-white p-5 sm:p-7 rounded-2xl sm:rounded-3xl border border-stone-200 shadow-xs">
            {/* Header info */}
            <div>
              <div className="flex items-center justify-between text-xs text-stone-500 mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="uppercase tracking-widest font-semibold text-[11px] text-[#B36B4F]">
                    {product.posCategory || `${product.category} Collection`}
                  </span>
                  {product.isLivePos && product.itemNo && (
                    <span className="text-[10px] bg-slate-900 text-white font-mono font-bold px-1.5 py-0.5 rounded shadow-xs">
                      #{product.itemNo}
                    </span>
                  )}
                </div>
                {totalProductStock === 0 ? (
                  <span className="text-rose-700 font-medium flex items-center gap-1 bg-rose-50 px-2 py-0.5 rounded-full text-xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                    Sold Out
                  </span>
                ) : (
                  <span className="text-emerald-700 font-medium flex items-center gap-1 bg-emerald-50 px-2 py-0.5 rounded-full text-xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    {product.isLivePos ? 'In Store Inventory' : 'In Stock'}
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-serif text-stone-900 tracking-tight leading-snug">
                {product.name}
              </h1>

              {/* Rating */}
              <div className="flex items-center gap-2 mt-2">
                <RatingStars rating={product.rating} />
                <span className="text-xs font-semibold text-stone-900">
                  {product.rating.toFixed(1)}
                </span>
                <span className="text-xs text-stone-400">({product.reviewCount} customer reviews)</span>
              </div>

              {/* Price Display */}
              <div className="flex items-baseline gap-3 mt-4 pb-4 border-b border-stone-100">
                <span className="text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight">
                  {formatPrice(unitPrice)}
                </span>
                {product.compareAtPrice && product.compareAtPrice > unitPrice && (
                  <>
                    <span className="text-sm sm:text-base text-stone-400 line-through">
                      {formatPrice(product.compareAtPrice)}
                    </span>
                    <span className="text-xs font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md">
                      Save {formatPrice(product.compareAtPrice - unitPrice)}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Size Selector */}
            <div className="mt-5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-stone-700">
                  Select Size:{' '}
                  <span className="font-bold text-stone-900">{selectedSize}</span>
                </span>
                <button
                  onClick={() => setIsSizeGuideOpen(true)}
                  className="inline-flex items-center gap-1 text-amber-800 hover:text-amber-900 font-semibold underline text-xs transition-colors cursor-pointer"
                >
                  <Ruler size={13} />
                  <span>Size Guide</span>
                </button>
              </div>

              {/* Size Buttons Grid */}
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                {product.sizes.map((sz) => {
                  const isSelected = selectedSize.toLowerCase() === sz.toLowerCase();
                  const sizeVars = product.variants.filter((v) => v.size.toLowerCase() === sz.toLowerCase());
                  const totalSizeStock = sizeVars.reduce((sum, v) => sum + v.stock, 0);
                  const isLowStock = totalSizeStock <= 3 && totalSizeStock > 0;
                  const isSizeSoldOut = totalSizeStock <= 0;

                  return (
                    <button
                      key={sz}
                      onClick={() => {
                        setSelectedSize(sz);
                        if (sizeVars.length > 0) {
                          setSelectedVariantId(sizeVars[0].id);
                          if (sizeVars[0].imageUrl) {
                            const idx = product.images.indexOf(sizeVars[0].imageUrl);
                            if (idx !== -1) setActiveImageIndex(idx);
                          }
                        }
                      }}
                      className={`relative py-2.5 px-1 text-center rounded-xl text-xs font-semibold transition-all border cursor-pointer ${
                        isSelected
                          ? 'bg-stone-900 text-white border-stone-900 shadow-sm'
                          : isSizeSoldOut
                          ? 'bg-stone-100 text-stone-400 border-stone-200 opacity-60'
                          : 'bg-stone-50 text-stone-800 border-stone-200 hover:border-stone-400'
                      }`}
                    >
                      <span>{sz}</span>
                      {isLowStock && (
                        <span className="absolute -top-1.5 -right-1 bg-amber-600 text-[9px] text-white px-1 rounded-full font-bold">
                          {totalSizeStock} left
                        </span>
                      )}
                      {isSizeSoldOut && (
                        <span className="absolute -top-1.5 -right-1 bg-stone-500 text-[8px] text-white px-1 rounded-full font-semibold">
                          0
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Respective Variants for the selected size (e.g. A/B for S, C/D for M) */}
            {variantsForSelectedSize.length > 0 && (
              <div className="mt-5 pt-4 border-t border-stone-100 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-stone-700">
                    Variants for Size <span className="font-bold text-stone-900">{selectedSize}</span>:{' '}
                    <span className="text-stone-900 font-bold">
                      {currentVariant?.label ? `Variant ${currentVariant.label}` : 'Standard'}
                    </span>
                  </span>
                  {currentVariant?.itemCode && (
                    <span className="text-[10px] font-mono font-bold bg-stone-100 text-stone-800 px-2 py-0.5 rounded border border-stone-200">
                      Code: #{currentVariant.itemCode}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {variantsForSelectedSize.map((v) => {
                    const isSelected = currentVariant?.id === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setSelectedVariantId(v.id);
                          if (v.imageUrl) {
                            const idx = product.images.indexOf(v.imageUrl);
                            if (idx !== -1) setActiveImageIndex(idx);
                          }
                        }}
                        className={`relative flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'border-stone-900 bg-stone-900 text-white shadow-xs'
                            : 'border-stone-200 bg-stone-50 text-stone-800 hover:border-stone-400'
                        }`}
                      >
                        {v.imageUrl && (
                          <span className="w-8 h-8 rounded-lg overflow-hidden relative block border border-black/10 shrink-0">
                            <Image src={v.imageUrl} alt={v.label} fill className="object-cover" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold truncate">
                              {v.label ? `Variant ${v.label}` : `Size ${v.size}`}
                            </span>
                            {v.stock <= 0 ? (
                              <span
                                className={`text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                  isSelected ? 'bg-stone-700 text-stone-200' : 'bg-stone-200 text-stone-500'
                                }`}
                              >
                                Sold Out
                              </span>
                            ) : v.stock <= 3 ? (
                              <span
                                className={`text-[9px] font-bold px-1 rounded shrink-0 ${
                                  isSelected
                                    ? 'bg-amber-400 text-stone-900'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {v.stock} left
                              </span>
                            ) : null}
                          </div>
                          {v.itemCode && (
                            <div
                              className={`text-[10px] font-mono tracking-wider truncate ${
                                isSelected ? 'text-stone-300' : 'text-stone-500'
                              }`}
                            >
                              #{v.itemCode}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {isOutOfStock ? (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-2 mt-2">
                    <span className="text-sm">❌</span>
                    <span>
                      <strong>Out of Stock:</strong> Size {selectedSize} ({currentVariant?.label ? `Variant ${currentVariant.label}` : 'Standard'}) is currently sold out in store.
                    </span>
                  </div>
                ) : currentStock <= 3 ? (
                  <p className="text-[11px] text-amber-800 font-medium mt-1">
                    ⚠️ Low Stock: Only {currentStock} {currentStock === 1 ? 'unit' : 'units'} remaining for {selectedSize} ({currentVariant?.label ? `Variant ${currentVariant.label}` : 'Standard'})
                  </p>
                ) : null}
              </div>
            )}

            {/* Quantity Stepper & Add to Bag Buttons */}
            <div className="mt-6 pt-5 border-t border-stone-100 space-y-3">
              <div className="flex items-center gap-3">
                {/* Stepper */}
                <div className={`flex items-center border border-stone-200 rounded-xl bg-stone-50 p-1 ${isOutOfStock ? 'opacity-40 pointer-events-none' : ''}`}>
                  <button
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    disabled={isOutOfStock || quantity <= 1}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-700 hover:bg-white disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                    aria-label="Decrease quantity"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="w-10 text-center text-xs font-bold text-stone-900">
                    {isOutOfStock ? 0 : quantity}
                  </span>
                  <button
                    onClick={() => setQuantity((q) => Math.min(currentStock, q + 1))}
                    disabled={isOutOfStock || quantity >= currentStock}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-700 hover:bg-white disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                    aria-label="Increase quantity"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                {/* Primary Add to Cart Button */}
                <button
                  onClick={handleAddToCart}
                  disabled={isOutOfStock}
                  className={`flex-1 py-3.5 px-6 rounded-xl text-xs sm:text-sm font-semibold tracking-wider uppercase transition-all flex items-center justify-center gap-2 shadow-sm ${
                    isOutOfStock
                      ? 'bg-stone-200 text-stone-400 cursor-not-allowed'
                      : isAddedAnimation
                      ? 'bg-emerald-700 text-white cursor-pointer'
                      : 'bg-stone-900 text-white hover:bg-stone-800 active:scale-[0.99] cursor-pointer'
                  }`}
                >
                  {isOutOfStock ? (
                    <span>Sold Out</span>
                  ) : isAddedAnimation ? (
                    <>
                      <Check size={16} />
                      <span>Added to Bag!</span>
                    </>
                  ) : (
                    <span>Add to Bag • {formatPrice(unitPrice * quantity)}</span>
                  )}
                </button>
              </div>

              {/* Instant Buy Now Button */}
              {!isOutOfStock && (
                <button
                  onClick={handleBuyNow}
                  className="w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-semibold tracking-wider uppercase bg-[#FAF8F5] text-stone-900 border border-stone-300 hover:bg-stone-100 transition-colors cursor-pointer"
                >
                  Instant Checkout / Buy Now
                </button>
              )}
            </div>

            {/* Trust & Guarantee Highlights */}
            <div className="mt-6 pt-5 border-t border-stone-100 grid grid-cols-3 gap-2 text-center text-[11px] text-stone-600">
              <div className="flex flex-col items-center gap-1 p-2 rounded-xl bg-stone-50/70">
                <Truck size={17} className="text-stone-700" />
                <span className="font-semibold text-stone-800">Free Delivery</span>
                <span className="text-[10px] text-stone-400">Orders over Rs. 3,500</span>
              </div>
              <div className="flex flex-col items-center gap-1 p-2 rounded-xl bg-stone-50/70">
                <RotateCcw size={17} className="text-stone-700" />
                <span className="font-semibold text-stone-800">14-Day Exchanges</span>
                <span className="text-[10px] text-stone-400">Easy size swap</span>
              </div>
              <div className="flex flex-col items-center gap-1 p-2 rounded-xl bg-stone-50/70">
                <ShieldCheck size={17} className="text-stone-700" />
                <span className="font-semibold text-stone-800">Pure Fabrics</span>
                <span className="text-[10px] text-stone-400">Baby-safe certified</span>
              </div>
            </div>

            {/* Accordions: Details, Fabric, Care, Shipping */}
            <div className="mt-6 divide-y divide-stone-100 border-t border-stone-100">
              {/* Description */}
              <div className="py-3.5">
                <button
                  onClick={() => toggleSection('details')}
                  className="w-full flex items-center justify-between text-left text-xs font-semibold text-stone-900 uppercase tracking-wider"
                >
                  <span>Product Details</span>
                  <ChevronDown
                    size={16}
                    className={`text-stone-500 transition-transform ${
                      openSections.details ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openSections.details && (
                  <div className="mt-2 text-xs text-stone-600 leading-relaxed space-y-2">
                    <p>{product.description}</p>
                    {product.features && product.features.length > 0 && (
                      <ul className="list-disc pl-4 space-y-1 text-stone-500 pt-1">
                        {product.features.map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              {/* Material */}
              <div className="py-3.5">
                <button
                  onClick={() => toggleSection('material')}
                  className="w-full flex items-center justify-between text-left text-xs font-semibold text-stone-900 uppercase tracking-wider"
                >
                  <span>Fabric & Composition</span>
                  <ChevronDown
                    size={16}
                    className={`text-stone-500 transition-transform ${
                      openSections.material ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openSections.material && (
                  <div className="mt-2 text-xs text-stone-600 leading-relaxed">
                    <p className="font-medium text-stone-800">{product.material}</p>
                    <p className="mt-1 text-stone-500">
                      Woven from hypoallergenic fibers tested free from harsh azo dyes, formaldehyde, and heavy metals.
                    </p>
                  </div>
                )}
              </div>

              {/* Care Instructions */}
              <div className="py-3.5">
                <button
                  onClick={() => toggleSection('care')}
                  className="w-full flex items-center justify-between text-left text-xs font-semibold text-stone-900 uppercase tracking-wider"
                >
                  <span>Care Instructions</span>
                  <ChevronDown
                    size={16}
                    className={`text-stone-500 transition-transform ${
                      openSections.care ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openSections.care && (
                  <div className="mt-2 text-xs text-stone-600 leading-relaxed">
                    <ul className="list-disc pl-4 space-y-1 text-stone-500">
                      {product.careInstructions.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Shipping & Delivery */}
              <div className="py-3.5">
                <button
                  onClick={() => toggleSection('shipping')}
                  className="w-full flex items-center justify-between text-left text-xs font-semibold text-stone-900 uppercase tracking-wider"
                >
                  <span>Shipping & Returns</span>
                  <ChevronDown
                    size={16}
                    className={`text-stone-500 transition-transform ${
                      openSections.shipping ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openSections.shipping && (
                  <div className="mt-2 text-xs text-stone-600 leading-relaxed space-y-1.5">
                    <p>
                      <strong>Standard Delivery:</strong> 2–4 business days across Pakistan.
                    </p>
                    <p>
                      <strong>Shipping Charges:</strong> Free on orders over Rs. 3,500. Flat Rs. 250 for orders below.
                    </p>
                    <p>
                      <strong>Secure Payments:</strong> Debit/Credit Cards & Direct Bank Transfer (IBFT/Raast) only.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Customer Reviews Section */}
        <section className="mt-14 pt-10 border-t border-stone-200">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-serif text-stone-900">
                Customer Experiences
              </h2>
              <p className="text-xs sm:text-sm text-stone-500 mt-1">
                Verified feedback from parents who trust ATG Kids / Al-Touheed Garments for their children’s wardrobe.
              </p>
            </div>
            <div className="flex items-center gap-3 bg-white p-3 rounded-2xl border border-stone-200 self-start sm:self-auto">
              <span className="text-2xl font-bold text-stone-900">{product.rating.toFixed(1)}</span>
              <div>
                <RatingStars rating={product.rating} />
                <span className="text-[11px] text-stone-500 block">Based on {product.reviewCount} reviews</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {productReviews.map((rev) => (
              <div
                key={rev.id}
                className="bg-white p-5 rounded-2xl border border-stone-200 space-y-3 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <RatingStars rating={rev.rating} size={13} />
                  <span className="text-[10px] text-stone-400">{rev.date}</span>
                </div>
                <h4 className="text-xs font-bold text-stone-900 leading-snug">{rev.title}</h4>
                <p className="text-xs text-stone-600 leading-relaxed">{rev.comment}</p>
                <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-[11px] text-stone-500">
                  <span className="font-semibold text-stone-800">{rev.author}</span>
                  <span className="text-emerald-700 flex items-center gap-1 text-[10px]">
                    <Check size={11} /> Verified Buyer
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Complete the Look / Related Products Carousel */}
        {relatedProducts.length > 0 && (
          <section className="mt-14 pt-10 border-t border-stone-200">
            <ProductCarousel
              products={relatedProducts}
              title="You May Also Love"
              subtitle="Complementary heirlooms and seasonal silhouettes curated for effortless pairing."
            />
          </section>
        )}
      </div>

      {/* Sticky Mobile Purchase Bar (Visible on mobile when user scrolls down) */}
      <div
        className={`fixed bottom-16 left-0 right-0 z-30 sm:hidden bg-white/95 backdrop-blur-md border-t border-stone-200 px-4 py-2.5 shadow-lg transition-transform duration-300 ${
          showStickyBar ? 'translate-y-0' : 'translate-y-full pointer-events-none'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-stone-100 border border-stone-200">
              <Image
                src={product.images[0] || '/boy_kurta.jpg'}
                alt={product.name}
                fill
                className="object-cover"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-stone-900 truncate">{product.name}</p>
              <p className="text-xs font-bold text-stone-900">
                {formatPrice(unitPrice)}{' '}
                <span className="text-[10px] font-normal text-stone-500">
                  ({selectedSize}{currentVariant?.label ? ` • Var ${currentVariant.label}` : ''})
                </span>
              </p>
            </div>
          </div>

          <button
            onClick={handleAddToCart}
            disabled={isOutOfStock}
            className={`py-2.5 px-4 rounded-xl text-xs font-semibold uppercase tracking-wider shrink-0 transition-colors shadow-sm ${
              isOutOfStock
                ? 'bg-stone-200 text-stone-400 cursor-not-allowed'
                : 'bg-stone-900 text-white hover:bg-stone-800'
            }`}
          >
            {isOutOfStock ? 'Sold Out' : isAddedAnimation ? '✓ Added' : 'Add to Bag'}
          </button>
        </div>
      </div>

      {/* Sizing Guide Modal */}
      <SizeGuideModal isOpen={isSizeGuideOpen} onClose={() => setIsSizeGuideOpen(false)} />
    </div>
  );
}
