import { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { ShopCatalog } from '@/components/shop/ShopCatalog';
import { getLiveProducts } from '@/lib/products';

const CATEGORY_META: Record<string, { title: string; heading: string; description: string }> = {
  boys: {
    title: 'Boys | ATG Kids',
    heading: 'Boys',
    description: 'Everyday and festive wear for boys from Al-Touheed Garments.',
  },
  girls: {
    title: 'Girls | ATG Kids',
    heading: 'Girls',
    description: 'Everyday and festive wear for girls from Al-Touheed Garments.',
  },
  baby: {
    title: 'Baby | ATG Kids',
    heading: 'Baby',
    description: 'Clothing for babies and toddlers from Al-Touheed Garments.',
  },
};

export function generateStaticParams() {
  return Object.keys(CATEGORY_META).map((category) => ({ category }));
}

export async function generateMetadata({ params }: { params: Promise<{ category: string }> }): Promise<Metadata> {
  const { category } = await params;
  const meta = CATEGORY_META[category.toLowerCase()];
  if (!meta) return { title: 'Shop | ATG Kids' };
  return { title: meta.title, description: meta.description };
}

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function CategoryPage({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  const normalized = category.toLowerCase();

  // The old "Special offers" page: there are no sale prices, so send visitors to the full shop
  if (normalized === 'sale') redirect('/shop');

  const info = CATEGORY_META[normalized];
  if (!info) notFound();

  const products = await getLiveProducts(1500);

  return (
    <ShopCatalog
      initialProducts={products}
      initialCategory={normalized}
      pageTitle={info.heading}
      pageDescription={info.description}
    />
  );
}
