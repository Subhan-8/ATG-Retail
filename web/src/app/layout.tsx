import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { Suspense } from 'react';
import { Header } from '@/components/common/Header';
import { Footer } from '@/components/common/Footer';
import { MobileBottomNav } from '@/components/common/MobileBottomNav';
import { CartDrawer } from '@/components/common/CartDrawer';
import { SearchModal } from '@/components/common/SearchModal';
import { AutoSearchModal } from '@/components/common/AutoSearchModal';
import { AutoSearchLauncher } from '@/components/common/AutoSearchLauncher';
import { TouchFeedbackInit } from '@/components/common/TouchFeedbackInit';
import { NavigationProgressBar } from '@/components/common/NavigationProgressBar';
import { LiveStockSync } from '@/components/common/LiveStockSync';
import { ComingSoonPage } from '@/components/common/ComingSoonPage';
import { getComingSoonState } from '@/lib/store-settings';

export const dynamic = 'force-dynamic';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#ffffff',
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://atg-brown.vercel.app'),
  title: 'ATG Kids | Al-Touheed Garments',
  description:
    'Kidswear from Al-Touheed Garments for boys, girls and babies. Online stock is synced with our shop. Delivery across Pakistan.',
  keywords: ['ATG kids', 'Al-Touheed Garments', 'kids clothing Pakistan', 'boys clothing', 'girls clothing', 'baby clothes'],
  openGraph: {
    title: 'ATG Kids | Al-Touheed Garments',
    description: 'Kidswear for every day and every occasion, from Al-Touheed Garments.',
    type: 'website',
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const comingSoon = await getComingSoonState();

  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen flex flex-col font-sans bg-canvas text-ink selection:bg-ink selection:text-white">
        {comingSoon.enabled ? (
          <ComingSoonPage storeName={comingSoon.storeName} />
        ) : (
          <>
            <Suspense fallback={null}>
              <NavigationProgressBar />
            </Suspense>
            <Header />
            <TouchFeedbackInit />

            <main className="flex-1">{children}</main>

            <Footer />
            <MobileBottomNav />
            <CartDrawer />
            <SearchModal />
            <AutoSearchModal />
            <AutoSearchLauncher />
            <LiveStockSync />
          </>
        )}
      </body>
    </html>
  );
}
