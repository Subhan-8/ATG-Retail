import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ShopCatalog } from '@/components/shop/ShopCatalog';
import { getLiveProducts } from '@/lib/products';

const CATEGORY_META: Record<
  string,
  { title: string; heading: string; description: string }
> = {
  boys: {
    title: 'Boys Collection | ATG Kids',
    heading: 'Boys Collection',
    description:
      'Embroidered festive kurtas, breathable linen sets, structured waistcoats, and everyday tailored chinos from Al-Touheed Garments.',
  },
  girls: {
    title: 'Girls Collection | ATG Kids',
    heading: 'Girls Collection',
    description:
      'Heirloom hand-smocked frocks, festive ghararas, delicate floral embroideries, and cloud-soft cotton dresses from Al-Touheed Garments.',
  },
  baby: {
    title: 'Baby & Newborn | ATG Kids',
    heading: 'Baby & Newborn Essentials',
    description:
      'GOTS certified organic cotton footies, ribbed kimono wraps, soft muslin swaddles, and newborn gift sets from Al-Touheed Garments.',
  },
  sale: {
    title: 'Seasonal Sale | ATG Kids',
    heading: 'The Seasonal Archive & Sale',
    description:
      'Explore timeless silhouettes and wardrobe essentials with privileged seasonal markdowns up to 30% off.',
  },
};

export function generateStaticParams() {
  return [
    { category: 'boys' },
    { category: 'girls' },
    { category: 'baby' },
    { category: 'sale' },
  ];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  const meta = CATEGORY_META[category.toLowerCase()];
  if (!meta) return { title: 'Collection | ATG Kids' };

  return {
    title: meta.title,
    description: meta.description,
  };
}

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  const normalized = category.toLowerCase();
  const info = CATEGORY_META[normalized];

  if (!info) {
    notFound();
  }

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
