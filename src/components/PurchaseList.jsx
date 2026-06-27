import React, { useState, useEffect } from 'react';
import './PurchaseList.css';
import { useDataVersion } from '../context/DataContext';

const { ipcRenderer } = window.require('electron');

function PurchaseList({ onEditPurchase, isActive }) {
  const purchasesVersion = useDataVersion('purchases');
  const [purchases, setPurchases] = useState([]);
  const [filteredPurchases, setFilteredPurchases] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [purchaseItems, setPurchaseItems] = useState([]);
  const [showDetails, setShowDetails] = useState(false);

  // Post Purchase State
  const [showPostModal, setShowPostModal] = useState(false);
  const [postFromId, setPostFromId] = useState('');
  const [postToId, setPostToId] = useState('');
  const [postPassword, setPostPassword] = useState('');
  const [postError, setPostError] = useState('');
  const [isPosting, setIsPosting] = useState(false);

  useEffect(() => {
    loadPurchases();

    // Ctrl+E shortcut
    const handleKeyDown = (e) => {
      if (!isActive) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        openPostModal();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive, purchasesVersion]);

  useEffect(() => {
    filterPurchases();
  }, [searchTerm, purchases]);

  const loadPurchases = async () => {
    const data = await ipcRenderer.invoke('get-all-purchases');
    setPurchases(data);
    setFilteredPurchases(data);
  };

  const openPostModal = () => {
    setPostFromId('');
    setPostToId('');
    setPostPassword('');
    setPostError('');
    setShowPostModal(true);
  };

  const handlePostPurchases = async (e) => {
    e.preventDefault();
    setPostError('');
    setIsPosting(true);

    if (!postFromId || !postToId || !postPassword) {
      setPostError('All fields are required');
      setIsPosting(false);
      return;
    }

    try {
      const result = await ipcRenderer.invoke('post-purchases', {
        fromId: postFromId,
        toId: postToId,
        password: postPassword
      });

      if (result.success) {
        setShowPostModal(false);
        loadPurchases(); // Reload to see changes
        // Optional: Show success toast
      } else {
        setPostError(result.error || 'Failed to post purchases');
      }
    } catch (err) {
      setPostError('An unexpected error occurred');
      console.error(err);
    } finally {
      setIsPosting(false);
    }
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
    const d = String(date.getDate()).padStart(2, '0');
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const y = date.getFullYear();
    return `${d}-${m}-${y}`;
  };

  return (
    <div className="purchase-list-page">
      <header className="page-header">
        <h2 className="title">Purchase Records</h2>
        <div className="header-controls">
          <button
            className="btn-primary"
            onClick={openPostModal}
            title="Post Purchases (Ctrl+E)"
          >
            Post Purchases
          </button>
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
                <th>Status</th>
                <th>Notes</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredPurchases.length === 0 ? (
                <tr>
                  <td colSpan="8" className="no-data">
                    {searchTerm ? 'No purchases found matching your search' : 'No purchases recorded yet'}
                  </td>
                </tr>
              ) : (
                filteredPurchases.map((purchase) => (
                  <tr key={purchase.id} className={purchase.is_posted ? 'row-posted' : ''}>
                    <td className="id-cell">#{purchase.id}</td>
                    <td>{formatDate(purchase.purchase_date)}</td>
                    <td>{purchase.invoice_no || '-'}</td>
                    <td className="supplier-cell">{purchase.supplier_name}</td>
                    <td className="amount-cell">PKR {parseFloat(purchase.total_amount).toFixed(2)}</td>
                    <td>
                      <span className={`status-badge ${purchase.is_posted ? 'status-posted' : 'status-draft'}`}>
                        {purchase.is_posted ? 'Posted' : 'Not Posted'}
                      </span>
                    </td>
                    <td className="notes-cell">{purchase.notes || '-'}</td>
                    <td className="action-cell">
                      <button
                        onClick={() => viewDetails(purchase)}
                        className="btn-view"
                      >
                        Details
                      </button>
                      {onEditPurchase && (
                        <button
                          onClick={() => onEditPurchase(purchase)}
                          className="btn-edit"
                          style={{ marginLeft: '8px', cursor: 'pointer', padding: '4px 8px' }}
                        >
                          Edit
                        </button>
                      )}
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
                <div className="info-item">
                  <label>Total Quantity:</label>
                  <span>{purchaseItems.reduce((sum, item) => sum + parseInt(item.quantity || 0), 0)}</span>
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
                      <th style={{ width: '40px' }}>#</th>
                      <th>Item No</th>
                      <th>Description</th>
                      <th className="center-text">Quantity</th>
                      <th className="right-text">Rate</th>
                      <th className="right-text">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {purchaseItems.map((item, index) => (
                      <tr key={item.id}>
                        <td style={{ fontWeight: 'bold' }}>{index + 1}</td>
                        <td className="item-no-cell">{item.item_code || item.item_no || '-'}</td>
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

      {/* Post Purchase Modal */}
      {showPostModal && (
        <div className="modal-overlay">
          <div className="modal-content post-modal" style={{ maxWidth: '400px' }}>
            <div className="modal-header">
              <h3>Post Purchases</h3>
              <button onClick={() => setShowPostModal(false)} className="btn-close">✕</button>
            </div>
            <form onSubmit={handlePostPurchases}>
              <div className="modal-body">
                {postError && <div className="error-message" style={{ color: 'red', marginBottom: '10px' }}>{postError}</div>}

                <div className="form-group" style={{ marginBottom: '10px' }}>
                  <label>From Purchase No</label>
                  <input
                    type="number"
                    value={postFromId}
                    onChange={e => setPostFromId(e.target.value)}
                    className="form-input"
                    required
                    autoFocus
                  />
                </div>

                <div className="form-group" style={{ marginBottom: '10px' }}>
                  <label>To Purchase No</label>
                  <input
                    type="number"
                    value={postToId}
                    onChange={e => setPostToId(e.target.value)}
                    className="form-input"
                    required
                  />
                </div>

                <div className="form-group" style={{ marginBottom: '20px' }}>
                  <label>Password</label>
                  <input
                    type="password"
                    value={postPassword}
                    onChange={e => setPostPassword(e.target.value)}
                    className="form-input"
                    required
                  />
                </div>

                <div className="modal-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                  <button type="button" onClick={() => setShowPostModal(false)} className="btn-secondary">Cancel</button>
                  <button type="submit" className="btn-primary" disabled={isPosting}>
                    {isPosting ? 'Posting...' : 'Post Purchases'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default React.memo(PurchaseList, (prev, next) => prev.isActive === next.isActive);
