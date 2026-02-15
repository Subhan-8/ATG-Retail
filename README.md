# Al-Touheed Garments - Inventory Management System

Desktop application for billing, inventory, and stock management for garments shop.

## Features Implemented

### ✅ New Item Form
- Auto-incrementing Item Number (ITEM0001, ITEM0002, etc.)
- Product description input
- Purchase rate and sale rate fields
- Size selection (S, M, L, XL, XXL)
- Packing quantity configuration
- Dynamic variant fields generation
- Displays format: "S+ Description", "M+ Description", etc.

### ✅ Product List
- View all added products
- Sortable table view
- Real-time data from SQLite database

## Technology Stack

- **Frontend:** React 18
- **Desktop Framework:** Electron 28
- **Database:** SQLite (better-sqlite3)
- **Build Tool:** Vite
- **Styling:** Custom CSS

## Installation & Setup

### Prerequisites
- Node.js 18+ installed
- Windows 10 or later

### Steps

1. **Install Dependencies**
   ```bash
   npm install
   ```

2. **Run Development Mode**
   ```bash
   npm start
   ```

3. **Build for Production**
   ```bash
   npm run build
   npm run package
   ```
   > The installer will be created in the `release/` directory (e.g., `Al-Touheed Garments Setup 1.0.0.exe`).

### 4. Distribution and Updates
- **New Installation**: Share the `.exe` file. The app will install with a fresh database.
- **Updating Existing**: Run the new `.exe` on the target machine. It will update the application code but **keep the existing database** and settings intact.

   > The installer will be created in the `release/` directory (e.g., `Al-Touheed Garments Setup 1.0.0.exe`).

### 4. Distribution and Updates
- **New Installation**: Share the `.exe` file. The app will install with a fresh database.
- **Updating Existing**: Run the new `.exe` on the target machine. It will update the application code but **keep the existing database** and settings intact.


## Project Structure

```
Al-Touheed Garments/
├── electron/
│   └── main.js              # Electron main process
├── src/
│   ├── components/
│   │   ├── NewItemForm.jsx  # Product addition form
│   │   ├── NewItemForm.css
│   │   ├── ProductList.jsx  # Products list view
│   │   └── ProductList.css
│   ├── App.jsx              # Main app component
│   ├── App.css
│   ├── main.jsx             # React entry point
│   └── index.css
├── index.html
├── vite.config.js
├── package.json
└── README.md
```

## Database Schema

### Products Table
- id (Primary Key)
- item_no (Unique, auto-generated)
- description
- purchase_rate
- sale_rate
- sizing (comma-separated sizes)
- packing_quantity
- created_at

### Product Variants Table
- id (Primary Key)
- product_id (Foreign Key)
- size (S, M, L, etc.)
- label (S+, M+, L+)
- value (variant details)
- position

## Usage

1. Launch the application
2. Click "New Item" to add a product
3. Fill in:
   - Description (e.g., "BHAT 1786 SHLFET")
   - Purchase Rate (e.g., 5.00)
   - Sale Rate (e.g., 10.00)
   - Select sizes (S, M, L)
   - Enter packing quantity (e.g., 6)
4. Dynamic fields will appear for each size variant
5. Enter details for each variant field
6. Click "Save Product"
7. View all products in "Products List" tab

## Next Steps

See [PROJECT_ROADMAP.md](PROJECT_ROADMAP.md) for complete development plan.

## Support

For issues or questions, contact the development team.
