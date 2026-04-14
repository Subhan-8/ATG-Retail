import React, { useState, useEffect } from 'react';
import './BarcodePrint.css';
import BarcodeSheet from './BarcodeSheet';

const { ipcRenderer } = window.require('electron');

function BarcodePrint() {
  const [mode, setMode] = useState('purchase'); // 'purchase' or 'manual'
  const [purchases, setPurchases] = useState([]);
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [purchaseDetails, setPurchaseDetails] = useState([]);
  const [showPrintPreview, setShowPrintPreview] = useState(false);

  // Manual mode state
  const [manualItems, setManualItems] = useState([]);
  const [manualItemCode, setManualItemCode] = useState('');
  const [manualQuantity, setManualQuantity] = useState(1);
  const [manualMessage, setManualMessage] = useState('');

  useEffect(() => {
    if (mode === 'purchase') {
      loadPurchases();
    }
  }, [mode]);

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

  const handleAddItemManually = async () => {
    if (!manualItemCode.trim()) {
      setManualMessage('Please enter an item code.');
      return;
    }
    if (manualQuantity <= 0) {
      setManualMessage('Quantity must be greater than 0.');
      return;
    }

    const cleanedCode = manualItemCode.trim().toUpperCase();
    const found = await ipcRenderer.invoke('find-item-by-code', cleanedCode);

    if (!found) {
      setManualMessage(`Item ${cleanedCode} not found.`);
      return;
    }

    setManualItems(prev => [
      ...prev,
      {
        item_code: cleanedCode,
        item_name: found.variant_name || `${found.size}+${found.description} ${found.label}`,
        sale_rate: found.sale_rate,
        quantity: manualQuantity
      }
    ]);

    setManualItemCode('');
    setManualQuantity(1);
    setManualMessage('');
  };

  const handleRemoveManualItem = (index) => {
    setManualItems(prev => prev.filter((_, i) => i !== index));
  };

  const handlePrint = () => {
    setShowPrintPreview(true);
  };

  const closePrintPreview = () => {
    setShowPrintPreview(false);
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const getItemsToPrint = () => {
    return mode === 'purchase' ? purchaseDetails : manualItems;
  };

  return (
    <div className="barcode-print-page">
      {!showPrintPreview ? (
        <>
          <header className="page-header">
            <h2 className="title">Barcode Printing</h2>
            <div className="mode-selector">
              <button className={`mode-btn ${mode === 'purchase' ? 'active' : ''}`} onClick={() => setMode('purchase')}>
                From Purchase
              </button>
              <button className={`mode-btn ${mode === 'manual' ? 'active' : ''}`} onClick={() => setMode('manual')}>
                Manual Input
              </button>
            </div>
          </header>

          {mode === 'purchase' && (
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
          )}

          {mode === 'manual' && (
            <div className="manual-input-panel">
              <div className="manual-form">
                <h3 className="panel-title">Add Item for Printing</h3>
                <div className="form-row">
                  <input
                    type="text"
                    placeholder="Enter Item Code"
                    value={manualItemCode}
                    onChange={(e) => setManualItemCode(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddItemManually()}
                  />
                  <input
                    type="number"
                    placeholder="Quantity"
                    value={manualQuantity}
                    onChange={(e) => setManualQuantity(parseInt(e.target.value, 10) || 1)}
                    min="1"
                    onKeyDown={(e) => e.key === 'Enter' && handleAddItemManually()}
                  />
                  <button onClick={handleAddItemManually}>Add</button>
                </div>
                {manualMessage && <p className="manual-message">{manualMessage}</p>}
              </div>

              <div className="details-panel">
                <div className="details-header">
                  <h3 className="panel-title">Items to Print</h3>
                  <button
                    className="btn-print"
                    onClick={handlePrint}
                    disabled={manualItems.length === 0}
                  >
                    🖨️ Print Barcodes ({manualItems.reduce((acc, item) => acc + item.quantity, 0)} labels)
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
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {manualItems.map((item, idx) => (
                        <tr key={idx}>
                          <td className="item-code">{item.item_code}</td>
                          <td>{item.item_name}</td>
                          <td className="rate">PKR {item.sale_rate}</td>
                          <td className="qty">{item.quantity}</td>
                          <td>
                            <button className="btn-remove" onClick={() => handleRemoveManualItem(idx)}>x</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {manualItems.length === 0 && (
                    <div className="no-data">No items added yet.</div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <BarcodeSheet items={getItemsToPrint()} onClose={closePrintPreview} />
      )}
    </div>
  );
}

export default BarcodePrint;
