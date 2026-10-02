import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Next website order number: ATG-1, ATG-2, … drawn from a Postgres sequence
 * (supabase/migrations/web_order_numbers.sql) so concurrent checkouts never collide.
 * Server-side only — the function is restricted to the service role.
 *
 * If the migration has not been run yet (or the call fails), falls back to the old
 * random ATG-XXXXXX style so checkout keeps working, and logs a warning.
 */
export async function allocateOrderNumber(supabase: SupabaseClient): Promise<string> {
  const { data, error } = await supabase.rpc('next_web_order_number');
  if (!error && typeof data === 'string' && data) return data;

  console.warn(
    `[ORDER-NUMBER] Sequential numbers unavailable (${error?.message || 'empty result'}) — ` +
      'run supabase/migrations/web_order_numbers.sql. Using a random number for now.'
  );
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = `ATG-${Math.floor(100000 + Math.random() * 900000)}`;
    const { data: clash } = await supabase.from('web_orders').select('id').eq('order_number', candidate).maybeSingle();
    if (!clash) return candidate;
  }
  throw new Error('Could not allocate an order number');
}
