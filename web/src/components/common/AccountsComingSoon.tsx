import Link from 'next/link';
import { UserRound } from 'lucide-react';

/**
 * Customer accounts don't exist yet. The old sign-in / sign-up / reset forms pretended to
 * succeed without contacting any server, so they are replaced by this honest notice.
 */
export function AccountsComingSoon() {
  return (
    <div className="max-w-md mx-auto px-6 py-20 text-center">
      <UserRound size={34} strokeWidth={1.4} className="mx-auto text-muted" />
      <h1 className="mt-4 text-[20px] font-semibold">Customer accounts are coming soon</h1>
      <p className="mt-2 text-[15px] text-muted leading-relaxed">
        You don&apos;t need an account to order. Check out with your name and phone number, and we&apos;ll send your order
        confirmation by email and WhatsApp.
      </p>
      <div className="mt-7 flex flex-col gap-2.5">
        <Link href="/shop" className="h-12 rounded-lg bg-ink text-white text-[15px] font-semibold flex items-center justify-center">
          Continue shopping
        </Link>
        <Link href="/wishlist" className="h-12 rounded-lg border border-line-strong text-[15px] font-semibold flex items-center justify-center">
          View wishlist
        </Link>
      </div>
    </div>
  );
}
