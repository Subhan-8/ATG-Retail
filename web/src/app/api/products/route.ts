import { NextResponse } from 'next/server';
import { getLiveProducts } from '@/lib/products';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = parseInt(searchParams.get('limit') || '1500', 10);
    const category = searchParams.get('category');
    const search = (
      searchParams.get('search') ||
      searchParams.get('q') ||
      searchParams.get('code') ||
      ''
    ).trim().toLowerCase();

    let products = await getLiveProducts(limit);

    if (category && category !== 'all') {
      products = products.filter(
        (p) => p.category.toLowerCase() === category.toLowerCase()
      );
    }

    if (search) {
      products = products.filter((p) => {
        const itemNoMatch = p.itemNo?.toLowerCase().includes(search);
        const skuMatch = p.sku?.toLowerCase().includes(search);
        const variantMatch = p.variants?.some(
          (v) =>
            v.itemCode?.toLowerCase().includes(search) ||
            v.sku?.toLowerCase().includes(search) ||
            v.label?.toLowerCase() === search
        );
        const nameMatch = p.name.toLowerCase().includes(search);
        const descMatch = p.description.toLowerCase().includes(search);
        return Boolean(itemNoMatch || skuMatch || variantMatch || nameMatch || descMatch);
      });
    }

    return NextResponse.json({
      success: true,
      count: products.length,
      products,
    });
  } catch (err: any) {
    console.error('[API] /api/products error:', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
