import React, { useState, useEffect, useRef } from 'react';
import './ProductList.css';
import { useDataVersion } from '../context/DataContext';

const { ipcRenderer } = window.require('electron');

function ProductList({ onViewDetails, onEditProduct, isActive }) {
  const productsVersion = useDataVersion('products');
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const tableWrapperRef = useRef(null);
  const searchInputRef = useRef(null);
  const savedScrollRef = useRef(0);       // Remembers scroll position across edits
  const lastEditedIdRef = useRef(null);   // Remembers which product was last edited

  useEffect(() => {
    loadProducts();
  }, [productsVersion]);

  // Reset selection when search changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [debouncedSearch]);

  // Debounce search input
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  // Focus search input AND restore scroll when window becomes active
  useEffect(() => {
    if (isActive && searchInputRef.current) {
      setTimeout(() => {
        searchInputRef.current.focus();
        searchInputRef.current.select();
        // Restore scroll position after returning from edit
        if (tableWrapperRef.current && savedScrollRef.current > 0) {
          tableWrapperRef.current.scrollTop = savedScrollRef.current;
        }
        // Re-highlight last-edited row
        if (lastEditedIdRef.current !== null) {
          const idx = filteredProducts.findIndex(p => p.id === lastEditedIdRef.current);
          if (idx !== -1) setSelectedIndex(idx);
        }
      }, 50);
    }
  }, [isActive]);

  // Auto-scroll selected row into view
  useEffect(() => {
    const selectedRow = tableWrapperRef.current?.querySelector('.product-row.selected');
    if (selectedRow) {
      selectedRow.scrollIntoView({
        block: 'nearest'
      });
    }
  }, [selectedIndex]);

  const handleKeyDown = (e) => {
    if (filteredProducts.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => Math.min(prev + 1, filteredProducts.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const selectedProduct = filteredProducts[selectedIndex];
      if (selectedProduct && onEditProduct) {
        onEditProduct(selectedProduct);
      }
    }
  };

  const loadProducts = async () => {
    setLoading(true);
    try {
      // 1. Initial Chunk for fast UI rendering
      const { products: firstChunk, total } = await ipcRenderer.invoke('get-all-products-chunked', { limit: 100, offset: 0 });
      setProducts(firstChunk);
      setLoading(false);

      // 2. Fetch the rest in the background if there are more
      if (total > 100) {
        const remaining = await ipcRenderer.invoke('get-all-products'); // Full fetch for background sync
        setProducts(remaining);
      }
    } catch (err) {
      console.error('Failed to load products:', err);
      setLoading(false);
    }
  };

  const filteredProducts = products.filter(p => {
    const search = debouncedSearch.toLowerCase();
    return (
      (p.item_no && p.item_no.toLowerCase().includes(search)) ||
      (p.sku && p.sku.toLowerCase().includes(search)) ||
      (p.description && p.description.toLowerCase().includes(search))
    );
  });

  return (
    <div className="product-list-dashboard">
      <div className="dashboard-header">
        <h2 className="title">Stock List</h2>

        <div className="header-actions">
          <div className="search-box">
            <span className="search-icon">🔍</span>
            <input
              type="text"
              ref={searchInputRef}
              placeholder="Search items, SKU, description..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={handleKeyDown}
              className="search-input"
              autoFocus
            />
          </div>
          <button onClick={loadProducts} className="btn btn-secondary sm">
            🔄 Refresh
          </button>
        </div>
      </div>

      <div className="table-wrapper" ref={tableWrapperRef}>
        {loading ? (
          <div className="loading-state">Loading inventory...</div>
        ) : filteredProducts.length === 0 ? (
          <div className="empty-state">
            <p>No products found matching your search.</p>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: '90px' }}>Item No</th>
                <th style={{ width: '70px' }}>Cat</th>
                <th>Description</th>
                <th style={{ width: '110px' }}>Range</th>
                <th style={{ width: '60px' }}>Qty</th>
                <th style={{ width: '100px' }} className="center-text">Purchase</th>
                <th style={{ width: '100px' }}>Date</th>
                {onEditProduct && <th style={{ width: '60px' }}></th>}
              </tr>
            </thead>
            <tbody>
              {filteredProducts.slice(0, 300).map((product, index) => (
                <tr
                  key={product.id}
                  className={`product-row ${onEditProduct ? 'clickable' : ''} ${index === selectedIndex ? 'selected' : ''}`}
                  onClick={() => {
                    if (onEditProduct) {
                      // Save scroll position before leaving
                      savedScrollRef.current = tableWrapperRef.current?.scrollTop || 0;
                      lastEditedIdRef.current = product.id;
                      onEditProduct(product);
                    }
                  }}
                  onMouseEnter={(e) => {
                    // Only update index if the mouse actually moved (prevents jitter during scroll)
                    if (e.movementX !== 0 || e.movementY !== 0) {
                      setSelectedIndex(index);
                    }
                  }}
                >
                  <td className="font-bold">{product.item_no}</td>
                  <td>
                    <span className={`badge-gray ${product.category === 'Boy' ? 'cat-boy' : product.category === 'Girl' ? 'cat-girl' : ''}`}>
                      {product.category ? product.category[0] : '-'}
                    </span>
                  </td>
                  <td>
                    <div className="cell-desc-main">{product.description}</div>
                    <div className="cell-sku-sub">{product.sku}</div>
                  </td>
                  <td><span className="text-sm">{product.size_range || product.sizing}</span></td>
                  <td className="center-text">{product.packing_quantity}</td>
                  <td className="center-text">
                    <span className="rate-highlight">{Math.round(product.purchase_rate)}</span>
                  </td>
                  <td className="text-muted">
                    {(() => {
                      const dateObj = new Date(product.updated_at || product.created_at);
                      return !isNaN(dateObj.getTime()) ? dateObj.toLocaleDateString() : 'N/A';
                    })()}
                  </td>
                  {onEditProduct && (
                    <td className="center-text">
                      <button className="btn-icon">✏️</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export default React.memo(ProductList, (prev, next) => prev.isActive === next.isActive && prev.currentUser === next.currentUser);
