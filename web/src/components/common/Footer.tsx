'use client';

import React from 'react';
import Link from 'next/link';
import { MessageCircle, Phone, Mail, MapPin } from 'lucide-react';
import { Logo, NAV_CATEGORIES } from '@/components/common/Header';
import { useStoreSettings, whatsappDigits } from '@/lib/use-store-settings';

export function Footer() {
  const s = useStoreSettings();
  const whatsapp = whatsappDigits(s.whatsapp_number);
  const social = [
    s.store_instagram && { label: 'Instagram', href: toUrl(s.store_instagram, 'instagram.com') },
    s.store_facebook && { label: 'Facebook', href: toUrl(s.store_facebook, 'facebook.com') },
  ].filter(Boolean) as { label: string; href: string }[];

  return (
    <footer className="border-t border-line bg-surface mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 sm:py-14 grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-10 text-[14px]">
        <div className="col-span-2 md:col-span-2 space-y-3 max-w-sm">
          <Logo />
          <p className="text-muted leading-relaxed">
            Kidswear from {s.store_name || 'Al-Touheed Garments'}. Online stock is synced with our shop, so what you see is
            available.
          </p>
          {social.length > 0 && (
            <div className="flex gap-4 pt-1">
              {social.map((x) => (
                <a key={x.label} href={x.href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                  {x.label}
                </a>
              ))}
            </div>
          )}
        </div>

        <nav aria-label="Shop">
          <h2 className="font-semibold mb-3">Shop</h2>
          <ul className="space-y-2.5 text-ink-soft">
            {NAV_CATEGORIES.map((c) => (
              <li key={c.href}>
                <Link href={c.href} className="hover:text-ink">{c.name}</Link>
              </li>
            ))}
            <li><Link href="/wishlist" className="hover:text-ink">Wishlist</Link></li>
          </ul>
        </nav>

        <div>
          <h2 className="font-semibold mb-3">Contact</h2>
          <ul className="space-y-2.5 text-ink-soft">
            {whatsapp && (
              <li>
                <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className="flex items-start gap-2 hover:text-ink">
                  <MessageCircle size={16} strokeWidth={1.6} className="mt-0.5 shrink-0" /> WhatsApp us
                </a>
              </li>
            )}
            {s.store_phone && (
              <li>
                <a href={`tel:${s.store_phone.replace(/[^\d+]/g, '')}`} className="flex items-start gap-2 hover:text-ink">
                  <Phone size={16} strokeWidth={1.6} className="mt-0.5 shrink-0" /> {s.store_phone}
                </a>
              </li>
            )}
            {s.store_email && (
              <li>
                <a href={`mailto:${s.store_email}`} className="flex items-start gap-2 hover:text-ink break-all">
                  <Mail size={16} strokeWidth={1.6} className="mt-0.5 shrink-0" /> {s.store_email}
                </a>
              </li>
            )}
            {s.store_address && (
              <li className="flex items-start gap-2">
                <MapPin size={16} strokeWidth={1.6} className="mt-0.5 shrink-0" /> {s.store_address}
              </li>
            )}
            {!whatsapp && !s.store_phone && !s.store_email && !s.store_address && (
              <li className="text-muted">Contact details coming soon.</li>
            )}
          </ul>
        </div>
      </div>

      <div className="border-t border-line">
        <p className="max-w-7xl mx-auto px-4 sm:px-8 py-5 text-[12px] text-muted">
          © {new Date().getFullYear()} ATG Kids · {s.store_name || 'Al-Touheed Garments'}
        </p>
      </div>
    </footer>
  );
}

function toUrl(value: string, domain: string): string {
  const v = value.trim();
  if (/^https?:\/\//i.test(v)) return v;
  return `https://${domain}/${v.replace(/^@/, '').replace(new RegExp(`^(www\\.)?${domain}/`, 'i'), '')}`;
}
