import React, { useState, useMemo, memo, useEffect } from 'react';
import { DataProvider, useDataVersion } from './context/DataContext';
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
import WebOrders from './components/WebOrders';
import SalesReturn from './components/SalesReturn';
import SalesReturnList from './components/SalesReturnList';
import EmailSettings from './components/EmailSettings';
import WhatsappSettings from './components/WhatsappSettings';
import UserManagement from './components/UserManagement';
import Reports from './components/Reports';
import BackupSettings from './components/BackupSettings';
import NetworkSettings from './components/NetworkSettings';
import CloudSettings from './components/CloudSettings';
import StoreSettings from './components/StoreSettings';
import { version as appVersion } from '../package.json';
import './App.css';

// Memoized window content to prevent unnecessary re-renders of background tabs
const WindowContent = memo(({ win, isActive, currentUser, closeTopWindow, swapTopWindow, openWindow, hasPermission, handleViewDetails, handleBackToList, handleEditPurchase, handlePurchaseAction, handleEditSale, handleEditReturn, handleReturnAction, handleEditProduct, handleEditSalesReturn, handleSalesReturnAction, setShowLayoutTabs }) => {
  const tabKey = win.rootKey || win.key;

  if (tabKey === 'sale') {
    return (
      <NewSale
        onExit={closeTopWindow}
        onSaveSuccess={() => {
          if (win.saleToEdit) {
            closeTopWindow();
            if (hasPermission('view_sales')) openWindow('sales-list');
          } else {
            closeTopWindow();
            if (hasPermission('view_sales')) {
              openWindow('sales-list');
            } else {
              openWindow('sale', { forceNewInstance: true });
            }
          }
        }}
        onViewSalesList={hasPermission('view_sales') ? () => openWindow('sales-list') : undefined}
        onNewSale={() => { setShowLayoutTabs(false); openWindow('sale', { forceNewInstance: true }); }}
        saleToEdit={win.saleToEdit}
        currentUser={currentUser}
        isActive={isActive}
      />
    );
  }
  if (tabKey === 'sales-return') {
    return (
      <SalesReturn
        onExit={closeTopWindow}
        onSaveSuccess={() => {
          closeTopWindow();
          openWindow('sales-return-list');
        }}
        onViewList={() => openWindow('sales-return-list')}
        onNewSale={() => { setShowLayoutTabs(false); openWindow('sales-return', { forceNewInstance: true }); }}
        returnToEdit={win.returnToEdit}
        currentUser={currentUser}
        isActive={isActive}
      />
    );
  }
  if (tabKey === 'open-sales-return') {
    return (
      <SalesReturn
        isOpenReturn={true}
        onExit={closeTopWindow}
        onSaveSuccess={() => {
          closeTopWindow();
          openWindow('sales-return-list');
        }}
        onViewList={() => openWindow('sales-return-list')}
        onNewSale={() => { setShowLayoutTabs(false); openWindow('open-sales-return', { forceNewInstance: true }); }}
        returnToEdit={win.returnToEdit}
        currentUser={currentUser}
        isActive={isActive}
      />
    );
  }
  if (tabKey === 'sales') {
    return (
      <SalesList
        onEditSale={handleEditSale}
        onNewSale={() => { setShowLayoutTabs(false); openWindow('sale', { forceNewInstance: true }); }}
        onExit={closeTopWindow}
        currentUser={currentUser}
        isActive={isActive}
      />
    );
  }

  if (tabKey === 'new-item') {
    return (
      <NewItemForm
        editItemData={win.editItemData}
        onClearEdit={() => {
          closeTopWindow();
        }}
        onAutoPurchase={hasPermission('manage_purchases') ? (sessionItems) => {
          swapTopWindow('new-purchase', { autoPurchaseItems: sessionItems });
        } : undefined}
        isActive={isActive}
      />
    );
  }
  if (tabKey === 'products') {
    return (
      <ProductList
        onViewDetails={handleViewDetails}
        onEditProduct={hasPermission('manage_products') ? handleEditProduct : undefined}
        currentUser={currentUser}
        isActive={isActive}
      />
    );
  }
  if (tabKey === 'product-details') {
    return <ProductDetails product={win.product} onBack={handleBackToList} />;
  }
  if (tabKey === 'stock') return <StockList isActive={isActive} currentUser={currentUser} />;
  if (tabKey === 'new-purchase') {
    return (
      <NewPurchase
        currentUser={currentUser}
        purchaseToEdit={win.purchaseToEdit}
        autoPurchaseItems={win.autoPurchaseItems}
        onSaveSuccess={() => { closeTopWindow(); handlePurchaseAction('saved'); }}
        onCancelEdit={() => { closeTopWindow(); handlePurchaseAction('cancel'); }}
        isActive={isActive}
      />
    );
  }
  if (tabKey === 'purchase-return') {
    return (
      <PurchaseReturn
        currentUser={currentUser}
        returnToEdit={win.returnToEdit}
        onSaveSuccess={() => { closeTopWindow(); handleReturnAction('saved'); }}
        onCancelEdit={() => { closeTopWindow(); handleReturnAction('cancel'); }}
        isActive={isActive}
      />
    );
  }
  if (tabKey === 'purchase-return-list') {
    return <PurchaseReturnList currentUser={currentUser} onEditReturn={handleEditReturn} isActive={isActive} />;
  }
  if (tabKey === 'purchases') {
    return <PurchaseList onEditPurchase={hasPermission('manage_purchases') ? handleEditPurchase : undefined} isActive={isActive} />;
  }
  if (tabKey === 'barcode-print') return <BarcodePrint isActive={isActive} />;
  if (tabKey === 'sales-list') {
    return (
      <SalesList
        onEditSale={handleEditSale}
        onNewSale={() => openWindow('sale', { forceNewInstance: true })}
        onExit={closeTopWindow}
        currentUser={currentUser}
        isActive={isActive}
      />
    );
  }
  if (tabKey === 'web-orders') {
    return (
      <WebOrders
        currentUser={currentUser}
        isActive={isActive}
        canManage={hasPermission('manage_web_orders')}
        onExit={closeTopWindow}
      />
    );
  }
  if (tabKey === 'sales-return-list') {
    return <SalesReturnList onEditReturn={handleEditSalesReturn} currentUser={currentUser} />;
  }
  if (tabKey === 'email-settings') return <EmailSettings onBack={closeTopWindow} />;
  if (tabKey === 'whatsapp-settings') return <WhatsappSettings onBack={closeTopWindow} />;
  if (tabKey === 'cloud-settings') return <CloudSettings onBack={closeTopWindow} />;
  if (tabKey === 'store-settings') return <StoreSettings onBack={closeTopWindow} />;
  if (tabKey === 'users') return <UserManagement currentUser={currentUser} />;
  if (tabKey === 'reports') return <Reports currentUser={currentUser} isActive={isActive} />;
  if (tabKey === 'backup') return <BackupSettings />;
  if (tabKey === 'network-settings') return <NetworkSettings />;

  return <div>Unknown Window</div>;
}, (prev, next) => {
  // Only re-render if active state changes or the window object itself changes (which happens when props change)
  return prev.isActive === next.isActive && prev.win === next.win && prev.currentUser === next.currentUser;
});

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [networkMode, setNetworkMode] = useState('server');

  useEffect(() => {
    const { ipcRenderer } = window.require('electron');
    ipcRenderer.invoke('get-network-settings').then(s => {
      if (s && s.networkMode) setNetworkMode(s.networkMode);
    }).catch(() => { /* ignore — defaults to server */ });
  }, []);

  // Window Management State
  const [windowStack, setWindowStack] = useState([{ id: `window-${Date.now()}`, key: 'sale' }]);

  const [purchaseMenuOpen, setPurchaseMenuOpen] = useState(false);
  const [purchaseMenuIndex, setPurchaseMenuIndex] = useState(0);

  // Tab overlay visibility (Universal)
  const [showLayoutTabs, setShowLayoutTabs] = useState(false);
  const [showWindowsMenu, setShowWindowsMenu] = useState(true);

  // Website orders waiting for Confirm/Cancel (sidebar badge); refreshed whenever sales change
  const salesVersion = useDataVersion('sales');
  const [pendingWebOrders, setPendingWebOrders] = useState(0);
  useEffect(() => {
    if (!isAuthenticated) return;
    const { ipcRenderer } = window.require('electron');
    ipcRenderer.invoke('get-web-order-counts')
      .then((c) => setPendingWebOrders(c?.pending || 0))
      .catch(() => { /* badge is optional */ });
  }, [isAuthenticated, salesVersion]);
  useEffect(() => {
    const onPending = (e) => setPendingWebOrders(Number(e.detail) || 0);
    window.addEventListener('web-orders-pending', onPending);
    return () => window.removeEventListener('web-orders-pending', onPending);
  }, []);

  // Website connection + updates waiting to be sent (sidebar pill; see runCloudCatchUp)
  const [cloudStatus, setCloudStatus] = useState(null);
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const { ipcRenderer } = window.require('electron');
    let alive = true;
    const load = () => ipcRenderer.invoke('get-cloud-status')
      .then((st) => { if (alive) setCloudStatus(st && typeof st === 'object' && 'pending' in st ? st : null); })
      .catch(() => { if (alive) setCloudStatus(null); });
    load();
    const timer = setInterval(load, 20000);
    return () => { alive = false; clearInterval(timer); };
  }, [isAuthenticated]);

  // Helper to check permissions
  const hasPermission = (perm) => {
    if (!currentUser) return false;
    if (currentUser.role === 'admin') return true;
    const perms = currentUser.permissions || [];
    if (perms.includes(perm)) return true;
    // Backward compatibility: the legacy combined 'manage_returns' permission
    // now covers both split permissions for users created before the split.
    if ((perm === 'manage_sales_returns' || perm === 'manage_purchase_returns') && perms.includes('manage_returns')) return true;
    return false;
  };

  // Purchase menu options - Filtered by permissions
  const purchaseMenuOptions = [
    { label: 'New Purchase', tab: 'new-purchase', icon: '🛒', perm: 'manage_purchases' },
    { label: 'Purchase List', tab: 'purchases', icon: '📋', perm: 'view_purchases' },
    { label: 'Purchase Return', tab: 'purchase-return', icon: '🔙', perm: 'manage_purchase_returns' },
    { label: 'Returns List', tab: 'purchase-return-list', icon: '📋', perm: 'manage_purchase_returns' },
    { label: 'Barcode Print', tab: 'barcode-print', icon: '🏷️', perm: 'print_barcodes' }
  ].filter(opt => hasPermission(opt.perm));

  // Handle login success
  const handleLoginSuccess = (userId, username, password, role, permissions) => {
    setIsAuthenticated(true);
    setCurrentUser({ id: userId, username, password, role, permissions });

    // Auto-navigate to first permitted tab
    const userRole = role;
    const perms = Array.isArray(permissions) ? permissions : [];
    const hasPerm = (p) => userRole === 'admin' || perms.includes(p);

    let defaultTab = 'sale';
    if (!hasPerm('create_sale')) {
      if (hasPerm('manage_products')) defaultTab = 'new-item';
      else if (hasPerm('view_products')) defaultTab = 'products';
      else if (hasPerm('view_stock')) defaultTab = 'stock';
      else if (hasPerm('view_sales')) defaultTab = 'sales-list';
      else defaultTab = 'reports'; // fallback
    }

    setWindowStack([{ id: `window-${Date.now()}`, key: defaultTab }]);
  };

  // Handle logout
  const handleLogout = () => {
    setIsAuthenticated(false);
    setCurrentUser(null);
    setWindowStack([{ id: `window-${Date.now()}`, key: 'new-item' }]);
  };

  // --- Window Management Methods ---
  const activeTab = windowStack[windowStack.length - 1]?.key || '';

  const openWindow = (key, props = {}) => {
    // If we pass a flag to force a new instance (like multiple sales)
    let finalKey = key;
    if (props.forceNewInstance) {
      finalKey = `${key}-${Date.now()}`;
      delete props.forceNewInstance;
    }

    // Deduplicate Edit Windows: If we are opening an edit window that is already open, just switch to it.
    // We check for saleToEdit.id, purchaseToEdit.id, returnToEdit.id, etc.
    const editPropKey =
      key === 'sale' ? 'saleToEdit' :
        key === 'new-purchase' ? 'purchaseToEdit' :
          key === 'purchase-return' ? 'returnToEdit' :
            (key === 'sales-return' || key === 'open-sales-return') ? 'returnToEdit' :
              key === 'new-item' ? 'editItemData' : null;

    if (editPropKey && props[editPropKey]?.id) {
      const targetId = props[editPropKey].id;
      const existing = windowStack.find(w => w.rootKey === key && w[editPropKey]?.id === targetId);
      if (existing) {
        bringWindowToFront(existing.id);
        return;
      }
    }

    // Optional: Prevent opening exact same static window multiple times in a row
    if (activeTab === finalKey && Object.keys(props).length === 0) return;

    // Use Math.random to guarantee uniqueness even if opened in same millisecond
    const winId = `window-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    setWindowStack(prev => [...prev, { id: winId, key: finalKey, rootKey: key, ...props }]);
  };

  const closeTopWindow = () => {
    setWindowStack(prev => prev.slice(0, -1));
  };

  const swapTopWindow = (newKey, props = {}) => {
    setWindowStack(prev => {
      if (prev.length === 0) {
        return [{ id: `window-${Date.now()}-${Math.floor(Math.random() * 1000)}`, key: newKey, rootKey: newKey, ...props }];
      }
      const next = prev.slice(0, -1);
      const winId = `window-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      return [...next, { id: winId, key: newKey, rootKey: newKey, ...props }];
    });
  };

  const closeSpecificWindow = (idToClose, e) => {
    if (e) e.stopPropagation();
    setWindowStack(prev => prev.filter(win => win.id !== idToClose));
  };

  const bringWindowToFront = (idToPop) => {
    // When switching tabs, show them if they were hidden in a non-fullscreen context?
    // Actually, keep current state but overlay should close if it was an overlay.
    if (isFullScreenMode) setShowLayoutTabs(false);

    setWindowStack(prev => {
      const winIndex = prev.findIndex(w => w.id === idToPop);
      if (winIndex === -1 || winIndex === prev.length - 1) return prev;

      const newStack = [...prev];
      const [winToMove] = newStack.splice(winIndex, 1);
      newStack.push(winToMove);
      return newStack;
    });
  };

  // Keyboard shortcut for closing top window
  React.useEffect(() => {
    const { ipcRenderer } = window.require('electron');

    const handleGlobalKeyDown = (e) => {
      // Ctrl+X or Cmd+X to close the topmost window (unless it's the last one)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
        const isInput = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA';
        // Only prevent if the user actually has text highlighted to "Cut"
        const hasSelection = isInput && e.target.selectionStart !== e.target.selectionEnd;

        if (!hasSelection) {
          // IMPORTANT: If the active tab is one of the fullscreen/self-managing ones, 
          // let the component handle its own exit logic (e.g. unsaved changes guard).
          // App.jsx will only close non-fullscreen windows globally.
          const activeBaseKey = windowStack[windowStack.length - 1]?.rootKey || activeTab;
          const isSelfManaging = ['sale', 'sales-return', 'open-sales-return', 'new-item'].includes(activeBaseKey);

          if (isSelfManaging) {
            // The component has its own listener which will trigger handleExit -> onExit -> closeTopWindow
            return;
          }

          if (!e.defaultPrevented) {
            e.preventDefault();
            closeTopWindow();
          }
        }
      }

      // Ctrl+B to open New Sale
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        if (hasPermission('create_sale')) {
          e.preventDefault();
          openWindow('sale', { forceNewInstance: true, saleToEdit: null });
        }
      }

      // Ctrl+R to open Open Sale Return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r') {
        if (hasPermission('manage_sales_returns')) {
          e.preventDefault();
          openWindow('open-sales-return', { forceNewInstance: true, returnToEdit: null });
        }
      }

      // Ctrl+W to open WhatsApp Settings
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        if (hasPermission('use_whatsapp')) {
          e.preventDefault();
          openWindow('whatsapp-settings');
        }
      }
    };

    // Bridge for blocked shortcuts (Ctrl+S, Ctrl+P) from main process
    const handleShortcutIPC = (event, data) => {
      console.log('Received bridged shortcut:', data.key);
      const keyboardEvent = new KeyboardEvent('keydown', {
        key: data.key,
        ctrlKey: data.ctrlKey,
        altKey: data.altKey,
        shiftKey: data.shiftKey,
        metaKey: data.metaKey,
        bubbles: true,
        cancelable: true
      });
      window.dispatchEvent(keyboardEvent);
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    ipcRenderer.on('global-keyboard-shortcut', handleShortcutIPC);
    
    // Listener for native 'Window' menu switching
    const handleNativeWindowSwitch = (event, winId) => {
      bringWindowToFront(winId);
    };
    ipcRenderer.on('switch-to-window', handleNativeWindowSwitch);

    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
      ipcRenderer.removeListener('global-keyboard-shortcut', handleShortcutIPC);
      ipcRenderer.removeListener('switch-to-window', handleNativeWindowSwitch);
    };
  }, [windowStack, activeTab]);

  // Sync window stack with Electron native menu bar
  React.useEffect(() => {
    const { ipcRenderer } = window.require('electron');
    const titles = windowStack.map(win => {
      const titlePrefix = win.rootKey ? win.rootKey.replace(/-/g, ' ').toUpperCase() : win.key.replace(/-/g, ' ').toUpperCase();
      const timestampMatch = win.key.match(/-(\d+)$/);
      const timeSuffix = timestampMatch ? ` ${new Date(parseInt(timestampMatch[1])).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '';
      return { id: win.id, title: `${titlePrefix}${timeSuffix}` };
    });
    ipcRenderer.send('update-window-menu', titles);
  }, [windowStack]);




  const handleEditSalesReturn = (ret) => {
    const isOpen = Boolean(
      ret?.is_open_return === 1 ||
      ret?.is_open_return === true ||
      ret?.isOpenReturn ||
      (ret?.notes && ret.notes.toLowerCase().includes('open return')) ||
      (ret?.invoice_no && (ret.invoice_no.toUpperCase().startsWith('ATG-') || ret.invoice_no.toLowerCase().includes('open'))) ||
      (!ret?.invoice_no)
    );
    if (isOpen) {
      openWindow('open-sales-return', { returnToEdit: ret });
    } else {
      openWindow('sales-return', { returnToEdit: ret });
    }
  };

  const handleSalesReturnAction = (action) => {
    if (action === 'saved' || action === 'cancel') {
      openWindow('sales-return-list');
    }
  };

  // Show login page if not authenticated
  if (!isAuthenticated) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  // Function to handle switching to details view
  const handleViewDetails = (product) => {
    openWindow('product-details', { product });
  };

  // Function to switch back to list
  const handleBackToList = () => {
    closeTopWindow(); // Go back to products list
  };

  const handleEditPurchase = (purchase) => {
    openWindow('new-purchase', { purchaseToEdit: purchase });
  };

  const handlePurchaseAction = (action) => {
    if (action === 'saved' || action === 'cancel') {
      openWindow('purchases');
    }
  };

  const handleEditSale = (sale) => {
    openWindow('sale', { saleToEdit: sale });
  };

  const handleEditReturn = (returnData) => {
    openWindow('purchase-return', { returnToEdit: returnData });
  };

  const handleReturnAction = (action) => {
    if (action === 'saved' || action === 'cancel') {
      openWindow('purchase-return-list');
    }
  };

  // Handle Edit Product
  const handleEditProduct = (product) => {
    openWindow('new-item', { editItemData: product });
  };

  const activeBaseKey = windowStack[windowStack.length - 1]?.rootKey || activeTab;
  const isFullScreenMode = ['sale', 'sales-return', 'open-sales-return', 'sales'].includes(activeBaseKey);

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
            <div className="user-details">
              <span className="username">{currentUser?.username}</span>
              <span className="user-role">{currentUser?.role}</span>
            </div>
          </div>
          {hasPermission('view_reports') && (
            <button
              className={`nav-item nav-item-reports ${activeTab === 'reports' ? 'active' : ''}`}
              onClick={() => openWindow('reports')}
              style={{ marginTop: '10px' }}
            >
              <span className="icon">📊</span> Reports
            </button>
          )}
        </div>

        <nav className="sidebar-nav">
          {hasPermission('manage_products') && (
            <button
              className={`nav-item ${activeTab === 'new-item' ? 'active' : ''}`}
              onClick={() => { openWindow('new-item', { editItemData: null }); }}
            >
              <span className="icon">📝</span> New Item
            </button>
          )}

          {hasPermission('view_products') && (
            <button
              className={`nav-item ${activeTab === 'products' ? 'active' : ''} ${activeTab === 'product-details' ? 'active-parent' : ''}`}
              onClick={() => openWindow('products')}
            >
              <span className="icon">📦</span> Product List
            </button>
          )}

          {hasPermission('view_stock') && (
            <button
              className={`nav-item ${activeTab === 'stock' ? 'active' : ''}`}
              onClick={() => openWindow('stock')}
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
                      openWindow(selected.tab, {
                        purchaseToEdit: null,
                        returnToEdit: null
                      });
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
                        openWindow(option.tab, {
                          purchaseToEdit: null,
                          returnToEdit: null
                        });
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
              className={`nav-item ${activeTab.startsWith('sale') && !activeTab.startsWith('sales-') ? 'active' : ''}`}
              onClick={() => { openWindow('sale', { forceNewInstance: true, saleToEdit: null }); }}
            >
              <span className="icon">🧾</span> New Sale
            </button>
          )}

          {hasPermission('manage_sales_returns') && (
            <button
              className={`nav-item ${activeTab.startsWith('sales-return') && !activeTab.includes('list') ? 'active' : ''}`}
              onClick={() => { openWindow('sales-return', { forceNewInstance: true, returnToEdit: null }); }}
            >
              <span className="icon">↩️</span> Sales Return
            </button>
          )}

          {hasPermission('manage_sales_returns') && (
            <button
              className={`nav-item ${activeTab.startsWith('open-sales-return') ? 'active' : ''}`}
              onClick={() => { openWindow('open-sales-return', { forceNewInstance: true, returnToEdit: null }); }}
            >
              <span className="icon">🔁</span> Open Sale Return
            </button>
          )}

          {hasPermission('view_sales') && (
            <button
              className={`nav-item ${activeTab === 'sales-list' ? 'active' : ''}`}
              onClick={() => openWindow('sales-list')}
            >
              <span className="icon">📈</span> Sales History
            </button>
          )}

          {(hasPermission('manage_web_orders') || hasPermission('view_sales')) && (
            <button
              className={`nav-item ${activeTab === 'web-orders' ? 'active' : ''}`}
              onClick={() => openWindow('web-orders')}
            >
              <span className="icon">🌐</span> Web Orders
              {pendingWebOrders > 0 && (
                <span className="nav-badge" title={`${pendingWebOrders} awaiting confirmation`}>{pendingWebOrders}</span>
              )}
            </button>
          )}

          {/* Reports moved to top */}

          <div className="nav-divider"></div>

          {hasPermission('email_settings') && (
            <button
              className={`nav-item ${activeTab === 'email-settings' ? 'active' : ''}`}
              onClick={() => openWindow('email-settings')}
            >
              <span className="icon">✉️</span> Email Settings
            </button>
          )}

          {/* Intentionally admin-only: non-admins with use_whatsapp access this via Ctrl+W, not the sidebar */}
          {currentUser?.role === 'admin' && (
            <button
              className={`nav-item ${activeTab === 'whatsapp-settings' ? 'active' : ''}`}
              onClick={() => openWindow('whatsapp-settings')}
            >
              <span className="icon">💬</span> WhatsApp Settings
            </button>
          )}

          {currentUser?.role === 'admin' && (
            <button
              className={`nav-item ${activeTab === 'cloud-settings' ? 'active' : ''}`}
              onClick={() => openWindow('cloud-settings')}
            >
              <span className="icon">☁️</span> Cloud & Supabase
            </button>
          )}

          {currentUser?.role === 'admin' && (
            <button
              className={`nav-item ${activeTab === 'store-settings' ? 'active' : ''}`}
              onClick={() => openWindow('store-settings')}
            >
              <span className="icon">🏪</span> Store Settings
            </button>
          )}

          {currentUser?.role === 'admin' && networkMode !== 'client' && (
            <button
              className={`nav-item ${activeTab === 'backup' ? 'active' : ''}`}
              onClick={() => openWindow('backup')}
            >
              <span className="icon">💾</span> Backup
            </button>
          )}

          {hasPermission('manage_users') && (
            <button
              className={`nav-item ${activeTab === 'users' ? 'active' : ''}`}
              onClick={() => openWindow('users')}
            >
              <span className="icon">👥</span> Users
            </button>
          )}

          {currentUser?.role === 'admin' && (
            <button
              className={`nav-item ${activeTab === 'network-settings' ? 'active' : ''}`}
              onClick={() => openWindow('network-settings')}
            >
              <span className="icon">🌐</span> Network
            </button>
          )}

          <div className="nav-divider"></div>

          <div className="nav-divider"></div>
        </nav>

        <div className="sidebar-footer">
          {cloudStatus && (() => {
            const waiting = cloudStatus.pending || 0;
            const lastOnline = cloudStatus.lastOnlineAt ? new Date(cloudStatus.lastOnlineAt).toLocaleString() : 'not yet';
            let tone = 'ok';
            let label = 'Website connected';
            if (cloudStatus.online === null) { tone = 'idle'; label = 'Website: checking…'; }
            else if (!cloudStatus.online) { tone = 'off'; label = waiting ? `Offline · ${waiting} waiting` : 'Website offline'; }
            else if (cloudStatus.failing) { tone = 'warn'; label = `${cloudStatus.failing} update(s) failing`; }
            else if (waiting) { tone = 'warn'; label = `Sending ${waiting} update(s)…`; }
            const title = [
              cloudStatus.online === false ? 'No connection to the website. Sales keep working; the website is updated automatically when the internet is back.' : '',
              waiting ? `${waiting} website update(s) waiting to be sent.` : 'Everything is sent to the website.',
              cloudStatus.failing ? `${cloudStatus.failing} kept failing for over a day: check Cloud Settings.` : '',
              `Last connected: ${lastOnline}`,
              cloudStatus.lastError ? `Last error: ${cloudStatus.lastError}` : '',
            ].filter(Boolean).join('\n');
            return (
              <div className={`cloud-pill cloud-pill-${tone}`} title={title}>
                <span className="cloud-pill-dot" />{label}
              </div>
            );
          })()}

          <button onClick={handleLogout} className="btn-logout">
            🚪 Logout
          </button>
          <small>v{appVersion}</small>
        </div>
      </aside>

      <main className="app-main-content">
        <div className="window-content-area">
        {windowStack.length === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', backgroundColor: '#f9fafb', opacity: 0.6 }}>
            <h2 style={{ fontSize: '2.5rem', color: '#374151', marginBottom: '10px', fontWeight: '800', letterSpacing: '-0.5px' }}>Al-Touheed Garments</h2>
            <p style={{ fontSize: '1.2rem', color: '#6b7280' }}>Select an option from the sidebar to begin.</p>
          </div>
        )}
        {windowStack.map((win, index) => {
          const isTop = index === windowStack.length - 1;
          const baseKey = win.rootKey || win.key;
          const isFullScreen = ['sale', 'sales-return', 'open-sales-return', 'sales'].includes(baseKey);

          return (
            <div
              key={win.id}
              className={`window-layer ${isFullScreen ? 'fullscreen-mode' : ''}`}
              style={{
                zIndex: index + 10,
                display: isTop ? 'block' : 'none',
              }}
            >
              <div className="window-content-wrapper">
                <WindowContent
                  win={win}
                  isActive={isTop}
                  currentUser={currentUser}
                  closeTopWindow={closeTopWindow}
                  swapTopWindow={swapTopWindow}
                  openWindow={openWindow}
                  hasPermission={hasPermission}
                  handleViewDetails={handleViewDetails}
                  handleBackToList={handleBackToList}
                  handleEditPurchase={handleEditPurchase}
                  handlePurchaseAction={handlePurchaseAction}
                  handleEditSale={handleEditSale}
                  handleEditReturn={handleEditReturn}
                  handleReturnAction={handleReturnAction}
                  handleEditProduct={handleEditProduct}
                  handleEditSalesReturn={handleEditSalesReturn}
                  handleSalesReturnAction={handleSalesReturnAction}
                  setShowLayoutTabs={setShowLayoutTabs}
                />
              </div>
            </div>
          );
        })}
      </div>
    </main>
    </div>
  );
}

function AppWithData(props) {
  return (
    <DataProvider>
      <App {...props} />
    </DataProvider>
  );
}

export default AppWithData;
