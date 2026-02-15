import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { generateTSPL } from '../utils/TSPLGenerator';
import './BarcodeSheet.css';

const { ipcRenderer } = window.require('electron');

function BarcodeSheet({ items, onClose }) {
  const barcodeRefs = useRef({});
  const [printMode, setPrintMode] = useState('browser'); // 'browser' | 'direct'
  const [printers, setPrinters] = useState([]);
  const [selectedPrinter, setSelectedPrinter] = useState('');
  const [isPrinting, setIsPrinting] = useState(false);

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
              width: 1,
              height: 15,
              displayValue: false,
              fontSize: 12,
              margin: 0
            });
          } catch (err) {
            console.error('Barcode generation failed:', err);
          }
        }
      }
    });
  }, [items]);

  useEffect(() => {
    // Load printers
    const loadPrinters = async () => {
      try {
        const list = await ipcRenderer.invoke('get-printers');
        setPrinters(list || []);
        // Attempt to auto-select a TSC printer or default
        const defaultPrinter = list.find(p => p.isDefault) || list[0];
        if (defaultPrinter) setSelectedPrinter(defaultPrinter.name);

        const tsc = list.find(p => p.name.toUpperCase().includes('TSC'));
        if (tsc) setSelectedPrinter(tsc.name);

      } catch (err) {
        console.error('Failed to load printers:', err);
      }
    };
    loadPrinters();
  }, []);

  const handleBrowserPrint = () => {
    // Direct browser print
    window.print();
  };

  const handleDirectPrint = async () => {
    if (!selectedPrinter) {
      alert('Please select a printer.');
      return;
    }

    setIsPrinting(true);
    try {
      const tsplData = generateTSPL(items);
      const result = await ipcRenderer.invoke('print-raw', {
        printerName: selectedPrinter,
        data: tsplData
      });

      if (result.success) {
        alert('Sent to printer!');
      } else {
        alert('Print Failed: ' + result.error);
      }
    } catch (err) {
      console.error('Direct Print Error:', err);
      alert('Error: ' + err.message);
    } finally {
      setIsPrinting(false);
    }
  };

  const handlePrint = () => {
    if (printMode === 'browser') {
      handleBrowserPrint();
    } else {
      handleDirectPrint();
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
        <div className="controls-left">
          <button onClick={onClose} className="btn-back">← Back</button>

          <div className="mode-toggle">
            <label>
              <input
                type="radio"
                name="printMode"
                value="browser"
                checked={printMode === 'browser'}
                onChange={() => setPrintMode('browser')}
              />
              Browser Print (A4/BSheets)
            </label>
            <label>
              <input
                type="radio"
                name="printMode"
                value="direct"
                checked={printMode === 'direct'}
                onChange={() => setPrintMode('direct')}
              />
              Direct TSPL (Roll Printer)
            </label>
          </div>

          {printMode === 'direct' && (
            <select
              className="printer-select"
              value={selectedPrinter}
              onChange={(e) => setSelectedPrinter(e.target.value)}
            >
              <option value="">Select Printer...</option>
              {printers.map(p => (
                <option key={p.name} value={p.name}>{p.name}</option>
              ))}
            </select>
          )}
        </div>

        <button onClick={handlePrint} className="btn-print-now" disabled={isPrinting}>
          {isPrinting ? 'Sending...' : (printMode === 'direct' ? '🖨️ Print Labels' : '📄 Print via Browser')}
        </button>
      </div>

      <div className="print-info no-print">
        {printMode === 'browser' ? (
          <p>ℹ️ Generates HTML for standard printers. Use browser settings to adjust scale/margins.</p>
        ) : (
          <p>ℹ️ Sends raw TSPL commands to 50x25mm label printer. Ensure printer is connected and shared if necessary.</p>
        )}
      </div>

      <div className="barcode-sheet">
        {labels.map((label) => (
          <div key={label.uniqueKey} className="barcode-label">
            <div className="label-header">
              <div className="label-item-code">{label.item_code}</div>
              <div className="label-brand">ATG</div>
            </div>
            <img ref={el => barcodeRefs.current[label.uniqueKey] = el} className="barcode-canvas" alt="" />

            <p className="label-item-name">
              {[label.size_range, label.item_name].filter(Boolean).join(' ')}
            </p>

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
