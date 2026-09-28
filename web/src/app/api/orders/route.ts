import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      orderNumber,
      customerName,
      customerPhone,
      customerEmail,
      shippingAddress,
      city,
      items,
      totalAmount,
      paymentMethod,
      transactionRef,
    } = body;

    if (!customerName || !customerPhone || !shippingAddress || !totalAmount) {
      return NextResponse.json(
        { error: 'Missing required order fields' },
        { status: 400 }
      );
    }

    const formattedPaymentMethod = transactionRef
      ? `${paymentMethod || 'bank_transfer'} (Ref: ${transactionRef})`
      : paymentMethod || 'card';

    const supabase = getSupabaseAdmin();
    const orderData = {
      order_number: orderNumber || `ATG-${Date.now().toString().slice(-6)}`,
      customer_name: customerName,
      customer_phone: customerPhone,
      customer_email: customerEmail || null,
      shipping_address: shippingAddress,
      city: city || 'Lahore',
      items: items || [],
      total_amount: totalAmount,
      payment_method: formattedPaymentMethod,
      payment_status: paymentMethod === 'bank_transfer' ? 'pending_verification' : 'paid',
      order_status: 'pending',
      created_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('web_orders')
      .insert(orderData)
      .select()
      .single();

    if (error) {
      console.error('[SUPABASE] Error inserting web_order:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      order: data,
    });
  } catch (err: any) {
    console.error('[API] /api/orders error:', err);
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
