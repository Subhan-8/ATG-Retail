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
        <button onClick={onBack} className="btn-back">⬅</button>
        <div className="header-content">
          <h2 className="title">{product.description}</h2>
          <div className="subtitle-badge">Item #{product.item_no}</div>
        </div>
        <span className="date-badge">Added: {new Date(product.created_at).toLocaleDateString()}</span>
      </div>

      <div className="details-grid">
        {/* Photo Card - Only renders if photo exists */}
        {photo && (
          <div className="detail-card photo-section">
            <h3 className="card-title">Product Photo</h3>
            <div className="photo-display">
              <img src={photo} alt="Product" className="product-photo" />
            </div>
          </div>
        )}

        {/* Info Card */}
        <div className="detail-card info-section">
          <h3 className="card-title">Specification</h3>
          
          <div className="info-grid-2">
            <div className="info-row">
              <label>SKU / Code</label>
              <div className="value monospace">{product.sku || '—'}</div>
            </div>
            <div className="info-row">
              <label>Category</label>
              <div className="value">{product.category || '—'}</div>
            </div>
            <div className="info-row">
              <label>Size Range</label>
              <div className="value highlight">{product.size_range || product.sizing}</div>
            </div>
            <div className="info-row">
              <label>Packing Qty</label>
              <div className="value">{product.packing_quantity}</div>
            </div>
             <div className="info-row">
              <label>Purchase Rate</label>
              <div className="value font-bold">PKR {Math.round(product.purchase_rate)}</div>
            </div>
             <div className="info-row">
              <label>Sale Rate (Avg)</label>
              <div className="value font-bold green">PKR {Math.round(product.sale_rate)}</div>
            </div>
            {Boolean(product.web_price && product.web_price !== product.sale_rate) && (
              <div className="info-row">
                <label>Web Price (Avg)</label>
                <div className="value font-bold" style={{ color: '#0284c7' }}>PKR {Math.round(product.web_price)}</div>
              </div>
            )}
          </div>
        </div>

        {/* Variants Table - Full Width */}
        <div className="detail-card variants-section-full">
          <h3 className="card-title">Packet Contents / Variants</h3>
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
                    <th className="right-text">Desktop Rate</th>
                    <th className="right-text">Web Price</th>
                  </tr>
                </thead>
                <tbody>
                  {variants.map((variant) => (
                    <tr key={variant.id}>
                      <td><span className="badge-blue">{variant.size}</span></td>
                      <td className="text-center">{variant.letter}</td>
                      <td className="code-font">{variant.value}</td>
                      <td className="right-text font-bold">PKR {Math.round(variant.sale_rate || product.sale_rate)}</td>
                      <td className="right-text font-bold" style={{ color: '#0284c7' }}>PKR {Math.round(variant.web_price || variant.sale_rate || product.web_price || product.sale_rate)}</td>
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
