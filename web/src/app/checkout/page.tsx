'use client';

import { compressImage } from '@/lib/compress-image';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  ShieldCheck,
  Truck,
  CheckCircle2,
  Lock,
  ChevronRight,
  CreditCard,
  Building2,
  Copy,
  Check,
  MessageCircle,
  AlertCircle,
  Clock,
  ArrowLeft,
  ArrowRight,
  ShoppingBag,
  Camera,
  Upload,
  X,
  MapPin,
  Loader2,
} from 'lucide-react';
import { useCartStore, stockKey } from '@/store';
import { formatPrice } from '@/lib/utils';
import { CheckoutFormValues } from '@/types';
import { DEFAULT_STORE_SETTINGS, type StoreSettings } from '@/lib/store-settings';
import { CARD_PAYMENTS_ENABLED } from '@/lib/payment-config';
import { useHydrated } from '@/lib/use-hydrated';
import { cartItemOptionText } from '@/lib/cart-display';
import { whatsappDigits } from '@/lib/use-store-settings';
import { mapsLink, type DeliveryLocation } from '@/lib/delivery-location';
import { CHECKOUT_CITIES, OTHER_CITY, quoteDelivery } from '@/lib/delivery';
import type { LocationPickerProps } from '@/components/checkout/LocationPicker';

const checkoutSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  phone: z.string().min(10, 'Please enter a valid 10-11 digit mobile number'),
  firstName: z.string().min(2, 'First name is required'),
  lastName: z.string().min(2, 'Last name is required'),
  address: z.string().min(5, 'Full street address is required'),
  apartment: z.string().optional(),
  city: z.string().min(2, 'Please select your city'),
  postalCode: z.string().optional(),
  deliveryMethod: z.enum(['standard', 'express']),
  paymentMethod: z.enum(['card', 'bank_transfer']),
  transactionRef: z.string().optional(),
  notes: z.string().optional(),
});

type Step = 'information' | 'delivery' | 'payment' | 'review';

// Shown if the map code itself can't be downloaded: the order must never be blocked by the map
function MapUnavailable({ onSkip, onClose }: LocationPickerProps) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 px-6" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-2xl bg-canvas p-6 text-center shadow-float">
        <p className="text-[15px] font-semibold text-ink">The map couldn’t load</p>
        <p className="mt-1.5 text-[13px] text-muted">You can continue — we’ll deliver to the address you typed.</p>
        <button type="button" onClick={onSkip} className="mt-4 w-full rounded-lg bg-ink py-3 text-[14px] font-semibold text-white">
          Continue without pin
        </button>
        <button type="button" onClick={onClose} className="mt-2 w-full py-2 text-[13px] text-muted">
          Go back
        </button>
      </div>
    </div>
  );
}

// Leaflet needs `window`, so the map is only loaded in the browser, when the customer reaches it
const LocationPicker = dynamic<LocationPickerProps>(
  () => import('@/components/checkout/LocationPicker').catch(() => ({ default: MapUnavailable })),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40" aria-busy="true">
        <Loader2 size={28} className="animate-spin text-white" />
      </div>
    ),
  }
);

// Card payments go through Safepay hosted checkout (/api/payments/safepay/*) and are
// switched on in lib/payment-config.ts. While off, card shows as "Coming soon".

export default function CheckoutPage() {
  const router = useRouter();
  const { items, getSubtotal, clearCart, setReservation } = useCartStore();
  const hydrated = useHydrated();
  const [currentStep, setCurrentStep] = useState<Step>('information');
  const [orderConfirmedId, setOrderConfirmedId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Dynamic store settings (delivery charges, bank account) — loaded from API
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(DEFAULT_STORE_SETTINGS);
  const [storeSettingsLoaded, setStoreSettingsLoaded] = useState(false);
  useEffect(() => {
    fetch('/api/store-settings')
      .then(r => r.json())
      .then(d => setStoreSettings({ ...DEFAULT_STORE_SETTINGS, ...d }))
      .catch(() => { /* keep defaults on error */ })
      .finally(() => setStoreSettingsLoaded(true));
  }, []);

  const STORE_BANK_CONFIG = {
    bankName: storeSettings.bank_name,
    accountTitle: storeSettings.account_title,
    accountNumber: storeSettings.account_number,
    iban: storeSettings.iban,
    raastId: storeSettings.raast_id,
    branchName: storeSettings.branch_name,
    whatsappNumber: storeSettings.whatsapp_number,
    instructions: storeSettings.payment_instructions,
  };
  // Bank details come only from the desktop app's Store Settings. Until they are saved there,
  // bank transfer is unavailable rather than showing an account that isn't the shop's.
  const hasBankDetails = Boolean(STORE_BANK_CONFIG.accountNumber || STORE_BANK_CONFIG.iban || STORE_BANK_CONFIG.raastId);
  const bankTransferUnavailable = storeSettingsLoaded && !hasBankDetails;

  // Bank Transfer Payment Receipt States
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 20-Minute Temporary Stock Hold States
  // Issued by the server (ATG-1, ATG-2, …) when the hold or order is created; empty until then
  const [orderRefId, setOrderRefId] = useState<string>('');
  const [reservationExpiresAt, setReservationExpiresAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(20 * 60);
  const [isReservationExpired, setIsReservationExpired] = useState<boolean>(false);
  const [isReservingStock, setIsReservingStock] = useState<boolean>(false);
  const [reservationError, setReservationError] = useState<string | null>(null);

  // Delivery pin (LocationPicker). Tied to the address it was placed for: editing the
  // address asks for the pin again. loc === null means the map failed and was skipped.
  const [deliveryPin, setDeliveryPin] = useState<{ loc: DeliveryLocation | null; key: string } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  // Card (Safepay) payment state
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [paymentReturnNotice, setPaymentReturnNotice] = useState<string | null>(null);

  // Resume an unexpired hold after a reload instead of placing a second one on the same items
  useEffect(() => {
    // Back from Safepay without paying: the hold was released server-side
    const paymentResult = new URLSearchParams(window.location.search).get('payment');
    if (paymentResult === 'cancelled' || paymentResult === 'failed') {
      setReservation(null);
      setPaymentReturnNotice(
        paymentResult === 'cancelled'
          ? 'Card payment was cancelled. Your bag is still here — you can try again or choose Bank Transfer.'
          : 'We could not confirm your card payment, so no order was placed. Please try again or choose Bank Transfer.'
      );
      window.history.replaceState(null, '', '/checkout');
      return;
    }

    const saved = useCartStore.getState().reservation;
    if (!saved) return;
    if (saved.expiresAt > Date.now() && saved.orderNumber.startsWith('ATG-')) {
      setOrderRefId(saved.orderNumber);
      setReservationExpiresAt(saved.expiresAt);
      setSecondsLeft(Math.max(0, Math.floor((saved.expiresAt - Date.now()) / 1000)));
    } else {
      setReservation(null);
    }
  }, [setReservation]);

  const handleReceiptFileChange = async (file: File) => {
    if (!file) return;

    if (file.size > 15 * 1024 * 1024) {
      setReceiptError('Receipt file size exceeds 15MB limit.');
      return;
    }

    setReceiptFile(file);
    setReceiptError(null);

    // Create local object URL for instant preview
    const preview = URL.createObjectURL(file);
    setReceiptPreview(preview);

    // Upload directly to Supabase storage via /api/upload-receipt
    setIsUploadingReceipt(true);
    try {
      const fd = new FormData();
      fd.append('file', await compressImage(file));
      fd.append('orderRef', formValues.phone ? formValues.phone.slice(-4) : 'web');
      const res = await fetch('/api/upload-receipt', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (data.success && data.url) {
        setReceiptUrl(data.url);
      } else {
        setReceiptError(data.error || 'Failed to upload receipt screenshot. Please try again.');
      }
    } catch (err: any) {
      console.error('Receipt upload error:', err);
      setReceiptError('Network error uploading receipt. Please try again.');
    } finally {
      setIsUploadingReceipt(false);
    }
  };

  const copyToClipboard = (text: string, fieldName: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedField(fieldName);
      setTimeout(() => setCopiedField(null), 2500);
    }
  };

  const {
    register,
    handleSubmit,
    watch,
    trigger,
    setValue,
    formState: { errors },
  } = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      email: '',
      phone: '',
      firstName: '',
      lastName: '',
      address: '',
      apartment: '',
      city: '', // no default: a city's delivery offer must only show once that city is chosen
      postalCode: '',
      deliveryMethod: 'standard',
      paymentMethod: CARD_PAYMENTS_ENABLED ? 'card' : 'bank_transfer',
      transactionRef: '',
      notes: '',
    },
    mode: 'onBlur',
  });

  const formValues = watch();

  const addressKey = [formValues.address, formValues.apartment, formValues.city].map((v) => (v || '').trim().toLowerCase()).join('|');
  const pinIsCurrent = deliveryPin?.key === addressKey;
  const deliveryLocation = pinIsCurrent ? deliveryPin.loc : null;

  // Delivery + city offers from desktop Store Settings (lib/delivery.ts). The city has no default,
  // so a city's offer only shows once the customer selects that city.
  const subtotal = getSubtotal();
  const selectedCity = formValues.city || '';
  const quote = quoteDelivery(storeSettings, selectedCity, subtotal, formValues.deliveryMethod);
  const standardQuote = quoteDelivery(storeSettings, selectedCity, subtotal, 'standard');
  const shippingFee = quote.delivery;
  const orderDiscount = quote.orderDiscount;
  const orderTotal = quote.total;
  const cityRule = standardQuote.rule;
  const cityLabel = selectedCity === OTHER_CITY ? 'your city' : selectedCity;

  // Every state update here re-renders and re-creates this callback, which re-runs the
  // effect that calls it. Without these guards one checkout fired dozens of reserve
  // requests — each allocating a new order number and deducting stock again.
  const reservationInFlight = useRef(false);
  const failedReservationCart = useRef<string | null>(null);

  // Function to temporarily reserve items for 20 minutes in cloud and POS
  const triggerReservation = useCallback(async () => {
    if (reservationExpiresAt && !isReservationExpired) return;
    if (!items || items.length === 0) return;
    if (reservationInFlight.current) return;
    // Don't auto-retry a bag the server already refused (e.g. sold out); retry once it changes
    const cartKey = items.map((i) => `${i.itemCode}x${i.quantity}`).join(',');
    if (failedReservationCart.current === cartKey) return;
    reservationInFlight.current = true;

    setIsReservingStock(true);
    setReservationError(null);
    try {
      const expiresAtIso = new Date(Date.now() + 20 * 60 * 1000).toISOString();

      // Register our own hold BEFORE the request: the Realtime stock drop it causes can
      // arrive before the response, and must not be mistaken for someone else buying.
      const quantities: Record<string, number> = {};
      for (const item of items) {
        const key = stockKey(item.itemCode);
        if (key) quantities[key] = (quantities[key] || 0) + item.quantity;
      }
      setReservation({ orderNumber: orderRefId || 'pending-hold', expiresAt: new Date(expiresAtIso).getTime(), quantities });

      const res = await fetch('/api/orders/reserve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: orderRefId || undefined,
          customerName: `${formValues.firstName || ''} ${formValues.lastName || ''}`.trim() || 'Online Customer',
          customerPhone: formValues.phone || '',
          customerEmail: formValues.email || null,
          shippingAddress: formValues.apartment ? `${formValues.address}, ${formValues.apartment}` : (formValues.address || ''),
          city: formValues.city || 'Lahore',
          deliveryLocation,
          deliveryMethod: formValues.deliveryMethod,
          deliveryFee: shippingFee,
          discountAmount: orderDiscount,
          items: items.map(item => ({
            id: item.productId,
            name: item.name,
            size: item.size,
            variant: item.variantLabel || item.color || 'Standard',
            item_code: item.itemCode || '',
            price: item.price,
            quantity: item.quantity,
            image: item.image,
          })),
          totalAmount: orderTotal,
          expiresAt: expiresAtIso,
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const expTime = new Date(data.expiresAt).getTime();
        setOrderRefId(data.orderNumber);
        setReservation({ orderNumber: data.orderNumber, expiresAt: expTime, quantities });
        setReservationExpiresAt(expTime);
        setSecondsLeft(Math.max(0, Math.floor((expTime - Date.now()) / 1000)));
        setIsReservationExpired(false);
      } else {
        failedReservationCart.current = cartKey;
        setReservation(null);
        setReservationError(data.error || 'Could not reserve stock. Some items may be sold out.');
      }
    } catch (err: any) {
      console.error('Reservation error:', err);
      // Fallback local timer
      setReservationExpiresAt(Date.now() + 20 * 60 * 1000);
      setSecondsLeft(20 * 60);
    } finally {
      reservationInFlight.current = false;
      setIsReservingStock(false);
    }
  }, [items, orderRefId, formValues, deliveryLocation, shippingFee, orderDiscount, orderTotal, reservationExpiresAt, isReservationExpired, setReservation]);

  // Live 20-minute countdown timer effect
  useEffect(() => {
    if (!reservationExpiresAt || isReservationExpired || orderConfirmedId) return;

    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.floor((reservationExpiresAt - Date.now()) / 1000));
      setSecondsLeft(remaining);

      if (remaining <= 0) {
        setIsReservationExpired(true);
        setReservation(null);
        clearInterval(interval);
        if (orderRefId) {
          fetch('/api/orders/expire', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderNumber: orderRefId })
          }).catch(() => {});
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [reservationExpiresAt, isReservationExpired, orderConfirmedId, orderRefId, setReservation]);

  // Automatically trigger stock hold when user navigates to Payment step with Bank Transfer selected
  useEffect(() => {
    if ((currentStep === 'payment' || currentStep === 'review') && formValues.paymentMethod === 'bank_transfer' && hasBankDetails) {
      triggerReservation();
    }
  }, [currentStep, formValues.paymentMethod, triggerReservation, hasBankDetails]);

  // Step navigation validations
  const handleNextFromInformation = async () => {
    const isValid = await trigger(['email', 'phone', 'firstName', 'lastName']);
    if (isValid) {
      setCurrentStep('delivery');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const goToPayment = () => {
    setCurrentStep('payment');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Address first, then the customer confirms the exact spot on a map, then payment
  const handleNextFromDelivery = async () => {
    const isValid = await trigger(['address', 'city', 'postalCode']);
    if (!isValid) return;
    if (pinIsCurrent) goToPayment();
    else setPickerOpen(true);
  };

  const closePicker = useCallback(() => setPickerOpen(false), []);
  const finishPicker = (loc: DeliveryLocation | null) => {
    setDeliveryPin({ loc, key: addressKey });
    setPickerOpen(false);
    goToPayment();
  };

  const handleNextFromPayment = async () => {
    const isValid = await trigger(['paymentMethod']);
    if (!isValid) return;

    if (formValues.paymentMethod === 'bank_transfer') {
      if (!hasBankDetails) {
        setReceiptError('Bank transfer is not available yet. Please contact the store to place your order.');
        return;
      }
      if (!receiptUrl && !receiptFile) {
        setReceiptError('Payment screenshot is required for Bank Transfer. Please attach your payment receipt to continue.');
        return;
      }
      if (isUploadingReceipt) {
        setReceiptError('Receipt is currently uploading. Please wait a moment...');
        return;
      }
    }

    setCurrentStep('review');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Card: hold stock + create a Safepay session server-side, then go to Safepay's hosted page
  const startCardPayment = async (data: CheckoutFormValues) => {
    setIsSubmitting(true);
    setSubmitError(null);

    // Register our own hold before the request so the Realtime stock drop it causes
    // is not mistaken for someone else buying (see LiveStockSync)
    const previousHold = useCartStore.getState().reservation;
    const quantities: Record<string, number> = {};
    for (const item of items) {
      const key = stockKey(item.itemCode);
      if (key) quantities[key] = (quantities[key] || 0) + item.quantity;
    }
    setReservation({ orderNumber: 'pending-card', expiresAt: Date.now() + 20 * 60 * 1000, quantities });

    try {
      const res = await fetch('/api/payments/safepay/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: `${data.firstName} ${data.lastName}`.trim(),
          customerPhone: data.phone,
          customerEmail: data.email || null,
          shippingAddress: data.apartment ? `${data.address}, ${data.apartment}` : data.address,
          city: data.city,
          deliveryMethod: data.deliveryMethod,
          deliveryLocation,
          clientTotal: orderTotal,
          // A bank-transfer hold from earlier in this checkout would block our own stock check
          releaseHoldOrderNumber: previousHold && previousHold.expiresAt > Date.now() && previousHold.orderNumber.startsWith('ATG-') ? previousHold.orderNumber : null,
          items: items.map((item) => ({
            id: item.productId,
            name: item.name,
            size: item.size,
            variant: item.variantLabel || item.color || 'Standard',
            item_code: item.itemCode || '',
            price: item.price,
            quantity: item.quantity,
            image: item.image,
          })),
        }),
      });
      const result = await res.json();
      if (!res.ok || !result.url) {
        setReservation(null);
        setSubmitError(result.error || 'Could not start card payment. Please try again.');
        setIsSubmitting(false);
        return;
      }
      setReservation({ orderNumber: result.orderNumber, expiresAt: new Date(result.expiresAt).getTime(), quantities });
      window.location.assign(result.url);
    } catch {
      setReservation(null);
      setSubmitError('Network error — could not reach the payment service. Please try again.');
      setIsSubmitting(false);
    }
  };

  const onFinalSubmit = async (data: CheckoutFormValues) => {
    if (data.paymentMethod === 'card') {
      await startCardPayment(data);
      return;
    }

    if (data.paymentMethod === 'bank_transfer' && !receiptUrl) {
      setReceiptError('Payment screenshot is required to place and confirm your order.');
      setCurrentStep('payment');
      return;
    }

    if (isReservationExpired) {
      setReceiptError('Your 20-minute stock reservation has expired. Please refresh the page to check current stock availability.');
      setCurrentStep('payment');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      // Post order directly to live Supabase database
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: orderRefId || undefined,
          customerName: `${data.firstName} ${data.lastName}`,
          customerPhone: data.phone,
          customerEmail: data.email,
          shippingAddress: data.apartment ? `${data.address}, ${data.apartment}` : data.address,
          city: data.city,
          deliveryLocation,
          deliveryMethod: data.deliveryMethod,
          deliveryFee: shippingFee,
          discountAmount: orderDiscount,
          items: items.map((item) => ({
            id: item.productId,
            name: item.name,
            size: item.size,
            variant: item.variantLabel || item.color || 'Standard',
            item_code: item.itemCode || '',
            price: item.price,
            quantity: item.quantity,
            image: item.image,
          })),
          totalAmount: orderTotal,
          paymentMethod: data.paymentMethod,
          transactionRef: data.transactionRef,
          receiptUrl: receiptUrl,
        }),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.order?.order_number) {
        setSubmitError(result.error || 'Your order could not be placed. Please try again — you have not been charged.');
        return;
      }
      setOrderConfirmedId(result.order.order_number);
      clearCart();
    } catch (err) {
      console.error('Checkout error:', err);
      setSubmitError('Network error — your order was not placed. Please check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // If order is completed
  // The bag is restored from localStorage in the browser; render nothing until then
  if (!hydrated) return <div className="min-h-[60vh]" aria-busy="true" />;

  if (orderConfirmedId) {
    const isBank = formValues.paymentMethod === 'bank_transfer';
    const whatsappMsg = `Assalam o Alaikum! I placed Order #${orderConfirmedId} for ${formatPrice(orderTotal)} at ATG Kids.%0A%0APayment Method: Direct Bank Transfer%0AName: ${formValues.firstName} ${formValues.lastName}%0APhone: ${formValues.phone}%0ACity: ${formValues.city}%0A${formValues.transactionRef ? `Transaction Ref / UTR: ${formValues.transactionRef}%0A` : ''}%0APlease find my payment transfer screenshot attached for Order #${orderConfirmedId} to confirm my order.`;
    const whatsappNumber = whatsappDigits(STORE_BANK_CONFIG.whatsappNumber);
    const whatsappUrl = whatsappNumber ? `https://wa.me/${whatsappNumber}?text=${whatsappMsg}` : '';

    return (
      <div className="bg-surface min-h-screen py-12 px-4 sm:px-6">
        <div className="max-w-xl mx-auto bg-white rounded-2xl border border-neutral-200 p-6 sm:p-10 shadow-sm text-center">
          <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 size={36} />
          </div>
          <span className="text-[11px] font-semibold tracking-widest text-emerald-700 uppercase bg-emerald-50 px-3 py-1 rounded-full">
            Order Confirmed
          </span>
          <h1 className="text-2xl sm:text-3xl text-neutral-900 mt-3 font-semibold">
            Thank you for trusting ATG
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 mt-2 max-w-sm mx-auto leading-relaxed">
            Your order has been registered with Al-Touheed Garments under reference{' '}
            <strong className="text-neutral-900 font-mono font-bold">{orderConfirmedId}</strong>.
          </p>

          {isBank && (
            <div className="mt-5 p-4 rounded-2xl bg-amber-50/70 border border-amber-200 text-left">
              <div className="flex items-center gap-2 mb-2">
                <Building2 size={16} className="text-amber-800" />
                <h4 className="text-xs font-bold text-amber-900 uppercase tracking-wide">
                  Bank Transfer Details & Proof Submission
                </h4>
              </div>
              <p className="text-[11px] text-amber-900/80 leading-relaxed">
                Please transfer <strong className="text-amber-950 font-bold">{formatPrice(orderTotal)}</strong> using the credentials below. Your order will be dispatched as soon as payment is verified.
              </p>

              <div className="mt-3 bg-white p-3 rounded-xl border border-amber-200/80 text-xs space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-neutral-500 text-[11px]">Bank:</span>
                  <span className="font-semibold text-neutral-900">{STORE_BANK_CONFIG.bankName}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-neutral-500 text-[11px]">Account Title:</span>
                  <span className="font-semibold text-neutral-900">{STORE_BANK_CONFIG.accountTitle}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-neutral-500 text-[11px]">Account #:</span>
                  <div className="flex items-center gap-1.5 font-mono font-semibold text-neutral-900">
                    <span>{STORE_BANK_CONFIG.accountNumber}</span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(STORE_BANK_CONFIG.accountNumber, 'confirm_acc')}
                      className="p-1 text-neutral-400 hover:text-neutral-700 rounded transition-colors"
                      title="Copy Account Number"
                    >
                      {copiedField === 'confirm_acc' ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-neutral-500 text-[11px]">IBAN:</span>
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-neutral-900">
                    <span>{STORE_BANK_CONFIG.iban}</span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(STORE_BANK_CONFIG.iban, 'confirm_iban')}
                      className="p-1 text-neutral-400 hover:text-neutral-700 rounded transition-colors"
                      title="Copy IBAN"
                    >
                      {copiedField === 'confirm_iban' ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-neutral-500 text-[11px]">Raast ID:</span>
                  <div className="flex items-center gap-1.5 font-mono font-semibold text-neutral-900">
                    <span>{STORE_BANK_CONFIG.raastId}</span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(STORE_BANK_CONFIG.raastId, 'confirm_raast')}
                      className="p-1 text-neutral-400 hover:text-neutral-700 rounded transition-colors"
                      title="Copy Raast ID"
                    >
                      {copiedField === 'confirm_raast' ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Uploaded Receipt Confirmation Banner */}
              {receiptPreview || receiptUrl ? (
                <div className="mt-3.5 p-3.5 rounded-xl bg-emerald-50/90 border border-emerald-300 text-emerald-950 text-xs flex items-center gap-3">
                  <div className="w-14 h-16 rounded-lg overflow-hidden border border-emerald-300 bg-white shrink-0 shadow-2xs">
                    <img
                      src={receiptPreview || receiptUrl || ''}
                      alt="Uploaded Payment Receipt"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 text-[11px] leading-relaxed">
                    <span className="font-bold text-emerald-900 flex items-center gap-1">
                      <CheckCircle2 size={13} className="text-emerald-700" />
                      <span>Payment Receipt Uploaded & Attached</span>
                    </span>
                    <p className="text-emerald-800 text-[10.5px] mt-0.5">
                      Your receipt screenshot has been successfully linked to Order #{orderConfirmedId} and sent directly to our store for instant processing.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-3.5 p-3.5 rounded-xl bg-amber-100/90 border border-amber-300 text-amber-950 text-xs flex items-start gap-2.5">
                  <AlertCircle size={16} className="text-amber-800 shrink-0 mt-0.5" />
                  <div className="text-[11px] leading-relaxed">
                    <span className="font-bold text-amber-950 block mb-0.5">Payment Verification:</span>
                    Please ensure your payment screenshot is shared with your Order ID (<span className="font-mono font-bold text-neutral-900">#{orderConfirmedId}</span>) to confirm your order.
                  </div>
                </div>
              )}

              {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3.5 w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-xs"
              >
                <MessageCircle size={15} />
                <span>Chat or Confirm via WhatsApp</span>
              </a>
              )}
            </div>
          )}

          <div className="mt-6 p-4 rounded-2xl bg-neutral-50 border border-neutral-200 text-left text-xs space-y-2">
            <div className="flex justify-between">
              <span className="text-neutral-500">Recipient:</span>
              <span className="font-semibold text-neutral-900">
                {formValues.firstName} {formValues.lastName}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Destination:</span>
              <span className="font-semibold text-neutral-900">
                {formValues.city}, Pakistan
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Payment:</span>
              <span className="font-semibold text-neutral-900 uppercase">
                {formValues.paymentMethod === 'card'
                  ? 'Debit / Credit Card (Paid)'
                  : 'Direct Bank Transfer (Verification Pending)'}
              </span>
            </div>
            {formValues.transactionRef && (
              <div className="flex justify-between">
                <span className="text-neutral-500">Transaction Ref / UTR:</span>
                <span className="font-mono text-neutral-900 font-semibold">{formValues.transactionRef}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-neutral-200 font-bold text-sm">
              <span className="text-neutral-900">Total Payable:</span>
              <span className="text-neutral-900">{formatPrice(orderTotal)}</span>
            </div>
          </div>

          <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              href="/shop"
              className="px-6 py-3 rounded-lg bg-ink text-white text-[14px] font-semibold hover:bg-neutral-800 transition-colors"
            >
              Continue Exploring
            </Link>
            <Link
              href="/"
              className="px-6 py-3 rounded-xl bg-neutral-100 text-neutral-700 text-[14px] font-semibold hover:bg-neutral-200 transition-colors"
            >
              Return to Homepage
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // If cart is empty and no confirmed order
  if (items.length === 0) {
    return (
      <div className="bg-surface min-h-screen py-16 px-4 text-center">
        <div className="max-w-md mx-auto bg-white p-8 rounded-2xl border border-neutral-200 shadow-xs">
          <ShoppingBag size={32} className="mx-auto text-neutral-400 mb-3" />
          <h2 className="text-xl text-neutral-900 font-medium">Your bag is empty</h2>
          <p className="text-xs text-neutral-500 mt-1 mb-5">
            Add items to your shopping bag before proceeding to checkout.
          </p>
          <Link
            href="/shop"
            className="inline-flex px-6 py-3 rounded-lg bg-ink text-white text-[14px] font-semibold"
          >
            Explore Collections
          </Link>
        </div>
      </div>
    );
  }

  const stepsList: { key: Step; label: string; number: number }[] = [
    { key: 'information', label: 'Info', number: 1 },
    { key: 'delivery', label: 'Delivery', number: 2 },
    { key: 'payment', label: 'Payment', number: 3 },
    { key: 'review', label: 'Review', number: 4 },
  ];

  return (
    <div className="bg-surface min-h-screen py-6 sm:py-10 pb-28 md:pb-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        {/* Header & Steps Progress */}
        <div className="mb-8">
          <div className="flex items-center justify-between pb-4 border-b border-neutral-200">
            <Link href="/cart" className="flex items-center gap-1.5 text-xs text-neutral-500 hover:text-neutral-900">
              <ArrowLeft size={14} />
              <span>Back to Bag</span>
            </Link>
            <div className="flex items-center gap-1.5 text-xs text-neutral-500">
              <Lock size={13} className="text-emerald-600" />
              <span>Secure checkout</span>
            </div>
          </div>

          {/* Stepper Wizard Bar */}
          <div className="mt-5 flex items-center justify-between max-w-md mx-auto">
            {stepsList.map((st, idx) => {
              const isActive = currentStep === st.key;
              const isPassed =
                (st.key === 'information' && ['delivery', 'payment', 'review'].includes(currentStep)) ||
                (st.key === 'delivery' && ['payment', 'review'].includes(currentStep)) ||
                (st.key === 'payment' && currentStep === 'review');

              return (
                <React.Fragment key={st.key}>
                  <div className="flex flex-col items-center gap-1">
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${isActive
                        ? 'bg-neutral-900 text-white ring-4 ring-neutral-200'
                        : isPassed
                          ? 'bg-emerald-600 text-white'
                          : 'bg-neutral-200 text-neutral-500'
                        }`}
                    >
                      {isPassed ? '✓' : st.number}
                    </div>
                    <span
                      className={`text-[11px] font-medium ${isActive ? 'text-neutral-900 font-bold' : 'text-neutral-500'
                        }`}
                    >
                      {st.label}
                    </span>
                  </div>
                  {idx < stepsList.length - 1 && (
                    <div
                      className={`flex-1 h-0.5 mx-2 ${isPassed ? 'bg-emerald-600' : 'bg-neutral-200'
                        }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Main Content Layout */}
        <div className="lg:grid lg:grid-cols-12 lg:gap-10 items-start">
          {/* LEFT: Multi-Step Forms */}
          <div className="lg:col-span-7 bg-white p-5 sm:p-8 rounded-2xl border border-neutral-200 shadow-xs">
            <form onSubmit={handleSubmit(onFinalSubmit)}>
              {paymentReturnNotice && (
                <div className="mb-5 flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  <span className="flex-1">{paymentReturnNotice}</span>
                  <button type="button" onClick={() => setPaymentReturnNotice(null)} aria-label="Dismiss" className="text-amber-700 hover:text-amber-950">
                    <X size={14} />
                  </button>
                </div>
              )}
              {/* STEP 1: INFORMATION */}
              {currentStep === 'information' && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg text-neutral-900 font-semibold">
                      1. Contact Information
                    </h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      We'll send your order confirmation by email and WhatsApp.
                    </p>
                  </div>

                  <div className="space-y-3 pt-2">
                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 mb-1">
                        Email Address *
                      </label>
                      <input
                        {...register('email')}
                        type="email"
                        placeholder="parent@example.com"
                        className="w-full text-xs px-3.5 py-3 rounded-xl border border-neutral-200 focus:outline-hidden focus:ring-2 focus:ring-neutral-900"
                      />
                      {errors.email && (
                        <p className="text-[11px] text-rose-600 mt-1">{errors.email.message}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 mb-1">
                        Mobile Phone Number *
                      </label>
                      <input
                        {...register('phone')}
                        type="tel"
                        placeholder="0300 1234567"
                        className="w-full text-xs px-3.5 py-3 rounded-xl border border-neutral-200 focus:outline-hidden focus:ring-2 focus:ring-neutral-900"
                      />
                      {errors.phone && (
                        <p className="text-[11px] text-rose-600 mt-1">{errors.phone.message}</p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 mb-1">
                          First Name *
                        </label>
                        <input
                          {...register('firstName')}
                          type="text"
                          placeholder="Fatima"
                          className="w-full text-xs px-3.5 py-3 rounded-xl border border-neutral-200 focus:outline-hidden focus:ring-2 focus:ring-neutral-900"
                        />
                        {errors.firstName && (
                          <p className="text-[11px] text-rose-600 mt-1">{errors.firstName.message}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 mb-1">
                          Last Name *
                        </label>
                        <input
                          {...register('lastName')}
                          type="text"
                          placeholder="Khan"
                          className="w-full text-xs px-3.5 py-3 rounded-xl border border-neutral-200 focus:outline-hidden focus:ring-2 focus:ring-neutral-900"
                        />
                        {errors.lastName && (
                          <p className="text-[11px] text-rose-600 mt-1">{errors.lastName.message}</p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="pt-5 border-t border-neutral-100 flex justify-end">
                    <button
                      type="button"
                      onClick={handleNextFromInformation}
                      className="py-3.5 px-6 rounded-lg bg-ink text-white text-[14px] font-semibold flex items-center gap-2 hover:bg-neutral-800 transition-colors cursor-pointer"
                    >
                      <span>Continue to Delivery</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 2: DELIVERY */}
              {currentStep === 'delivery' && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg text-neutral-900 font-semibold">
                      2. Delivery Address
                    </h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Where should we deliver your parcel?
                    </p>
                  </div>

                  <div className="space-y-3 pt-2">
                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 mb-1">
                        Street Address *
                      </label>
                      <input
                        {...register('address')}
                        type="text"
                        placeholder="House / Apartment #, Street, Area"
                        className="w-full text-xs px-3.5 py-3 rounded-xl border border-neutral-200 focus:outline-hidden focus:ring-2 focus:ring-neutral-900"
                      />
                      {errors.address && (
                        <p className="text-[11px] text-rose-600 mt-1">{errors.address.message}</p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 mb-1">
                          City *
                        </label>
                        <select
                          {...register('city')}
                          className="w-full text-xs px-3 py-3 rounded-xl border border-neutral-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-neutral-900"
                        >
                          <option value="" disabled>Select your city</option>
                          {CHECKOUT_CITIES.map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                          <option value={OTHER_CITY}>Other City</option>
                        </select>
                        {errors.city && (
                          <p className="text-[11px] text-rose-600 mt-1">{errors.city.message}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-neutral-700 mb-1">
                          Postal Code (optional)
                        </label>
                        <input
                          {...register('postalCode')}
                          type="text"
                          placeholder="54000"
                          className="w-full text-xs px-3.5 py-3 rounded-xl border border-neutral-200 focus:outline-hidden focus:ring-2 focus:ring-neutral-900"
                        />
                      </div>
                    </div>

                    {/* The selected city's offer, if the shop set one (desktop → Store Settings → Delivery) */}
                    {cityRule && (
                      <div className="rounded-xl border border-line bg-surface px-3.5 py-3 text-xs text-ink animate-fade-in">
                        <p className="font-semibold">Delivery in {cityLabel}</p>
                        <ul className="mt-1 space-y-0.5 text-ink-soft">
                          {cityRule.free && <li>Free standard delivery</li>}
                          {!cityRule.free && standardQuote.freeAbove != null && (
                            <li>Free standard delivery on orders over {formatPrice(standardQuote.freeAbove)}</li>
                          )}
                          {cityRule.discountType === 'delivery_rs' && (cityRule.discountValue || 0) > 0 && !cityRule.free && (
                            <li>{formatPrice(cityRule.discountValue || 0)} off the delivery charge</li>
                          )}
                          {standardQuote.orderDiscountLabel && <li>{standardQuote.orderDiscountLabel.replace(/ in .*$/, '')} your order</li>}
                        </ul>
                      </div>
                    )}

                    {/* Delivery pin: placed on the map after the address is typed */}
                    {pinIsCurrent && deliveryPin?.loc ? (
                      <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-3">
                        <span className="flex items-center gap-2 text-xs font-semibold text-ink">
                          <MapPin size={15} className="text-success" />
                          Location pinned on map
                        </span>
                        <button
                          type="button"
                          onClick={() => setPickerOpen(true)}
                          className="text-xs font-semibold text-ink underline underline-offset-2"
                        >
                          Change
                        </button>
                      </div>
                    ) : (
                      <p className="flex items-start gap-2 text-[11.5px] leading-snug text-muted">
                        <MapPin size={14} className="mt-px shrink-0" />
                        Next, you’ll confirm your exact location on a map so our rider can find you easily.
                      </p>
                    )}

                    {/* Delivery Method Choice */}
                    <div className="pt-2">
                      <label className="block text-xs font-semibold text-neutral-700 mb-2">
                        Delivery Method
                      </label>
                      <div className="space-y-2">
                        <label
                          className="flex items-center justify-between p-3.5 rounded-xl border border-neutral-900 bg-neutral-50/70 font-semibold cursor-pointer"
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              value="standard"
                              {...register('deliveryMethod')}
                              className="accent-neutral-900 w-4 h-4"
                              defaultChecked
                            />
                            <div>
                              <p className="text-xs text-neutral-900 font-semibold">Delivery within 24 hours</p>
                              <p className="text-[11px] text-neutral-500">
                                {standardQuote.freeReason === 'city'
                                  ? `Free delivery in ${cityLabel}`
                                  : standardQuote.freeReason === 'threshold'
                                    ? `Free delivery unlocked (orders over ${formatPrice(standardQuote.freeAbove || 0)})`
                                    : standardQuote.freeAbove
                                      ? `Free on orders over ${formatPrice(standardQuote.freeAbove)}`
                                      : 'Courier delivery'}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs text-neutral-900 text-right">
                            {standardQuote.delivery === 0 ? (
                              'FREE'
                            ) : (
                              <>
                                {standardQuote.deliveryDiscount > 0 && (
                                  <span className="block text-[10px] text-muted line-through font-normal">{formatPrice(standardQuote.baseDelivery)}</span>
                                )}
                                {formatPrice(standardQuote.delivery)}
                              </>
                            )}
                          </span>
                        </label>
                      </div>
                    </div>
                  </div>

                  <div className="pt-5 border-t border-neutral-100 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setCurrentStep('information')}
                      className="text-xs text-neutral-500 hover:text-neutral-900"
                    >
                      ← Back to Info
                    </button>
                    <button
                      type="button"
                      onClick={handleNextFromDelivery}
                      className="py-3.5 px-6 rounded-lg bg-ink text-white text-[14px] font-semibold flex items-center gap-2 hover:bg-neutral-800 transition-colors cursor-pointer"
                    >
                      <span>{pinIsCurrent ? 'Continue to Payment' : 'Pin Location'}</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>

                  {pickerOpen && (
                    <LocationPicker
                      address={formValues.apartment ? `${formValues.address}, ${formValues.apartment}` : formValues.address}
                      city={formValues.city}
                      initial={pinIsCurrent ? deliveryPin?.loc ?? null : null}
                      onConfirm={finishPicker}
                      onSkip={() => finishPicker(null)}
                      onClose={closePicker}
                    />
                  )}
                </div>
              )}

              {/* STEP 3: PAYMENT METHOD */}
              {currentStep === 'payment' && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg text-neutral-900 font-semibold">
                      3. Payment Method
                    </h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {CARD_PAYMENTS_ENABLED
                        ? 'Select your preferred payment method. We accept Cards and Direct Bank Transfers.'
                        : 'Pay securely by Direct Bank Transfer / Raast. Card payments are coming soon.'}
                    </p>
                  </div>

                  <div className="space-y-3 pt-2">
                    {/* Credit / Debit Card (Safepay hosted checkout) */}
                    {!CARD_PAYMENTS_ENABLED && (
                      <div
                        aria-disabled="true"
                        className="block p-4 rounded-2xl border border-dashed border-neutral-200 bg-neutral-50/60 opacity-70 cursor-not-allowed select-none"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <input type="radio" disabled className="w-4 h-4 cursor-not-allowed" aria-label="Debit / Credit Card (coming soon)" />
                            <div className="flex items-center gap-2">
                              <CreditCard size={18} className="text-neutral-400" />
                              <div>
                                <span className="text-xs font-semibold text-neutral-500">Debit / Credit Card</span>
                                <span className="block text-[10px] text-neutral-400">Visa, Mastercard, UnionPay & PayPak</span>
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 whitespace-nowrap text-[10px] font-semibold uppercase tracking-wide text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                            Coming soon
                          </span>
                        </div>
                      </div>
                    )}
                    {CARD_PAYMENTS_ENABLED && (
                    <label
                      className={`block p-4 rounded-2xl border cursor-pointer transition-all ${formValues.paymentMethod === 'card'
                        ? 'border-neutral-900 bg-neutral-50/60 shadow-xs ring-1 ring-neutral-900/10'
                        : 'border-neutral-200 hover:border-neutral-300'
                        }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <input
                            type="radio"
                            value="card"
                            {...register('paymentMethod')}
                            className="accent-neutral-900 w-4 h-4 cursor-pointer"
                          />
                          <div className="flex items-center gap-2">
                            <CreditCard size={18} className="text-neutral-700" />
                            <div>
                              <span className="text-xs font-semibold text-neutral-900">
                                Debit / Credit Card
                              </span>
                              <span className="block text-[10px] text-neutral-500">
                                Visa, Mastercard, UnionPay & PayPak
                              </span>
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] font-medium text-neutral-500 bg-neutral-100 px-2 py-0.5 rounded-md flex items-center gap-1">
                          <Lock size={10} /> 3D Secure
                        </span>
                      </div>

                      {formValues.paymentMethod === 'card' && (
                        <div className="mt-3.5 pl-7 space-y-2 pt-3 border-t border-neutral-200/80 text-[11px] text-neutral-600 leading-relaxed">
                          <p>
                            You&apos;ll enter your card details on <strong className="text-neutral-900">Safepay&apos;s secure payment page</strong> after
                            reviewing your order. Your items are held for 20 minutes while you pay.
                          </p>
                          <div className="flex items-center gap-1.5 text-[10px] text-neutral-500">
                            <Lock size={11} className="text-neutral-400" />
                            <span>We never see or store your card number. 3D Secure verified by your bank.</span>
                          </div>
                        </div>
                      )}
                    </label>
                    )}

                    {/* Direct Bank Transfer / Raast */}
                    <label
                      className={`block p-4 rounded-2xl border cursor-pointer transition-all ${formValues.paymentMethod === 'bank_transfer'
                        ? 'border-neutral-900 bg-neutral-50/60 shadow-xs ring-1 ring-neutral-900/10'
                        : 'border-neutral-200 hover:border-neutral-300'
                        }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <input
                            type="radio"
                            value="bank_transfer"
                            {...register('paymentMethod')}
                            className="accent-neutral-900 w-4 h-4 cursor-pointer"
                          />
                          <div className="flex items-center gap-2">
                            <Building2 size={18} className="text-neutral-700" />
                            <div>
                              <span className="text-xs font-semibold text-neutral-900">
                                Direct Bank Transfer / Raast (IBFT)
                              </span>
                              <span className="block text-[10px] text-neutral-500">
                                Transfer from any Pakistani bank app or Raast
                              </span>
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 whitespace-nowrap text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200/60">
                          Zero Fee
                        </span>
                      </div>

                      {formValues.paymentMethod === 'bank_transfer' && bankTransferUnavailable && (
                        <div className="mt-3.5 pl-7 pt-3 border-t border-neutral-200/80">
                          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                            <strong className="block mb-0.5">Bank transfer isn&apos;t available right now.</strong>
                            Our account details are being updated. Please contact the store to place your order.
                          </div>
                        </div>
                      )}
                      {formValues.paymentMethod === 'bank_transfer' && hasBankDetails && (
                        <div className="mt-3.5 space-y-3 pt-3 border-t border-neutral-200/80">
                          <div className="rounded-xl border border-neutral-200 overflow-hidden divide-y divide-neutral-100">
                            {/* Bank name — label + value side by side (short, no copy) */}
                            <div className="flex items-center justify-between px-3.5 py-2.5 bg-white">
                              <span className="text-[11px] text-neutral-400 font-medium">Bank</span>
                              <span className="font-semibold text-sm text-neutral-900">{STORE_BANK_CONFIG.bankName}</span>
                            </div>
                            {/* Account Title — label + value side by side (no copy) */}
                            <div className="flex items-center justify-between px-3.5 py-2.5 bg-white">
                              <span className="text-[11px] text-neutral-400 font-medium">Account Title</span>
                              <span className="font-semibold text-sm text-neutral-900 text-right">{STORE_BANK_CONFIG.accountTitle}</span>
                            </div>
                            {STORE_BANK_CONFIG.accountNumber && (
                              <div className="px-3.5 py-2.5 bg-neutral-50">
                                <span className="text-[10px] text-neutral-500 font-bold uppercase tracking-wide">Account Number</span>
                                <div className="flex items-center justify-between gap-2 mt-0.5">
                                  <span className="font-mono font-bold text-sm text-neutral-900 tracking-wider">{STORE_BANK_CONFIG.accountNumber}</span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      copyToClipboard(STORE_BANK_CONFIG.accountNumber, 'acc_num');
                                    }}
                                    className={`shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                                      copiedField === 'acc_num'
                                        ? 'bg-emerald-100 text-emerald-700 border border-emerald-300'
                                        : 'bg-white text-neutral-600 border border-neutral-200 hover:border-neutral-400'
                                    }`}
                                  >
                                    {copiedField === 'acc_num' ? (
                                      <><Check size={11} /> Copied</>  
                                    ) : (
                                      <><Copy size={11} /> Copy</>
                                    )}
                                  </button>
                                </div>
                              </div>
                            )}
                            {STORE_BANK_CONFIG.iban && (
                              <div className="px-3.5 py-2.5 bg-white">
                                <span className="text-[10px] text-neutral-500 font-bold uppercase tracking-wide">IBAN</span>
                                <div className="flex items-center justify-between gap-2 mt-0.5">
                                  <span className="font-mono font-bold text-sm text-neutral-900 tracking-wider break-all">{STORE_BANK_CONFIG.iban}</span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      copyToClipboard(STORE_BANK_CONFIG.iban, 'iban');
                                    }}
                                    className={`shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                                      copiedField === 'iban'
                                        ? 'bg-emerald-100 text-emerald-700 border border-emerald-300'
                                        : 'bg-neutral-50 text-neutral-600 border border-neutral-200 hover:border-neutral-400'
                                    }`}
                                  >
                                    {copiedField === 'iban' ? (
                                      <><Check size={11} /> Copied</>
                                    ) : (
                                      <><Copy size={11} /> Copy</>
                                    )}
                                  </button>
                                </div>
                              </div>
                            )}
                            {STORE_BANK_CONFIG.raastId && (
                              <div className="px-3.5 py-2.5 bg-neutral-50">
                                <span className="text-[10px] text-neutral-400 font-medium uppercase tracking-wide">Raast ID</span>
                                <div className="flex items-center justify-between gap-2 mt-0.5">
                                  <span className="font-mono font-bold text-sm text-neutral-900">{STORE_BANK_CONFIG.raastId}</span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      copyToClipboard(STORE_BANK_CONFIG.raastId, 'raast');
                                    }}
                                    className={`shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                                      copiedField === 'raast'
                                        ? 'bg-emerald-100 text-emerald-700 border border-emerald-300'
                                        : 'bg-white text-neutral-600 border border-neutral-200 hover:border-neutral-400'
                                    }`}
                                  >
                                    {copiedField === 'raast' ? (
                                      <><Check size={11} /> Copied</>
                                    ) : (
                                      <><Copy size={11} /> Copy</>
                                    )}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* 20-Minute Temporary Stock Hold Banner */}
                          {isReservationExpired ? (
                            <div className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-300 text-left">
                              <div className="flex items-center gap-2 text-rose-800 font-bold text-xs">
                                <AlertCircle size={16} className="text-rose-600" />
                                <span>20-Minute Stock Reservation Expired</span>
                              </div>
                              <p className="text-[11px] text-rose-700 mt-1 leading-relaxed">
                                Your 20-minute reservation window has ended and items were restored to store inventory. Please refresh the page to check current stock availability.
                              </p>
                              <button
                                type="button"
                                onClick={() => window.location.reload()}
                                className="mt-3 px-4 py-2 bg-rose-600 text-white text-xs font-bold rounded-xl hover:bg-rose-700 transition-colors cursor-pointer"
                              >
                                🔄 Refresh Page &amp; Check Stock
                              </button>
                            </div>
                          ) : (
                            <div className="rounded-2xl border border-amber-200 bg-amber-50 overflow-hidden">
                              {/* Top header row */}
                              <div className="flex items-center justify-between px-3.5 py-2.5 bg-amber-100/70 border-b border-amber-200">
                                <div className="flex items-center gap-2">
                                  <Clock size={14} className="text-amber-700 animate-pulse" />
                                  <span className="text-[11px] font-bold text-amber-900 uppercase tracking-wide">Stock On Hold</span>
                                  <span className="inline-flex items-center justify-center text-[10px] bg-amber-300/60 text-amber-900 font-bold px-2 py-0.5 rounded-full leading-none h-5">20 Min</span>
                                </div>
                                {/* Countdown pill */}
                                <div className="flex items-center gap-1.5 bg-white border border-amber-300 rounded-lg px-2.5 py-1">
                                  <span className="text-[10px] text-amber-700 font-semibold uppercase tracking-wide">Left:</span>
                                  <span className="font-mono text-sm font-black text-amber-900">
                                    {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:{String(secondsLeft % 60).padStart(2, '0')}
                                  </span>
                                </div>
                              </div>
                              {/* Body */}
                              <div className="px-3.5 py-2.5">
                                <p className="text-[11px] text-amber-900/85 leading-relaxed">
                                  Your selected items are reserved for 20 minutes. No one else can purchase them. Please upload your transfer screenshot before time expires.
                                </p>
                                {reservationError && (
                                  <p className="text-[11px] text-rose-600 font-medium mt-1">⚠️ {reservationError}</p>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Transaction Reference Input */}
                          <div>
                            <label className="block text-[11px] font-medium text-neutral-700 mb-1">
                              Bank Transaction ID / Reference (Optional)
                            </label>
                            <input
                              type="text"
                              {...register('transactionRef')}
                              placeholder="e.g. 240927123456 or Sender Account Title"
                              className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-neutral-200 bg-white focus:outline-hidden focus:ring-1 focus:ring-neutral-900"
                            />
                            <p className="text-[10px] text-neutral-500 mt-1">
                              Enter the bank transfer UTR / reference number or sender account title.
                            </p>
                          </div>

                          {/* Payment Screenshot Upload Section (MANDATORY FOR BANK TRANSFER) */}
                          <div className="pt-2">
                            <div className="flex items-center justify-between mb-1.5">
                              <label className="block text-xs font-bold text-neutral-900 flex items-center gap-1.5">
                                <Camera size={14} className="text-neutral-700" />
                                <span>Attach Payment Receipt / Screenshot *</span>
                              </label>
                              <span className="text-[10px] uppercase font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200/60">
                                Required
                              </span>
                            </div>

                            <p className="text-[11px] text-neutral-500 mb-2.5">
                              Please transfer <strong className="text-neutral-900 font-semibold">{formatPrice(orderTotal)}</strong> to the account above and attach your payment screenshot. Without this screenshot, your order cannot be placed or confirmed.
                            </p>

                            <input
                              ref={fileInputRef}
                              type="file"
                              accept="image/*,application/pdf"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleReceiptFileChange(f);
                              }}
                              className="hidden"
                            />

                            {/* Dropzone / Upload state */}
                            {!receiptPreview ? (
                              <div
                                onClick={() => fileInputRef.current?.click()}
                                className={`group p-5 rounded-2xl border-2 border-dashed transition-all cursor-pointer text-center bg-neutral-50/50 hover:bg-white flex flex-col items-center justify-center gap-2 ${
                                  receiptError
                                    ? 'border-rose-300 bg-rose-50/30'
                                    : 'border-neutral-300 hover:border-neutral-900'
                                }`}
                              >
                                <div className="w-12 h-12 rounded-2xl bg-white shadow-xs border border-neutral-200 flex items-center justify-center text-neutral-700 group-hover:scale-105 group-hover:bg-neutral-900 group-hover:text-white transition-all">
                                  <Upload size={20} />
                                </div>
                                <div>
                                  <p className="text-xs font-semibold text-neutral-900">
                                    Click or tap to upload payment screenshot
                                  </p>
                                  <p className="text-[10.5px] text-neutral-500 mt-0.5">
                                    Supports JPG, PNG, WebP or PDF (Take screenshot from your banking app)
                                  </p>
                                </div>
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-neutral-600 bg-white px-2.5 py-1 rounded-full border border-neutral-200 mt-1 shadow-2xs">
                                  <Camera size={11} /> Select from Gallery or Camera
                                </span>
                              </div>
                            ) : (
                              <div className="p-3.5 rounded-2xl bg-white border border-neutral-200 shadow-xs space-y-3">
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                                    <CheckCircle2 size={16} className="text-emerald-600" />
                                    <span>{isUploadingReceipt ? 'Uploading receipt...' : 'Receipt Screenshot Ready'}</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReceiptFile(null);
                                      setReceiptPreview(null);
                                      setReceiptUrl(null);
                                      if (fileInputRef.current) fileInputRef.current.value = '';
                                    }}
                                    className="p-1.5 hover:bg-neutral-100 rounded-lg text-neutral-400 hover:text-neutral-700 transition-colors"
                                    title="Remove Screenshot"
                                  >
                                    <X size={15} />
                                  </button>
                                </div>

                                <div className="flex gap-3 items-center">
                                  {/* Thumbnail Preview */}
                                  <div className="relative w-20 h-24 rounded-xl overflow-hidden border border-neutral-200 bg-neutral-100 shrink-0 shadow-2xs">
                                    <img
                                      src={receiptPreview}
                                      alt="Payment Screenshot Preview"
                                      className="w-full h-full object-cover"
                                    />
                                    {isUploadingReceipt && (
                                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-white text-[10px] font-semibold">
                                        Uploading...
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-semibold text-neutral-900 truncate">
                                      {receiptFile?.name || 'Payment Receipt'}
                                    </p>
                                    <p className="text-[11px] text-neutral-500">
                                      {receiptFile?.size ? `${(receiptFile.size / 1024).toFixed(1)} KB` : 'Verified attachment'}
                                    </p>
                                    {receiptUrl && (
                                      <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md mt-1 border border-emerald-200/50">
                                        ✓ Uploaded & verified
                                      </span>
                                    )}
                                    <div className="mt-2">
                                      <button
                                        type="button"
                                        onClick={() => fileInputRef.current?.click()}
                                        className="text-[11px] text-neutral-600 hover:text-neutral-900 underline font-medium"
                                      >
                                        Change image
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            )}

                            {receiptError && (
                              <div className="mt-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                                <AlertCircle size={14} className="shrink-0 text-rose-600" />
                                <span>{receiptError}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </label>
                  </div>

                  <div className="pt-5 border-t border-neutral-100 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setCurrentStep('delivery')}
                      className="text-xs text-neutral-500 hover:text-neutral-900"
                    >
                      ← Back to Delivery
                    </button>
                    <button
                      type="button"
                      onClick={handleNextFromPayment}
                      className="py-3.5 px-6 rounded-lg bg-ink text-white text-[14px] font-semibold flex items-center gap-2 hover:bg-neutral-800 transition-colors cursor-pointer"
                    >
                      <span>Review Order</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 4: REVIEW & PLACE ORDER */}
              {currentStep === 'review' && (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-lg text-neutral-900 font-semibold">
                      4. Review & Confirm
                    </h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Verify your details before placing the order.
                    </p>
                  </div>

                  {/* Summary Box */}
                  <div className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200 space-y-3 text-xs">
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="text-neutral-400 block text-[10px] uppercase font-semibold">
                          Delivering To:
                        </span>
                        <p className="font-semibold text-neutral-900">
                          {formValues.firstName} {formValues.lastName}
                        </p>
                        <p className="text-neutral-600">{formValues.address}</p>
                        <p className="text-neutral-600">{formValues.city}, Pakistan</p>
                        {deliveryLocation && (
                          <a
                            href={mapsLink(deliveryLocation)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-ink font-semibold underline underline-offset-2 mt-0.5"
                          >
                            <MapPin size={12} className="text-success" /> Pinned location
                          </a>
                        )}
                        <p className="text-neutral-600">{formValues.phone}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCurrentStep('delivery')}
                        className="text-amber-800 font-semibold hover:underline text-xs"
                      >
                        Edit
                      </button>
                    </div>

                    <div className="pt-2 border-t border-neutral-200 flex justify-between items-start">
                      <div>
                        <span className="text-neutral-400 block text-[10px] uppercase font-semibold">
                          Payment Method:
                        </span>
                        <p className="font-semibold text-neutral-900">
                          {formValues.paymentMethod === 'card'
                            ? 'Debit / Credit Card'
                            : 'Direct Bank Transfer / Raast (IBFT)'}
                        </p>
                        {formValues.transactionRef && (
                          <p className="text-[11px] text-neutral-500 font-mono mt-0.5">
                            Ref: {formValues.transactionRef}
                          </p>
                        )}
                        {formValues.paymentMethod === 'bank_transfer' && (
                          <div className="mt-2.5 space-y-2">
                            {receiptPreview || receiptUrl ? (
                              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
                                <div className="flex items-center justify-between mb-2">
                                  <span className="font-semibold text-emerald-900 flex items-center gap-1.5 text-[11px]">
                                    <CheckCircle2 size={13} className="text-emerald-600" />
                                    <span>Payment Screenshot Attached</span>
                                  </span>
                                  <span className="text-[10px] text-emerald-800 bg-white px-2 py-0.5 rounded-full border border-emerald-200 font-medium">
                                    Verified
                                  </span>
                                </div>
                                <div className="flex items-center gap-2.5">
                                  <div className="w-12 h-14 rounded-lg overflow-hidden border border-emerald-300/80 bg-white shrink-0 shadow-2xs">
                                    <img
                                      src={receiptPreview || receiptUrl || ''}
                                      alt="Payment Screenshot"
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1 text-[11px] text-neutral-600">
                                    <p className="font-medium text-neutral-900 truncate">
                                      {receiptFile?.name || 'Bank Transfer Receipt'}
                                    </p>
                                    <p className="text-[10px] text-neutral-500">
                                      {receiptFile?.size ? `${(receiptFile.size / 1024).toFixed(1)} KB • ` : ''}
                                      Attached for order verification
                                    </p>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] flex items-center justify-between">
                                <span className="flex items-center gap-1.5">
                                  <AlertCircle size={13} className="text-rose-600" />
                                  <span>Missing payment screenshot.</span>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setCurrentStep('payment')}
                                  className="font-bold underline text-rose-800 text-[10px]"
                                >
                                  Attach Now
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setCurrentStep('payment')}
                        className="text-amber-800 font-semibold hover:underline text-xs"
                      >
                        Edit
                      </button>
                    </div>
                  </div>

                  {/* Optional Delivery Instructions */}
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Delivery Instructions (Optional)
                    </label>
                    <textarea
                      {...register('notes')}
                      rows={2}
                      placeholder="e.g. Ring bell twice, deliver after 3pm..."
                      className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-neutral-200 focus:outline-hidden focus:ring-2 focus:ring-neutral-900"
                    />
                  </div>

                  <div className="pt-4 border-t border-neutral-100 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setCurrentStep('payment')}
                      className="text-xs text-neutral-500 hover:text-neutral-900"
                    >
                      ← Back to Payment
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="py-4 px-8 rounded-lg bg-ink text-white text-[14px] font-semibold hover:bg-neutral-800 transition-all shadow-md disabled:opacity-50 cursor-pointer"
                    >
                      {formValues.paymentMethod === 'card'
                        ? (isSubmitting ? 'Opening Secure Payment...' : `Pay ${formatPrice(orderTotal)} by Card`)
                        : (isSubmitting ? 'Securing Order...' : `Confirm & Place Order • ${formatPrice(orderTotal)}`)}
                    </button>
                  </div>
                  {submitError && (
                    <p className="flex items-start gap-1.5 text-[11px] text-red-600 pt-2">
                      <AlertCircle size={13} className="mt-0.5 shrink-0" />
                      {submitError}
                    </p>
                  )}
                </div>
              )}
            </form>
          </div>

          {/* RIGHT: Order Summary Panel */}
          <div className="lg:col-span-5 mt-6 lg:mt-0 bg-white p-5 sm:p-6 rounded-2xl border border-neutral-200 shadow-xs space-y-4">
            <h3 className="text-base text-neutral-900 font-semibold">
              Items in Your Bag ({items.length})
            </h3>

            <div className="divide-y divide-neutral-100 max-h-72 overflow-y-auto pr-1">
              {items.map((item) => (
                <div key={item.id} className="py-3 flex gap-3 items-center">
                  <div className="relative w-12 h-14 rounded-lg overflow-hidden bg-neutral-100 border border-neutral-200 shrink-0">
                    <Image src={item.image} alt={item.name} fill className="object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-neutral-900 truncate">{item.name}</p>
                    <p className="text-[11px] text-neutral-500">
                      {cartItemOptionText(item)} · Qty {item.quantity}
                    </p>
                  </div>
                  <div className="text-xs font-bold text-neutral-900">
                    {formatPrice(item.price * item.quantity)}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-3 border-t border-neutral-100 text-xs text-neutral-600">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-semibold text-neutral-900">{formatPrice(subtotal)}</span>
              </div>
              {orderDiscount > 0 && (
                <div className="flex justify-between text-success">
                  <span>Discount ({quote.orderDiscountLabel})</span>
                  <span className="font-semibold">−{formatPrice(orderDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Shipping{!selectedCity ? ' (select your city)' : ''}</span>
                <span className="font-semibold text-neutral-900">
                  {shippingFee === 0 ? 'FREE' : formatPrice(shippingFee)}
                </span>
              </div>
              <div className="pt-2 border-t border-neutral-200 flex justify-between items-baseline text-sm">
                <span className="font-bold text-neutral-900">Total Payable</span>
                <span className="text-lg font-bold text-neutral-900">
                  {formatPrice(orderTotal)}
                </span>
              </div>
            </div>

            <div className="p-3 bg-neutral-50 rounded-xl text-[11px] text-neutral-600 flex items-center gap-2 border border-neutral-100">
              <ShieldCheck size={16} className="text-neutral-700 shrink-0" />
              <span>Lifetime returns and size exchanges.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
