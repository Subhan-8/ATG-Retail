'use client';

import { useEffect } from 'react';

/**
 * Initializes mobile touch feedback support for iOS WebKit / Safari browsers.
 * iOS Safari requires a touchstart listener on document to activate :active pseudo-classes.
 */
export function TouchFeedbackInit() {
  useEffect(() => {
    const handleTouchStart = () => {};
    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
    };
  }, []);

  return null;
}
