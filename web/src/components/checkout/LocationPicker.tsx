'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Loader2, LocateFixed, X } from 'lucide-react';
import type { DeliveryLocation } from '@/lib/delivery-location';

/**
 * Full-screen "pin your delivery location" sheet, shown after the customer types their address.
 * The pin is fixed in the middle and the customer moves the map under it (the same pattern as
 * ride-hailing apps — easier on a phone than dragging a small marker).
 *
 * Free stack: Leaflet + OpenStreetMap tiles (attribution required), our /api/geocode
 * (Nominatim) to start near the typed address, and the browser's Geolocation API.
 * Leaflet touches `window` on import, so this file is loaded with next/dynamic ({ ssr: false }).
 */

export interface LocationPickerProps {
  address: string;
  city: string;
  initial: DeliveryLocation | null;
  onConfirm: (loc: DeliveryLocation) => void;
  onClose: () => void;
  /** Offered only if the map can't load, so a broken map never blocks an order */
  onSkip: () => void;
}

const CITY_CENTERS: Record<string, [number, number]> = {
  lahore: [31.5204, 74.3587],
  karachi: [24.8607, 67.0011],
  islamabad: [33.6844, 73.0479],
  rawalpindi: [33.5651, 73.0169],
  faisalabad: [31.4504, 73.135],
  multan: [30.1575, 71.5249],
  peshawar: [34.0151, 71.5249],
  sialkot: [32.4945, 74.5229],
  gujranwala: [32.1877, 74.1945],
  quetta: [30.1798, 66.975],
};
const PAKISTAN: [number, number] = [30.3753, 69.3451];
const MIN_CONFIRM_ZOOM = 15; // street level: closer than this the pin could be off by blocks
const ZOOM_FOR: Record<string, number> = { address: 17, area: 16, city: 13 };

type Precision = 'address' | 'area' | 'city' | 'none';

export default function LocationPicker({ address, city, initial, onConfirm, onClose, onSkip }: LocationPickerProps) {
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const userMoved = useRef(false);

  const [zoom, setZoom] = useState(13);
  const [dragging, setDragging] = useState(false);
  const [searching, setSearching] = useState(!initial);
  const [precision, setPrecision] = useState<Precision | null>(initial ? 'address' : null);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [mapFailed, setMapFailed] = useState(false);

  // Create the map once
  useEffect(() => {
    if (!mapEl.current) return;
    const cityCenter = CITY_CENTERS[city.trim().toLowerCase()];
    const start: [number, number] = initial ? [initial.lat, initial.lng] : cityCenter || PAKISTAN;
    const startZoom = initial ? 17 : cityCenter ? 12 : 5;

    const map = L.map(mapEl.current, {
      center: start,
      zoom: startZoom,
      zoomControl: false,
      // Zoom around the middle so the fixed pin stays on the same spot
      scrollWheelZoom: 'center',
      touchZoom: 'center',
      doubleClickZoom: 'center',
    });
    L.control.zoom({ position: 'bottomleft' }).addTo(map);
    map.attributionControl.setPrefix(false);

    let loaded = 0;
    let failed = 0;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    })
      .on('tileload', () => { loaded++; })
      .on('tileerror', () => {
        failed++;
        if (failed >= 6 && loaded === 0) setMapFailed(true);
      })
      .addTo(map);

    map.on('movestart', () => setDragging(true));
    map.on('moveend', () => setDragging(false));
    map.on('zoomend', () => setZoom(map.getZoom()));
    // Once the customer touches the map, a late geocode result must not yank it away
    const touched = () => { userMoved.current = true; };
    mapEl.current.addEventListener('pointerdown', touched);
    mapEl.current.addEventListener('wheel', touched, { passive: true });
    // Tap a spot to move the pin there
    map.on('click', (e: L.LeafletMouseEvent) => {
      userMoved.current = true;
      map.panTo(e.latlng);
    });

    mapRef.current = map;
    setZoom(startZoom);
    // The sheet animates in; measure again once it has its final size
    const t = setTimeout(() => map.invalidateSize(), 260);
    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
    };
    // The map is created once per opening; later prop changes don't recreate it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Start near the typed address
  useEffect(() => {
    if (initial) return;
    const ctrl = new AbortController();
    fetch(`/api/geocode?${new URLSearchParams({ address, city })}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((hit: { lat?: number; lng?: number; precision: Precision }) => {
        setPrecision(hit.precision);
        const map = mapRef.current;
        if (!map || userMoved.current || hit.lat == null || hit.lng == null) return;
        map.setView([hit.lat, hit.lng], ZOOM_FOR[hit.precision] ?? 13, { animate: true });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setPrecision('none');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setSearching(false);
      });
    return () => ctrl.abort();
  }, [address, city, initial]);

  // Lock page scroll and close on Escape while open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const useMyLocation = () => {
    if (!('geolocation' in navigator)) {
      setNotice('Your browser can’t share its location. Move the map to your home instead.');
      return;
    }
    setLocating(true);
    setNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        userMoved.current = true;
        mapRef.current?.setView([pos.coords.latitude, pos.coords.longitude], 18, { animate: true });
        if (pos.coords.accuracy > 150) {
          setNotice('Your phone gave an approximate location. Check the pin is on your home and move the map if needed.');
        }
      },
      (err) => {
        setLocating(false);
        setNotice(
          err.code === err.PERMISSION_DENIED
            ? 'Location access was blocked. Move the map so the pin sits on your home instead.'
            : 'Couldn’t get your location. Move the map so the pin sits on your home instead.'
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
    );
  };

  const confirm = () => {
    const c = mapRef.current?.getCenter();
    if (c) onConfirm({ lat: Math.round(c.lat * 1e6) / 1e6, lng: Math.round(c.lng * 1e6) / 1e6 });
  };

  const tooFar = zoom < MIN_CONFIRM_ZOOM;
  const roughMatch = !searching && (precision === 'city' || precision === 'none');
  const banner = notice || (roughMatch ? 'We couldn’t find your street on the map. Move the map so the pin sits on your home.' : null);

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/40 animate-fade-in" role="dialog" aria-modal="true" aria-labelledby="pin-title">
      <div className="relative flex flex-col w-full h-full sm:h-[min(720px,90vh)] sm:max-w-xl bg-canvas sm:rounded-2xl overflow-hidden shadow-float animate-slide-up">
        {/* Header */}
        <div className="flex items-start gap-3 px-4 pt-[max(env(safe-area-inset-top),14px)] pb-3 border-b border-line">
          <div className="flex-1 min-w-0">
            <h2 id="pin-title" className="text-[15px] font-semibold text-ink">Pin your delivery location</h2>
            <p className="text-[12px] text-muted truncate mt-0.5">
              {address}
              {city ? `, ${city}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-ink-soft hover:bg-surface"
          >
            <X size={18} />
          </button>
        </div>

        {/* Map */}
        <div className="relative flex-1 bg-surface">
          <div ref={mapEl} className="absolute inset-0 z-0" />

          {/* Fixed centre pin: its tip marks the spot */}
          <div className="pointer-events-none absolute left-1/2 top-1/2 z-[500] -translate-x-1/2 -translate-y-full">
            <div className={`transition-transform duration-200 ease-[var(--ease-out-soft)] ${dragging ? '-translate-y-2' : ''}`}>
              <svg width="38" height="48" viewBox="0 0 38 48" aria-hidden="true">
                <path d="M19 47C19 47 36 29.6 36 18A17 17 0 0 0 2 18C2 29.6 19 47 19 47Z" fill="#141414" stroke="#fff" strokeWidth="2" />
                <circle cx="19" cy="18" r="6.5" fill="#fff" />
              </svg>
            </div>
          </div>
          <div
            className={`pointer-events-none absolute left-1/2 top-1/2 z-[499] -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/25 transition-all duration-200 ${dragging ? 'w-3 h-1.5 opacity-60' : 'w-2 h-1 opacity-100'}`}
          />

          {/* Hint / status */}
          <div className="pointer-events-none absolute inset-x-3 top-3 z-[600] flex justify-center">
            {searching ? (
              <span className="inline-flex items-center gap-2 rounded-full bg-canvas/95 px-3.5 py-2 text-[12px] font-medium text-ink shadow-float">
                <Loader2 size={14} className="animate-spin" /> Finding your address…
              </span>
            ) : banner ? (
              <span className="rounded-xl bg-canvas/95 px-3.5 py-2 text-[12px] leading-snug text-ink shadow-float text-center max-w-sm">
                {banner}
              </span>
            ) : (
              <span className="rounded-full bg-ink/90 px-3.5 py-2 text-[12px] font-medium text-white shadow-float">
                Move the map so the pin is on your door
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={useMyLocation}
            disabled={locating}
            className="absolute right-3 bottom-8 z-[600] inline-flex items-center gap-2 rounded-full bg-canvas px-3.5 py-2.5 text-[12.5px] font-semibold text-ink shadow-float border border-line disabled:opacity-70"
          >
            {locating ? <Loader2 size={15} className="animate-spin" /> : <LocateFixed size={15} />}
            Use my location
          </button>

          {mapFailed && (
            <div className="absolute inset-0 z-[700] flex flex-col items-center justify-center gap-3 bg-canvas px-8 text-center">
              <p className="text-[14px] font-semibold text-ink">The map couldn’t load</p>
              <p className="text-[12.5px] text-muted">Your connection may be slow. You can continue — we’ll use the address you typed.</p>
              <button type="button" onClick={onSkip} className="mt-1 rounded-lg bg-ink px-5 py-3 text-[13px] font-semibold text-white">
                Continue without pin
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 pt-3 pb-[max(env(safe-area-inset-bottom),14px)] border-t border-line bg-canvas">
          <button
            type="button"
            onClick={confirm}
            disabled={tooFar || mapFailed}
            className="w-full rounded-lg bg-ink py-3.5 text-[14px] font-semibold text-white disabled:bg-line-strong disabled:text-ink-soft"
          >
            {tooFar ? 'Zoom in to place the pin exactly' : 'Confirm location'}
          </button>
        </div>
      </div>
    </div>
  );
}
