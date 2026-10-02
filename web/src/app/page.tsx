import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';
import { ProductGrid } from '@/components/product/ProductGrid';
import { StorePromises } from '@/components/common/StorePromises';
import { getLiveProducts } from '@/lib/products';
import { Reveal } from '@/components/common/Reveal';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const DEPARTMENTS = [
  { name: 'Boys', href: '/shop/boys', image: '/atg_boys_banner.jpg' },
  { name: 'Girls', href: '/shop/girls', image: '/atg_girls_banner.jpg' },
  { name: 'Baby', href: '/shop/baby', image: '/atg_baby_banner.jpg' },
];

export default async function HomePage() {
  const products = await getLiveProducts(40);
  const newIn = products.slice(0, 8);

  return (
    <div className="pb-6">
      {/* Hero */}
      <section className="relative">
        <div className="relative w-full aspect-[4/5] sm:aspect-[16/9] lg:aspect-[21/8] max-h-[78vh] overflow-hidden bg-surface">
          <Image
            src="/atg_hero_banner.jpg"
            alt="Children wearing ATG Kids clothing"
            fill
            priority
            sizes="100vw"
            className="object-cover object-[50%_30%]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 max-w-7xl mx-auto px-5 sm:px-8 pb-8 sm:pb-12 text-white">
            <h1 className="text-[30px] sm:text-5xl font-semibold tracking-tight leading-[1.05] max-w-xl">
              Kidswear for every day, and every occasion.
            </h1>
            <p className="mt-3 text-[15px] sm:text-base text-white/85 max-w-md">
              From Al-Touheed Garments. What you see is in stock at our shop right now.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/shop" className="h-12 px-6 rounded-lg bg-white text-ink text-[14px] font-semibold inline-flex items-center gap-2">
                Shop new arrivals <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Departments */}
      <section className="max-w-7xl mx-auto px-4 sm:px-8 mt-10 sm:mt-14" aria-labelledby="dept-heading">
        <h2 id="dept-heading" className="sr-only">Shop by department</h2>
        <div className="grid grid-cols-3 gap-2.5 sm:gap-5">
          {DEPARTMENTS.map((d, i) => (
            <Reveal key={d.href} delay={i * 80}>
            <Link href={d.href} className="group block">
              <div className="relative aspect-[3/4] rounded-[var(--radius-card)] overflow-hidden bg-surface">
                <Image
                  src={d.image}
                  alt=""
                  fill
                  sizes="(max-width: 640px) 33vw, 30vw"
                  className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                />
              </div>
              <p className="mt-2 text-[14px] sm:text-base font-semibold flex items-center gap-1">
                {d.name}
                <ArrowRight size={14} className="text-muted transition-transform group-hover:translate-x-0.5" />
              </p>
            </Link>
            </Reveal>
          ))}
        </div>
      </section>

      {/* New in */}
      {newIn.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-8 mt-12 sm:mt-16" aria-labelledby="new-heading">
          <div className="flex items-baseline justify-between mb-4 sm:mb-6">
            <h2 id="new-heading" className="text-[20px] sm:text-2xl font-semibold tracking-tight">
              New in
            </h2>
            <Link href="/shop" className="text-[14px] font-medium underline underline-offset-4 py-2">
              View all{products.length > newIn.length ? ` (${products.length})` : ''}
            </Link>
          </div>
          <ProductGrid products={newIn} />
        </section>
      )}

      <Reveal>
        <StorePromises className="mt-14 sm:mt-20" />
      </Reveal>
    </div>
  );
}
