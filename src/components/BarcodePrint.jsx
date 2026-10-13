import React, { useState, useEffect, useRef, useMemo } from 'react';
import './NewSale.css'; // Direct import to inherit perfect styling
import './BarcodePrint.css'; // For small adjustments if needed
import BarcodeSheet from './BarcodeSheet';

const { ipcRenderer } = window.require('electron');

function BarcodePrint({ isActive }) {
  const [mode, setMode] = useState('manual'); // 'manual' or 'purchase'
  const [purchases, setPurchases] = useState([]);
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  
  // Unified items list for printing
  const [items, setItems] = useState([]);
  const [selectedIndices, setSelectedIndices] = useState(new Set());
  const [lastClickedIdx, setLastClickedIdx] = useState(null);
  const [draftCode, setDraftCode] = useState('');
  const [message, setMessage] = useState('');
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(null);

  const inputRef = useRef(null);
<<<<<<< HEAD
  const purchaseTableWrapRef = useRef(null);
  const isDraggingRef = useRef(false);
  const dragStartIdxRef = useRef(null);
  const dragInitialSelectedRef = useRef(new Set());
  const hasDraggedRef = useRef(false);
  const autoScrollTimerRef = useRef(null);
  const currentMouseYRef = useRef(0);

  const stopAutoScroll = () => {
    if (autoScrollTimerRef.current) {
      cancelAnimationFrame(autoScrollTimerRef.current);
      autoScrollTimerRef.current = null;
    }
  };

  const updateDragSelection = (currentIdx) => {
    if (dragStartIdxRef.current === null) return;
    const start = dragStartIdxRef.current;
    const min = Math.min(start, currentIdx);
    const max = Math.max(start, currentIdx);

    const next = new Set(dragInitialSelectedRef.current);
    for (let i = min; i <= max; i++) {
      next.add(i);
    }
    setSelectedIndices(next);
  };

  const startAutoScroll = (direction, speed) => {
    stopAutoScroll();
    const step = () => {
      if (!isDraggingRef.current || !purchaseTableWrapRef.current) {
        stopAutoScroll();
        return;
      }
      const container = purchaseTableWrapRef.current;
      container.scrollTop += direction * speed;

      // Find which row is currently visible at the viewport edge
      const rect = container.getBoundingClientRect();
      const checkY = direction > 0 ? rect.bottom - 15 : rect.top + 15;
      const el = document.elementFromPoint(rect.left + 50, checkY);
      const row = el?.closest('tr[data-index]');
      if (row) {
        const rowIdx = parseInt(row.getAttribute('data-index'), 10);
        if (!isNaN(rowIdx)) {
          updateDragSelection(rowIdx);
        }
      }

      autoScrollTimerRef.current = requestAnimationFrame(step);
    };
    autoScrollTimerRef.current = requestAnimationFrame(step);
  };

  // Global mouse move & up to reliably support smooth drag selection and auto-scrolling
  useEffect(() => {
    const handleGlobalMouseMove = (e) => {
      if (!isDraggingRef.current || mode !== 'purchase') return;
      currentMouseYRef.current = e.clientY;

      const container = purchaseTableWrapRef.current;
      if (!container) return;

      const rect = container.getBoundingClientRect();
      const edgeThreshold = 50; // px from top or bottom edge

      if (e.clientY < rect.top + edgeThreshold && e.clientY > rect.top - 80) {
        // Dragging near / above top edge -> scroll up
        const intensity = Math.min(1, Math.max(0.2, (rect.top + edgeThreshold - e.clientY) / edgeThreshold));
        startAutoScroll(-1, Math.max(6, intensity * 22));
      } else if (e.clientY > rect.bottom - edgeThreshold && e.clientY < rect.bottom + 80) {
        // Dragging near / below bottom edge -> scroll down
        const intensity = Math.min(1, Math.max(0.2, (e.clientY - (rect.bottom - edgeThreshold)) / edgeThreshold));
        startAutoScroll(1, Math.max(6, intensity * 22));
      } else {
        stopAutoScroll();
      }
    };

    const handleGlobalMouseUp = () => {
      stopAutoScroll();
      isDraggingRef.current = false;
      dragStartIdxRef.current = null;
    };

    window.addEventListener('mousemove', handleGlobalMouseMove);
    window.addEventListener('mouseup', handleGlobalMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleGlobalMouseMove);
      window.removeEventListener('mouseup', handleGlobalMouseUp);
      stopAutoScroll();
    };
  }, [mode, items]);
=======
  const isDraggingRef = useRef(false);
  const dragStartIdxRef = useRef(null);
  const dragInitialSelectedRef = useRef(new Set());

  // Global mouse up to reliably stop drag selection anywhere on the screen
  useEffect(() => {
    const handleGlobalMouseUp = () => {
      isDraggingRef.current = false;
      dragStartIdxRef.current = null;
    };
    window.addEventListener('mouseup', handleGlobalMouseUp);
    return () => window.removeEventListener('mouseup', handleGlobalMouseUp);
  }, []);
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0

  useEffect(() => {
    if (isActive && mode === 'purchase') {
      loadPurchases();
    }
  }, [mode, isActive]);

  // Keep focus on scanner input like NewSale
  useEffect(() => {
    if (isActive && !showPrintPreview) {
      setTimeout(() => {
        inputRef.current?.focus();
        
        // Auto-scroll the table wrap exactly like NewSale
        const tableWrap = document.querySelector('.sale-table-wrap');
        if (tableWrap) {
          tableWrap.scrollTo({
            top: tableWrap.scrollHeight,
            behavior: 'smooth'
          });
        }
      }, 100);
    }
  }, [isActive, showPrintPreview, mode, items.length]);

  const loadPurchases = async () => {
    const data = await ipcRenderer.invoke('get-all-purchases');
    setPurchases(data);
  };

  const handleSelectPurchase = async (purchase) => {
    if (!purchase.is_posted) return;
    setSelectedPurchase(purchase);
    setIsLoading(true);
    try {
      const purchaseItems = await ipcRenderer.invoke('get-purchase-barcode-data', purchase.id);
      const mapped = purchaseItems.map(item => ({
        ...item,
        quantity: item.quantity || 1
      }));
      setItems(mapped);
      // Select all items by default on purchase load
      setSelectedIndices(new Set(mapped.map((_, idx) => idx)));
      setLastClickedIdx(null);
    } catch (err) {
      console.error('Failed to load purchase items:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const addFromDraft = async () => {
    if (!draftCode.trim()) return;
    
    const cleanedCode = draftCode.trim().toUpperCase();
    setIsLoading(true);
    try {
      const found = await ipcRenderer.invoke('find-item-by-code', cleanedCode);

      if (!found) {
        setMessage(`Item ${cleanedCode} not found.`);
        setTimeout(() => setMessage(''), 3000);
        setDraftCode('');
        // Re-focus immediately
        setTimeout(() => {
          inputRef.current?.focus();
        }, 10);
        return;
      }

      // Check if already in list
      const existingIdx = items.findIndex(it => it.item_code === cleanedCode);
      if (existingIdx !== -1) {
        const newItems = [...items];
        newItems[existingIdx].quantity += 1;
        setItems(newItems);
        setSelectedIndices(prev => new Set([...prev, existingIdx]));
      } else {
        const newIdx = items.length;
        setItems(prev => [
          ...prev,
          {
            id: found.id || found.variant_id,
            item_code: cleanedCode,
            item_name: found.variant_name || `${found.size}+${found.description} ${found.label}`,
            item_description: found.variant_name || `${found.size}+${found.description} ${found.label}`,
            sale_rate: found.sale_rate,
            quantity: 1
          }
        ]);
        setSelectedIndices(prev => new Set([...prev, newIdx]));
      }

      setDraftCode('');
      setMessage('');
    } catch (err) {
      console.error('Error adding item:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const removeItem = (idx) => {
    setItems(prev => prev.filter((_, i) => i !== idx));
    setSelectedIndices(prev => {
      const next = new Set();
      prev.forEach(i => {
        if (i < idx) next.add(i);
        else if (i > idx) next.add(i - 1);
      });
      return next;
    });
  };

  const updateItemQty = (idx, val) => {
    const qty = parseInt(val, 10) || 0;
    setItems(prev => {
      const newItems = [...prev];
      newItems[idx].quantity = qty;
      return newItems;
    });
  };

  const resetList = () => {
    setItems([]);
    setSelectedIndices(new Set());
    setLastClickedIdx(null);
    setDraftCode('');
    setMessage('');
    setSelectedPurchase(null);
  };

<<<<<<< HEAD
  // Drag-and-click selection logic (purchase mode only)
  const handleRowMouseDown = (e, idx) => {
    if (mode !== 'purchase') return;
=======
  // Drag-and-click selection logic
  const handleRowMouseDown = (e, idx) => {
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
    if (e.button !== 0) return; // Left click only
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;

    e.preventDefault(); // Stop text dragging / native browser select
    isDraggingRef.current = true;
    dragStartIdxRef.current = idx;
<<<<<<< HEAD
    hasDraggedRef.current = false;
=======
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0

    if (e.shiftKey && lastClickedIdx !== null) {
      // Shift-click range select
      const min = Math.min(lastClickedIdx, idx);
      const max = Math.max(lastClickedIdx, idx);
      const next = new Set(e.ctrlKey || e.metaKey ? selectedIndices : []);
      for (let i = min; i <= max; i++) next.add(i);
      setSelectedIndices(next);
<<<<<<< HEAD
      setLastClickedIdx(idx);
=======
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
      isDraggingRef.current = false;
      return;
    }

    setLastClickedIdx(idx);

    if (e.ctrlKey || e.metaKey) {
      // Ctrl/Cmd + click: toggle row while preserving rest
      dragInitialSelectedRef.current = new Set(selectedIndices);
      setSelectedIndices(prev => {
        const next = new Set(prev);
        if (next.has(idx)) next.delete(idx);
        else next.add(idx);
        return next;
      });
    } else {
<<<<<<< HEAD
      // Normal click: toggle row while keeping other selections, and allow drag to expand
      const wasSelected = selectedIndices.has(idx);
      dragInitialSelectedRef.current = new Set(selectedIndices);
      setSelectedIndices(prev => {
        const next = new Set(prev);
        if (wasSelected) next.delete(idx);
        else next.add(idx);
        return next;
      });
=======
      // Normal click: start fresh selection at this row
      dragInitialSelectedRef.current = new Set();
      setSelectedIndices(new Set([idx]));
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
    }
  };

  const handleRowMouseEnter = (idx) => {
<<<<<<< HEAD
    if (mode !== 'purchase' || !isDraggingRef.current || dragStartIdxRef.current === null) return;
    hasDraggedRef.current = true;
    updateDragSelection(idx);
=======
    if (!isDraggingRef.current || dragStartIdxRef.current === null) return;
    const start = dragStartIdxRef.current;
    const min = Math.min(start, idx);
    const max = Math.max(start, idx);

    const next = new Set(dragInitialSelectedRef.current);
    for (let i = min; i <= max; i++) {
      next.add(i);
    }
    setSelectedIndices(next);
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
  };

  const toggleRowCheckbox = (e, idx) => {
    e.stopPropagation();
    setSelectedIndices(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
    setLastClickedIdx(idx);
  };

  const selectAll = () => {
    setSelectedIndices(new Set(items.map((_, i) => i)));
  };

  const deselectAll = () => {
    setSelectedIndices(new Set());
  };

  const invertSelection = () => {
    setSelectedIndices(prev => {
      const next = new Set();
      items.forEach((_, i) => {
        if (!prev.has(i)) next.add(i);
      });
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (items.length === 0) return;
    if (selectedIndices.size === items.length) {
      deselectAll();
    } else {
      selectAll();
    }
  };

<<<<<<< HEAD
  // In manual mode, all items print directly without selection. In purchase mode, only selected items print.
  const itemsToPrint = useMemo(() => {
    if (items.length === 0) return [];
    if (mode === 'manual') return items;
    return items.filter((_, idx) => selectedIndices.has(idx));
  }, [items, mode, selectedIndices]);
=======
  // Only the items selected by the user are sent for barcode preview and printing
  const itemsToPrint = useMemo(() => {
    if (items.length === 0) return [];
    return items.filter((_, idx) => selectedIndices.has(idx));
  }, [items, selectedIndices]);
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0

  const selectedLabelsCount = useMemo(() => {
    return itemsToPrint.reduce((acc, it) => acc + (parseInt(it.quantity) || 0), 0);
  }, [itemsToPrint]);

  const totalLabels = useMemo(() => {
    return items.reduce((acc, it) => acc + (parseInt(it.quantity) || 0), 0);
  }, [items]);

  const handlePrint = () => {
    if (itemsToPrint.length === 0) return;
    setShowPrintPreview(true);
  };

  useEffect(() => {
    // Auto-scroll the table wrap exactly like NewSale
    const tableWrap = document.querySelector('.sale-table-wrap');
    if (tableWrap) {
      tableWrap.scrollTo({
        top: tableWrap.scrollHeight,
        behavior: 'smooth'
      });
    }
    
    if (isActive && !showPrintPreview) {
      // ONLY steal focus if NOT currently editing a quantity field
      const activeEl = document.activeElement;
      const isEditingQty = activeEl?.classList.contains('qty-field');
      
      if (!isEditingQty) {
        inputRef.current?.focus();
      }
    }
  }, [items, isActive, showPrintPreview, message]);

  const handleQtyKeyDown = (e, idx) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      removeItem(idx);
      // After removal, focus the previous item or the scan input
      setTimeout(() => {
        const remainingQtys = document.querySelectorAll('.qty-field');
        if (remainingQtys.length > 0) {
          const nextTarget = remainingQtys[Math.min(idx, remainingQtys.length - 1)];
          nextTarget?.focus();
        } else {
          inputRef.current?.focus();
        }
      }, 0);
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      inputRef.current?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevQty = document.querySelectorAll('.qty-field')[idx - 1];
      if (prevQty) prevQty.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextQty = document.querySelectorAll('.qty-field')[idx + 1];
      if (nextQty) {
        nextQty.focus();
      } else {
        inputRef.current?.focus();
      }
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  return (
    <div className="sale-page">
      {showPrintPreview ? (
        <BarcodeSheet items={itemsToPrint} onClose={() => setShowPrintPreview(false)} />
      ) : (
        <>
          {/* EXACT CLONE OF NewSale topbar */}
          <div className="sale-topbar">
            <div className="topbar-left">
              <span className="topbar-title blue">
                {mode === 'purchase' ? 'Purchase Barcode Printing' : 'Manual Barcode Printing'}
              </span>
              <div className="mode-tabs-container">
                <button 
                  className={`topbar-btn ${mode === 'manual' ? 'topbar-btn-primary' : 'topbar-btn-secondary'}`}
                  onClick={() => { setMode('manual'); resetList(); }}
                  style={{ padding: '4px 12px', fontSize: '0.8rem' }}
                >
                  Manual / Scan
                </button>
                <button 
                  className={`topbar-btn ${mode === 'purchase' ? 'topbar-btn-primary' : 'topbar-btn-secondary'}`}
                  onClick={() => { setMode('purchase'); resetList(); }}
                  style={{ padding: '4px 12px', fontSize: '0.8rem', marginLeft: '5px' }}
                >
                  From Purchase
                </button>
              </div>
            </div>
            <div className="topbar-right">
              <button className="topbar-btn topbar-btn-tertiary" onClick={resetList}>Reset List</button>
              <button 
                className="topbar-btn topbar-btn-primary" 
                onClick={handlePrint}
                disabled={itemsToPrint.length === 0}
                style={{
                  background: itemsToPrint.length === 0 ? '#9ca3af' : undefined,
                  cursor: itemsToPrint.length === 0 ? 'not-allowed' : 'pointer'
                }}
<<<<<<< HEAD
                title={itemsToPrint.length === 0 ? (mode === 'purchase' ? "Select barcodes to print" : "Add items to print") : `Print ${selectedLabelsCount} labels`}
              >
                {itemsToPrint.length === 0 
                  ? (mode === 'purchase' ? 'Select Barcodes to Print' : 'Add Items to Print')
                  : `🖨️ Print ${selectedLabelsCount} Labels ${mode === 'purchase' && items.length > 0 && selectedIndices.size < items.length ? `(${selectedIndices.size}/${items.length})` : ''}`
=======
                title={itemsToPrint.length === 0 ? "Select barcodes to print" : `Print ${selectedLabelsCount} labels`}
              >
                {itemsToPrint.length === 0 
                  ? 'Select Barcodes to Print'
                  : `🖨️ Print ${selectedLabelsCount} Labels ${items.length > 0 && selectedIndices.size < items.length ? `(${selectedIndices.size}/${items.length})` : ''}`
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
                }
              </button>
            </div>
          </div>

          {message && <div className="message">{message}</div>}

          <div className="sale-body" style={{ paddingTop: '16px' }}>
            {mode === 'purchase' ? (
              <div className="barcode-purchase-split" style={{ display: 'flex', gap: '16px', width: '100%', height: '100%' }}>
                <div className="purchase-side-panel" style={{ flex: '0 0 300px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 'bold', color: '#6b7280', textTransform: 'uppercase' }}>Select Purchase</span>
                  <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {purchases.map(p => (
                      <div 
                        key={p.id} 
                        className={`purchase-item-card ${selectedPurchase?.id === p.id ? 'active' : ''} ${!p.is_posted ? 'unposted' : ''}`}
                        onClick={() => handleSelectPurchase(p)}
                        style={{
                          padding: '10px',
                          border: `2px solid ${selectedPurchase?.id === p.id ? '#4f46e5' : '#e5e7eb'}`,
                          borderRadius: '8px',
                          background: selectedPurchase?.id === p.id ? '#f5f3ff' : '#fff',
                          cursor: p.is_posted ? 'pointer' : 'not-allowed',
                          opacity: p.is_posted ? 1 : 0.6
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                            <strong style={{ fontSize: '0.9rem' }}>#{p.id}</strong>
                            <span style={{ 
                              fontSize: '0.6rem', 
                              padding: '2px 6px', 
                              borderRadius: '4px', 
                              background: p.is_posted ? '#e1ffeb' : '#f3f6f9',
                              color: p.is_posted ? '#1bc5bd' : '#7e8299',
                              fontWeight: 'bold',
                              textTransform: 'uppercase'
                            }}>
                              {p.is_posted ? 'Posted' : 'Draft'}
                            </span>
                          </div>
                          <span style={{ fontSize: '0.75rem', color: '#6b7280' }}>{formatDate(p.purchase_date)}</span>
                        </div>
                        <div style={{ fontSize: '0.85rem', color: '#374151', fontWeight: '600' }}>{p.supplier_name}</div>
                      </div>
                    ))}
                  </div>
                </div>
                
<<<<<<< HEAD
                <div className="sale-table-wrap" ref={purchaseTableWrapRef} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
=======
                <div className="sale-table-wrap" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
                   {items.length > 0 && (
                     <div className="barcode-select-toolbar">
                       <div className="barcode-select-actions">
                         <button type="button" className="barcode-tool-btn" onClick={selectAll} disabled={items.length === 0}>
                           ✓ Select All
                         </button>
                         <button type="button" className="barcode-tool-btn" onClick={deselectAll} disabled={selectedIndices.size === 0}>
                           ✕ Deselect All
                         </button>
                         <button type="button" className="barcode-tool-btn" onClick={invertSelection} disabled={items.length === 0}>
                           ⇄ Invert
                         </button>
                         <span className="barcode-select-badge">
                           {selectedIndices.size} of {items.length} Selected ({selectedLabelsCount} Labels)
                         </span>
                       </div>
                       <span className="barcode-select-hint">
<<<<<<< HEAD
                         🖱️ Left-click & drag over rows to select portion • Auto-scrolls while dragging
=======
                         🖱️ Left-click & drag over rows to select portion • Ctrl/Shift+Click to fine-tune
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
                       </span>
                     </div>
                   )}
                   <table className="sale-table">
                     <thead>
                       <tr>
                         <th width="36" className="center">
                           <input 
                             type="checkbox"
                             className="barcode-checkbox"
                             checked={items.length > 0 && selectedIndices.size === items.length}
                             ref={el => {
                               if (el) el.indeterminate = selectedIndices.size > 0 && selectedIndices.size < items.length;
                             }}
                             onChange={toggleSelectAll}
                             title={selectedIndices.size === items.length ? "Deselect All" : "Select All"}
                           />
                         </th>
                         <th width="40" className="center">#</th>
                         <th className="center">Item Code</th>
                         <th>Description</th>
                         <th className="center">Qty to Print</th>
                         <th className="right">Rate</th>
                       </tr>
                     </thead>
                     <tbody>
                       {items.map((item, idx) => {
                         const isSelected = selectedIndices.has(idx);
                         return (
                           <tr 
                             key={idx}
<<<<<<< HEAD
                             data-index={idx}
=======
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
                             className={`barcode-row-selectable ${isSelected ? 'barcode-row-selected' : ''}`}
                             onMouseDown={(e) => handleRowMouseDown(e, idx)}
                             onMouseEnter={() => handleRowMouseEnter(idx)}
                           >
                             <td className="center" onClick={(e) => e.stopPropagation()}>
                               <input 
                                 type="checkbox"
                                 className="barcode-checkbox"
                                 checked={isSelected}
                                 onChange={(e) => toggleRowCheckbox(e, idx)}
                               />
                             </td>
                             <td className="center" style={{ color: '#000', fontWeight: 'bold' }}>{idx + 1}</td>
                             <td className="center">
                                <span className="code-field">{item.item_code}</span>
                             </td>
                             <td><span className="desc-main" style={{ fontWeight: '700' }}>{item.item_name}</span></td>
                             <td className="center" onClick={(e) => e.stopPropagation()}>
                               <input 
                                 type="number" 
                                 className="qty-field center"
                                 style={{ width: '8ch', minWidth: '8ch', fontSize: '1.2rem', fontWeight: 'bold' }}
                                 value={item.quantity}
                                 onChange={(e) => updateItemQty(idx, e.target.value)}
                                 min="1"
                               />
                             </td>
                             <td className="right">
                                <span className="rate-field">{item.sale_rate}</span>
                             </td>
                           </tr>
                         );
                       })}
                     </tbody>
                   </table>
                   {items.length === 0 && (
                     <div className="empty">Select a purchase from the left to load items</div>
                   )}
                </div>
              </div>
            ) : (
              <div className="sale-table-wrap" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
<<<<<<< HEAD
                <table className="sale-table">
                  <thead>
                    <tr>
=======
                {items.length > 0 && (
                  <div className="barcode-select-toolbar">
                    <div className="barcode-select-actions">
                      <button type="button" className="barcode-tool-btn" onClick={selectAll} disabled={items.length === 0}>
                        ✓ Select All
                      </button>
                      <button type="button" className="barcode-tool-btn" onClick={deselectAll} disabled={selectedIndices.size === 0}>
                        ✕ Deselect All
                      </button>
                      <button type="button" className="barcode-tool-btn" onClick={invertSelection} disabled={items.length === 0}>
                        ⇄ Invert
                      </button>
                      <span className="barcode-select-badge">
                        {selectedIndices.size} of {items.length} Selected ({selectedLabelsCount} Labels)
                      </span>
                    </div>
                    <span className="barcode-select-hint">
                      🖱️ Left-click & drag over rows to select portion • Ctrl/Shift+Click to fine-tune
                    </span>
                  </div>
                )}
                <table className="sale-table">
                  <thead>
                    <tr>
                      <th width="36" className="center">
                        <input 
                          type="checkbox"
                          className="barcode-checkbox"
                          checked={items.length > 0 && selectedIndices.size === items.length}
                          ref={el => {
                            if (el) el.indeterminate = selectedIndices.size > 0 && selectedIndices.size < items.length;
                          }}
                          onChange={toggleSelectAll}
                          title={selectedIndices.size === items.length ? "Deselect All" : "Select All"}
                        />
                      </th>
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
                      <th width="40" className="center">#</th>
                      <th width="180" className="center">Item Code</th>
                      <th>Description</th>
                      <th width="150" className="center">Qty to Print</th>
                      <th width="180" className="right">Rate</th>
                      <th width="80" className="center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
<<<<<<< HEAD
                    {items.map((item, idx) => (
                      <tr 
                        key={idx} 
                        className={focusedIndex === idx ? 'row-active' : ''}
                      >
                        <td className="center" style={{ color: '#000', fontWeight: 'bold' }}>{idx + 1}</td>
                        <td className="center">
                           <span className="code-field">{item.item_code}</span>
                        </td>
                        <td><span className="desc-main" style={{ fontWeight: '700' }}>{item.item_description || item.item_name}</span></td>
                        <td className="center">
                          <input 
                            type="number" 
                            className="qty-field center"
                            style={{ width: '8ch', minWidth: '8ch', fontSize: '1.2rem', fontWeight: 'bold' }}
                            value={item.quantity}
                            onChange={(e) => updateItemQty(idx, e.target.value)}
                            onKeyDown={(e) => handleQtyKeyDown(e, idx)}
                            onFocus={(e) => { e.target.select(); setFocusedIndex(idx); }}
                            onBlur={() => setFocusedIndex(null)}
                            min="1"
                          />
                        </td>
                        <td className="right">
                           <span className="rate-field">{item.sale_rate}</span>
                        </td>
                        <td className="center">
                          <button className="btn-icon" onClick={() => removeItem(idx)} tabIndex="-1">✖</button>
                        </td>
                      </tr>
                    ))}
=======
                    {items.map((item, idx) => {
                      const isSelected = selectedIndices.has(idx);
                      return (
                        <tr 
                          key={idx} 
                          className={`barcode-row-selectable ${isSelected ? 'barcode-row-selected' : ''} ${focusedIndex === idx ? 'row-active' : ''}`}
                          onMouseDown={(e) => handleRowMouseDown(e, idx)}
                          onMouseEnter={() => handleRowMouseEnter(idx)}
                        >
                          <td className="center" onClick={(e) => e.stopPropagation()}>
                            <input 
                              type="checkbox"
                              className="barcode-checkbox"
                              checked={isSelected}
                              onChange={(e) => toggleRowCheckbox(e, idx)}
                            />
                          </td>
                          <td className="center" style={{ color: '#000', fontWeight: 'bold' }}>{idx + 1}</td>
                          <td className="center">
                             <span className="code-field">{item.item_code}</span>
                          </td>
                          <td><span className="desc-main" style={{ fontWeight: '700' }}>{item.item_description || item.item_name}</span></td>
                          <td className="center" onClick={(e) => e.stopPropagation()}>
                            <input 
                              type="number" 
                              className="qty-field center"
                              style={{ width: '8ch', minWidth: '8ch', fontSize: '1.2rem', fontWeight: 'bold' }}
                              value={item.quantity}
                              onChange={(e) => updateItemQty(idx, e.target.value)}
                              onKeyDown={(e) => handleQtyKeyDown(e, idx)}
                              onFocus={(e) => { e.target.select(); setFocusedIndex(idx); }}
                              onBlur={() => setFocusedIndex(null)}
                              min="1"
                            />
                          </td>
                          <td className="right">
                             <span className="rate-field">{item.sale_rate}</span>
                          </td>
                          <td className="center" onClick={(e) => e.stopPropagation()}>
                            <button className="btn-icon" onClick={() => removeItem(idx)} tabIndex="-1">✖</button>
                          </td>
                        </tr>
                      );
                    })}
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
                    {items.length === 0 && (
                      <tr>
                        <td colSpan="7" className="empty">Scan or type an item code to add to the print list.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
                
                {/* EXACT CLONE OF scan-entry row */}
                <div className="scan-entry" style={{ border: '1px solid #1e40af', borderTop: 'none', borderRadius: '0 0 6px 6px' }}>
                  <div className="scan-cell" style={{ width: '250px' }}>
                    <input
                      ref={inputRef}
                      type="text"
                      className="scan-input-inline"
                      placeholder={isLoading ? "Searching..." : "Scan Item Code"}
                      value={draftCode}
                      onChange={(e) => setDraftCode(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addFromDraft();
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          const qtys = document.querySelectorAll('.qty-field');
                          if (qtys.length > 0) qtys[qtys.length - 1]?.focus();
                        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
                          e.preventDefault();
                          if (items.length > 0) {
                            removeItem(items.length - 1);
                            setMessage('Last item removed');
                            setTimeout(() => setMessage(''), 2000);
                          }
                        }
                      }}
                      disabled={isLoading}
                    />
                  </div>
                  <div className="scan-hint">Press Enter after scanning to add to list</div>
                </div>
              </div>
            )}
          </div>

          <footer className="sale-footer">
            <div className="footer-left-group">
               <div className="footer-stock-box">
                  <span className="footer-box-label">{mode === 'purchase' ? 'Purchase Items' : 'Items Count'}</span>
                  <strong>{items.length} Unique Items</strong>
               </div>
<<<<<<< HEAD
               {mode === 'purchase' && items.length > 0 && (
=======
               {items.length > 0 && (
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0
                 <div className="footer-stock-box" style={{ background: '#dbeafe', borderColor: '#3b82f6' }}>
                    <span className="footer-box-label" style={{ color: '#1e40af' }}>Selected for Print</span>
                    <strong style={{ color: '#1e3a8a' }}>{itemsToPrint.length} Items ({selectedLabelsCount} Labels)</strong>
                 </div>
               )}
            </div>
            <div className="footer-grand" style={{ marginLeft: 'auto' }}>
               <span>TOTAL LABELS TO PRINT</span>
               <strong>{selectedLabelsCount}</strong>
            </div>
          </footer>
        </>
      )}
    </div>
  );
}

export default BarcodePrint;
