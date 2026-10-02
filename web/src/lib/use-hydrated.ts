'use client';

import { useSyncExternalStore } from 'react';

const noopSubscribe = () => () => {};

/**
 * false on the server and during hydration, true afterwards.
 * The bag and wishlist are restored from localStorage, which the server can't see —
 * anything rendered from them must wait for this, or React reports a hydration mismatch.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
}
