import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { CartItem, WishlistItem, Product } from '@/types';

export const FREE_SHIPPING_THRESHOLD = 3000;

interface CartStore {
  items: CartItem[];
  isOpen: boolean;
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

        const maxStock = typeof targetVariant?.stock === 'number'
          ? targetVariant.stock
          : (product.isLivePos ? 0 : 20);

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

      clearCart: () => set({ items: [] }),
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
      partialize: (state) => ({ items: state.items }),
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
      recentSearches: ['Linen Kurta', 'Floral Dress', 'Romper', 'Chino', 'Eid Special'],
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
