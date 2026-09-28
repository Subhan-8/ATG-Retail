import { Metadata } from 'next';
import { ShopCatalog } from '@/components/shop/ShopCatalog';
import { getLiveProducts } from '@/lib/products';

export const metadata: Metadata = {
  title: 'Shop All Children’s Collections | ATG Kids',
  description:
    'Discover our complete collection of handcrafted linen sets, heirloom embroidered dresses, organic babywear, and timeless wardrobe staples from Al-Touheed Garments.',
};

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function ShopPage() {
  const products = await getLiveProducts(1500);

  return (
    <ShopCatalog
      initialProducts={products}
      pageTitle="The Children’s Collection"
      pageDescription="Directly synced with Al-Touheed Garments inventory, alongside bespoke European flax linens and heirloom silhouettes."
    />
  );
}
