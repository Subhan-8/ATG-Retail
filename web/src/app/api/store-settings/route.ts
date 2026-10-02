import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const DEFAULTS = {
  delivery_charges: 250,
  free_delivery_threshold: 3000,
  bank_name: 'Meezan Bank Limited',
  account_title: 'Al-Touheed Garments',
  account_number: '02010108923451',
  iban: 'PK64MEZN0002010108923451',
  raast_id: '',
  branch_name: '',
  whatsapp_number: '923001234567',
  payment_instructions:
    'Transfer the payable amount to our bank account and send the payment screenshot with your Order ID via WhatsApp to confirm your order.',
  store_name: 'Al-Touheed Garments',
  store_address: '',
  store_phone: '',
  store_email: '',
  store_instagram: '',
  store_facebook: '',
};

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
