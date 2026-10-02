import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MAX_CODES = 200;

/**
 * GET /api/stock?codes=10A,10B → { stock: { "10A": 2, "10B": 0 } }
 *
 * Polling fallback for LiveStockSync (covers missed Realtime events, sleeping tabs,
 * or Realtime not being enabled). Codes not found in Supabase are omitted, so the
 * cart leaves those lines alone rather than guessing they sold out.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const codes = Array.from(
      new Set(
        (searchParams.get('codes') || '')
          .split(',')
          .map((c) => c.trim().toUpperCase())
          .filter(Boolean)
      )
    ).slice(0, MAX_CODES);

    if (codes.length === 0) {
      return NextResponse.json({ stock: {} });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('product_variants')
      .select('item_code, stock_quantity')
      .in('item_code', codes);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const stock: Record<string, number> = {};
    for (const row of data || []) {
      const key = String(row.item_code || '').trim().toUpperCase();
      if (key) stock[key] = Math.max(0, Number(row.stock_quantity) || 0);
    }

    return NextResponse.json(
      { stock },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
