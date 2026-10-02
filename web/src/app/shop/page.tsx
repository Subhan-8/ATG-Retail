import { Metadata } from 'next';
import { ShopCatalog } from '@/components/shop/ShopCatalog';
import { getLiveProducts } from '@/lib/products';

export const metadata: Metadata = {
  title: 'Shop all | ATG Kids',
  description: 'Shop kidswear from Al-Touheed Garments. Online stock is synced with our shop.',
};

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function ShopPage() {
  const products = await getLiveProducts(1500);

  return (
    <ShopCatalog initialProducts={products} pageTitle="Shop all" />
  );
}
