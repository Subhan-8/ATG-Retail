'use client';

import { useEffect } from 'react';
import { useCartStore } from '@/store';

/** Empties the bag (and its stock hold) once the payment is confirmed. */
export function ClearCartOnMount() {
  useEffect(() => {
    useCartStore.getState().clearCart();
  }, []);
  return null;
}
