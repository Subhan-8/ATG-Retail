'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ChevronDown, Ruler, Truck, RotateCcw, Landmark, Play } from 'lucide-react';
import { Product, ProductVariant } from '@/types';
import { useCartStore } from '@/store';
import { formatPrice } from '@/lib/utils';
import { CARD_PAYMENTS_ENABLED } from '@/lib/payment-config';
import { useStoreSettings } from '@/lib/use-store-settings';
import { WishlistButton } from '@/components/common/WishlistButton';
import { SizeGuideModal } from '@/components/product/SizeGuideModal';
import { ProductCard } from '@/components/product/ProductCard';
import { useLiveProduct } from '@/lib/use-live-product';
import { productStyleLabel } from '@/lib/product-style';
import { hasCityOffers } from '@/lib/delivery';

interface ProductDetailClientProps {
  product: Product;
  relatedProducts?: Product[];
}

const variantName = (v: ProductVariant) => (v.label ? `Design ${v.label}` : '');

export function ProductDetailClient({ product: initialProduct, relatedProducts = [] }: ProductDetailClientProps) {
  // Live stock: a variant sold in-store flips to sold out here without a reload
  const product = useLiveProduct(initialProduct);
  const router = useRouter();
  const { addItem } = useCartStore();
  const settings = useStoreSettings();

  const available = useMemo(() => product.variants.filter((v) => (v.stock || 0) > 0), [product.variants]);
  const sizes = useMemo(() => Array.from(new Set(available.map((v) => v.size))), [available]);
  const hasDesigns = available.some((v) => v.label);

  const [selectedId, setSelectedId] = useState<string>(() => (available.length === 1 ? available[0].id : ''));
  // A selection that sells out while the page is open simply stops counting as selected
  const selected = available.find((v) => v.id === selectedId) || null;
  const [needsChoice, setNeedsChoice] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);

  // ── Gallery (swipeable, snaps per image) ─────────────────────────────────
  const images = useMemo(() => (product.images.length ? product.images : ['/placeholder-clothing.svg']), [product.images]);
  // Photos first (so photo indexes match `images`), then any product videos
  const slides = useMemo(
    () => [
      ...images.map((src) => ({ type: 'image' as const, src })),
      ...(product.videos || []).map((src) => ({ type: 'video' as const, src })),
    ],
    [images, product.videos]
  );
  const trackRef = useRef<HTMLDivElement>(null);
  const galleryRef = useRef<HTMLDivElement>(null);
  const [activeImage, setActiveImage] = useState(0);

  const goToImage = useCallback((idx: number) => {
    const track = trackRef.current;
    if (!track || idx < 0) return;
    track.scrollTo({ left: idx * track.clientWidth, behavior: 'smooth' });
    setActiveImage(idx);
  }, []);

  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A photo that belongs to exactly one size/design selects it, so price and size follow the
  // swipe. Photos shared by several options (or the main photo) leave the shopper's choice alone.
  const selectFromImage = (idx: number) => {
    const slide = slides[idx];
    if (!slide || slide.type !== 'image') return;
    const owners = available.filter((v) => v.imageUrl && v.imageUrl === slide.src);
    if (owners.length !== 1) return;
    setSelectedId(owners[0].id);
    setNeedsChoice(false);
  };

  const onTrackScroll = () => {
    const track = trackRef.current;
    if (!track) return;
    const idx = Math.round(track.scrollLeft / track.clientWidth);
    if (idx !== activeImage) setActiveImage(idx);
    // Act only once the swipe has settled (Safari 15 has no 'scrollend' event)
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => selectFromImage(idx), 140);
  };

  // A video keeps playing only while its slide is showing
  useEffect(() => {
    trackRef.current?.querySelectorAll('video').forEach((el) => {
      if (Number(el.dataset.slide) !== activeImage && !el.paused) el.pause();
    });
  }, [activeImage]);

  const choose = (v: ProductVariant) => {
    setSelectedId(v.id);
    setNeedsChoice(false);
    if (v.imageUrl) {
      const idx = images.indexOf(v.imageUrl);
      if (idx >= 0) goToImage(idx);
    }
    // Keep the photo in view while choosing: only if it has scrolled fully off-screen
    const g = galleryRef.current?.getBoundingClientRect();
    if (g && g.bottom < 120) galleryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const add = (buyNow = false) => {
    if (!selected) {
      setNeedsChoice(true);
      document.getElementById('option-picker')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    addItem(product, selected.size, variantName(selected) || 'Standard', 1, selected);
    if (buyNow) {
      router.push('/checkout');
      return;
    }
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1600);
  };

  const soldOut = available.length === 0;
  const price = selected?.salePrice || Math.min(...(available.length ? available.map((v) => v.salePrice) : [product.price]));
  const thumb = selected?.imageUrl || images[0];
  const selectionText = selected ? [`Size ${selected.size}`, variantName(selected)].filter(Boolean).join(' · ') : '';
  const ctaLabel = soldOut ? 'Sold out' : justAdded ? 'Added to bag' : selected ? 'Add to bag' : hasDesigns ? 'Choose size & design' : 'Choose a size';

  return (
    <div className="pb-24 lg:pb-16">
      {/* Breadcrumb (desktop) */}
      <nav className="hidden lg:flex max-w-7xl mx-auto px-8 pt-6 text-[13px] text-muted gap-2" aria-label="Breadcrumb">
        <Link href="/shop" className="hover:text-ink">Shop</Link>
        <span>/</span>
        <Link href={`/shop/${product.category}`} className="hover:text-ink capitalize">{product.category}</Link>
        <span>/</span>
        <span className="text-ink truncate">{product.name}</span>
      </nav>

      <div className="max-w-7xl mx-auto lg:px-8 lg:pt-6 lg:grid lg:grid-cols-12 lg:gap-12 lg:items-start">
        {/* ── Gallery ───────────────────────────────────────────── */}
        <div ref={galleryRef} className="lg:col-span-7 scroll-mt-16 lg:flex lg:gap-4">
          {slides.length > 1 && (
            <div className="hidden lg:flex flex-col gap-3 w-[72px] shrink-0">
              {slides.map((slide, i) => (
                <button
                  key={slide.src}
                  onClick={() => goToImage(i)}
                  aria-label={slide.type === 'video' ? `Play video ${i + 1 - images.length}` : `Show image ${i + 1}`}
                  className={`relative aspect-[4/5] rounded-md overflow-hidden bg-surface ring-offset-2 ${
                    activeImage === i ? 'ring-1 ring-ink' : 'opacity-70 hover:opacity-100'
                  }`}
                >
                  {slide.type === 'video' ? (
                    <span className="absolute inset-0 flex items-center justify-center bg-ink text-white">
                      <Play size={20} fill="currentColor" />
                    </span>
                  ) : (
                    <Image src={slide.src} alt="" fill sizes="72px" className="object-contain" />
                  )}
                </button>
              ))}
            </div>
          )}

          <div className="relative flex-1 min-w-0">
            <div
              ref={trackRef}
              onScroll={onTrackScroll}
              className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar bg-surface lg:rounded-[var(--radius-card)]"
              aria-roledescription="carousel"
            >
              {slides.map((slide, i) => (
                <div
                  key={slide.src}
                  className="relative w-full shrink-0 snap-center h-[min(112vw,50vh)] lg:h-auto lg:aspect-[4/5]"
                  aria-label={`${slide.type === 'video' ? 'Video' : 'Image'} ${i + 1} of ${slides.length}`}
                >
                  {slide.type === 'video' ? (
                    // #t=0.1 makes iOS Safari show the first frame instead of a black box
                    <video
                      src={`${slide.src}#t=0.1`}
                      data-slide={i}
                      controls
                      playsInline
                      preload="metadata"
                      className="absolute inset-0 w-full h-full object-contain bg-ink"
                    />
                  ) : (
                    <Image
                      src={slide.src}
                      alt={`${product.name}${i ? ` — image ${i + 1}` : ''}`}
                      fill
                      priority={i === 0}
                      // Load every photo up front so a quick swipe never lands on a blank slide
                      loading={i === 0 ? undefined : 'eager'}
                      sizes="(max-width: 1024px) 100vw, 55vw"
                      className="object-contain"
                    />
                  )}
                </div>
              ))}
            </div>

            <div className="absolute top-1 right-1">
              <WishlistButton product={product} size={20} />
            </div>

            {/* Hidden on a video slide: it would sit on the video's own controls */}
            {slides.length > 1 && slides[activeImage]?.type !== 'video' && (
              <div className="lg:hidden absolute bottom-3 right-3 bg-ink/70 text-white text-[11px] font-medium px-2 py-0.5 rounded-full pointer-events-none">
                {Math.min(activeImage, slides.length - 1) + 1} / {slides.length}
              </div>
            )}
          </div>
        </div>

        {/* ── Info & purchase ──────────────────────────────────── */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 px-4 lg:px-0 pt-4 lg:pt-0">
          <h1 className="text-[20px] sm:text-2xl font-semibold tracking-tight leading-snug">{product.name}</h1>
          <p className="mt-1 text-[18px] font-semibold">
            {!selected && available.length > 1 && new Set(available.map((v) => v.salePrice)).size > 1 && (
              <span className="text-[15px] font-normal text-muted">From </span>
            )}
            {formatPrice(price)}
          </p>

          {/* Size (+ design) picker */}
          {!soldOut && (
            <div id="option-picker" className="mt-5 scroll-mt-24">
              <div className="flex items-center justify-between mb-3">
                <p className="text-[14px]">
                  <span className="font-semibold">{hasDesigns ? 'Size & design' : 'Size'}</span>
                  {selectionText && <span className="font-medium text-ink-soft"> — {selectionText}</span>}
                </p>
                <button onClick={() => setSizeGuideOpen(true)} className="flex items-center gap-1 text-[13px] font-medium text-ink-soft underline underline-offset-4 py-2">
                  <Ruler size={14} strokeWidth={1.8} /> Size guide
                </button>
              </div>

              <div className={hasDesigns ? 'space-y-2.5' : ''}>
                {(hasDesigns ? sizes : ['']).map((size) => (
                  <div key={size || 'all'} className={hasDesigns ? 'flex items-center gap-3' : ''}>
                    {hasDesigns && <p className="text-[14px] font-semibold w-16 shrink-0">Size {size}</p>}
                    <div className="flex flex-wrap gap-2">
                      {available
                        .filter((v) => !hasDesigns || v.size === size)
                        .map((v) => {
                          const isSel = v.id === selectedId;
                          return (
                            <button
                              key={v.id}
                              onClick={() => choose(v)}
                              aria-pressed={isSel}
                              aria-label={`Size ${v.size}${v.label ? `, ${variantName(v)}` : ''}`}
                              className={`min-w-12 h-11 px-4 rounded-lg border text-[15px] font-semibold transition-[background-color,border-color,color] duration-200 ${
                                isSel ? 'bg-ink text-white border-ink' : 'border-line-strong text-ink hover:border-ink'
                              }`}
                            >
                              {hasDesigns ? v.label || v.size : v.size}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                ))}
              </div>

              {needsChoice && (
                <p className="mt-3 text-[13px] font-medium text-danger" role="alert">
                  Please choose {hasDesigns ? 'a size and design' : 'a size'} first.
                </p>
              )}
            </div>
          )}

          {soldOut && (
            <p className="mt-5 p-3 rounded-lg bg-surface text-[14px]">This item has just sold out. Have a look at similar pieces below.</p>
          )}

          {/* Desktop actions (mobile uses the bottom bar) */}
          <div className="hidden lg:flex flex-col gap-2.5 mt-6">
            <button
              onClick={() => add(false)}
              disabled={soldOut}
              className="h-12 rounded-lg bg-ink text-white text-[14px] font-semibold disabled:bg-line disabled:text-muted flex items-center justify-center gap-2"
            >
              {justAdded && <Check size={17} />} {ctaLabel}
            </button>
            {!soldOut && (
              <button onClick={() => add(true)} className="h-12 rounded-lg border border-ink text-[14px] font-semibold">
                Buy now
              </button>
            )}
          </div>

          {/* Info */}
          <div className="mt-7 border-t border-line">
            {product.description && (
              <Section title="Description" defaultOpen>
                <p>{product.description}</p>
              </Section>
            )}
            <Section title="Delivery & returns" defaultOpen>
              <ul className="space-y-2.5">
                <li className="flex gap-3">
                  <Truck size={18} strokeWidth={1.6} className="shrink-0 mt-0.5" />
                  <span>
                    {hasCityOffers(settings)
                      ? 'Delivery charges depend on your city — you’ll see them at checkout.'
                      : <>Free delivery on orders over {formatPrice(settings.free_delivery_threshold)}. Otherwise {formatPrice(settings.delivery_charges)}.</>}
                  </span>
                </li>
                <li className="flex gap-3">
                  <RotateCcw size={18} strokeWidth={1.6} className="shrink-0 mt-0.5" />
                  <span>Lifetime returns and size exchanges.</span>
                </li>
                <li className="flex gap-3">
                  <Landmark size={18} strokeWidth={1.6} className="shrink-0 mt-0.5" />
                  <span>{CARD_PAYMENTS_ENABLED ? 'Pay by card or bank transfer.' : 'Pay by bank transfer or Raast. Card payments coming soon.'}</span>
                </li>
              </ul>
            </Section>
            <Section title="Product details">
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
                <dt className="text-muted">Item code</dt>
                <dd>{selected?.itemCode || product.itemNo}</dd>
                {productStyleLabel(product.posCategory) && (
                  <>
                    <dt className="text-muted">Category</dt>
                    <dd>{productStyleLabel(product.posCategory)}</dd>
                  </>
                )}
                <dt className="text-muted">Sizes in stock</dt>
                <dd>{sizes.join(', ') || '—'}</dd>
              </dl>
            </Section>
          </div>
        </div>
      </div>

      {relatedProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 lg:px-8 mt-12 lg:mt-20">
          <h2 className="text-[17px] sm:text-xl font-semibold tracking-tight mb-4">You may also like</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-x-3 gap-y-6 sm:gap-x-5">
            {relatedProducts.slice(0, 8).map((p, i) => (
              <ProductCard key={p.id} product={p} index={i} />
            ))}
          </div>
        </section>
      )}

      {/* Mobile purchase bar: always visible, shows exactly what will be added */}
      {!soldOut && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-canvas border-t border-line pb-safe">
          <div className="flex items-center gap-3 px-4 h-[68px]">
            <div className="relative w-11 h-[54px] rounded-md overflow-hidden bg-surface shrink-0">
              <Image src={thumb} alt="" fill sizes="44px" className="object-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold leading-tight">{formatPrice(price)}</p>
              <p className="text-[12px] text-muted truncate leading-tight mt-0.5">{selectionText || 'No option selected'}</p>
            </div>
            <button
              onClick={() => add(false)}
              className={`h-11 px-5 rounded-lg text-[14px] font-semibold flex items-center gap-1.5 shrink-0 ${
                selected ? 'bg-ink text-white' : 'bg-surface text-ink border border-line-strong'
              }`}
            >
              {justAdded && <Check size={16} />}
              {selected ? (justAdded ? 'Added' : 'Add to bag') : 'Choose'}
            </button>
          </div>
        </div>
      )}

      <SizeGuideModal isOpen={sizeGuideOpen} onClose={() => setSizeGuideOpen(false)} />
    </div>
  );
}

function Section({ title, defaultOpen = false, children }: { title: string; defaultOpen?: boolean; children: React.ReactNode }) {
  return (
    <details className="group border-b border-line" open={defaultOpen}>
      <summary className="flex items-center justify-between py-4 cursor-pointer list-none text-[14px] font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown size={18} strokeWidth={1.6} className="text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="pb-5 text-[14px] leading-relaxed text-ink-soft">{children}</div>
    </details>
  );
}
