import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Sparkles, Shield, HeartHandshake, Leaf, Camera } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ProductCarousel } from '@/components/product/ProductCarousel';
import { ProductGrid } from '@/components/product/ProductGrid';
import { CATEGORIES, AGE_GROUPS, MOCK_REVIEWS } from '@/lib/mock-data';
import { getLiveProducts } from '@/lib/products';

function InstagramIcon({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function HomePage() {
  const allProducts = await getLiveProducts(40);
  const realStorePieces = allProducts.filter((p) => p.isLivePos).slice(0, 8);
  const newArrivals = allProducts.slice(0, 8);
  const bestSellers = allProducts.filter((p) => p.isBestSeller || p.isLivePos).slice(0, 4);
  const featuredPieces = allProducts.filter((p) => p.isFeatured).slice(0, 4);

  return (
    <div className="space-y-12 sm:space-y-20">
      {/* 5. HERO SECTION (Mobile Portrait / Desktop Editorial) */}
      <section className="px-3 sm:px-6 lg:px-8 max-w-7xl mx-auto pt-2 sm:pt-4">
        <div className="relative rounded-3xl overflow-hidden shadow-sm bg-[#EFECE6] border border-[#EBE6DE]">
          {/* Hero Background Image */}
          <div className="relative w-full aspect-[4/5] sm:aspect-[16/9] lg:aspect-[21/9]">
            <Image
              src="/atg_hero_banner.jpg"
              alt="ATG Kids - Little Styles, Big Adventures"
              fill
              priority
              sizes="100vw"
              className="object-cover object-center"
            />
            {/* Gradient Overlay for Readable Typography */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/15 sm:via-black/25" />

            {/* Hero Text Content */}
            <div className="absolute inset-0 flex flex-col justify-end p-6 sm:p-10 lg:p-14 text-white max-w-2xl">
              <span className="inline-flex items-center gap-1.5 text-[10px] sm:text-xs tracking-[0.25em] font-semibold text-[#DFD5C6] uppercase mb-2">
                <Sparkles size={13} className="text-[#D9A036]" /> ATG KIDS • FESTIVE & CASUAL CAPSULE 2026
              </span>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-serif font-bold tracking-tight leading-[1.1] mb-3 text-white">
                Little Styles, <br className="hidden sm:inline" />Big Adventures.
              </h1>

              <p className="text-xs sm:text-sm text-slate-200 font-normal leading-relaxed mb-6 max-w-md">
                Discover our new season collection from Al-Touheed Garments. Tailor-crafted with 100% pure European linen, heirloom hand-smocking, and organic cottons.
              </p>

              {/* Hero Call to Action Buttons */}
              <div className="flex items-center gap-3">
                <Link href="/shop">
                  <Button variant="primary" size="md" className="bg-white text-slate-900 hover:bg-slate-100 font-semibold px-6">
                    Shop New Arrivals
                  </Button>
                </Link>
                <Link href="/shop/boys">
                  <Button variant="outline" size="md" className="border-white/50 text-white hover:bg-white/20 hover:border-white font-medium">
                    Boys Kurta Set
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. SHOP BY CATEGORY */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="flex items-end justify-between mb-5">
          <div>
            <span className="text-[10px] tracking-[0.2em] font-semibold text-[#B36B4F] uppercase">
              CURATED DEPARTMENTS
            </span>
            <h2 className="text-xl sm:text-2xl font-serif font-bold text-slate-900 mt-0.5">
              Shop by Category
            </h2>
          </div>
          <Link href="/shop" className="text-xs font-semibold text-slate-700 hover:text-slate-900 flex items-center gap-1">
            All Collections <ArrowRight size={13} />
          </Link>
        </div>

        {/* 2-Column Mobile, 4-Column Desktop Category Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          {CATEGORIES.map((cat) => (
            <Link
              key={cat.id}
              href={cat.href}
              className="group relative rounded-2xl overflow-hidden aspect-[4/5] bg-[#EFECE6] border border-[#EBE6DE] flex flex-col justify-end p-4 text-white shadow-xs hover:shadow-md transition-all"
            >
              <Image
                src={cat.image}
                alt={cat.title}
                fill
                sizes="(max-width: 640px) 50vw, 25vw"
                className="object-cover object-center group-hover:scale-105 transition-transform duration-500 ease-out"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
              <div className="relative z-10">
                <span className="text-[9px] tracking-widest uppercase font-semibold text-[#DFD5C6] block mb-0.5">
                  {cat.tag}
                </span>
                <h3 className="text-base sm:text-lg font-serif font-bold leading-tight">
                  {cat.name}
                </h3>
                <span className="text-[11px] font-medium text-slate-200 mt-1 inline-flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                  Shop now →
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 7. NEW ARRIVALS (Mobile Horizontal Scroll Carousel) */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <ProductCarousel
          products={newArrivals}
          title="New Season Arrivals"
          subtitle="JUST UNPACKED"
          viewAllHref="/shop"
        />
      </section>

      {/* 7b. LIVE STORE POS INVENTORY */}
      {realStorePieces.length > 0 && (
        <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
          <div className="bg-[#FAF8F5] border border-[#EBE6DE] rounded-3xl p-5 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-6 gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[10px] tracking-[0.25em] font-semibold text-[#B36B4F] uppercase">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  DIRECT FROM STORE POS
                </span>
                <h2 className="text-xl sm:text-2xl font-serif font-bold text-slate-900 mt-1">
                  Live Store Inventory
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Real pieces synchronized directly from Al-Touheed Garments warehouse with live pricing and item codes.
                </p>
              </div>
              <Link
                href="/shop"
                className="text-xs font-semibold text-slate-700 hover:text-slate-900 flex items-center gap-1 self-start sm:self-auto"
              >
                View All Live Pieces ({allProducts.filter((p) => p.isLivePos).length}) <ArrowRight size={13} />
              </Link>
            </div>

            <ProductGrid products={realStorePieces} />
          </div>
        </section>
      )}

      {/* 8. SHOP BY AGE */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="bg-[#F4EFEA] rounded-3xl p-6 sm:p-8 border border-[#EAE3D8]">
          <div className="text-center max-w-md mx-auto mb-6">
            <span className="text-[10px] tracking-[0.2em] font-semibold text-[#B36B4F] uppercase">
              TAILORED SIZING
            </span>
            <h2 className="text-xl sm:text-2xl font-serif font-bold text-slate-900 mt-0.5">
              Shop by Child&apos;s Age
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Select an age bracket to discover clothes with comfort-tested stretch and growth room.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {AGE_GROUPS.map((age) => (
              <Link
                key={age.value}
                href={`/shop/${age.category}?age=${encodeURIComponent(age.value)}`}
                className="bg-white rounded-2xl p-4 text-center border border-[#E5DFD4] hover:border-slate-800 hover:shadow-sm transition-all group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-full bg-[#FAF8F5] mx-auto flex items-center justify-center text-slate-900 font-bold text-xs mb-2 group-hover:bg-slate-900 group-hover:text-white transition-colors">
                  {age.value.split('-')[0]}
                </div>
                <h4 className="text-xs font-bold text-slate-900">{age.label}</h4>
                <p className="text-[10px] text-slate-400 mt-0.5">{age.count}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 9. FEATURED COLLECTION SPOTLIGHT */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center bg-white rounded-3xl p-6 sm:p-10 border border-[#EBE6DE]">
          <div className="relative aspect-[4/5] rounded-2xl overflow-hidden bg-[#F1ECE6]">
            <Image
              src="/boy_kurta.jpg"
              alt="Linen Kurta Capsule"
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
            />
          </div>

          <div className="space-y-5">
            <span className="text-[10px] tracking-[0.25em] font-semibold text-[#B36B4F] uppercase">
              CAPSULE HIGHLIGHT
            </span>
            <h2 className="text-2xl sm:text-3xl font-serif font-bold text-slate-900 leading-tight">
              The Festive Heritage Set
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Designed with timeless South Asian heritage silhouettes, our linen kurtas feature zero-itch collar bindings, natural mother-of-pearl buttons, and hand-embroidered neckline motifs.
            </p>

            <div className="grid grid-cols-2 gap-4 pt-2">
              <div className="border-l-2 border-[#B36B4F] pl-3">
                <h5 className="text-xs font-bold text-slate-900">100% Breathable</h5>
                <p className="text-[11px] text-slate-500">Natural European flax yarn</p>
              </div>
              <div className="border-l-2 border-[#B36B4F] pl-3">
                <h5 className="text-xs font-bold text-slate-900">Hypoallergenic</h5>
                <p className="text-[11px] text-slate-500">Safe for sensitive child skin</p>
              </div>
            </div>

            <div className="pt-2">
              <Link href="/shop/boys">
                <Button variant="primary" size="md">
                  Explore Boys Kurta Line
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 10. PROMOTIONAL BANNER */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="relative rounded-3xl bg-slate-900 text-white overflow-hidden p-6 sm:p-12 text-center">
          <div className="relative z-10 max-w-lg mx-auto space-y-3">
            <span className="text-[10px] tracking-[0.25em] font-semibold text-[#D9A036] uppercase">
              LIMITED TIME OFFER
            </span>
            <h3 className="text-2xl sm:text-3xl font-serif font-bold">
              Festive Gifting Capsule
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Receive a complimentary embroidered cotton keepsake bag with every purchase of 2 or more complete suits.
            </p>
            <div className="pt-3">
              <Link href="/shop/sale">
                <Button variant="secondary" size="md" className="font-semibold bg-white text-slate-900">
                  Shop Special Offers →
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 11. BEST SELLERS GRID */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="flex items-end justify-between mb-5">
          <div>
            <span className="text-[10px] tracking-[0.2em] font-semibold text-[#B36B4F] uppercase">
              PARENT FAVORITES
            </span>
            <h2 className="text-xl sm:text-2xl font-serif font-bold text-slate-900 mt-0.5">
              Most Loved Pieces
            </h2>
          </div>
          <Link href="/shop" className="text-xs font-semibold text-slate-700 hover:text-slate-900 flex items-center gap-1">
            View All <ArrowRight size={13} />
          </Link>
        </div>

        <ProductGrid products={bestSellers} />
      </section>

      {/* 12. BRAND STORY & TRUST PERKS */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="bg-[#FAF8F5] border border-[#EBE6DE] rounded-3xl p-6 sm:p-12 text-center">
          <span className="text-[10px] tracking-[0.25em] font-semibold text-[#B36B4F] uppercase">
            OUR PROMISE
          </span>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold text-slate-900 mt-1 mb-4">
            Comfort Without Compromise
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 max-w-xl mx-auto leading-relaxed mb-8">
            Every garment at ATG Kids / Al-Touheed Garments is crafted to outlast seasons and be passed down through siblings. We combine traditional embroidery art with baby-soft natural textiles.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 max-w-3xl mx-auto text-left">
            <div className="p-4 rounded-2xl bg-white border border-[#EBE6DE]">
              <Leaf className="text-[#388E3C] mb-2" size={24} />
              <h4 className="text-xs font-bold text-slate-900">100% Organic & Pure</h4>
              <p className="text-[11px] text-slate-500 mt-0.5">Chemical-free AZO dyes that prevent infant skin irritation.</p>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-[#EBE6DE]">
              <Shield className="text-[#2C5282] mb-2" size={24} />
              <h4 className="text-xs font-bold text-slate-900">Live Stock Guarantee</h4>
              <p className="text-[11px] text-slate-500 mt-0.5">Directly synchronized with our local store warehouse.</p>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-[#EBE6DE]">
              <HeartHandshake className="text-[#B36B4F] mb-2" size={24} />
              <h4 className="text-xs font-bold text-slate-900">Hassle-Free Size Swaps</h4>
              <p className="text-[11px] text-slate-500 mt-0.5">Need a different size? Exchange at your doorstep in 7 days.</p>
            </div>
          </div>
        </div>
      </section>

      {/* 13. CUSTOMER REVIEWS */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="text-center max-w-md mx-auto mb-8">
          <span className="text-[10px] tracking-[0.2em] font-semibold text-[#B36B4F] uppercase">
            COMMUNITY LOVE
          </span>
          <h2 className="text-xl sm:text-2xl font-serif font-bold text-slate-900 mt-0.5">
            What Parents Say
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {MOCK_REVIEWS.map((rev) => (
            <div key={rev.id} className="p-5 rounded-2xl bg-white border border-[#EBE6DE] flex flex-col justify-between shadow-xs">
              <div>
                <div className="flex items-center gap-1 text-[#D9A036] mb-2">
                  {[...Array(rev.rating)].map((_, i) => (
                    <span key={i}>★</span>
                  ))}
                </div>
                <h4 className="text-xs font-bold text-slate-900 mb-1.5">&ldquo;{rev.title}&rdquo;</h4>
                <p className="text-xs text-slate-600 leading-relaxed">&ldquo;{rev.comment}&rdquo;</p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-900">{rev.author}, {rev.city}</span>
                <span className="text-slate-400">{rev.date}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 14. INSTAGRAM & SOCIAL COMMUNITY */}
      <section className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="text-center max-w-md mx-auto mb-6">
          <span className="text-[10px] tracking-[0.2em] font-semibold text-[#B36B4F] uppercase flex items-center justify-center gap-1">
            <InstagramIcon size={13} /> @ATGKIDS.OFFICIAL
          </span>
          <h2 className="text-xl sm:text-2xl font-serif font-bold text-slate-900 mt-0.5">
            Moments in ATG Kids
          </h2>
          <p className="text-xs text-slate-500 mt-1">Tag #ATGKids to be featured in our seasonal lookbook.</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4">
          {[
            '/atg_boys_banner.jpg',
            '/atg_girls_banner.jpg',
            '/atg_baby_banner.jpg',
            '/atg_hero_banner.jpg',
          ].map((img, i) => (
            <div key={i} className="relative aspect-square rounded-2xl overflow-hidden bg-[#F3EFE8] group">
              <Image src={img} alt="ATG Kids Style" fill sizes="25vw" className="object-cover group-hover:scale-105 transition-transform duration-300" />
              <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                <InstagramIcon size={22} />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
