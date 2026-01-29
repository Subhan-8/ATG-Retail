import React, { useState, useEffect } from 'react';
import './StockList.css';

const { ipcRenderer } = window.require('electron');

function StockList() {
  const [stockData, setStockData] = useState([]);
  const [filteredData, setFilteredData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState('All'); // All, In Stock, Low Stock, Out of Stock

  useEffect(() => {
    loadStock();
  }, []);

  useEffect(() => {
    filterData();
  }, [searchTerm, categoryFilter, stockFilter, stockData]);

  const loadStock = async () => {
    setLoading(true);
    const stock = await ipcRenderer.invoke('get-stock-levels');
    setStockData(stock);
    setLoading(false);
  };

  const filterData = () => {
    let filtered = [...stockData];

    // Search filter
    if (searchTerm) {
      filtered = filtered.filter(item =>
        item.item_no.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.variant_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.item_no + item.label).toLowerCase().includes(searchTerm.toLowerCase())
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

  const getTotalValue = () => {
    return filteredData.reduce((sum, item) => sum + (item.available_stock * item.sale_rate), 0);
  };

  const getStockBadgeClass = (stock) => {
    if (stock <= 0) return 'badge-danger';
    if (stock <= 5) return 'badge-warning';
    return 'badge-success';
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
        <div className="stat-item">
          <span className="stat-label">Stock Value</span>
          <span className="stat-value">PKR {getTotalValue().toLocaleString()}</span>
        </div>
      </div>

      <div className="filters-bar">
        <div className="search-box">
          <span className="search-icon">🔍</span>
          <input
            type="text"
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
                <th>Category</th>
                <th>Size</th>
                <th>Variant</th>
                <th className="center-text">Purchased</th>
                <th className="center-text">Sold</th>
                <th className="center-text">Available</th>
                <th className="right-text">Sale Rate</th>
                <th className="right-text">Stock Value</th>
              </tr>
            </thead>
            <tbody>
              {filteredData.map((item) => (
                <tr key={item.variant_id}>
                  <td className="font-bold">{item.item_no}{item.label}</td>
                  <td>{item.description}</td>
                  <td>
                    <span className="badge-gray">{item.category}</span>
                  </td>
                  <td className="center-text">
                    <span className="badge-blue">{item.size}</span>
                  </td>
                  <td>{item.variant_name}</td>
                  <td className="center-text">{item.total_purchased}</td>
                  <td className="center-text">{item.total_sold}</td>
                  <td className="center-text">
                    <span className={`stock-badge ${getStockBadgeClass(item.available_stock)}`}>
                      {item.available_stock}
                    </span>
                  </td>
                  <td className="right-text rate-green">PKR {item.sale_rate}</td>
                  <td className="right-text font-bold">PKR {(item.available_stock * item.sale_rate).toFixed(0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export default StockList;
