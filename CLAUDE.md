# CLAUDE.md — Al-Touheed Garments POS System

Internal documentation for AI coding agents and engineers. Every claim here is verified against the actual source code.

---

## Commands

```bash
npm start          # Vite dev server + Electron (concurrently)
npm run dev        # Vite-only, port 5173, no Electron — IPC calls will fail
npm run electron   # Electron alone, waits for Vite on :5173
npm run build      # Vite production build → dist/
npm run package    # vite build + electron-builder → release/*.exe
```

No lint, no test runner, no type-checking configured.

---

## Architecture

### Two-process model

| Process | File | Responsibility |
|---------|------|---------------|
| Main (Node.js) | `electron/main.js` (~4100 lines) | Database, all IPC handlers, backup, PDF, email, printing, WhatsApp |
| Renderer (React) | `src/App.jsx` + `src/components/` | All UI, window stack, auth state |
| WhatsApp engine | `electron/whatsapp-bridge.js` | `whatsapp-web.js` client lifecycle, registers its own IPC handlers |

**Critical invariant**: The renderer never touches SQLite directly. Every data operation uses `ipcRenderer.invoke('channel-name', payload)` in the renderer, handled by `ipcMain.handle('channel-name', fn)` in the main process.

### Security model

`createWindow()` sets `nodeIntegration: true` and `contextIsolation: false`. There is no preload script and no `contextBridge`/`window.electronAPI`. Components import ipcRenderer directly:

```js
const { ipcRenderer } = window.require('electron');
```

20 of 21 components do this at module scope. The only exception is `PaymentModal.jsx` — it is a pure React component with no IPC calls and no `window.require`. Do not add IPC to it without thinking through the pattern.

Enabling `contextIsolation: true` would break all 20 components that use `window.require`. Do not do it without a full migration plan.

### IPC monkey-patch (read before adding any IPC handler)

At `electron/main.js:638–644`, `ipcMain.handle` is replaced:

```js
const originalIpcHandle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = function(channel, listener) {
  originalIpcHandle(channel, async (event, ...args) => {
    syncDatabaseFromDisk();   // runs before EVERY registered handler
    return listener(event, ...args);
  });
};
```

`syncDatabaseFromDisk()` is called automatically before every IPC handler. This enables multi-session support (multiple Windows RDP users sharing the same DB file). **Any handler registered after line 644 gets this behavior for free.** Do not call `syncDatabaseFromDisk()` manually inside a handler — it would double-fire. Do not register any handler before this block.

---

## Database

### Engine

`sql.js` — SQLite compiled to WebAssembly. No native binary. The DB lives entirely in JavaScript memory during a session. `saveDatabase()` flushes it to disk.

### File locations

| Path | Contents |
|------|----------|
| `C:\ProgramData\al-touheed-garments\altouheed.db` | Live database |
| `C:\ProgramData\al-touheed-garments\photos\product_<id>_<ts>.png` | Product photos |
| `C:\ProgramData\al-touheed-garments\config.json` | electron-store settings (system_id, backupDrivePath, emailSettings, whatsappSettings, lastBackupTime, lastBackupStatus) |
| `%APPDATA%\<electron-app-name>\.wwebjs_auth\` | WhatsApp Web session (survives app upgrades) |
| `<USB>\ATG_Backup\altouheed.db` | USB live backup |
| `<USB>\ATG_Backup\daily\altouheed_YYYY-MM-DD.db` | USB daily snapshots (30-day rolling) |
| `<USB>\ATG_Backup\.atg_system_id` | System pairing file (prevents cross-machine backup overwrites) |

### Save lifecycle

1. Every mutation IPC handler ends with `saveDatabase()`
2. `saveDatabase()`: `db.export()` → `Buffer.from()` → `fs.writeFileSync()` to live path → updates `lastDbLoadTime` to prevent self-reload → copies to USB if drive is paired
3. `app.on('window-all-closed')` calls `saveDatabase()` as final flush before quit
4. `syncDatabaseFromDisk()` (called before every IPC): compares `fs.statSync().mtimeMs` to `lastDbLoadTime`; reloads in-memory DB if another process wrote to the file

**`isRestoring` flag** (`let isRestoring = false`): set to `true` at the start of `restore-from-backup`, cleared in both the success path and the `catch` block. During restoration, `saveDatabase()` skips the USB backup step to prevent overwriting the just-restored data. If the process crashes mid-restore the flag is stuck `true` until restart — not a data-loss risk but USB backups will skip until then.

**`dbWasJustCreated` flag** (`let dbWasJustCreated = false`): set `true` when `loadDatabaseFromFile()` finds no file on disk (new install). Cleared explicitly to `false` in `app.whenReady()` after `initDatabase()` completes. Prevents a blank in-memory DB from overwriting a real USB backup on first launch.

### Schema

```
products              — catalog; item_no TEXT UNIQUE NOT NULL
product_variants      — one row per size/variant; item_code TEXT (indexed, NOT unique-constrained)
purchases             — purchase headers; is_posted INTEGER (0=draft, 1=confirmed)
purchase_items        — line items per purchase
purchase_returns      — return headers; is_posted INTEGER
purchase_return_items — line items per return
sales                 — sale headers; payment_method TEXT (serialized split-payment string)
sale_items            — line items; profit stored at time of sale
sales_returns         — return headers; has is_posted column added via post-sales-returns but NO migration creates it
sales_return_items    — line items per sales return
users                 — bcrypt passwords, role TEXT, permissions TEXT (JSON array string)
companies             — autocomplete source for customer/supplier names
profit_sheet          — category+size → suggested margin percent and fixed RS value
stock_adjustments     — manual corrections by item_code
```

**`sales_returns.is_posted` warning**: the `post-sales-returns` IPC handler sets `is_posted = 1` on this table, but there is no `ALTER TABLE` migration in `initDatabase()` that adds the column. The `CREATE TABLE IF NOT EXISTS sales_returns` also does not include it. If `post-sales-returns` is called on a database created before this handler was added, it will error. This is an existing latent bug.

### The `item_code` key

`item_code` is the cross-table identifier for a specific product size/variant:

```
item_code = product.item_no + variant.label
```

Examples: item_no=`10`, label=`A` → `10A`. item_no=`10`, label=`B` → `10B`. The placeholder item has item_no=`N`, label=`''`, so item_code=`N`.

**Always uppercase.** Every query comparing item_code uses `COLLATE NOCASE` in SQL or `String(x).trim().toUpperCase()` in JS. `product_variants` has an index on `item_code` (`idx_variant_item_code`) but **no UNIQUE constraint** — duplicates can exist in the table if migration backfills produced them.

The placeholder item (item_no=`'N'`) is recreated/updated on every startup in `initDatabase()`. It represents free-text line items in sales (non-catalog items). The sentinel check `item.item_code.toUpperCase() === 'N'` appears throughout `NewSale.jsx` and `get-sale-items`.

### Stock formula

Stock is computed on-the-fly, never stored:

```
available_stock =
  SUM(purchase_items.quantity  WHERE purchases.is_posted = 1)
  - SUM(purchase_return_items.quantity)
  - SUM(sale_items.quantity)
  + SUM(sales_return_items.quantity)
  + SUM(stock_adjustments.adjustment_qty)
```

**`is_posted` is the gate for purchases only.** Sales, purchase returns, and sales returns affect stock immediately regardless of any posted flag.

This formula is implemented in five places — all must stay in sync:
1. `get-stock-levels` — bulk, full DB scan
2. `get-stock-levels-chunked` — paginated version
3. `find-item-by-code` — single-item inline subquery
4. `get-sale-items` — inline subquery (used when loading a sale for editing)
5. `get-stock-report` — summary totals only

### Schema migrations

All migrations live in `initDatabase()` and use `PRAGMA table_info(table)` to check for columns before `ALTER TABLE`:

```js
const columns = db.exec("PRAGMA table_info(products);");
const hasSku = columns[0].values.some((row) => row[1] === 'sku');
if (!hasSku) {
  db.run('ALTER TABLE products ADD COLUMN sku TEXT;');
}
```

There is no versioning. Migrations run on every startup and are idempotent. Never drop columns or tables.

**Anti-pattern already present**: two IPC handlers also contain inline migrations wrapped in `try/catch`:
- `save-sale` (line ~2671): `db.exec("ALTER TABLE sales ADD COLUMN user_id INTEGER")`
- `save-sales-return` (line ~1710): `db.exec("ALTER TABLE sales_returns ADD COLUMN user_id INTEGER")`

These are harmless (idempotent via catch) but wasteful. Do not add more inline migrations to IPC handlers — put them in `initDatabase()`.

### Three query forms

All three appear in `main.js`. Know which to use:

```js
// Form 1: db.exec() — no parameters (or with parameter array for simple cases)
// Returns: [] if no rows, or [{ columns: string[], values: any[][] }]
const result = db.exec('SELECT * FROM products ORDER BY id DESC');
// Also used with a positional param array (11 uses in codebase):
const r = db.exec('SELECT photo_path FROM products WHERE id = ?', [productId]);

// Form 2: db.prepare() — for complex parameterized queries, loops, or repeated execution
// Must always call .free() after use or WASM memory leaks
const stmt = db.prepare('SELECT * FROM products WHERE item_no = $no');
stmt.bind({ $no: itemNo });
const rows = [];
while (stmt.step()) rows.push(stmt.getAsObject());
stmt.free();

// Form 3: db.run() — for INSERT/UPDATE/DELETE (no return value needed)
db.run('UPDATE products SET sale_rate = ? WHERE id = ?', [rate, id]);
```

Standard result-to-object mapping (Form 1):
```js
const result = db.exec('SELECT * FROM products ORDER BY id DESC');
if (result.length === 0) return [];
const columns = result[0].columns;
return result[0].values.map(row => {
  const obj = {};
  columns.forEach((col, i) => obj[col] = row[i]);
  return obj;
});
```

**Prefer Form 2 (`db.prepare`) for queries involving user-supplied data or loops.** Form 1 with a param array is acceptable for simple single-value lookups.

---

## Payment Method String

`sales.payment_method` is a freeform serialized string, not a structured column. Two formats coexist in production data:

| Format | Example | When |
|--------|---------|------|
| New (split payments) | `"Cash Received: 500, JazzCash (0312): 200"` | Current |
| Legacy (plain text) | `"Cash"` or `"JazzCash"` | Pre-split-payment feature |

**How the string is built** (in `NewSale.jsx`):
```js
// PaymentModal returns: [{ method: 'Cash Received', accNo: '', amount: 500 }, { method: 'JazzCash', accNo: '0312', amount: 200 }]
const paymentMethodStr = payments.map(p => {
  const accStr = p.accNo ? ` (${p.accNo})` : '';
  return `${p.method}${accStr}: ${p.amount}`;
}).join(', ');
// → "Cash Received: 500, JazzCash (0312): 200"
```

**Preset method names** (from `PaymentModal.jsx`):
```js
const PRESET_METHODS = ['Cash Received', 'JazzCash', 'EasyPaisa', 'Raast', 'Bank Transfer'];
```

**How it is parsed** — three separate implementations, each slightly different:

| Location | Split strategy | Notes |
|----------|---------------|-------|
| `NewSale.jsx` (edit mode load) | `split(', ')` then `lastIndexOf(': ')` | Exact match, no trim |
| `get-daily-report` | `split(',')` then `lastIndexOf(':')` and `.trim()` | Handles leading space after comma |
| `get-user-report` | Same as daily report via `parsePayment()` helper | Copy of same logic |
| `get-date-summary` | Different — uses `GROUP_CONCAT` in SQL, then parses full string in JS | More fragile |

**Digital detection keywords** (used in report parsing to classify a payment as digital vs cash):
`jazzcash`, `easypais`, `raast`, `transfer`, `bank` — all lowercase substring matches.

If you add a new payment method, add its keyword to the detection logic in `get-daily-report`, `get-user-report`, and `get-date-summary`, and add it to `PRESET_METHODS` in `PaymentModal.jsx`.

---

## UI / Navigation

### Window stack

There is no React Router. `App.jsx` maintains a `windowStack` array where the last element is the active/visible window. All windows below the top are mounted in the DOM but `display: none`.

```js
// Stack entry shape:
{ id: 'window-1715000000000-423', key: 'sale-1715000000000', rootKey: 'sale', ...props }
//   ↑ unique instance ID         ↑ unique tab key             ↑ base type name

// Stack operations (all in App.jsx):
openWindow(key, props)       // push; handles forceNewInstance and deduplication
closeTopWindow()             // pop last entry
closeSpecificWindow(id, e)   // remove by ID (used by tab × buttons)
bringWindowToFront(id)       // move entry to end of array (makes it active)
```

**`forceNewInstance`**: pass `{ forceNewInstance: true }` to `openWindow` to create a new window even if one with the same key already exists. This appends `Date.now()` to the key: `'sale'` → `'sale-1715000000000'`.

**Edit-window deduplication**: if `props` contains an entity ID (`saleToEdit.id`, `purchaseToEdit.id`, `returnToEdit.id`, `editItemData.id`), `openWindow` checks if a window for that entity is already in the stack and calls `bringWindowToFront` instead of pushing. This applies to tabs: `sale`, `new-purchase`, `purchase-return`, `sales-return`, `new-item`.

### Full-screen vs panel mode

Both `App.jsx` and `WindowContent` check this set:
```js
['sale', 'sales-return', 'open-sales-return', 'sales']
```
Windows with `rootKey` in this set render without the sidebar overlay and take up the full `app-main-content` area.

### Window key → component routing

`WindowContent` (a `memo`-wrapped component in `App.jsx`) routes via a chain of `if (tabKey === '...')` checks. Complete list of current tab keys and their components:

| Tab key | Component |
|---------|-----------|
| `sale` | `NewSale` |
| `sales-return` | `SalesReturn` |
| `open-sales-return` | `SalesReturn` (with `isOpenReturn={true}`) |
| `sales` | `SalesList` |
| `new-item` | `NewItemForm` |
| `products` | `ProductList` |
| `product-details` | `ProductDetails` |
| `stock` | `StockList` |
| `new-purchase` | `NewPurchase` |
| `purchase-return` | `PurchaseReturn` |
| `purchase-return-list` | `PurchaseReturnList` |
| `purchases` | `PurchaseList` |
| `barcode-print` | `BarcodePrint` |
| `sales-list` | `SalesList` |
| `sales-return-list` | `SalesReturnList` |
| `email-settings` | `EmailSettings` |
| `whatsapp-settings` | `WhatsappSettings` |
| `users` | `UserManagement` |
| `reports` | `Reports` |
| `backup` | `BackupSettings` |

Adding a new tab requires a new branch in `WindowContent`. Omitting it silently renders `<div>Unknown Window</div>`.

### Global keyboard shortcuts

Registered in a `useEffect` in `App.jsx` that re-runs when `windowStack` changes:

| Shortcut | Action |
|----------|--------|
| `Ctrl+X` | Close top window (skipped for self-managing tabs) |
| `Ctrl+B` | Open new sale (`forceNewInstance`) |
| `Ctrl+R` | Open new open-sales-return (`forceNewInstance`) |
| `Ctrl+W` | Open WhatsApp settings |

Electron intercepts `Ctrl+P`, `Ctrl+S`, `Ctrl+B`, `Ctrl+R`, `Ctrl+W` at the native level (`before-input-event` in `createWindow()`) and re-dispatches them as `global-keyboard-shortcut` IPC events. This prevents Chromium's native print/save dialogs from crashing the app.

"Self-managing" tabs (`sale`, `sales-return`, `open-sales-return`) intercept `Ctrl+X` themselves (to show unsaved-changes guards) and call `e.preventDefault()`, so App.jsx's global handler skips them.

---

## Module Responsibilities

### `electron/main.js`

All business logic lives here. No sub-modules. Rough section layout (use `// ==================== ... ====================` comment markers to navigate):

- Lines 1–90: imports, single-instance lock, `sharedDataDir`, electron-store init, globals
- Lines 91–130: migration helpers, `migrateToSharedStorage`, `grantSharedPermissions`
- Lines 128–593: `initDatabase()` — all table creation and column migrations
- Lines 595–775: `saveDatabase`, `loadDatabaseFromFile`, `syncDatabaseFromDisk`, backup helpers
- Lines 776–920: backup IPC handlers (`get-backup-settings`, `set-backup-path`, `test-backup`, `restore-from-backup`, `select-backup-dir`)
- Lines 921–1065: `createWindow`, `rebuildMenu`, `app.whenReady`, app lifecycle
- Lines 1065+: all feature IPC handlers (products, purchases, sales, returns, auth, users, printers, stock, reports, email, WhatsApp, PDF)

### `electron/whatsapp-bridge.js`

Manages the `whatsapp-web.js` client:
- Detects Chrome or Edge executable at hardcoded Windows paths
- `startWhatsAppEngine()`: creates `Client` with `LocalAuth`, registers event handlers
- Auto-restart on `disconnected` (5-second delay, skipped for `'NAVIGATION'` reason)
- Stuck-`Authenticated` guard: if `Connected` state never fires within 45 seconds, restarts
- Exports: `{ initWhatsApp, sendMessageDirect, sendPDFDirect }`
- `initWhatsApp(ipcMain)` is called once in `app.whenReady()` and registers `whatsapp-web-*` IPC handlers

### `src/App.jsx`

- Auth gate: renders `LoginPage` until `isAuthenticated` is true
- `currentUser` state: `{ id, username, password, role, permissions[] }`
- `hasPermission(perm)`: returns `true` for admin regardless of perm string
- Window stack management (see UI section)
- Sidebar nav rendering — permission-gated per button
- Purchase dropdown sub-menu with keyboard navigation (Arrow keys, Enter, Escape)
- Syncs window stack titles to Electron native "Window" menu via `update-window-menu` IPC

### `src/components/NewSale.jsx`

The core POS screen. Notable implementation details:
- Draft row at bottom of table for continuous barcode entry; Enter key adds item and resets
- `resetKey` state: incremented to force React to recreate the code input element (clears it and resets autocomplete)
- `paymentSubmitInProgress` ref: prevents double-submission from rapid Enter presses
- `editingOriginal` ref: tracks original item values when editing a line in-place (for stock warning calculation)
- Receipt settings (`businessName`, `address`, `phone`, `footerText`) stored in `localStorage` key `receiptSettings`; also read by `Reports.jsx`
- `saleDate` ticks every second via `setInterval` for new sales, frozen for edit mode
- Uses local timezone offset adjustment when building `saleDate` string (PKT midnight issue)

### `src/components/PaymentModal.jsx`

**Pure React component — no IPC, no `window.require('electron')`.** It receives all data and callbacks as props.

Props: `{ open, invoiceNo, grandTotal, isEditMode, existingPayments, onConfirm, onCancel, onChange, cashOnly }`

Emits via `onConfirm({ payments, totalReceived, change })` where `payments` is `[{ method, accNo, amount }]`.

Account numbers (JazzCash/EasyPaisa) typed by user are saved to `localStorage` key `savedAccountNumbers` (JSON array of strings) for autocomplete on next use.

`cashOnly` prop (set for users with `cash_received_only` permission) hides all non-cash method options.

### `src/components/BarcodeSheet.jsx`

**Not a standalone tab.** It is a child component rendered inside `BarcodePrint.jsx`'s print preview. `BarcodePrint` imports it:
```js
import BarcodeSheet from './BarcodeSheet';
// renders: <BarcodeSheet items={items} onClose={...} />
```

It also imports `NewSale.css` directly (`import './NewSale.css'`) for shared styling — this is intentional.

### Other components

| Component | Purpose | Has `isActive` |
|-----------|---------|----------------|
| `LoginPage` | bcrypt login + first-user registration | No |
| `ProductList` | Paginated product catalog with search | Yes |
| `ProductDetails` | Read-only variant/stock view (no `isActive`) | No |
| `StockList` | Real-time stock, inline rate edit, manual adjustment | Yes |
| `NewPurchase` | Purchase entry form | Yes |
| `PurchaseList` | Purchase history + posting | Yes |
| `PurchaseReturn` | Purchase return entry | Yes |
| `PurchaseReturnList` | Purchase return list + posting | Yes |
| `SalesList` | Sales history, edit, delete | Yes |
| `SalesReturn` | Customer return entry (closed and open types) | Yes |
| `SalesReturnList` | Sales return list + posting | Yes |
| `BarcodePrint` | Label sheet builder + TSPL thermal print | Yes |
| `Reports` | Daily/Sales/Stock/User reports with print | Yes |
| `BackupSettings` | USB backup config, restore, snapshot list | Yes |
| `EmailSettings` | SMTP config + test send | No |
| `WhatsappSettings` | WhatsApp Web QR + Meta Cloud API config | No |
| `UserManagement` | User CRUD + permission assignment | No |

---

## Permissions System

`users.permissions` is stored as a JSON string array: `'["create_sale","view_sales"]'`. Admins have `role='admin'` and bypass all checks.

`hasPermission(perm)` in `App.jsx`:
```js
if (!currentUser) return false;
if (currentUser.role === 'admin') return true;
return currentUser.permissions && currentUser.permissions.includes(perm);
```

Per-component permission checks (inline, not centralized):
```js
const canEditRate = currentUser?.role === 'admin' || currentUser?.permissions?.includes('modify_sale_rate');
```

Complete permission string inventory (from grep across all components and handlers):

| String | Guards |
|--------|--------|
| `create_sale` | New Sale button, Ctrl+B |
| `view_sales` | Sales History tab |
| `manage_products` | New Item tab, edit product |
| `view_products` | Product List tab |
| `view_stock` | Stock Inventory tab |
| `manage_purchases` | New Purchase, edit purchase |
| `view_purchases` | Purchase List |
| `manage_sales_returns` | Sales Return / Open Sale Return tabs, Ctrl+R |
| `manage_purchase_returns` | Purchase Return + Returns List tabs |
| `manage_returns` | Legacy combined permission (pre-split); `hasPermission` still honors it as both of the above for back-compat |
| `print_barcodes` | Barcode Print in purchase menu |
| `view_reports` | Reports tab |
| `email_settings` | Email Settings tab |
| `use_whatsapp` | WhatsApp access via **Ctrl+W only**. The WhatsApp Settings sidebar button is intentionally admin-only — non-admins with this permission reach the screen via the shortcut, not the sidebar. Do not "fix" the button to use this permission. |
| `manage_users` | Users tab |
| `modify_sale_rate` | Rate editing in NewSale |
| `view_purchase_rate` | Purchase (cost) rate column visibility in Stock Inventory (`StockList`) |
| `view_print_preview` | Print preview button in NewSale |
| `delete_records` | Delete invoice button in NewSale |
| `apply_discount_misc` | Discount/misc charges in NewSale |
| `cash_received_only` | Hides non-cash options in PaymentModal |

**Permission parse triple-fallback in `login` handler**: exists because an early version double-encoded the JSON string (`'"[\"create_sale\"]"'`). The fallback chain in the `login` handler tries standard `JSON.parse`, then cleans escaped quotes, then defaults to `[]` or `['all']`. Do not remove any step of this chain.

---

## Fragile Areas

### 1. IPC monkey-patch ordering

`electron/main.js:638`. Any `ipcMain.handle` call before this line does NOT get `syncDatabaseFromDisk()` prepended. The `initWhatsApp(ipcMain)` call is after line 644 (inside `app.whenReady()`), so it's fine. If handlers are ever extracted to separate files loaded at `require()` time, they will bypass the patch.

### 2. Global `db` variable replacement

`let db` is module-level. `syncDatabaseFromDisk()` does `db = new SQL.Database(buffer)` — it replaces the reference. Any `db.prepare()` statement created before a reload and used after will crash because its memory belongs to the old WASM instance. Safe today because IPC is serialized, but dangerous if async DB operations ever span multiple ticks.

### 3. `isRestoring` stuck state

`restore-from-backup` sets `isRestoring = true` and resets in both success path and `catch` block. If the process crashes (not a JS error) while `isRestoring = true`, USB backups will silently skip until the app restarts. Not a data-loss risk but a monitoring gap.

### 4. `sales_returns.is_posted` missing migration

`post-sales-returns` handler runs `UPDATE sales_returns SET is_posted = 1...` but no `ALTER TABLE` migration adds this column to `sales_returns`. If this table was created by an older version of the app, the UPDATE will throw "table sales_returns has no column named is_posted". The handler's `catch` block returns the error, but the UI may not surface it clearly.

### 5. `item_code` SQL interpolation in chunked stock

In `get-stock-levels-chunked` (~line 2320):
```js
const currentItemCodes = stockList.map(i => `'${i.item_code}'`).join(',');
// used as: WHERE item_code IN (${currentItemCodes})
```
Values come from the DB so there's no user-injection risk today, but any item_code containing a single quote would break the query.

### 6. Payment method parsing in three places

`get-daily-report`, `get-user-report`, and `get-date-summary` each independently parse `payment_method`. A format change or new method keyword must be applied in all three. A regression in one silently produces incorrect report totals.

### 7. Photo paths are absolute Windows paths

`products.photo_path` is stored as `C:\ProgramData\al-touheed-garments\photos\...`. Photos break silently if the DB is restored on a machine with a different drive layout. The code returns `null` for missing files, so nothing crashes.

### 8. WhatsApp stuck-Authenticated auto-restart

If the client authenticates but never becomes `Connected` within 45 seconds, `startWhatsAppEngine()` is called again. This can loop if Chrome is slow. The loop eventually stabilizes. Do not suppress the restart logic — it's the recovery mechanism.

### 9. `localStorage` state is per-Windows-user profile

Two keys are stored in `localStorage`, not the database:
- `receiptSettings` — business name/address/phone/footer for thermal receipts (written and read by `NewSale.jsx`, read by `Reports.jsx`)
- `savedAccountNumbers` — JazzCash/EasyPaisa account autocomplete history (written and read by `PaymentModal.jsx`)

These are lost if the user changes their Windows account or the app profile resets.

---

## Anti-Patterns Already Present

Do not introduce more of these:

1. **God file** — `electron/main.js` is ~4100 lines. Add new IPC handlers here; do not add new feature categories without extracting them to a separate required module (keeping the monkey-patch constraint in mind).

2. **Inline schema migrations in IPC handlers** — `save-sale` and `save-sales-return` each `ALTER TABLE ... ADD COLUMN user_id` on every call (idempotent via try/catch). Migrations belong in `initDatabase()` only.

3. **`db.exec()` string interpolation** — `get-stock-levels-chunked` and `get-stock-report` build SQL with JS template literals for `IN (...)` clauses. Only safe because values come from the DB. Do not interpolate user-supplied strings.

4. **`nodeIntegration: true`** — full Node.js in the renderer. Known trade-off for a local-only desktop app.

5. **No React error boundaries** — an unhandled throw in a component crashes the entire renderer. Catch errors in event handlers and display via `setMessage()`/`setError()` state.

6. **`window.require('electron')` at module scope** — executing `npm run dev` loads the Vite dev server without Electron, causing every component (except `PaymentModal`) to throw at import time. The dev server is useful only for markup/CSS work.

---

## Implicit Conventions

1. **All monetary amounts are integers (PKR)**. `Math.round()` applied before storage. `parseFloat()` when reading inputs, then rounded. Never store decimals for money.

2. **IPC return shapes**:
   - Mutation handlers: `{ success: true }` or `{ success: false, error: string }` (plus optional extra fields)
   - Read handlers: return the data directly — array, object, or scalar — no `success` wrapper

3. **`saveDatabase()` after every mutation.** No exceptions. The in-memory DB and the file must stay in sync after every write.

4. **`item_code` always trimmed and uppercased**: `String(itemCode).trim().toUpperCase()` before any query or comparison.

5. **`is_posted` for purchases only affects stock**. Sales, purchase returns, and sales returns count immediately. Only `purchases.is_posted` gates the stock formula.

6. **`db.prepare()` results must be freed**: `stmt.free()` after every prepared statement use. WASM memory leaks otherwise.

7. **New IPC handlers go after line 644** in `main.js`. Before that line = no auto-sync.

8. **Tab keys are lowercase, hyphen-separated**: `'new-purchase'`, `'sales-return-list'`, `'barcode-print'`.

9. **Edit mode via props**: `saleToEdit`, `purchaseToEdit`, `returnToEdit`, `editItemData`. `null`/`undefined` = create mode.

10. **Error feedback via state, not `alert()`**. No component in this codebase calls `alert()`. Use `setMessage('❌ Error text')` or an equivalent local state variable.

11. **CSS sharing**: several components import another component's CSS file. This is intentional (not an accident):
    - `SalesReturn.jsx` → `NewSale.css` (same layout style)
    - `BarcodePrint.jsx` → `NewSale.css` + own `BarcodePrint.css`
    - `BackupSettings.jsx` → `UserManagement.css`
    - `Reports.jsx` → `UserManagement.css` + own `Reports.css`
    - `SalesReturnList.jsx` → `PurchaseList.css`
    - `PurchaseReturnList.jsx` → `PurchaseList.css`
    Do not create new CSS files for every component by default — check whether an existing one covers the need.

---

## Hidden Assumptions

1. **Windows x64 only.** `icacls`, Windows path separators, hardcoded Chrome/Edge paths, NSIS installer.

2. **Pakistan phone numbers.** `formatPhone()` in `whatsapp-bridge.js` strips leading `0` and prepends `92`. Pakistani mobile numbers are `0300-XXXXXXX` → formatted to `92300XXXXXXX@c.us`.

3. **Currency is PKR.** Hardcoded in PDF generation (`PKR ${amount}`), receipt HTML, and all report labels.

4. **Chrome or Edge must be installed** for WhatsApp Web. `getBrowserExecutablePath()` tries four hardcoded paths. Falls back to `null` which disables WhatsApp Web mode.

5. **USB drive letter must be stable or manually re-paired.** Automatic drive-letter scanning (D:–Z:) was disabled because `fs.existsSync` on unmounted network drives blocks the Node event loop until timeout. Re-pairing is done via the Backup Settings UI.

6. **Auto-increment `item_no` uses numeric-only items.** `get-next-item-no` uses `MAX(CAST(item_no AS INTEGER)) WHERE item_no GLOB '[0-9]*'`. Items created in "Legacy Alphanumeric Mode" (where `isLegacyMode = true` in `NewItemForm`) get manually-entered item numbers and are excluded from this counter.

7. **Electron 22** (~2023). `webContents.getPrintersAsync()`, `webContents.print()` callback signature, and `BrowserWindow` print API are Electron-22 specific. Do not use Electron APIs that were added after v22 without upgrading the dependency first.

8. **Single `mainWindow`.** The global `mainWindow` reference is the only persistent window. Additional `BrowserWindow` instances created by `print-receipt` are short-lived (closed after ~500ms).

---

## Developer Workflows

### Development

```bash
npm start
# DevTools open automatically in dev mode (mainWindow.webContents.openDevTools())
# Vite HMR works for renderer changes
# Main process changes require Ctrl+C + npm start
```

```bash
npm run dev
# Vite only at localhost:5173 — useful only for CSS/markup work
# Every component except PaymentModal.jsx will throw on load (window.require fails)
```

### Log prefixes in main process terminal

| Prefix | Source |
|--------|--------|
| `[MIGRATION]` | Schema migration events in `initDatabase()` |
| `[SYNC]` | External DB reload in `syncDatabaseFromDisk()` |
| `[BACKUP]` | USB backup events |
| `[PERMISSIONS]` | `icacls` grant result |
| `[WHATSAPP-BRIDGE]` | WhatsApp engine lifecycle |
| `[LOGIN]` | User login with role + raw permissions |
| `[DEBUG]` | Orphaned item_codes, purchase rate mismatches |
| `[PRINT-RAW]` | Raw TSPL print command and result |

### Debugging the database

`tmp_*.js` files in the project root are one-off Node.js inspection scripts. Run them directly:
```bash
node tmp_inspect_db.js    # example — check actual file for what each does
```
They load the DB file directly (not through the app). Useful for inspecting schema state on a production machine.

### Adding a new IPC channel

1. Register `ipcMain.handle('my-channel', async (event, payload) => { ... })` in `main.js` after line 644.
2. For mutations: call `saveDatabase()` at the end, return `{ success: true }` or `{ success: false, error: string }`.
3. For reads: return the data directly.
4. Call from renderer: `const result = await ipcRenderer.invoke('my-channel', payload)`.
5. Prefer `db.prepare()` for parameterized queries; always call `.free()`.

### Adding a new tab/window

1. Add a branch in `WindowContent` (`App.jsx`) for the new tab key.
2. Add the component import at the top of `App.jsx`.
3. Add a sidebar button (permission-gated with `hasPermission()`).
4. Add to the full-screen set if needed: `['sale', 'sales-return', 'open-sales-return', 'sales']`.
5. If multiple instances can coexist: use `openWindow(key, { forceNewInstance: true })`.
6. If only one edit instance should exist: add the entity's prop key to `editPropKey` mapping in `openWindow()`.

### Packaging and versioning

```bash
npm run package
# Output: release/Al-Touheed Garments Setup 1.0.3.exe
# Filename comes from package.json version field
```

Three places to update when bumping version:
- `package.json` `"version"` field (controls installer filename)
- `App.jsx` sidebar footer: `<small>v1.1.0</small>`
- `rebuildMenu()` About dialog string in `main.js`

Note: as of this writing, `package.json` says `1.0.3` and `App.jsx`/main menu say `v1.1.0`. They are out of sync. Use `package.json` as the source of truth.

---

## Debugging Specific Problems

### "Sale didn't save"

1. Check terminal for `Error saving sale:` — includes the SQLite error message.
2. Check for duplicate invoice — handler returns `{ success: false, duplicate: true, saleId: existingId }`.
3. Verify the `items` array is not empty — the handler rejects empty item arrays.

### "Stock is wrong"

1. Is the purchase `is_posted = 1`? Un-posted = not counted.
2. Is `item_code` uppercase in all transaction tables? The one-time backfill in `initDatabase()` handles existing rows, but check for new mismatches.
3. Check the `[DEBUG] Orphaned purchase item_codes` log for item_codes in purchase_items that don't match any product_variants row (deleted products).
4. Verify you're checking the right place — stock is computed in 5 different handlers. The `StockList` component uses `get-stock-levels-chunked`. The sale form uses `find-item-by-code`.

### "WhatsApp not sending"

1. `connectionStatus` should be `'Connected'`. Check via `whatsapp-web-get-status` IPC.
2. If `getBrowserExecutablePath()` returned `null`, Chrome/Edge is not installed at the expected paths.
3. If stuck in `QR_Ready`: scan the QR shown in WhatsApp Settings.
4. If stuck in `Authenticated` for more than 45 seconds: auto-restart fires, or call `whatsapp-web-restart` manually.
5. For Meta Cloud API mode: check `settings.phoneNumberId` and `settings.accessToken` — error codes 190 (invalid token) and 100 (invalid phone ID) are detected and returned as readable errors.

### "Backup not working"

1. `store.get('lastBackupStatus')` — returned by `get-backup-settings` IPC.
2. Check `.atg_system_id` file on the USB drive matches `store.get('system_id')`.
3. If `isRestoring` is stuck `true` (from a crashed restore): restart the app.
4. Network-mapped drives: dynamic scanning is disabled — drive letter changes require manual re-pairing via Backup Settings UI.

---

## Deployment

1. Increment version in `package.json`, `App.jsx` footer, and `rebuildMenu()` About dialog.
2. `npm run package` → `release/Al-Touheed Garments Setup <version>.exe`
3. NSIS installer config: `perMachine: true` (all-users install), `allowToChangeInstallationDirectory: true`.
4. `C:\ProgramData\al-touheed-garments\` is NOT touched by the installer — DB and settings survive upgrades.
5. WhatsApp session at `%APPDATA%\...\wwebjs_auth\` is in the user profile, also survives app upgrades.

---

## Folder Reference

```
electron/
  main.js              God file — all IPC, DB, integrations (~4100 lines)
  whatsapp-bridge.js   WhatsApp Web client; exports initWhatsApp, sendMessageDirect, sendPDFDirect

src/
  App.jsx              Auth gate + window stack manager + sidebar
  App.css              Layout: sidebar, window-layer, fullscreen-mode classes
  components/
    NewSale.jsx        Core POS entry (largest, most complex)
    NewSale.css
    NewItemForm.jsx    Product creation/edit; SIZE_CONFIG and VARIANT_SETS hardcoded here
    NewItemForm.css
    PaymentModal.jsx   Pure React split-payment dialog (no IPC)
    PaymentModal.css
    BarcodeSheet.jsx   Child of BarcodePrint; renders A4 label grid
    BarcodeSheet.css
    ...                One .jsx + .css per feature (some share .css files — see CSS conventions)

dist/                  Vite build output (should be gitignored; currently committed)
release/               electron-builder output
tmp_*.js               Ad-hoc DB inspection scripts — not part of the app, safe to ignore/delete
```

### Files that should rarely be touched

| Location | Why |
|----------|-----|
| `main.js:1–90` | App init, path constants, global flags — high blast radius |
| `main.js:128–593` | `initDatabase()` — runs on every install/update; changes affect all deployments |
| `main.js:638–644` | IPC monkey-patch — breaks all sync if moved or modified |
| `main.js:595–775` | `saveDatabase`, `loadDatabaseFromFile`, `syncDatabaseFromDisk`, backup — data integrity |
| `electron/whatsapp-bridge.js` | Carefully tuned auto-restart/timeout logic |
| `package.json "build"` | electron-builder NSIS config — installer behavior for all users |
| `vite.config.js` | `base: './'` is required for Electron's `loadFile` |
| `App.jsx:24–175` | `WindowContent` memo — wrong routing here silently breaks tabs |

---

## AI Editing Guidelines

### Before any change

1. **Read the IPC handler and its React caller together.** The data shape contract between them is implicit. Field names must match exactly (there is no type system enforcing this).
2. **If `item_code` is involved**: ensure uppercase normalization (`String(x).trim().toUpperCase()`) on both sides.
3. **If the change mutates data**: confirm `saveDatabase()` is called at the end of the handler.
4. **If the change touches stock quantity**: update all five formula locations.
5. **If the change touches payment_method**: update all three parsing locations.

### When adding a database column

1. In `initDatabase()`, add a `PRAGMA table_info` check + conditional `ALTER TABLE`. Never add it inside an IPC handler.
2. Provide a backfill `UPDATE` for any non-nullable column with a logical default.
3. `SELECT *` handlers pick up new columns automatically. Verify the new field doesn't break anything in downstream JS that maps columns by position.

### When modifying the stock formula

Update all five locations:
- `get-stock-levels` (full scan)
- `get-stock-levels-chunked` (paginated)
- `find-item-by-code` (inline subquery in a `db.prepare` statement)
- `get-sale-items` (inline subquery — used when loading a sale to edit)
- `get-stock-report` (summary totals — separate aggregate queries merged in JS)

### When adding a new report

1. Add `ipcMain.handle('get-xxx-report', ...)` in `main.js`.
2. `Reports.jsx` already has an internal tab layout. Follow the existing tab-switching pattern.
3. If the report includes digital payment totals: implement the same keyword-based detection as `get-daily-report` and `get-user-report`.

### New product attribute

1. Migration: `PRAGMA table_info` + conditional `ALTER TABLE` in `initDatabase()`.
2. Update `save-product` and `update-item` handlers.
3. Update `NewItemForm.jsx` UI.
4. Decide if it belongs on barcode labels (`BarcodeSheet`), PDF invoices (`generateInvoicePDF`), or reports.

---

## Refactoring Safety Rules

1. **Do not split `main.js` into modules** without understanding the monkey-patch. A module loaded via `require()` that calls `ipcMain.handle` at import time will register handlers before the patch executes — they won't get `syncDatabaseFromDisk()`. Only safe if the module is explicitly `require()`d after line 644.

2. **Do not enable `contextIsolation: true`** without migrating all 20 IPC-using components off `window.require('electron')`.

3. **Do not rename `item_code`** — it exists in 7+ tables, 6 indexes, and dozens of query strings.

4. **Do not change `saveDatabase()` behavior** without auditing ~30 call sites.

5. **Do not change the `payment_method` string format** without updating the three parsers and maintaining a fallback for legacy rows.

6. **Do not remove `isRestoring` or `dbWasJustCreated` flags** — they are data-safety interlocks.

7. **Do not delete the permission-parse fallback chain in `login`** — it exists because of a historical double-encoding bug in production data.

---

## Backward Compatibility

Production deployment exists. Every schema change must be additive.

**Never:**
- Drop a column or table
- Rename a column
- Change `item_code` derivation without a backfill migration
- Change `payment_method` format without keeping legacy parse path

**Always:**
- Use the `PRAGMA table_info` + conditional `ALTER TABLE` pattern in `initDatabase()`
- Provide a backfill `UPDATE` for new non-nullable columns
- Test against a copy of the actual production DB file from `C:\ProgramData\al-touheed-garments\altouheed.db`
