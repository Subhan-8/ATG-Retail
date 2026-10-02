'use client';

import { useEffect, useRef } from 'react';

/**
 * Fades an element up as it scrolls into view.
 * Elements already visible on load are left alone (no flash), and nothing is hidden in the
 * server HTML — if JS is slow or off, content is simply shown. Works on iOS 15 Safari.
 */
export function useReveal<T extends HTMLElement>(delayMs = 0) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return; // already on screen

    el.classList.add('reveal', 'reveal-hidden');
    if (delayMs) el.style.transitionDelay = `${delayMs}ms`;

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.classList.remove('reveal-hidden');
          io.disconnect();
        }
      },
      { rootMargin: '0px 0px -8% 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [delayMs]);

  return ref;
}
