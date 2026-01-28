import React, { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import './BarcodeSheet.css';

const { ipcRenderer } = window.require('electron');

function BarcodeSheet({ items, onClose }) {
  const barcodeRefs = useRef({});

  useEffect(() => {
    // Generate all barcodes after component mounts
    items.forEach((item) => {
      for (let i = 0; i < item.quantity; i++) {
        const key = `${item.item_code}-${i}`;
        const canvas = barcodeRefs.current[key];
        if (canvas) {
          try {
            JsBarcode(canvas, item.item_code, {
              format: 'CODE128',
              width: 2,
              height: 50,
              displayValue: false,
              margin: 5
            });
          } catch (err) {
            console.error('Barcode generation failed:', err);
          }
        }
      }
    });
  }, [items]);

  const handlePrint = async () => {
    try {
      // Use Electron's print method
      await ipcRenderer.invoke('print-barcodes');
    } catch (err) {
      console.error('Print failed:', err);
      // Fallback to browser print
      window.print();
    }
  };

  // Generate labels array (repeat based on quantity)
  const generateLabels = () => {
    const labels = [];
    items.forEach((item) => {
      for (let i = 0; i < item.quantity; i++) {
        labels.push({
          ...item,
          uniqueKey: `${item.item_code}-${i}`
        });
      }
    });
    return labels;
  };

  const labels = generateLabels();

  return (
    <div className="barcode-sheet-container">
      <div className="print-controls no-print">
        <button onClick={onClose} className="btn-back">← Back to Selection</button>
        <button onClick={handlePrint} className="btn-print-now">🖨️ Print Now</button>
      </div>

      <div className="barcode-sheet">
        {labels.map((label) => (
          <div key={label.uniqueKey} className="barcode-label">
            <canvas
              ref={(el) => (barcodeRefs.current[label.uniqueKey] = el)}
              className="barcode-canvas"
            />
            <div className="label-item-code">{label.item_code}</div>
            <div className="label-item-name">{label.item_name}</div>
            <div className="label-price">Rs: {label.sale_rate}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default BarcodeSheet;
