import React, { useState, useEffect } from 'react';
import './BarcodePrint.css';
import BarcodeSheet from './BarcodeSheet';

const { ipcRenderer } = window.require('electron');

function BarcodePrint() {
  const [purchases, setPurchases] = useState([]);
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [purchaseDetails, setPurchaseDetails] = useState([]);
  const [showPrintPreview, setShowPrintPreview] = useState(false);

  useEffect(() => {
    loadPurchases();
  }, []);

  const loadPurchases = async () => {
    const data = await ipcRenderer.invoke('get-all-purchases');
    setPurchases(data);
  };

  const handleSelectPurchase = async (purchase) => {
    if (!purchase.is_posted) return; // Only allow posted purchases

    setSelectedPurchase(purchase);
    
    // Fetch detailed items with sale rates
    const items = await ipcRenderer.invoke('get-purchase-barcode-data', purchase.id);
    setPurchaseDetails(items);
  };

  const handlePrint = () => {
    setShowPrintPreview(true);
    // Delay to ensure component renders before printing
    setTimeout(() => {
      window.print();
    }, 100);
  };

  const closePrintPreview = () => {
    setShowPrintPreview(false);
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  return (
    <div className="barcode-print-page">
      {!showPrintPreview ? (
        <>
          <header className="page-header">
            <h2 className="title">Barcode Printing</h2>
          </header>

          <div className="content-grid">
            {/* Left: Purchase List */}
            <div className="purchases-panel">
              <h3 className="panel-title">Select Purchase</h3>
              <div className="purchases-list">
                {purchases.map(purchase => (
                  <div
                    key={purchase.id}
                    className={`purchase-item ${purchase.is_posted ? 'posted' : 'not-posted'} ${selectedPurchase?.id === purchase.id ? 'selected' : ''}`}
                    onClick={() => handleSelectPurchase(purchase)}
                  >
                    <div className="purchase-header">
                      <span className="purchase-id">#{purchase.id}</span>
                      <span className={`status-badge ${purchase.is_posted ? 'status-posted' : 'status-draft'}`}>
                        {purchase.is_posted ? 'Posted' : 'Not Posted'}
                      </span>
                    </div>
                    <div className="purchase-info">
                      <div className="info-row">
                        <span className="label">Date:</span>
                        <span>{formatDate(purchase.purchase_date)}</span>
                      </div>
                      <div className="info-row">
                        <span className="label">Supplier:</span>
                        <span>{purchase.supplier_name}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Purchase Details */}
            <div className="details-panel">
              {selectedPurchase ? (
                <>
                  <div className="details-header">
                    <h3 className="panel-title">Purchase #{selectedPurchase.id} - Items</h3>
                    <button 
                      className="btn-print" 
                      onClick={handlePrint}
                      disabled={purchaseDetails.length === 0}
                    >
                      🖨️ Print Barcodes
                    </button>
                  </div>

                  <div className="items-table-container">
                    <table className="items-table">
                      <thead>
                        <tr>
                          <th>Item No</th>
                          <th>Item Name</th>
                          <th>Sale Rate</th>
                          <th>Quantity</th>
                          <th>Labels</th>
                        </tr>
                      </thead>
                      <tbody>
                        {purchaseDetails.map((item, idx) => (
                          <tr key={idx}>
                            <td className="item-code">{item.item_code}</td>
                            <td>{item.item_name}</td>
                            <td className="rate">PKR {item.sale_rate}</td>
                            <td className="qty">{item.quantity}</td>
                            <td className="labels-count">{item.quantity} labels</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    
                    {purchaseDetails.length === 0 && (
                      <div className="no-data">No items found for this purchase</div>
                    )}
                  </div>
                </>
              ) : (
                <div className="no-selection">
                  <div className="placeholder-icon">📦</div>
                  <p>Select a posted purchase to view items</p>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <BarcodeSheet items={purchaseDetails} onClose={closePrintPreview} />
      )}
    </div>
  );
}

export default BarcodePrint;
