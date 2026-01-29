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
              width: 1.5,
              height: 22,
              displayValue: false,
              fontSize: 12,
              margin: 1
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
      // Request PDF generation from Electron
      const result = await ipcRenderer.invoke('print-barcodes-pdf');
      if (!result.success) {
        console.error('Print failed:', result.error);
        alert('Print failed. Please try again.');
      }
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
        <div className="print-info">
          <p>� Clicking Print will generate a PDF that opens in your PDF viewer. From there, you can print with full access to all printer settings including paper size, orientation, and quality.</p>
        </div>
        <button onClick={handlePrint} className="btn-print-now">📄 Generate PDF to Print</button>
      </div>

      <div className="barcode-sheet">
        {labels.map((label) => (
          <div key={label.uniqueKey} className="barcode-label">
            <div className="label-header">
              <div className="label-item-code">{label.item_code}</div>
              <div className="label-brand">ATG</div>
            </div>
            <canvas
              ref={(el) => (barcodeRefs.current[label.uniqueKey] = el)}
              className="barcode-canvas"
            />
            <div className="label-item-name">{label.item_name}</div>
            <div className="label-footer">
              <div className="label-size">{label.size}</div>
              <div className="label-price">Rs:{label.sale_rate}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default BarcodeSheet;
