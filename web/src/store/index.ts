import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { CartItem, WishlistItem, Product } from '@/types';

export const FREE_SHIPPING_THRESHOLD = 3000;

/** Normalised key for a variant: POS item_code, uppercased. */
export const stockKey = (code?: string | null) => (code || '').trim().toUpperCase();

/**
 * Latest known stock per item code, pushed by LiveStockSync (Supabase Realtime + polling).
 * Codes absent from the map fall back to the stock that came with the server-rendered page.
 */
interface LiveStockStore {
  stock: Record<string, number>;
  setStock: (entries: Record<string, number>) => void;
}

export const useLiveStockStore = create<LiveStockStore>()((set) => ({
  stock: {},
  setStock: (entries) => set((s) => ({ stock: { ...s.stock, ...entries } })),
}));

/** Stock for a variant: live value when known, otherwise the server-rendered one. */
export function liveStockFor(code: string | undefined, fallback: number): number {
  const key = stockKey(code);
  const live = key ? useLiveStockStore.getState().stock[key] : undefined;
  return typeof live === 'number' ? live : fallback;
}

/**
 * This shopper's own bank-transfer hold. The hold already deducted these quantities
 * from Supabase stock, so they must be added back before judging whether the cart
 * is still fulfilable — otherwise the shopper's own hold would look like a sale.
 */
export interface CartReservation {
  orderNumber: string;
  expiresAt: number; // epoch ms
  quantities: Record<string, number>; // stockKey(item_code) → qty held
}

export interface StockNotice {
  id: string;
  message: string;
}

interface CartStore {
  items: CartItem[];
  isOpen: boolean;
  reservation: CartReservation | null;
  stockNotices: StockNotice[];
  setReservation: (reservation: CartReservation | null) => void;
  /** Re-check cart lines against fresh stock; drops sold-out lines and clamps quantities. */
  reconcileStock: (stock: Record<string, number>) => void;
  dismissStockNotice: (id: string) => void;
  addItem: (
    product: Product,
    size: string,
    colorOrVariant?: string,
    quantity?: number,
    variant?: import('@/types').ProductVariant
  ) => void;
  removeItem: (id: string) => void;
  updateQuantity: (id: string, delta: number) => void;
  clearCart: () => void;
  openCart: () => void;
  closeCart: () => void;
  toggleCart: () => void;
  getSubtotal: () => number;
  getItemCount: () => number;
  getFreeShippingRemaining: () => number;
  getTotal: () => number;
}

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],
      isOpen: false,
      reservation: null,
      stockNotices: [],

      setReservation: (reservation) => set({ reservation }),

      dismissStockNotice: (id) => set({ stockNotices: get().stockNotices.filter((n) => n.id !== id) }),

      reconcileStock: (stock) => {
        const { items, reservation } = get();
        const held = reservation && reservation.expiresAt > Date.now() ? reservation.quantities : {};
        const notices: StockNotice[] = [];
        let changed = false;
        const next: CartItem[] = [];

        for (const item of items) {
          const key = stockKey(item.itemCode);
          const live = key ? stock[key] : undefined;
          if (typeof live !== 'number') {
            next.push(item);
            continue;
          }
          const available = Math.max(0, live + (held[key] || 0));
          const label = `${item.name} (Size ${item.size}${item.variantLabel && item.variantLabel !== 'Standard' ? ` • ${item.variantLabel}` : ''})`;

          if (available <= 0) {
            changed = true;
            notices.push({ id: `${item.id}-${Date.now()}`, message: `${label} was just sold and has been removed from your bag.` });
          } else if (item.quantity > available) {
            changed = true;
            notices.push({ id: `${item.id}-${Date.now()}`, message: `We've updated the quantity of ${label} to what's available.` });
            next.push({ ...item, quantity: available, maxStock: available });
          } else if (item.maxStock !== available) {
            changed = true;
            next.push({ ...item, maxStock: available });
          } else {
            next.push(item);
          }
        }

        if (changed) set({ items: next, stockNotices: [...get().stockNotices, ...notices] });
      },

      addItem: (product, size, colorOrVariant = 'Standard', quantity = 1, variant) => {
        // Resolve exact variant
        const targetVariant =
          variant ||
          product.variants.find(
            (v) =>
              v.size.toLowerCase() === size.toLowerCase() &&
              (v.label.toLowerCase() === colorOrVariant.toLowerCase() ||
                v.id === colorOrVariant ||
                v.itemCode?.toLowerCase() === colorOrVariant.toLowerCase())
          ) ||
          product.variants.find((v) => v.size.toLowerCase() === size.toLowerCase()) ||
          product.variants[0];

        const variantKey = targetVariant?.id || targetVariant?.itemCode || `${size}-${colorOrVariant}`;
        const itemId = `${product.id}-${size}-${variantKey}`;
        const existing = get().items.find((i) => i.id === itemId);

        const pageStock = typeof targetVariant?.stock === 'number'
          ? targetVariant.stock
          : (product.isLivePos ? 0 : 20);
        // Prefer live stock: the page may have been rendered before a store sale
        const maxStock = targetVariant
          ? liveStockFor(targetVariant.itemCode || targetVariant.sku, pageStock)
          : pageStock;

        if (maxStock <= 0) {
          // Variant is completely out of stock; do not add to cart
          return;
        }

        if (existing) {
          if (existing.quantity >= existing.maxStock) {
            set({ isOpen: true });
            return;
          }
          set({
            items: get().items.map((i) =>
              i.id === itemId
                ? { ...i, maxStock, quantity: Math.min(i.quantity + quantity, maxStock) }
                : i
            ),
            isOpen: true,
          });
        } else {
          const price = targetVariant?.salePrice || product.price;
          const image = targetVariant?.imageUrl || product.images[0] || '/boy_kurta.jpg';
          const variantLabel = targetVariant?.label || colorOrVariant || 'Standard';
          const itemCode = targetVariant?.itemCode || targetVariant?.sku || product.itemNo || '';

          const newItem: CartItem = {
            id: itemId,
            productId: product.id,
            name: product.name,
            slug: product.slug,
            image,
            size,
            color: variantLabel,
            variantLabel,
            itemCode,
            price,
            compareAtPrice: product.compareAtPrice,
            quantity: Math.min(quantity, maxStock),
            maxStock,
          };

          set({
            items: [newItem, ...get().items],
            isOpen: true,
          });
        }
      },

      removeItem: (id) => {
        set({ items: get().items.filter(i => i.id !== id) });
      },

      updateQuantity: (id, delta) => {
        const item = get().items.find(i => i.id === id);
        if (!item) return;

        const newQty = item.quantity + delta;
        if (newQty <= 0) {
          get().removeItem(id);
        } else {
          set({
            items: get().items.map(i =>
              i.id === id ? { ...i, quantity: Math.min(newQty, i.maxStock) } : i
            ),
          });
        }
      },

      clearCart: () => set({ items: [], reservation: null }),
      openCart: () => set({ isOpen: true }),
      closeCart: () => set({ isOpen: false }),
      toggleCart: () => set({ isOpen: !get().isOpen }),

      getSubtotal: () => {
        return get().items.reduce((sum, item) => sum + item.price * item.quantity, 0);
      },

      getItemCount: () => {
        return get().items.reduce((sum, item) => sum + item.quantity, 0);
      },

      getFreeShippingRemaining: () => {
        const subtotal = get().getSubtotal();
        return Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);
      },

      getTotal: () => {
        const subtotal = get().getSubtotal();
        const shipping = subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0 ? 0 : 250;
        return subtotal + shipping;
      },
    }),
    {
      name: 'mini-co-cart-storage',
      // reservation is persisted so a reload during checkout resumes the same hold
      partialize: (state) => ({ items: state.items, reservation: state.reservation }),
    }
  )
);

interface WishlistStore {
  items: WishlistItem[];
  toggleWishlist: (product: Product) => void;
  isInWishlist: (productId: string) => boolean;
  removeItem: (productId: string) => void;
  clearWishlist: () => void;
}

export const useWishlistStore = create<WishlistStore>()(
  persist(
    (set, get) => ({
      items: [],

      toggleWishlist: (product) => {
        const exists = get().items.some(i => i.productId === product.id);
        if (exists) {
          set({ items: get().items.filter(i => i.productId !== product.id) });
        } else {
          const newItem: WishlistItem = {
            productId: product.id,
            name: product.name,
            slug: product.slug,
            image: product.images[0] || '/boy_kurta.jpg',
            price: product.price,
            compareAtPrice: product.compareAtPrice,
            category: product.category,
            inStock: product.inStock,
            addedAt: new Date().toISOString(),
          };
          set({ items: [newItem, ...get().items] });
        }
      },

      isInWishlist: (productId) => {
        return get().items.some(i => i.productId === productId);
      },

      removeItem: (productId) => {
        set({ items: get().items.filter(i => i.productId !== productId) });
      },

      clearWishlist: () => set({ items: [] }),
    }),
    {
      name: 'mini-co-wishlist-storage',
    }
  )
);

interface SearchStore {
  isOpen: boolean;
  query: string;
  recentSearches: string[];
  openSearch: () => void;
  closeSearch: () => void;
  setQuery: (query: string) => void;
  addRecentSearch: (term: string) => void;
  clearRecentSearches: () => void;
}

export const useSearchStore = create<SearchStore>()(
  persist(
    (set, get) => ({
      isOpen: false,
      query: '',
      recentSearches: [],
      openSearch: () => set({ isOpen: true }),
      closeSearch: () => set({ isOpen: false, query: '' }),
      setQuery: (query) => set({ query }),
      addRecentSearch: (term) => {
        const cleaned = term.trim();
        if (!cleaned) return;
        const filtered = get().recentSearches.filter(s => s.toLowerCase() !== cleaned.toLowerCase());
        set({ recentSearches: [cleaned, ...filtered].slice(0, 8) });
      },
      clearRecentSearches: () => set({ recentSearches: [] }),
    }),
    {
      name: 'mini-co-search-storage',
      partialize: (state) => ({ recentSearches: state.recentSearches }),
    }
  )
);

export type AutoSearchGender = 'boy' | 'girl' | 'newborn';
export type AutoSearchStep = 'gender' | 'age' | 'results';

interface AutoSearchStore {
  isOpen: boolean;
  step: AutoSearchStep;
  selectedGender: AutoSearchGender | null;
  selectedAgeId: string | null;
  selectedSizes: string[];
  openAutoSearch: () => void;
  closeAutoSearch: () => void;
  selectGender: (gender: AutoSearchGender) => void;
  selectAge: (ageId: string, sizes: string[]) => void;
  goToStep: (step: AutoSearchStep) => void;
  reset: () => void;
}

export const useAutoSearchStore = create<AutoSearchStore>((set) => ({
  isOpen: false,
  step: 'gender',
  selectedGender: null,
  selectedAgeId: null,
  selectedSizes: [],
  openAutoSearch: () => set({ isOpen: true }),
  closeAutoSearch: () => set({ isOpen: false }),
  selectGender: (gender) => {
    if (gender === 'newborn') {
      // Newborn skips age selection and goes straight to results
      set({
        selectedGender: 'newborn',
        selectedAgeId: null,
        selectedSizes: [],
        step: 'results',
      });
    } else {
      set({
        selectedGender: gender,
        selectedAgeId: null,
        selectedSizes: [],
        step: 'age',
      });
    }
  },
  selectAge: (ageId, sizes) =>
    set({
      selectedAgeId: ageId,
      selectedSizes: sizes,
      step: 'results',
    }),
  goToStep: (step) => set({ step }),
  reset: () =>
    set({
      step: 'gender',
      selectedGender: null,
      selectedAgeId: null,
      selectedSizes: [],
    }),
}));
