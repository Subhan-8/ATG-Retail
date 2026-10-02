'use client';

import { useEffect, useState } from 'react';
import { DEFAULT_STORE_SETTINGS, type StoreSettings } from '@/lib/store-settings';

// One request per page load, shared by every component that needs store settings
let cached: StoreSettings | null = null;
let inflight: Promise<StoreSettings> | null = null;

function loadStoreSettings(): Promise<StoreSettings> {
  if (cached) return Promise.resolve(cached);
  if (!inflight) {
    inflight = fetch('/api/store-settings')
      .then((r) => r.json())
      .then((d) => (cached = { ...DEFAULT_STORE_SETTINGS, ...d }))
      .catch(() => DEFAULT_STORE_SETTINGS);
  }
  return inflight;
}

/** Store details (delivery charges, contact numbers, socials) set from the desktop app. */
export function useStoreSettings(): StoreSettings {
  const [settings, setSettings] = useState<StoreSettings>(cached || DEFAULT_STORE_SETTINGS);
  useEffect(() => {
    let alive = true;
    loadStoreSettings().then((s) => alive && setSettings(s));
    return () => {
      alive = false;
    };
  }, []);
  return settings;
}

/** "923001234567" / "0300-1234567" → "923001234567" for wa.me links; '' if not set. */
export function whatsappDigits(raw: string): string {
  let d = (raw || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '92' + d.slice(1);
  return d.length >= 10 ? d : '';
}
