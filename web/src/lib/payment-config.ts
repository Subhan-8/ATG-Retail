/**
 * Payment configuration for the storefront.
 *
 * Bank transfer details (bank, account, IBAN, Raast, WhatsApp) are NOT configured here:
 * they come from the desktop app's Store Settings via /api/store-settings, so the shop
 * can change them without a redeploy.
 */

/**
 * Card payments (Safepay) on/off switch for the whole storefront: checkout, header,
 * footer, product page and the /api/payments/safepay/create route all read this.
 * Off → card is shown as "Coming soon" and only Bank Transfer can be used.
 * Turn on with NEXT_PUBLIC_CARD_PAYMENTS_ENABLED="true" once the Safepay keys are set.
 */
export const CARD_PAYMENTS_ENABLED = process.env.NEXT_PUBLIC_CARD_PAYMENTS_ENABLED === 'true';
