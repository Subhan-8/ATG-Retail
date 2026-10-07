# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Al-Touheed Garments (ATG): a Windows desktop POS / inventory app (Electron 22 + React 18 + sql.js) plus a Next.js online storefront (`web/`) linked through Supabase. Production deployments exist, so every schema change must be additive.

> `README.md` and `PROJECT_ROADMAP.md` are stale (they mention better-sqlite3 and Electron 28). Trust the code and this file over them.

---

## Commands

Desktop app (repo root):

```bash
npm start                  # Vite (port 5174, strictPort) + Electron via concurrently
npm run dev                # Vite only: IPC calls fail, useful only for CSS/markup work
npm run electron           # Electron alone; waits for http://localhost:5174
npm run build              # Vite production build → dist/
npm run package            # vite build + electron-builder → release/ (NSIS + portable .exe)
npm run package:portable   # portable .exe only
```

Storefront (`web/`, a separate npm project):

```bash
cd web && npm run dev      # next dev
cd web && npm run build
cd web && npm run lint     # the only linter in the repo
```

There are no tests and no type-checking for the desktop app. Main-process changes need a full `npm start` restart; Vite HMR covers only the renderer.

The handler modules were cut out of the old monolithic `main.js`. Each one must `require` its own dependencies or have them injected as parameters; it does not inherit `main.js` scope. A missing import only fails at runtime, the first time that handler is called. After moving code between modules, run ESLint's `no-undef` rule over `electron/` (borrow `web/node_modules/.bin/eslint` with `--no-config-lookup` and a CommonJS config that enables only `no-undef`).

`web/package.json` sets `browserslist` to include `safari 15` and `ios_saf 15`. Next.js 16 defaults to Safari 16.4+, and its own router code then ships class `static {}` blocks that Safari 15 can't parse, which breaks all interactivity on iPhones stuck on iOS 15 (6s, 7). Don't remove it. After changing client code, check `.next/static` for `static{` or regex lookbehind `(?<`.

**Storefront design and content rules:**
- **Design tokens** live in `web/src/app/globals.css` (`@theme`): `canvas`, `surface`, `ink`, `ink-soft`, `muted`, `line`, `line-strong`, `accent`. The type is Inter only, and the look is minimal and photo-led. Don't reintroduce hex colours, serif headings, or `slate-`/`stone-` mixes.
- **Honesty:**
  - No invented content: discounts or "was" prices, ratings, review counts, fabric or certification claims, promo codes, or offers.
  - The only confirmed promise is lifetime returns.
  - Delivery charges, bank details and contact details come only from desktop Store Settings via `useStoreSettings()`.
  - **Delivery pricing is `quoteDelivery()` in `lib/delivery.ts` everywhere:** checkout, and server-side Safepay pricing.
    - Inputs: a default rule (`delivery_charges`, `free_delivery_threshold`) plus `city_delivery_rules` (jsonb, `supabase/migrations/city_delivery.sql`). Each rule can set always-free delivery, its own charge or free-delivery amount, and a discount of type `delivery_rs`, `order_pct` or `order_rs`.
    - A city's offer appears only once that city is chosen. The checkout city has no default (it used to default to Lahore).
    - The bag and product page say delivery is "at checkout" whenever city offers exist.
    - Express is a flat `EXPRESS_DELIVERY_FEE` and ignores offers.
    - The city list exists in both `CHECKOUT_CITIES` and the desktop `StoreSettings.jsx`; keep them in sync.
    - Orders carry `delivery_fee` and `discount_amount`. `processWebOrderToSale` uses them as `misc_charges` and `discount` when they add up to the total.
  - The defaults in `lib/store-settings.ts` are blank on purpose. With no bank details saved, checkout shows "bank transfer unavailable" rather than a placeholder account.
- **Hydration:** UI rendered from the persisted bag or wishlist (counts, hearts, cart and checkout pages) must wait for `useHydrated()`, or React hydration fails.
- **Bottom bars:** `MobileBottomNav` hides on `/product`, `/cart` and `/checkout`, which have their own bottom action bars.
- **Category filter:** derived from the desktop category in `lib/product-style.ts`. `H/S` means Summer, `WTR` means Winter and `F/S` means Full sleeves. Only categories present in stock are offered.
- **WhatsApp sales agent catalog:** the agent (separate repo `D:\projects\MCP\Whatsapp AI`) reads `agent_catalog`, a flat table maintained by Postgres triggers on `products` and `product_variants` (`supabase/migrations/agent_catalog.sql`).
  - Each row is one live product with only its photo'd variants, plus name, link and photos built like the website does. Realtime is enabled on it.
  - If you change how the website names, links or filters products, mirror it in `refresh_agent_catalog()`.
- **Only variants with their own photo are sold online**, and only live products are shown.
  - Desktop: `syncSingleProduct` pushes only those variants, and marks a live product with none `is_live: false` in its `image_url` JSON. "Sync all" runs `syncSingleProduct` for live products. It used to re-send every product without photos, which wiped them on the website.
  - Website: `mapSupabaseToProduct` drops variants without an own image, and `getLiveProducts`/`getLiveProductBySlug` require `isLive`.
  - `/api/orders/reserve` refuses items whose variant isn't on the website.
- **Variant photos:** `ProductVariant.imageUrl` is the variant's own uploaded photo, or `null`; consumers fall back to `product.images[0]`. Photos owned only by sold-out variants are removed by `visibleImages()` in `lib/product-images.ts`, both server-side (`mapSupabaseToProduct`) and live (`useLiveProduct`).
- **Stock counts** (e.g. "only N left") must never be shown to customers.
- **Accounts:** customer accounts don't exist. `/login`, `/signup` and `/forgot-password` show an "accounts coming soon" notice.

`web/AGENTS.md` (imported by `web/CLAUDE.md`) says that Next.js 16 has breaking changes compared with older versions. **Before writing Next.js code, read the relevant guide in `web/node_modules/next/dist/docs/`.**

---

## Architecture

### Processes and modules

| Piece | Location | Role |
|-------|----------|------|
| Main entry | `electron/main.js` (~830 lines) | App init, DB load/save/hot-reload, IPC monkey-patch, network mode, window/menu, cloud web-order loop, handler registration |
| IPC handlers | `electron/ipc/handlers/*.js` | One module per domain (products, purchases, sales, stock, reports, users, settings, printers, backup, network) |
| Schema | `electron/database/schema.js` | `runMigrations(db)`: all `CREATE TABLE` / `PRAGMA table_info` + `ALTER TABLE` migrations |
| LAN server | `electron/server/api-server.js`, `client-proxy.js` | Express on port 3001 plus the client-mode HTTP proxy |
| Cloud sync | `electron/cloud-sync.js` | Supabase: pushes products/stock, imports web orders as sales, handles stock reservations, sends emails |
| WhatsApp | `electron/whatsapp-bridge.js` | `whatsapp-web.js` client; registers its own `whatsapp-web-*` handlers |
| Renderer | `src/App.jsx`, `src/components/`, `src/context/DataContext.jsx` | All UI |
| Storefront | `web/` | Next.js 16 / React 19 / Tailwind 4 / zustand. API routes live in `web/src/app/api/` (orders, orders/reserve, orders/expire, products, stock, store-settings, upload-receipt, geocode, payments/safepay/*) |
| Supabase SQL | `supabase/migrations/*.sql` | Run manually in the Supabase SQL editor. There is no migration runner. |

**Dead code warning:** `electron/database/index.js`, `electron/ipc/registry.js` and `electron/server/channels.js` are extracted copies that **nothing `require`s**. `main.js` still defines its own `loadDatabaseFromFile`, `syncDatabaseFromDisk`, `saveDatabase`, `LOCAL_CHANNELS`, `WRITE_EVENTS`, `broadcastChange` and the IPC patch. Edit the copies in `main.js`, or finish the migration properly. Do not edit only the unused files.

### Handler registration and `dbProxy`

Handler modules export a function that `main.js` calls inside `app.whenReady()`:

```js
require('./ipc/handlers/sales')(ipcMain, dbProxy, saveDatabase);
```

`dbProxy` is a `Proxy` that forwards to the module-level `db` each time it is accessed. This matters because `syncDatabaseFromDisk()` and restore **replace** `db` with a new `SQL.Database`. Handlers must use the injected `db` (the proxy) and must never cache a raw database reference. A `db.prepare()` statement must not outlive a single handler call.

### IPC monkey-patch (main.js, before any handler registration)

`ipcMain.handle` is replaced so that every handler registered afterwards:
1. is recorded in `ipcHandlerFunctions` (the Express server uses this map to dispatch);
2. in **client mode**, for channels not in `LOCAL_CHANNELS`, forwards the call over HTTP to the server PC (`proxyToServer`) and does not run locally;
3. otherwise runs `syncDatabaseFromDisk()` first, then the handler, then `broadcastChange()` for each event type listed in `WRITE_EVENTS[channel]`.

Rules:
- Never register a handler before the patch. Never call `syncDatabaseFromDisk()` inside a handler.
- New **mutation** channel: add it to `WRITE_EVENTS` in `main.js`. Otherwise other PCs won't refresh.
- New channel that needs local hardware, the local BrowserWindow, or this PC's own electron-store config: add it to `LOCAL_CHANNELS` in `main.js`.
- A handler module `require`d at import time, rather than inside `whenReady()` after the patch, bypasses all of this.

### Network mode (multi-PC)

`store.get('networkMode')` is either `'server'` (the default) or `'client'`, and it is read once at startup. Changing it requires `relaunch-app`.
- **Server:** owns the SQLite file. It starts Express on `0.0.0.0:3001` and adds a Windows firewall rule. Requests are authenticated with the `x-network-token` header, which must equal `store.networkToken` (auto-generated on first run). It exposes `POST /api/ipc/:channel` (a generic IPC bridge), `GET /api/events` (SSE) and `GET /api/ping`. It also runs WhatsApp and the cloud web-order loop.
- **Client:** proxies data channels to the server with an 8s timeout. WhatsApp channels are registered as `null` stubs, so the real engine runs only on the server.
- **Renderer refresh:** `DataContext` opens an `EventSource` to `/api/events`. Components call `useDataVersion('sales' | 'stock' | 'purchases' | 'products' | 'users')` and re-fetch when the number changes.

Separately, multiple RDP sessions on one machine share the same DB file. `syncDatabaseFromDisk()` compares the file's mtime to `lastDbLoadTime` and reloads when another process has written to it.

### Cloud / web orders (server mode only)

Set up in `app.whenReady()` in `main.js`:
- On startup it runs `syncPendingWebOrders`. After that, `startRealtimeOrderListener` (Supabase realtime) and a 30s `setInterval` (`checkExpiredReservations` and `syncPendingWebOrders`) keep running.
- **Web orders on the desktop (Web Orders page, `src/components/WebOrders.jsx` + `electron/ipc/handlers/web-orders.js`):**
  - A placed order is imported by `processWebOrderToSale` as a `sales` row with `web_order_number`, `invoice_no` = the order number (`ATG-12`; it never takes a sale invoice number, because `get-next-sale-invoice` only reads numeric invoice_no values), `web_status = 'pending'` and `web_details` (JSON: address, city, locationUrl, email, payment info).
  - **Pending:** its `sale_items` hold the stock. It is not in Sales History (`get-all-sales` excludes `web_order_number IS NOT NULL`) or reports. The shop gets a full-details email (`sendShopOrderEmail(order, 'new')` in `settings.js`, via `notifyNewWebOrder` in `main.js`).
  - **Confirm** (`confirm-web-order`): `web_status = 'confirmed'`, `sale_date` = today (so it counts in today's reports), the customer gets the code (`sendOrderConfirmation`), the shop gets a "confirmed" email, and Supabase `order_status` becomes `'confirmed'`.
  - **Cancel** (`cancel-web-order`): `sale_items` are moved into `cancelled_items` (JSON) and deleted, which is what returns the stock. Website stock is then pushed, and Supabase `order_status` becomes `'cancelled'`. Cancelling is refused while a sales return exists for the order. The customer is not messaged.
  - **Reports:** every sales query in `reports.js` filters `COALESCE(web_status, 'confirmed') = 'confirmed'` (in-store sales have NULL). Any new report query on `sales` must do the same.
  - Never delete a web order's `sales` row. It is what stops the 30s `syncPendingWebOrders` from importing the order again.
  - The migration backfills older web orders: `web_order_number` is taken from their notes, and they are marked `'confirmed'`, since they were already counted. Those keep their old numeric invoice numbers.
  - Permission: `manage_web_orders` (Confirm/Cancel). `view_sales` alone can only view.
  - **Website-sent alerts (work with the desktop off):**
    - The reserve, orders and Safepay-create routes, plus `markCardOrderPaid`, call `sendShopAlert()` in `web/src/lib/shop-alerts.ts` inside `after()`. It sends 'hold' and 'order' alerts as an SMTP email with the variant photos and screenshot as pictures, plus a CallMeBot WhatsApp (text, photos as links).
    - Credentials live in the private table `shop_notify_settings` (RLS on, no policies; `supabase/migrations/shop_notifications.sql`). They are pushed by `pushShopNotifySettings()` in `settings.js` on Email/WhatsApp settings save and at server-mode startup.
    - The routes write `web_orders.web_alerts`. The desktop then skips those channels: the hold alert in `handleStockReservation`, and the new-order alert via `notifyShopOrder(..., { skip })`.
    - "Confirmed" and "checkout ended" alerts stay desktop-only.
    - The CallMeBot free WhatsApp API is "personal use" only and sometimes full (no new sign-ups).
  - **Shop alerts:** every shop email (checkout started, checkout ended without an order, new order, confirmed) has a WhatsApp twin from `sendShopWhatsapp()` in `electron/shop-alerts.js`. It goes to WhatsApp Settings → "Web Order Alerts To" (`whatsappSettings.orderAlertNumbers`), independent of the invoice `enabled` toggle. "Checkout ended" fires once, on the local active → expired change: either `handleStockReservationExpiry` (`getRowsModified() > 0`) or `checkExpiredReservations`.
  - `handleStockReservation` won't re-create a hold that already ended unless the cloud order's `created_at` is newer (a genuine retry). Without that check, the 30s re-sync racing the expiry check re-held released stock and re-sent the alerts.
- During bank-transfer checkout (`order_status === 'reserved'` / `payment_status === 'checkout_initiated'`), the app writes a **20-minute hold** to the `stock_reservations` table. The status changes `active` → `confirmed` or `expired`.
  - The hold runs 20 minutes from the cloud order's `created_at` (when the customer started checkout), not from when the desktop heard about it. A hold that has already run out (e.g. the PC was offline) is inserted as `'expired'` (so the guard above skips it), released online by `releaseCloudHold()`, and sends no alerts.
  - `releaseCloudHold()` (used by `checkExpiredReservations` too) moves the cloud order `reserved` → `expired` and re-sends the items' exact stock with `syncStockInstant`. If Supabase can't be reached, the "checkout ended" alert still goes out and the release is queued (`hold_release`).
- **Offline catch-up queue (`cloud_outbox` table, `runCloudCatchUp()` in `cloud-sync.js`):**
  - Every website write that fails is recorded with `queueCloudWork(db, kind, key, payload, error)` (one row per kind+key) and cleared with `clearCloudWork` on success. Kinds: `stock` (item code), `product` (product id), `order_status` (order no.; payloads merge, so status + confirmation code both survive), `media_remove`, `hold_release`, and `customer_code` (sale id, `{ only: ['email'|'whatsapp'] }`, registered in `main.js` with `registerCloudQueueHandler`; it resends the customer's confirmation code through `sendOrderConfirmation(order, { only })`).
  - supabase-js reports network failures as `{ error }` and does not throw, so check `error` on every write; `syncStockInstant` and `syncSingleProduct` do, and return `false` on failure.
  - `main.js` (server mode) runs a pass 15 s after start and then every 60 s, with `dbProxy`. Each pass checks Supabase reachability first. On reconnect (and the first pass) it runs `onReconnect` (imports website orders/holds placed meanwhile) **before** re-sending the stock of every live product in batches of 25, then retries due rows. Failed retries back off 1, 2, 4 … 60 min; after 40 attempts a row counts as "failing".
  - `setCloudQueueSaver(saveDatabase)` saves queue changes made in the background (debounced 1.5 s).
  - `get-cloud-status` returns `{ online, lastOnlineAt, lastError, pending, failing }` for the sidebar pill in `App.jsx` (polled every 20 s; client PCs see the server's status).
  - Make Live returns `web: null` when the website couldn't be reached; `NewItemForm` then says it will go live automatically when the connection is back.
- **Stock clash on import:** after `processWebOrderToSale` inserts the items, `findStockConflicts()` checks for stock below zero (typically sold at the counter while the website still showed it). Conflicts are saved in `web_details.stockConflicts`, returned as `result.stockConflicts`, alerted to the shop by email + WhatsApp (`notifyStockConflict`, always, regardless of `web_alerts`), and shown on the Web Orders list (⚠️ Stock clash), in the details modal and in the Confirm dialog.
- **Sale-page scan alert:** `find-item-by-code` returns `web_activity`: active holds and `web_status = 'pending'` web orders for that code. `NewSale.jsx` (`alertWebActivity`, on scan and on code change) awaits the native `show-alert-dialog` (OK only; in `LOCAL_CHANNELS`) before its usual stock checks, which still block the item when nothing is free.
- Stock changes are pushed back to Supabase with `syncStockInstant(db, { itemCodes, productIds })` and `syncSingleProduct`. Handlers for purchases, stock and products receive these functions as injected dependencies.
- Supabase config comes from `store.cloudSettings`, with `DEFAULT_CLOUD_SETTINGS` in `cloud-sync.js` as the fallback. Products are published to the web only when `products.is_live = 1`. The web price is stored in `web_price` on products and variants.
- **Card payments (Safepay hosted checkout):** `web/src/lib/safepay.ts` mirrors `@sfpy/node-sdk` v3 (the SDK isn't installed).
  - `POST /api/payments/safepay/create` prices the cart **server-side**. It then creates the web order as `order_status 'reserved'`, holding stock like bank transfer does, with the tracker stored in `web_orders.payment_tracker`, and returns Safepay's checkout URL.
  - `/return` (signed redirect: HMAC-SHA256 of the tracker with the shared secret) and `/webhook` (`x-sfpy-signature`, HMAC-SHA512) both call `markCardOrderPaid` in `lib/order-holds.ts`. It is idempotent: it moves the order from `reserved` to `pending`/`paid`, and only then does the desktop import it as a sale.
  - `/api/orders` rejects anything that isn't bank transfer. Never let the client mark an order paid.
  - The init amount is in **rupees**.
  - The card option is shown only when `NEXT_PUBLIC_CARD_PAYMENTS_ENABLED=true`.
  - Needs `supabase/migrations/safepay_card_payments.sql`.
- **Website order numbers:** `ATG-1`, `ATG-2`, … are issued **server-side only** by `allocateOrderNumber()` in `web/src/lib/order-number.ts`.
  - It calls the Supabase function `next_web_order_number()`, a sequence that skips numbers already taken (`supabase/migrations/web_order_numbers.sql`).
  - The reserve, orders and Safepay-create routes ignore numbers made up by the browser.
  - If the function is missing, it falls back to a random `ATG-XXXXXX`.
  - On the desktop, never match order numbers with a bare `LIKE '%ATG-1%'` (it also matches ATG-12, ATG-133158). `processWebOrderToSale`'s duplicate check confirms the match ends at a non-digit.
- **Order confirmation codes:** `electron/order-code.js`.
  - When `processWebOrderToSale` imports the order, it builds the code from day (2) + the digits of the **order number** (ATG-53 → 53) + month (2), shuffled by a per-shop secret. Older orders used their numeric invoice number instead. The shuffle is keyed per length, so the code is 4 + the number of digits long (53 → 6 digits, 1234 → 8). It is saved at import but only sent to the customer when the shop confirms.
  - The code is saved in `sales.order_code` and copied to `web_orders.confirmation_code`.
  - The secret lives in the DB table `app_settings` (`order_code_secret`), so it travels with backups. Never regenerate it, or every code issued so far stops verifying.
  - `confirm-web-order` calls `sendOrderConfirmation` (in `settings.js`) to email and WhatsApp the **customer**.
  - Web Orders → **Verify Code** uses the `decode-order-code` IPC. It looks up the exact saved `order_code` first, so every code ever issued verifies. Otherwise it decodes the code and matches `ATG-<n>` or invoice `<n>`.
  - Codes issued earlier in the 20-digit format (invoice + YYYYMMDDHHmm + 2 check digits) still decode.
- **Live stock on the storefront:** `web/src/components/common/LiveStockSync.tsx` is mounted in the root layout.
  - It subscribes to Supabase Realtime `product_variants` UPDATEs and polls `/api/stock?codes=` every 20s for items in the cart. Both feed `useLiveStockStore`.
  - `useLiveProduct()` overlays that live stock on server-rendered products.
  - `useCartStore.reconcileStock()` drops or clamps cart lines and raises notices. It adds back the shopper's own `reservation` quantities so their own hold isn't mistaken for a sale.
  - Realtime needs `supabase/migrations/live_stock_realtime.sql` to have been applied.
- **Delivery location pin:** after typing the address, "Pin Location" opens `web/src/components/checkout/LocationPicker.tsx`, and the customer must confirm the spot before reaching payment.
  - It runs Leaflet with OpenStreetMap tiles. The pin is fixed in the centre and the map moves under it. Leaflet needs `window`, so the checkout loads it with `next/dynamic` (`ssr: false`), and a failed chunk load falls back to "Continue without pin". Confirm stays disabled below zoom 15.
  - The starting spot comes from `/api/geocode` (Nominatim, free). Its policy allows at most 1 request/second, requires an identifying User-Agent and forbids search-as-you-type, so the route spaces calls and caches results. Never call Nominatim from the browser or per keystroke.
  - The pin is tied to the address it was placed for: editing the address asks for it again.
  - It is sent as `deliveryLocation` to reserve, orders and Safepay-create, and saved in `web_orders.delivery_lat/lng` via `writeWithLocation()` (`lib/delivery-location.ts`). Until `supabase/migrations/delivery_location.sql` is run, that helper retries without the columns and appends ` | Location: <maps link>` to `shipping_address`.
  - On the desktop, `webOrderLocation()` in `cloud-sync.js` reads either form and adds `| Location: <link>` to the sale notes. `WebOrderDetailsModal` parses it for "Open in Maps" / "Copy Map Link" and prints a QR on the packing slip.
- The storefront reads `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`. The root `.env` is shipped inside the installer via `extraFiles`.

### Renderer security model

`nodeIntegration: true`, `contextIsolation: false`, no preload. Components do `const { ipcRenderer } = window.require('electron')`. That is 27 files, including `DataContext`. The exception is `PaymentModal.jsx`, which is pure React with no IPC; keep it that way. Enabling `contextIsolation` would break every component.

Electron intercepts `Ctrl+P/S/B/R/W` in `before-input-event` and re-dispatches them as `global-keyboard-shortcut` IPC events. This prevents Chromium's native print and save dialogs, which crash the app. Use the `show-confirm-dialog` IPC instead of `window.confirm`, because a renderer-side confirm breaks input focus.

---

## Database

`sql.js` is SQLite compiled to WebAssembly and runs fully in memory. `saveDatabase()` writes `db.export()` to disk and then copies it to the paired USB drive.

| Path | Contents |
|------|----------|
| `C:\ProgramData\al-touheed-garments\altouheed.db` | Live DB (shared by all Windows users) |
| `C:\ProgramData\al-touheed-garments\config.json` | electron-store: networkMode, networkToken, serverAddress, cloudSettings, backup/email/WhatsApp settings, system_id |
| `C:\ProgramData\al-touheed-garments\photos\` | Product photos (absolute paths stored in DB) |
| `<USB>\ATG_Backup\altouheed.db`, `daily\altouheed_YYYY-MM-DD.db`, `.atg_system_id` | Live backup, 30-day snapshots, pairing file |

Safety flags in `main.js` (don't remove them):
- `isRestoring` pauses hot-reload and USB backup while a restore runs.
- `dbWasJustCreated` stops a blank DB from a fresh install from overwriting a real USB backup.
- `isDatabaseBlank()` does the same.

### Migrations

Migrations live only in `runMigrations()` in `electron/database/schema.js` and run on every startup. They use the `PRAGMA table_info` check followed by a conditional `ALTER TABLE`. Never drop or rename anything, and add a backfill `UPDATE` where it is needed. Two legacy inline migrations still sit inside handlers (`sales.js` around line 384, `purchases.js` around line 324, both `user_id`). Do not add more.

### Product photos and videos

- **Local files** (in `<shared>/photos`) are written by `electron/media-files.js`, named by a **hash of the content**: `product_<id>_<hash>.<ext>`, `variant_<id>_<label>_<hash>.<ext>`, and gallery files in `photos/media/<id>_<hash>.<ext>`.
  - Re-saving the same photo reuses the file. Older timestamped duplicates from before this change are still on disk.
  - The real image type is sniffed from the first bytes, because the form has always sent photos labelled `image/png`.
- **Paths:** `products.photo_path` holds the main photo and `product_variants.photo_path` the variant photo.
- **Gallery** (New Item → "More photos & videos"): stored in the `product_media` table (`kind`, `file_name`, `position`, `cloud_url`), up to 20 items per product.
  - Limits: photos up to 15 MB, videos (MP4/MOV/WEBM) up to 50 MB.
  - IPC: `get-product-media` and `save-product-media`. Client PCs send file contents rather than paths, and the proxy timeout for that channel is 180 s.
  - The app window shows local gallery files through the `atg-media://local/<file>` protocol registered in `main.js`; it serves `photos/media` only.
- **Supabase Storage** (bucket `product-images`, public):
  - `uploadProductPhoto` uses content-hash names and skips objects that already exist (HEAD check).
  - Gallery files go to `media/<productId>/<file>`, uploaded once, with the URL cached in `product_media.cloud_url`. `removeCloudMedia` deletes removed ones.
  - The product's `image_url` JSON is `{ name, main, variants: {label: url}, gallery: [{type, url}], is_live }`.
  - The website (`mapSupabaseToProduct`) puts gallery photos after the main photo and `Product.videos` at the end of the gallery. `agent_catalog` gets the same photos plus a `videos` column.

### `item_code`

`item_code = product.item_no + variant.label`, for example `10` + `A` → `10A`. It is the key that links variants, purchases, sales, returns, adjustments and reservations. Always normalise it with `String(x).trim().toUpperCase()` in JS or compare with `COLLATE NOCASE` in SQL. `product_variants.item_code` is indexed but not unique. The placeholder item `N` (item_no `'N'`, empty label) represents free-text sale lines. It is re-created at startup, and `NewSale.jsx` and `get-sale-items` check for it.

### Stock formula (computed, never stored)

```
stock = Σ purchase_items (only purchases.is_posted = 1)
      − Σ purchase_return_items − Σ sale_items
      + Σ sales_return_items + Σ stock_adjustments.adjustment_qty
      − Σ active, unexpired stock_reservations (web checkout holds)
```

Reservations are subtracted in `find-item-by-code` and in `save-sale` (its `findReservationConflicts` refuses to sell held stock). They are also subtracted in the cloud pushes (`getLiveStockMap` and `syncStockInstant`), so a desktop sync can't release a website hold. `stock_reservations.expires_at` is a **UTC ISO string**. Compare it with `datetime('now')`, never `datetime('now','localtime')`: in PKT the local form makes every hold look 5 hours expired.

This formula is implemented in several places. If you change it, change all of them:
- `stock.js`: `get-stock-levels`, `get-stock-levels-chunked`
- `sales.js`: `find-item-by-code`, `get-sale-items`
- `reports.js`: `get-stock-report`
- `cloud-sync.js`: `getLiveStockMap` (the stock that gets pushed to the web)

Only purchases have a posting gate. All other transaction types affect stock immediately.

### Query forms

You'll find three forms:
- `db.exec(sql[, params])`, which returns `[{columns, values}]` or `[]`
- `db.prepare` + `bind` + `step` + `getAsObject`, which **must** be followed by `.free()`
- `db.run(sql, params)` for writes

Use `prepare` for anything with user input. `get-stock-levels-chunked` and `get-stock-report` interpolate DB-sourced item codes into `IN (...)`. Never interpolate user input.

---

## Domain conventions

- **Money:** whole PKR, wrapped in `Math.round()` before it is stored.
- **IPC return shapes:**
  - Mutations return `{ success: true }` or `{ success: false, error }`, plus extras such as `duplicate` or `saleId`.
  - Reads return raw data.
  - Every mutation calls `saveDatabase()`.
- **`sales.payment_method`** is a serialized string: `"Cash Received: 500, JazzCash (0312): 200"`. Legacy rows contain plain `"Cash"`.
  - It is built in `NewSale.jsx` and parsed separately in `get-daily-report`, `get-user-report` and `get-date-summary` (`reports.js`), plus the edit-mode load in `NewSale.jsx`.
  - Digital methods are detected by lowercase substring: `jazzcash`, `easypais`, `raast`, `transfer`, `bank`.
  - For a new method, add it to `PRESET_METHODS` in `PaymentModal.jsx` and to all of the parsers.
- **Permissions:** `users.permissions` is a JSON array string. `role === 'admin'` bypasses every check.
  - Checks are inline per component, using `hasPermission()` in `App.jsx` or `currentUser?.permissions?.includes(...)`.
  - `manage_returns` is a legacy permission that is treated as both `manage_sales_returns` and `manage_purchase_returns`.
  - `use_whatsapp` grants access through Ctrl+W only. The sidebar WhatsApp button is admin-only on purpose.
  - The `login` handler in `users.js` has a triple-fallback permission parse to cope with legacy double-encoded JSON. Do not simplify it.
- **Errors:** report them through component state (`setMessage('❌ …')`), never `alert()`. There are no React error boundaries.
- **localStorage** (per Windows profile):
  - `receiptSettings`: written by NewSale, read by Reports.
  - `savedAccountNumbers`: used by PaymentModal.
- **Shared CSS imports** (intentional):
  - SalesReturn and BarcodePrint → `NewSale.css`
  - BackupSettings and Reports → `UserManagement.css`
  - SalesReturnList and PurchaseReturnList → `PurchaseList.css`

  Reuse existing CSS files before creating new ones.

---

## Renderer navigation (`src/App.jsx`)

There is no router. `windowStack` is an array of `{ id, key, rootKey, ...props }`. The last entry is visible; the others stay mounted with `display:none`.
- `openWindow(key, props)`: `{ forceNewInstance: true }` appends a timestamp to the key. Edit props (`saleToEdit`, `purchaseToEdit`, `returnToEdit`, `editItemData`) are deduplicated by entity id, so opening the same entity again brings its existing window to the front instead of opening a second one.
- `WindowContent` (memoized) maps each tab key to its component with an `if` chain. If a key has no branch, it renders `Unknown Window`. Adding a tab means adding the import, the branch, and a permission-gated sidebar button.
- Full-screen roots: `['sale', 'sales-return', 'open-sales-return', 'sales']`. The self-managing tabs (`sale`, `sales-return`, `open-sales-return`) handle Ctrl+X themselves to guard unsaved changes.
- Shortcuts: Ctrl+X closes the top window, Ctrl+B opens a new sale, Ctrl+R opens an open sales return, Ctrl+W opens WhatsApp.
- `NewSale.jsx` is the core POS screen:
  - It keeps a draft row for barcode entry, and bumps `resetKey` to recreate the input.
  - A `paymentSubmitInProgress` ref guards against double submits.
  - The sale date is adjusted for the local timezone because of the PKT midnight issue.

---

## Platform assumptions

- Windows x64 only: `icacls`, `netsh`, NSIS installer (`perMachine`), hardcoded Chrome/Edge paths for WhatsApp.
- **Electron 22.** Don't use newer Electron APIs, especially the print APIs.
- On RDP and Windows 7, the GPU is disabled at startup.
- Phone numbers are Pakistani: `0300…` becomes `92300…@c.us`. Currency is PKR.
- USB drive letters are not auto-scanned, because scanning hangs on network drives. Re-pair the drive in Backup Settings.
- **Version:** `package.json` is the source of truth. The About dialog uses `app.getVersion()`. The sidebar footer in `App.jsx` (`<small>v…</small>`) is hardcoded and must be bumped by hand.
- `tmp_*.js` files in the root are ad-hoc scripts that inspect the DB file directly with Node. `web_old/` and `scratch/` are not part of the build.

## Log prefixes

`[MIGRATION]`, `[SYNC]` (hot-reload), `[BACKUP]`, `[NETWORK]`, `[CLOUD-SYNC]`, `[MAIN]`, `[WHATSAPP-BRIDGE]`, `[LOGIN]`, `[CRASH]` (the uncaught-exception net, which recreates the window), `[DEBUG]`, `[PRINT-RAW]`.
