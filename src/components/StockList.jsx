import React, { useState, useEffect } from 'react';
import './StockList.css';
import { useDataVersion } from '../context/DataContext';

const { ipcRenderer } = window.require('electron');

function StockList({ isActive, currentUser }) {
  const stockVersion = useDataVersion('stock');
  const canViewPurchaseRate = currentUser?.role === 'admin' || currentUser?.permissions?.includes('view_purchase_rate');
  const [stockData, setStockData] = useState([]);
  const [filteredData, setFilteredData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState('All'); // All, In Stock, Low Stock, Out of Stock
  const searchInputRef = React.useRef(null);

  useEffect(() => {
    if (isActive && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isActive]);

  // Stock Adjustment State
  const [editingStockItem, setEditingStockItem] = useState(null);
  const [editingStockValue, setEditingStockValue] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  // Rate Editing State
  const [editingRateItem, setEditingRateItem] = useState(null);
  const [editingRateValue, setEditingRateValue] = useState('');
  const [savingRate, setSavingRate] = useState(false);

  useEffect(() => {
    loadStock();
  }, [stockVersion]);

  // Debounce search input
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  useEffect(() => {
    filterData();
  }, [debouncedSearch, categoryFilter, stockFilter, stockData]);

  const loadStock = async () => {
    setLoading(true);
    const stock = await ipcRenderer.invoke('get-stock-levels-chunked', { limit: 100, offset: 0 });
    setStockData(stock.items);
    if (stock.total > 100) {
      ipcRenderer.invoke('get-stock-levels').then(setStockData);
    }
    setLoading(false);
  };

  const filterData = () => {
    let filtered = [...stockData];

    // Search filter
    if (debouncedSearch) {
      filtered = filtered.filter(item =>
        item.item_no.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
        item.description.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
        item.variant_name.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
        (item.item_no + item.label).toLowerCase().includes(debouncedSearch.toLowerCase())
      );
    }

    // Category filter
    if (categoryFilter !== 'All') {
      filtered = filtered.filter(item => item.category === categoryFilter);
    }

    // Stock level filter
    if (stockFilter === 'In Stock') {
      filtered = filtered.filter(item => item.available_stock > 0);
    } else if (stockFilter === 'Low Stock') {
      filtered = filtered.filter(item => item.available_stock > 0 && item.available_stock <= 5);
    } else if (stockFilter === 'Out of Stock') {
      filtered = filtered.filter(item => item.available_stock <= 0);
    }

    setFilteredData(filtered);
  };

  const getCategories = () => {
    const categories = [...new Set(stockData.map(item => item.category))];
    return ['All', ...categories];
  };

  const getTotalStock = () => {
    return filteredData.reduce((sum, item) => sum + item.available_stock, 0);
  };



  const getStockBadgeClass = (stock) => {
    if (stock <= 0) return 'badge-danger';
    if (stock <= 5) return 'badge-warning';
    return 'badge-success';
  };

  const handleSaveStock = async () => {
    if (!editingStockItem) return;
    const qtyNum = parseInt(editingStockValue);
    if (isNaN(qtyNum)) {
      alert("Please enter a valid quantity amount");
      return;
    }
    
    // Difference between what user wants as totals vs current stock
    const diff = qtyNum - editingStockItem.available_stock;
    if (diff === 0) {
      setEditingStockItem(null);
      return; 
    }

    setAdjusting(true);
    try {
      const res = await ipcRenderer.invoke('adjust-stock', { 
        item_code: editingStockItem.item_code, 
        adjustment_qty: diff, 
        notes: 'Inline stock edit from inventory' 
      });

      if (res.success) {
        setEditingStockItem(null);
        loadStock(); // Refresh data
      } else {
        alert("Error: " + res.error);
      }
    } catch (err) {
      console.error(err);
      alert("Error saving adjustment");
    } finally {
      setAdjusting(false);
    }
  };

  const handleSaveRate = async () => {
    if (!editingRateItem) return;
    const newRate = parseFloat(editingRateValue);
    if (isNaN(newRate)) return;

    const pRate = parseFloat(editingRateItem.p_purchase_rate || 0);
    if (newRate < pRate) {
      alert(canViewPurchaseRate
        ? `Sale rate (${newRate}) cannot be less than Purchase rate (${pRate})`
        : `Sale rate (${newRate}) is too low and cannot be saved.`);
      return;
    }

    setSavingRate(true);
    try {
      const res = await ipcRenderer.invoke('update-variant-sale-rate', {
        item_code: editingRateItem.item_code,
        new_rate: newRate
      });
      if (res.success) {
        setEditingRateItem(null);
        loadStock(); // Refresh data
      } else {
        alert("Error updating rate: " + res.error);
      }
    } catch (err) {
      console.error(err);
      alert("Error saving rate");
    } finally {
      setSavingRate(false);
    }
  };

  return (
    <div className="stock-list-dashboard">
      <header className="dashboard-header">
        <h2 className="title">Stock Inventory</h2>
        <div className="header-actions">
          <button onClick={loadStock} className="btn btn-primary sm">
            🔄 Refresh
          </button>
        </div>
      </header>

      <div className="stats-row">
        <div className="stat-item">
          <span className="stat-label">Total Items</span>
          <span className="stat-value">{filteredData.length}</span>
        </div>
        <div className="stat-item">
          <span className="stat-label">Total Stock</span>
          <span className="stat-value">{getTotalStock()}</span>
        </div>
      </div>

      <div className="filters-bar">
        <div className="search-box">
          <span className="search-icon">🔍</span>
          <input
            type="text"
            ref={searchInputRef}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by item no, name, variant..."
            className="search-input"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="filter-select"
        >
          {getCategories().map(cat => (
            <option key={cat} value={cat}>{cat}</option>
          ))}
        </select>

        <select
          value={stockFilter}
          onChange={(e) => setStockFilter(e.target.value)}
          className="filter-select"
        >
          <option value="All">All Stock</option>
          <option value="In Stock">In Stock</option>
          <option value="Low Stock">Low Stock (≤5)</option>
          <option value="Out of Stock">Out of Stock</option>
        </select>
      </div>

      <div className="table-wrapper">
        {loading ? (
          <div className="loading-state">Loading stock data...</div>
        ) : filteredData.length === 0 ? (
          <div className="empty-state">
            <p>No stock items found</p>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Item Code</th>
                <th>Description</th>

                <th>Variant</th>

                <th className="center-text">Available</th>
                {canViewPurchaseRate && <th className="right-text" style={{ minWidth: '90px' }}>Purchase</th>}
                <th className="right-text" style={{ minWidth: '130px' }}>Sale Rate</th>

              </tr>
            </thead>
            <tbody>
              {filteredData.slice(0, 300).map((item) => (
                <tr key={item.variant_id}>
                  <td className="font-bold">{item.item_no}{item.label}</td>
                  <td>{item.description}</td>


                  <td>{item.variant_name}</td>

                  <td className="center-text">
                    {editingStockItem?.item_code === item.item_code ? (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                        <input 
                          type="number"
                          value={editingStockValue}
                          onChange={(e) => setEditingStockValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveStock();
                            if (e.key === 'Escape') setEditingStockItem(null);
                          }}
                          autoFocus
                          disabled={adjusting}
                          className="inline-rate-edit"
                          style={{ width: '70px', padding: '4px', textAlign: 'center' }}
                        />
                        <button className="btn-icon" onClick={handleSaveStock} disabled={adjusting} style={{ transform: 'scale(1.2)' }}>✅</button>
                        <button className="btn-icon" onClick={() => setEditingStockItem(null)} disabled={adjusting} style={{ transform: 'scale(1.2)' }}>✖️</button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                        <span className={`stock-badge ${getStockBadgeClass(item.available_stock)}`}>
                          {item.available_stock}
                        </span>
                        <button 
                          className="btn-icon" 
                          title="Adjust Stock"
                          onClick={() => {
                            setEditingStockItem(item);
                            setEditingStockValue(String(item.available_stock));
                          }}
                        >
                          ✏️
                        </button>
                      </div>
                    )}
                  </td>
                  {canViewPurchaseRate && (
                    <td className="right-text">
                      <span className="rate-purchase">{Math.round(item.p_purchase_rate || 0)}</span>
                    </td>
                  )}
                  <td className="right-text">
                    {editingRateItem?.item_code === item.item_code ? (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px' }}>
                        <input 
                          type="number"
                          value={editingRateValue}
                          onChange={(e) => setEditingRateValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveRate();
                            if (e.key === 'Escape') setEditingRateItem(null);
                          }}
                          autoFocus
                          disabled={savingRate}
                          className="inline-rate-edit"
                        />
                        <button className="btn-icon" onClick={handleSaveRate} disabled={savingRate} style={{ transform: 'scale(1.2)' }}>✅</button>
                        <button className="btn-icon" onClick={() => setEditingRateItem(null)} disabled={savingRate} style={{ transform: 'scale(1.2)' }}>✖️</button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                        <span className="rate-green">{item.sale_rate}</span>
                        <button 
                          className="btn-icon" 
                          title="Edit Sale Rate"
                          onClick={() => {
                            setEditingRateItem(item);
                            setEditingRateValue(item.sale_rate || '');
                          }}
                        >
                          ✏️
                        </button>
                      </div>
                    )}
                  </td>

                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export default React.memo(StockList);
