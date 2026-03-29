import React, { useState } from 'react';
import NewItemForm from './components/NewItemForm';
import ProductList from './components/ProductList';
import ProductDetails from './components/ProductDetails';
import NewPurchase from './components/NewPurchase';
import PurchaseReturn from './components/PurchaseReturn';
import PurchaseReturnList from './components/PurchaseReturnList';
import PurchaseList from './components/PurchaseList';
import BarcodePrint from './components/BarcodePrint';
import StockList from './components/StockList';
import LoginPage from './components/LoginPage';
import NewSale from './components/NewSale';
import SalesList from './components/SalesList';
import SalesReturn from './components/SalesReturn';
import SalesReturnList from './components/SalesReturnList';
import EmailSettings from './components/EmailSettings';
import UserManagement from './components/UserManagement';
import Reports from './components/Reports';
import BackupSettings from './components/BackupSettings';
import './App.css';

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [activeTab, setActiveTab] = useState('new-item');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [purchaseToEdit, setPurchaseToEdit] = useState(null);
  const [saleToEdit, setSaleToEdit] = useState(null);
  const [returnToEdit, setReturnToEdit] = useState(null);
  const [salesReturnToEdit, setSalesReturnToEdit] = useState(null); // Sales Return Edit State
  const [editItemData, setEditItemData] = useState(null); // Data for editing item
  const [purchaseMenuOpen, setPurchaseMenuOpen] = useState(false); // Purchase dropdown state
  const [purchaseMenuIndex, setPurchaseMenuIndex] = useState(0); // Selected index in purchase menu

  // Helper to check permissions
  const hasPermission = (perm) => {
    if (!currentUser) return false;
    if (currentUser.role === 'admin') return true;
    return currentUser.permissions && currentUser.permissions.includes(perm);
  };

  // Purchase menu options - Filtered by permissions
  const purchaseMenuOptions = [
    { label: 'New Purchase', tab: 'new-purchase', icon: '🛒', perm: 'manage_purchases' },
    { label: 'Purchase List', tab: 'purchases', icon: '📋', perm: 'view_purchases' },
    { label: 'Purchase Return', tab: 'purchase-return', icon: '🔙', perm: 'manage_returns' },
    { label: 'Returns List', tab: 'purchase-return-list', icon: '📋', perm: 'manage_returns' },
    { label: 'Barcode Print', tab: 'barcode-print', icon: '🏷️', perm: 'print_barcodes' }
  ].filter(opt => hasPermission(opt.perm));

  // Handle login success
  const handleLoginSuccess = (userId, username, password, role, permissions) => {
    setIsAuthenticated(true);
    setCurrentUser({ id: userId, username, password, role, permissions });
  };

  // Handle logout
  const handleLogout = () => {
    setIsAuthenticated(false);
    setCurrentUser(null);
    setPurchaseToEdit(null);
    setSaleToEdit(null);
    setSaleToEdit(null);
    setReturnToEdit(null);
    setSalesReturnToEdit(null);
    setEditItemData(null);
    setActiveTab('new-item');
  };



  const handleEditSalesReturn = (ret) => {
    setSalesReturnToEdit(ret);
    setActiveTab('sales-return');
  };

  const handleSalesReturnAction = (action) => {
    setSalesReturnToEdit(null);
    if (action === 'saved' || action === 'cancel') {
      setActiveTab('sales-return-list');
    }
  };

  // Show login page if not authenticated
  if (!isAuthenticated) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  // Function to handle switching to details view
  const handleViewDetails = (product) => {
    setSelectedProduct(product);
    setActiveTab('product-details');
  };

  // Function to switch back to list
  const handleBackToList = () => {
    setSelectedProduct(null);
    setActiveTab('products');
  };

  const handleEditPurchase = (purchase) => {
    setPurchaseToEdit(purchase);
    setActiveTab('new-purchase');
  };

  const handlePurchaseAction = (action) => {
    setPurchaseToEdit(null);
    if (action === 'saved' || action === 'cancel') {
      setActiveTab('purchases');
    }
  };

  const handleEditSale = (sale) => {
    setSaleToEdit(sale);
    setActiveTab('sale');
  };

  const handleEditReturn = (returnData) => {
    setReturnToEdit(returnData);
    setActiveTab('purchase-return');
  };

  const handleReturnAction = (action) => {
    setReturnToEdit(null);
    if (action === 'saved' || action === 'cancel') {
      setActiveTab('purchase-return-list');
    }
  };

  // Handle Edit Product
  const handleEditProduct = (product) => {
    setEditItemData(product);
    setActiveTab('new-item');
  };

  // Full-screen Sale page without sidebar
  if (activeTab === 'sale') {
    return (
      <NewSale
        onExit={() => {
          setActiveTab('new-item'); // Exit -> Homepage
          setSaleToEdit(null);
        }}
        onSaveSuccess={() => {
          setActiveTab('sales-list'); // Save Edit -> Sales List
          setSaleToEdit(null);
        }}
        onViewSalesList={() => setActiveTab('sales-list')} // "View Sales List" button
        saleToEdit={saleToEdit}
        currentUser={currentUser} // Pass for permission checks inside if needed
      />
    );
  }

  // Full-screen Sales Return page without sidebar
  if (activeTab === 'sales-return') {
    return (
      <SalesReturn
        onExit={() => setActiveTab('new-item')}
        onSaveSuccess={() => handleSalesReturnAction('saved')}
        onViewList={() => setActiveTab('sales-return-list')}
        returnToEdit={salesReturnToEdit}
        currentUser={currentUser}
      />
    );
  }

  // Full-screen Sales List
  if (activeTab === 'sales') {
    return (
      <SalesList
        onEditSale={handleEditSale}
        onNewSale={() => setActiveTab('sale')}
        onExit={() => setActiveTab('new-item')}
        currentUser={currentUser}
      />
    );
  }

  return (
    <div className="app-container">
      {/* Sidebar Navigation */}
      <aside className="app-sidebar">
        <div className="sidebar-header">
          <div className="logo-text">
            <span className="brand-main">ATG</span>
            <span className="brand-sub">Al-Touheed</span>
          </div>
          <div className="user-info">
            <div className="avatar-circle">{currentUser?.username?.charAt(0).toUpperCase()}</div>
            <div className="user-details">
              <span className="username">{currentUser?.username}</span>
              <span className="user-role">{currentUser?.role}</span>
            </div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {hasPermission('manage_products') && (
            <button
              className={`nav-item ${activeTab === 'new-item' ? 'active' : ''}`}
              onClick={() => { setActiveTab('new-item'); setEditItemData(null); }}
            >
              <span className="icon">📝</span> New Item
            </button>
          )}

          {hasPermission('view_products') && (
            <button
              className={`nav-item ${activeTab === 'products' ? 'active' : ''} ${activeTab === 'product-details' ? 'active-parent' : ''}`}
              onClick={() => setActiveTab('products')}
            >
              <span className="icon">📦</span> Product List
            </button>
          )}

          {hasPermission('view_stock') && (
            <button
              className={`nav-item ${activeTab === 'stock' ? 'active' : ''}`}
              onClick={() => setActiveTab('stock')}
            >
              <span className="icon">📊</span> Stock Inventory
            </button>
          )}

          <div className="nav-divider"></div>

          {purchaseMenuOptions.length > 0 && (
            <div className="nav-item-with-dropdown">
              <button
                className={`nav-item ${purchaseMenuOptions.some(opt => opt.tab === activeTab) ? 'active' : ''}`}
                onClick={() => {
                  setPurchaseMenuOpen(!purchaseMenuOpen);
                  setPurchaseMenuIndex(0);
                }}
                onKeyDown={(e) => {
                  if (purchaseMenuOpen) {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setPurchaseMenuIndex(prev => (prev + 1) % purchaseMenuOptions.length);
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setPurchaseMenuIndex(prev => (prev - 1 + purchaseMenuOptions.length) % purchaseMenuOptions.length);
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      const selected = purchaseMenuOptions[purchaseMenuIndex];
                      setActiveTab(selected.tab);
                      if (selected.tab === 'new-purchase') setPurchaseToEdit(null);
                      if (selected.tab === 'purchase-return') setReturnToEdit(null);
                      setPurchaseMenuOpen(false);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setPurchaseMenuOpen(false);
                    }
                  }
                }}
                onBlur={(e) => {
                  // Close dropdown if focus leaves the button and dropdown
                  if (!e.currentTarget.parentNode.contains(e.relatedTarget)) {
                    setTimeout(() => setPurchaseMenuOpen(false), 150);
                  }
                }}
              >
                <span className="icon">🛒</span> Purchase {purchaseMenuOpen ? '▲' : '▼'}
              </button>
              {purchaseMenuOpen && (
                <div className="dropdown-menu">
                  {purchaseMenuOptions.map((option, idx) => (
                    <button
                      key={option.tab}
                      className={`dropdown-item ${purchaseMenuIndex === idx ? 'selected' : ''} ${activeTab === option.tab ? 'current' : ''}`}
                      onMouseEnter={() => setPurchaseMenuIndex(idx)}
                      onClick={() => {
                        setActiveTab(option.tab);
                        if (option.tab === 'new-purchase') setPurchaseToEdit(null);
                        if (option.tab === 'purchase-return') setReturnToEdit(null);
                        setPurchaseMenuOpen(false);
                      }}
                    >
                      <span className="icon">{option.icon}</span> {option.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="nav-divider"></div>

          {hasPermission('create_sale') && (
            <button
              className={`nav-item ${activeTab === 'sale' ? 'active' : ''}`}
              onClick={() => { setActiveTab('sale'); setSaleToEdit(null); }}
            >
              <span className="icon">🧾</span> New Sale
            </button>
          )}

          {hasPermission('manage_returns') && (
            <button
              className={`nav-item ${activeTab === 'sales-return' ? 'active' : ''}`}
              onClick={() => { setActiveTab('sales-return'); setSalesReturnToEdit(null); }}
            >
              <span className="icon">↩️</span> Sales Return
            </button>
          )}

          {hasPermission('view_sales') && (
            <button
              className={`nav-item ${activeTab === 'sales-list' ? 'active' : ''}`}
              onClick={() => setActiveTab('sales-list')}
            >
              <span className="icon">📈</span> Sales History
            </button>
          )}

          {hasPermission('view_reports') && (
            <button
              className={`nav-item ${activeTab === 'reports' ? 'active' : ''}`}
              onClick={() => setActiveTab('reports')}
            >
              <span className="icon">📊</span> Reports
            </button>
          )}

          <div className="nav-divider"></div>

          {hasPermission('email_settings') && (
            <button
              className={`nav-item ${activeTab === 'email-settings' ? 'active' : ''}`}
              onClick={() => setActiveTab('email-settings')}
            >
              <span className="icon">✉️</span> Email Settings
            </button>
          )}

          {currentUser?.role === 'admin' && (
            <button
              className={`nav-item ${activeTab === 'backup' ? 'active' : ''}`}
              onClick={() => setActiveTab('backup')}
            >
              <span className="icon">💾</span> Backup
            </button>
          )}

          {hasPermission('manage_users') && (
            <button
              className={`nav-item ${activeTab === 'users' ? 'active' : ''}`}
              onClick={() => setActiveTab('users')}
            >
              <span className="icon">👥</span> Users
            </button>
          )}

        </nav>

        <div className="sidebar-footer">
          <button onClick={handleLogout} className="btn-logout">
            🚪 Logout
          </button>
          <small>v1.1.0</small>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="app-main-content">
        {activeTab === 'new-item' && hasPermission('manage_products') && (
          <NewItemForm
            editItemData={editItemData}
            onClearEdit={() => {
              setEditItemData(null);
              setActiveTab('products');
            }}
          />
        )}
        {activeTab === 'products' && hasPermission('view_products') && (
          <ProductList
            onViewDetails={handleViewDetails}
            onEditProduct={hasPermission('manage_products') ? handleEditProduct : undefined}
            currentUser={currentUser}
          />
        )}
        {activeTab === 'product-details' && selectedProduct && (
          <ProductDetails
            product={selectedProduct}
            onBack={handleBackToList}
          />
        )}
        {activeTab === 'stock' && hasPermission('view_stock') && <StockList />}
        {activeTab === 'new-purchase' && hasPermission('manage_purchases') && (
          <NewPurchase
            currentUser={currentUser}
            purchaseToEdit={purchaseToEdit}
            onSaveSuccess={() => handlePurchaseAction('saved')}
            onCancelEdit={() => handlePurchaseAction('cancel')}
          />
        )}
        {activeTab === 'purchase-return' && hasPermission('manage_returns') && (
          <PurchaseReturn
            currentUser={currentUser}
            returnToEdit={returnToEdit}
            onSaveSuccess={() => handleReturnAction('saved')}
            onCancelEdit={() => handleReturnAction('cancel')}
          />
        )}
        {activeTab === 'purchase-return-list' && hasPermission('manage_returns') && (
          <PurchaseReturnList
            currentUser={currentUser}
            onEditReturn={handleEditReturn}
          />
        )}
        {activeTab === 'purchases' && hasPermission('view_purchases') &&
          <PurchaseList onEditPurchase={hasPermission('manage_purchases') ? handleEditPurchase : undefined} />
        }
        {activeTab === 'barcode-print' && hasPermission('print_barcodes') && <BarcodePrint />}

        {activeTab === 'sales-list' && hasPermission('view_sales') && (
          <SalesList
            onEditSale={(sale) => {
              setSaleToEdit(sale);
              setActiveTab('sale');
            }}
            currentUser={currentUser}
          />
        )}
        {activeTab === 'sales-return-list' && hasPermission('manage_returns') && (
          <SalesReturnList
            onEditReturn={handleEditSalesReturn}
            currentUser={currentUser}
          />
        )}
        {activeTab === 'email-settings' && hasPermission('email_settings') && (
          <EmailSettings onBack={() => setActiveTab('new-item')} />
        )}
        {activeTab === 'users' && hasPermission('manage_users') && (
          <UserManagement currentUser={currentUser} />
        )}
        {activeTab === 'reports' && hasPermission('view_reports') && (
          <Reports currentUser={currentUser} />
        )}
        {activeTab === 'backup' && currentUser?.role === 'admin' && (
          <BackupSettings />
        )}
      </main>
    </div>
  );
}

export default App;
