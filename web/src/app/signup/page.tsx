import type { Metadata } from 'next';
import { AccountsComingSoon } from '@/components/common/AccountsComingSoon';

export const metadata: Metadata = { title: 'Create account | ATG Kids', robots: { index: false } };

export default function Page() {
  return <AccountsComingSoon />;
}
