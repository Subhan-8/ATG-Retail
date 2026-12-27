import { Clock } from 'lucide-react';

interface ComingSoonPageProps {
  storeName?: string;
}

export function ComingSoonPage({ storeName = 'Al-Touheed Garments' }: ComingSoonPageProps) {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-canvas px-6 py-16">
      <div className="max-w-md w-full text-center">
        <div className="mx-auto w-14 h-14 rounded-2xl border border-line bg-white flex items-center justify-center shadow-sm">
          <Clock size={26} strokeWidth={1.6} className="text-ink" />
        </div>
        <p className="mt-6 text-[12px] font-semibold uppercase tracking-[0.2em] text-muted">
          {storeName}
        </p>
        <h1 className="mt-3 text-[34px] sm:text-[40px] font-bold tracking-tight text-ink leading-tight">
          Coming Soon
        </h1>
        <p className="mt-3 text-[16px] text-muted leading-relaxed">
          Try again later.
        </p>
      </div>
    </div>
  );
}
