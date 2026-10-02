import type { Metadata } from 'next';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { Suspense } from 'react';
import { Header } from '@/components/common/Header';
import { Footer } from '@/components/common/Footer';
import { MobileBottomNav } from '@/components/common/MobileBottomNav';
import { CartDrawer } from '@/components/common/CartDrawer';
import { SearchModal } from '@/components/common/SearchModal';
import { TouchFeedbackInit } from '@/components/common/TouchFeedbackInit';
import { NavigationProgressBar } from '@/components/common/NavigationProgressBar';
import { LiveStockSync } from '@/components/common/LiveStockSync';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-display',
  weight: ['400', '500', '600', '700'],
});

export const metadata: Metadata = {
  metadataBase: new URL('https://atgkids.com'),
  title: 'ATG Kids | Al-Touheed Garments — Premium Children’s Clothing',
  description:
    'Discover heirloom handcrafted children’s clothing, pure linen kurtas, festive waistcoats, smocked frocks, and organic cotton essentials from Al-Touheed Garments.',
  keywords: ['ATG kids', 'Al-Touheed Garments', 'kids clothing Pakistan', 'boys kurta', 'girls frocks', 'baby clothes', 'organic cotton kids', 'linen kids clothing'],
  openGraph: {
    title: 'ATG Kids | Al-Touheed Garments — Little Styles, Big Adventures',
    description: 'Bespoke European linen kurtas, festive waistcoats, and heirloom dresses for little explorers.',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${plusJakarta.variable}`}>
      <body className="min-h-screen flex flex-col font-sans antialiased bg-[#FAF8F5] text-slate-900 selection:bg-[#B36B4F] selection:text-white">
        <Suspense fallback={null}>
          <NavigationProgressBar />
        </Suspense>
        <Header />
        <TouchFeedbackInit />
        
        {/* Main Content Area (padded bottom on mobile so bottom bar never obscures content) */}
        <main className="flex-1 pb-16 lg:pb-0">{children}</main>

        <Footer />
        <MobileBottomNav />
        <CartDrawer />
        <SearchModal />
        <LiveStockSync />
      </body>
    </html>
  );
}
