import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { DEFAULT_STORE_SETTINGS } from '@/lib/store-settings';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const DEFAULTS = DEFAULT_STORE_SETTINGS;

export async function GET() {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

    const supabase = createClient(supabaseUrl, supabaseKey);

    const { data, error } = await supabase
      .from('store_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (error) {
      console.warn('[store-settings API] Supabase error:', error.message);
      return NextResponse.json(DEFAULTS);
    }

    return NextResponse.json({ ...DEFAULTS, ...(data || {}) });
  } catch (err: any) {
    console.error('[store-settings API] Error:', err.message);
    return NextResponse.json(DEFAULTS);
  }
}
