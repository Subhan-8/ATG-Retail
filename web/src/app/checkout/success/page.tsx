import Link from 'next/link';
import { CheckCircle2, Clock, CreditCard } from 'lucide-react';
import { getSupabaseAdmin } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';
import { ClearCartOnMount } from './ClearCartOnMount';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Order Confirmed | ATG Kids',
};

/** Landing page after Safepay redirects back through /api/payments/safepay/return. */
export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  const { order: orderNumber } = await searchParams;

  const { data: order } = orderNumber
    ? await getSupabaseAdmin()
        .from('web_orders')
        .select('order_number, total_amount, payment_status, payment_reference')
        .eq('order_number', orderNumber)
        .maybeSingle()
    : { data: null };

  const isPaid = order?.payment_status === 'paid';

  return (
    <div className="bg-surface min-h-screen py-12 px-4 sm:px-6">
      {isPaid && <ClearCartOnMount />}
      <div className="max-w-xl mx-auto bg-white rounded-2xl border border-neutral-200 p-6 sm:p-10 shadow-sm text-center">
        <div
          className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${
            isPaid ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
          }`}
        >
          {isPaid ? <CheckCircle2 size={36} /> : <Clock size={36} />}
        </div>
        <span
          className={`text-[11px] font-semibold tracking-widest uppercase px-3 py-1 rounded-full ${
            isPaid ? 'text-emerald-700 bg-emerald-50' : 'text-amber-700 bg-amber-50'
          }`}
        >
          {isPaid ? 'Payment Received' : 'Payment Processing'}
        </span>
        <h1 className="text-2xl sm:text-3xl text-neutral-900 mt-3 font-semibold">
          {isPaid ? 'Thank you for trusting ATG' : 'We are confirming your payment'}
        </h1>

        {order ? (
          <p className="text-xs sm:text-sm text-neutral-500 mt-2 max-w-sm mx-auto leading-relaxed">
            {isPaid ? 'Your card payment of ' : 'Your card payment for '}
            <strong className="text-neutral-900">{formatPrice(Number(order.total_amount) || 0)}</strong>
            {isPaid ? ' was successful for order ' : ' is being confirmed for order '}
            <strong className="text-neutral-900 font-mono font-bold">{order.order_number}</strong>.
            {!isPaid && ' This usually takes under a minute — refresh this page shortly.'}
          </p>
        ) : (
          <p className="text-xs sm:text-sm text-neutral-500 mt-2 max-w-sm mx-auto leading-relaxed">
            We could not find this order. If you were charged, please contact us with your Safepay receipt.
          </p>
        )}

        {isPaid && order?.payment_reference && (
          <div className="mt-5 inline-flex items-center gap-2 text-[11px] text-neutral-600 bg-neutral-50 border border-neutral-200 rounded-xl px-3 py-2">
            <CreditCard size={14} className="text-neutral-500" />
            Safepay reference: <span className="font-mono font-semibold text-neutral-900">{order.payment_reference}</span>
          </div>
        )}

        <div className="mt-8">
          <Link
            href="/shop"
            className="inline-flex items-center justify-center px-6 py-3 rounded-xl bg-neutral-900 text-white text-xs font-semibold hover:bg-neutral-800 transition-colors"
          >
            Continue Shopping
          </Link>
        </div>
      </div>
    </div>
  );
}
