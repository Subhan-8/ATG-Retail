/**
 * Channel metadata: LOCAL_CHANNELS (always run on this PC) and
 * WRITE_EVENTS (channels that mutate data — trigger SSE broadcasts).
 */

// IPC channels that must always execute locally regardless of network mode.
const LOCAL_CHANNELS = new Set([
  'show-confirm-dialog',
  'select-backup-dir',
  'get-printers',
  'print-raw',
  'print-receipt',
  'print-barcodes-pdf',
  'get-backup-settings',
  'set-backup-path',
  'test-backup',
  'restore-from-backup',
  'generate-qr-code',
  'get-network-settings',
  'save-network-settings',
  'generate-network-token',
  'test-network-connection',
  'relaunch-app',
]);

// Channels that mutate data, mapped to the event type(s) they affect.
const WRITE_EVENTS = {
  'save-sale': ['sales', 'stock'],
  'update-sale': ['sales'],
  'delete-sale': ['sales', 'stock'],
  'save-purchase': ['purchases', 'stock'],
  'save-purchase-return': ['purchases', 'stock'],
  'delete-purchase-return': ['purchases', 'stock'],
  'save-sales-return': ['sales', 'stock'],
  'adjust-stock': ['stock'],
  'save-product': ['products'],
  'update-item': ['products'],
  'post-purchases': ['purchases', 'stock'],
  'post-sales-returns': ['sales'],
  'post-purchase-returns': ['purchases'],
  'register': ['users'],
  'update-user': ['users'],
  'delete-user': ['users'],
  'enroll-face': ['users'],
  'remove-face': ['users'],
  'set-face-required': ['users'],
  'save-bank-account': ['accounts'],
  'update-bank-account': ['accounts'],
  'delete-bank-account': ['accounts'],
  'add-account-transaction': ['accounts'],
  'delete-account-transaction': ['accounts'],
};

module.exports = { LOCAL_CHANNELS, WRITE_EVENTS };
