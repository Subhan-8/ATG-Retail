import React, { useState, useEffect } from 'react';
import './ProductDetails.css';

const { ipcRenderer } = window.require('electron');

function ProductDetails({ product, onBack }) {
  const [variants, setVariants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [photo, setPhoto] = useState(null);
  const [photoLoading, setPhotoLoading] = useState(false);

  useEffect(() => {
    loadVariants();
    loadPhoto();
  }, [product]);

  const loadVariants = async () => {
    setLoading(true);
    const result = await ipcRenderer.invoke('get-product-variants', product.id);
    setVariants(result);
    setLoading(false);
  };

  const loadPhoto = async () => {
    setPhotoLoading(true);
    const photoData = await ipcRenderer.invoke('get-product-photo', product.id);
    setPhoto(photoData);
    setPhotoLoading(false);
  };

  return (
    <div className="product-details-dashboard">
      <div className="dashboard-header">
        <div className="header-left">
          <button onClick={onBack} className="btn-back">⬅</button>
          <div className="header-titles">
            <h2 className="title">{product.item_no}</h2>
            <span className="subtitle">Product Details</span>
          </div>
        </div>
        <div className="header-actions">
           {/* Placeholder for future edit/print actions */}
           <span className="date-badge">Added: {new Date(product.created_at).toLocaleDateString()}</span>
        </div>
      </div>

      <div className="details-grid">
        {/* Photo Card */}
        {photo && (
          <div className="detail-card photo-section">
            <h3 className="card-title">📸 Product Photo</h3>
            <div className="photo-display">
              <img src={photo} alt="Product" className="product-photo" />
            </div>
          </div>
        )}

        {/* Info Card */}
        <div className="detail-card info-section">
          <h3 className="card-title">General Information</h3>
          <div className="info-row type-main">
            <label>Description</label>
            <div className="value-lg">{product.description}</div>
          </div>
          <div className="info-grid-2">
            <div className="info-row">
              <label>SKU</label>
              <div className="value">{product.sku || '—'}</div>
            </div>
            <div className="info-row">
              <label>Category</label>
              <div className="value">{product.category || '—'}</div>
            </div>
            <div className="info-row">
              <label>Size Range</label>
              <div className="value">{product.size_range || product.sizing}</div>
            </div>
            <div className="info-row">
              <label>Packing Qty</label>
              <div className="value">{product.packing_quantity}</div>
            </div>
          </div>
        </div>

        {/* Pricing Card */}
        <div className="detail-card pricing-section">
           <h3 className="card-title">Financials</h3>
           <div className="stat-row">
             <div className="stat-item">
               <label>Purchase Rate</label>
               <div className="stat-value">PKR {Math.round(product.purchase_rate)}</div>
             </div>
             <div className="stat-item">
               <label>Avg Sale Rate</label>
               <div className="stat-value green">PKR {Math.round(product.sale_rate)}</div>
             </div>
           </div>
        </div>

        {/* Variants Table - Full Width */}
        <div className="detail-card variants-section-full">
          <h3 className="card-title">📦 Packet Contents / Variants</h3>
          {loading ? (
            <div className="loading-sm">Loading variants...</div>
          ) : (
             <div className="table-container-details">
              <table className="details-table">
                <thead>
                  <tr>
                    <th style={{width: '60px'}}>Size</th>
                    <th style={{width: '60px'}}>Label</th>
                    <th>Generated Variant SKU / Code</th>
                    <th className="right-text">Sale Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {variants.map((variant) => (
                    <tr key={variant.id}>
                      <td><span className="badge-blue">{variant.size}</span></td>
                      <td className="text-center">{variant.letter}</td>
                      <td className="code-font">{variant.value}</td>
                      <td className="right-text font-bold">PKR {Math.round(variant.sale_rate || product.sale_rate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ProductDetails;
