import { NextResponse } from 'next/server';
import { getLiveProducts } from '@/lib/products';
import { matchesSmartSearch } from '@/lib/search';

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
    ).trim();

    let products = await getLiveProducts(limit);

    if (category && category !== 'all') {
      const catLower = category.toLowerCase();
      products = products.filter(
        (p) =>
          p.category.toLowerCase() === catLower ||
          (p.posCategory && p.posCategory.toLowerCase() === catLower)
      );
    }

    if (search) {
      products = products
        .map((p) => {
          const res = matchesSmartSearch(p, search);
          return { product: p, ...res };
        })
        .filter((item) => item.isMatch)
        .sort((a, b) => b.score - a.score)
        .map((item) => item.product);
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
