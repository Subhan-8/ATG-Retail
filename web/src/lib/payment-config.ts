/**
 * Payment Configuration for Al-Touheed Garments E-Commerce Store
 *
 * Stores bank transfer credentials and online card payment gateway settings.
 * Values can be configured via environment variables in .env.local or customized here.
 */

export interface BankAccountConfig {
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  iban: string;
  raastId: string;
  branchName?: string;
  whatsappNumber: string;
  instructions: string;
}

export interface CardGatewayConfig {
  provider: 'safepay' | 'payfast' | 'stripe' | 'direct';
  environment: 'sandbox' | 'production';
  publicKey: string;
  merchantId?: string;
  isEnabled: boolean;
}

export const STORE_BANK_CONFIG: BankAccountConfig = {
  bankName: process.env.NEXT_PUBLIC_STORE_BANK_NAME || 'Meezan Bank Limited',
  accountTitle: process.env.NEXT_PUBLIC_STORE_ACCOUNT_TITLE || 'Al-Touheed Garments',
  accountNumber: process.env.NEXT_PUBLIC_STORE_ACCOUNT_NUMBER || '02010108923451',
  iban: process.env.NEXT_PUBLIC_STORE_IBAN || 'PK64MEZN0002010108923451',
  raastId: process.env.NEXT_PUBLIC_STORE_RAAST_ID || '03001234567',
  branchName: process.env.NEXT_PUBLIC_STORE_BRANCH || 'Main Market Branch, Lahore',
  whatsappNumber: process.env.NEXT_PUBLIC_STORE_WHATSAPP || '923001234567',
  instructions:
    'Transfer the payable amount to our bank account or Raast ID and send the payment transfer screenshot with your Order ID via WhatsApp within 24 hours to confirm your order. If the screenshot is not received within 24 hours, your order will automatically be rejected.',
};

/**
 * Card payments (Safepay) on/off switch for the whole storefront: checkout, header,
 * footer, product page and the /api/payments/safepay/create route all read this.
 * Off → card is shown as "Coming soon" and only Bank Transfer can be used.
 * Turn on with NEXT_PUBLIC_CARD_PAYMENTS_ENABLED="true" once the Safepay keys are set.
 */
export const CARD_PAYMENTS_ENABLED = process.env.NEXT_PUBLIC_CARD_PAYMENTS_ENABLED === 'true';

export const STORE_CARD_CONFIG: CardGatewayConfig = {
  provider: (process.env.NEXT_PUBLIC_CARD_GATEWAY_PROVIDER as any) || 'safepay',
  environment: (process.env.NEXT_PUBLIC_CARD_GATEWAY_ENV as any) || 'sandbox',
  publicKey: process.env.NEXT_PUBLIC_CARD_PUBLIC_KEY || '',
  merchantId: process.env.NEXT_PUBLIC_CARD_MERCHANT_ID || '',
  isEnabled: CARD_PAYMENTS_ENABLED,
};
