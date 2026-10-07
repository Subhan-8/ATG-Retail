export type Gender = 'boys' | 'girls' | 'baby' | 'unisex';

export interface ProductVariant {
  id: string;
  size: string; // e.g. "2-3Y", "4-5Y"
  label: string;
  stock: number;
  salePrice: number;
  compareAtPrice?: number;
  sku: string;
  imageUrl?: string | null;
  itemCode?: string;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: 'boys' | 'girls' | 'baby' | 'sale' | 'accessories';
  gender: Gender;
  ageRange: string; // e.g. "2-5Y", "0-2Y", "6-12Y"
  price: number;
  compareAtPrice?: number;
  discount?: number;
  rating: number;
  reviewCount: number;
  inStock: boolean;
  isNew?: boolean;
  isBestSeller?: boolean;
  isFeatured?: boolean;
  images: string[];
  /** Product videos (MP4/MOV/WEBM URLs), shown after the photos in the gallery */
  videos?: string[];
  colors: { name: string; hex: string }[];
  sizes: string[];
  variants: ProductVariant[];
  material: string;
  careInstructions: string[];
  features: string[];
  createdAt: string;
  itemNo?: string;
  sku?: string;
  isLivePos?: boolean;
  isLive?: boolean;
  posCategory?: string;
}

export interface CartItem {
  id: string; // unique item id: `${productId}-${size}-${variantKey}`
  productId: string;
  name: string;
  slug: string;
  image: string;
  size: string;
  color?: string;
  variantLabel?: string;
  itemCode?: string;
  price: number;
  compareAtPrice?: number;
  quantity: number;
  maxStock: number;
}

export interface WishlistItem {
  productId: string;
  name: string;
  slug: string;
  image: string;
  price: number;
  compareAtPrice?: number;
  category: string;
  inStock: boolean;
  addedAt: string;
}

export interface Review {
  id: string;
  productId: string;
  author: string;
  city: string;
  rating: number;
  date: string;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
}

export interface FilterState {
  category: string[];
  gender: string[];
  ageRange: string[];
  size: string[];
  /** Summer / Winter / Full sleeves, from the desktop category (see lib/product-style.ts) */
  style: string[];
  color: string[];
  minPrice: number;
  maxPrice: number;
  inStockOnly: boolean;
  onSaleOnly: boolean;
}

export type SortOption =
  | 'featured'
  | 'newest'
  | 'price-asc'
  | 'price-desc'
  | 'rating'
  | 'best-selling';

export interface CheckoutFormValues {
  email: string;
  phone: string;
  firstName: string;
  lastName: string;
  address: string;
  apartment?: string;
  city: string;
  postalCode?: string;
  deliveryMethod: 'standard' | 'express';
  paymentMethod: 'card' | 'bank_transfer';
  transactionRef?: string;
  notes?: string;
}

