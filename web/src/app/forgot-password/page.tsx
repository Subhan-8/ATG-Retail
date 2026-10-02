import type { Metadata } from 'next';
import { AccountsComingSoon } from '@/components/common/AccountsComingSoon';

export const metadata: Metadata = { title: 'Reset password | ATG Kids', robots: { index: false } };

export default function Page() {
  return <AccountsComingSoon />;
}
