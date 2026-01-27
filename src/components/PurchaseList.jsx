import React, { useState, useEffect } from 'react';
import './PurchaseList.css';

const { ipcRenderer } = window.require('electron');

function PurchaseList({ onEditPurchase }) {
  const [purchases, setPurchases] = useState([]);
  const [filteredPurchases, setFilteredPurchases] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [purchaseItems, setPurchaseItems] = useState([]);
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    loadPurchases();
  }, []);

  useEffect(() => {
    filterPurchases();
  }, [searchTerm, purchases]);

  const loadPurchases = async () => {
    const data = await ipcRenderer.invoke('get-all-purchases');
    setPurchases(data);
    setFilteredPurchases(data);
  };

  const filterPurchases = () => {
    if (!searchTerm.trim()) {
      setFilteredPurchases(purchases);
      return;
    }

    const term = searchTerm.toLowerCase();
    const filtered = purchases.filter(p => 
      p.supplier_name.toLowerCase().includes(term) ||
      p.purchase_date.includes(term) ||
      p.notes?.toLowerCase().includes(term)
    );
    setFilteredPurchases(filtered);
  };

  const viewDetails = async (purchase) => {
    setSelectedPurchase(purchase);
    const items = await ipcRenderer.invoke('get-purchase-items', purchase.id);
    setPurchaseItems(items);
    setShowDetails(true);
  };

  const closeDetails = () => {
    setShowDetails(false);
    setSelectedPurchase(null);
    setPurchaseItems([]);
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  return (
    <div className="purchase-list-page">
      <header className="page-header">
        <h2 className="title">Purchase Records</h2>
        <div className="header-controls">
          <div className="search-box">
            <span className="search-icon">🔍</span>
            <input 
              type="text"
              placeholder="Search by supplier, date..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="search-input"
            />
          </div>
        </div>
      </header>

      <div className="list-container">
        <div className="list-header">
          <span className="count">{filteredPurchases.length} purchase{filteredPurchases.length !== 1 ? 's' : ''}</span>
        </div>

        <div className="table-wrapper">
          <table className="purchases-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Date</th>
                <th>Inv#</th>
                <th>Supplier</th>
                <th>Total Amount</th>
                <th>Notes</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredPurchases.length === 0 ? (
                <tr>
                  <td colSpan="7" className="no-data">
                    {searchTerm ? 'No purchases found matching your search' : 'No purchases recorded yet'}
                  </td>
                </tr>
              ) : (
                filteredPurchases.map((purchase) => (
                  <tr key={purchase.id}>
                    <td className="id-cell">#{purchase.id}</td>
                    <td>{formatDate(purchase.purchase_date)}</td>
                    <td>{purchase.invoice_no || '-'}</td>
                    <td className="supplier-cell">{purchase.supplier_name}</td>
                    <td className="amount-cell">PKR {parseFloat(purchase.total_amount).toFixed(2)}</td>
                    <td className="notes-cell">{purchase.notes || '-'}</td>
                    <td className="action-cell">
                      <button 
                        onClick={() => viewDetails(purchase)}
                        className="btn-view"
                      >
                        Details
                      </button>
                      <button 
                         onClick={() => onEditPurchase && onEditPurchase(purchase)}
                         className="btn-edit" 
                         style={{marginLeft: '8px', cursor: 'pointer', padding: '4px 8px'}}
                      >
                         Edit
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Details Modal */}
      {showDetails && selectedPurchase && (
        <div className="modal-overlay" onClick={closeDetails}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Purchase Details - #{selectedPurchase.id}</h3>
              <button onClick={closeDetails} className="btn-close">✕</button>
            </div>
            
            <div className="modal-body">
              <div className="info-grid">
                <div className="info-item">
                  <label>Purchase Date:</label>
                  <span>{formatDate(selectedPurchase.purchase_date)}</span>
                </div>
                <div className="info-item">
                  <label>Supplier:</label>
                  <span>{selectedPurchase.supplier_name}</span>
                </div>
                <div className="info-item">
                  <label>Invoice #:</label>
                  <span>{selectedPurchase.invoice_no || '-'}</span>
                </div>
                <div className="info-item">
                  <label>Total Amount:</label>
                  <span className="amount-highlight">PKR {parseFloat(selectedPurchase.total_amount).toFixed(2)}</span>
                </div>
                {selectedPurchase.notes && (
                  <div className="info-item full-width">
                    <label>Notes:</label>
                    <span>{selectedPurchase.notes}</span>
                  </div>
                )}
              </div>

              <div className="items-section">
                <h4>Items</h4>
                <table className="items-table">
                  <thead>
                    <tr>
                      <th>Description</th>
                      <th>Quantity</th>
                      <th>Rate</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {purchaseItems.map((item) => (
                      <tr key={item.id}>
                        <td>{item.item_description}</td>
                        <td className="center-text">{item.quantity}</td>
                        <td className="right-text">PKR {parseFloat(item.rate).toFixed(2)}</td>
                        <td className="right-text amount-highlight">PKR {parseFloat(item.amount).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default PurchaseList;
