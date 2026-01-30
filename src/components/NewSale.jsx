import React, { useEffect, useMemo, useRef, useState } from 'react';
import './NewSale.css';

const { ipcRenderer } = window.require('electron');

function NewSale({ onExit, setActiveTab }) {
  const [invoiceNo, setInvoiceNo] = useState('');
  const [saleDate, setSaleDate] = useState(new Date());
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [items, setItems] = useState([]);
  const [selectedIndex, setSelectedIndex] = useState(null); // ✅ FIX (added)

  // Bottom draft row for continuous entry
  const [draftCode, setDraftCode] = useState('');
  const [draftQty, setDraftQty] = useState(1);
  const [message, setMessage] = useState('');
  const [focusedItem, setFocusedItem] = useState(null);
  const [editingOriginalCode, setEditingOriginalCode] = useState({});

  const inputRef = useRef(null);
  const codeRefs = useRef({});
  const qtyRefs = useRef({});
  const rateRefs = useRef({});
  const draftQtyRef = useRef(null);
  const editingOriginal = useRef({});

  useEffect(() => {
    const loadInvoice = async () => {
      const inv = await ipcRenderer.invoke('get-next-sale-invoice');
      setInvoiceNo(inv);
    };
    loadInvoice();

    const t = setInterval(() => setSaleDate(new Date()), 1000);
    setTimeout(() => inputRef.current?.focus(), 0);

    return () => clearInterval(t);
  }, []);

  const totals = useMemo(() => {
    const sub = items.reduce((s, it) => s + it.quantity * it.sale_rate, 0);
    return { subTotal: sub, grandTotal: sub };
  }, [items]);


  const addItemByCode = async (code, qtyOverride) => {
    const cleaned = String(code || '').trim().toUpperCase();
    if (!cleaned) return;
    const found = await ipcRenderer.invoke('find-item-by-code', cleaned);
    if (!found) {
      setMessage(`Item ${cleaned} not found`);
      return;
    }

    // Check if exists
    setItems(prev => {
      const idx = prev.findIndex(p => p.item_code === cleaned);
      const qtyToAdd = Math.max(1, parseInt(qtyOverride ?? 1) || 1);
      if (idx >= 0) {
        const copy = [...prev];
        const newQty = copy[idx].quantity + qtyToAdd;
        if (found.available_stock !== null && found.available_stock !== undefined && newQty > found.available_stock) {
          setMessage(`Only ${found.available_stock} in stock`);
          return prev;
        }
        copy[idx] = { ...copy[idx], quantity: newQty };
        return copy;
      }
      if (found.available_stock !== null && found.available_stock !== undefined && qtyToAdd > found.available_stock) {
        setMessage(`Only ${found.available_stock} in stock`);
        return prev;
      }
      const next = [
        ...prev,
        {
          product_id: found.product_id,
          item_code: cleaned,
          item_description: found.variant_name || `${found.size}+${found.description} ${found.label}`,
          variant_name: found.variant_name,
          size: found.size,
          sale_rate: Math.round(found.sale_rate || 0),
          product_purchase_rate: Math.round(found.purchase_rate || 0),
          quantity: qtyToAdd,
          available_stock: found.available_stock
        }
      ];
      return next;
    });
    setDraftCode('');
    setDraftQty(1);
    setMessage('');
    // Focus the newly added row's first field (code)
    setTimeout(() => {
      const newIndex = items.length; // will be appended
      setSelectedIndex(newIndex);
      codeRefs.current[newIndex]?.focus();
    }, 0);
  };

  const updateQty = (index, qty) => {
    // Allow empty string or any value temporarily during typing
    const rawValue = qty === '' ? '' : qty;
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], quantity: rawValue };
      return copy;
    });
  };

  const updateRate = (index, rate) => {
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], sale_rate: Math.max(0, parseFloat(rate) || 0) };
      return copy;
    });
  };

  const updateCode = async (index, code) => {
    const cleaned = String(code || '').trim().toUpperCase();
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], item_code: cleaned };
      return copy;
    });
    // Don't auto-lookup on change, only on Enter
  };

  const reLookupCode = async (index) => {
    const code = items[index]?.item_code;
    if (!code) return;
    const found = await ipcRenderer.invoke('find-item-by-code', code);
    if (!found) {
      // Fallback to original snapshot
      const original = editingOriginal.current[index];
      if (original) {
        setItems(prev => {
          const copy = [...prev];
          copy[index] = original;
          return copy;
        });
      }
      setMessage(`Item ${code} not found`);
      return;
    }
    setItems(prev => {
      const copy = [...prev];
      copy[index] = {
        ...copy[index],
        product_id: found.product_id,
        item_description: found.variant_name || `${found.size}+${found.description} ${found.label}`,
        variant_name: found.variant_name,
        size: found.size,
        sale_rate: Math.round(found.sale_rate || 0),
        product_purchase_rate: Math.round(found.purchase_rate || 0),
        available_stock: found.available_stock
      };
      return copy;
    });
    // Clear the snapshot after successful update
    delete editingOriginal.current[index];
    setMessage('');
  };

  const handleItemKeyDown = (e, index) => {
    const item = items[index];
    if (!item) return;
    
    const currentField = e.target;
    const isCodeField = codeRefs.current[index] === currentField;
    const isQtyField = qtyRefs.current[index] === currentField;
    const isRateField = rateRefs.current[index] === currentField;
    
    // Handle Ctrl+S
    if (e.ctrlKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      onSave();
      return;
    }
    
    // Handle Ctrl+D to delete item
    if (e.ctrlKey && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      removeItem(index);
      // Focus on draft row after deletion
      setTimeout(() => {
        inputRef.current?.focus();
      }, 0);
      return;
    }
    
    // Handle Enter on qty/rate fields - validate and move to draft row
    if (e.key === 'Enter' && (isQtyField || isRateField)) {
      e.preventDefault();
      
      // For quantity field, validate before moving
      if (isQtyField) {
        const currentQty = item.quantity;
        const availableStock = item.available_stock;
        const parsedQty = parseInt(currentQty);
        
        if (isNaN(parsedQty) || parsedQty <= 0 || currentQty === '') {
          // Invalid input - revert to 1 and stay on field
          updateQty(index, '1');
          setMessage('Quantity must be at least 1');
          qtyRefs.current[index]?.select();
          return;
        } else if (availableStock !== null && availableStock !== undefined && parsedQty > availableStock) {
          // Over stock - revert to 1 and stay on field
          updateQty(index, '1');
          setMessage(`Cannot exceed stock: ${availableStock} available. Reverted to 1.`);
          qtyRefs.current[index]?.select();
          return;
        }
      }
      
      inputRef.current?.focus();
      inputRef.current?.select();
      return;
    }
    
    // Handle Up/Down arrow navigation
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      let targetIndex = index;
      
      if (e.key === 'ArrowUp') {
        targetIndex = Math.max(0, index - 1);
      } else if (e.key === 'ArrowDown') {
        if (index === items.length - 1) {
          // From last item to draft row
          if (isCodeField) inputRef.current?.focus();
          else if (isQtyField) draftQtyRef.current?.focus();
          return;
        }
        targetIndex = Math.min(items.length - 1, index + 1);
      }
      
      if (targetIndex !== index) {
        // Move to same field in different row
        if (isCodeField) {
          codeRefs.current[targetIndex]?.focus();
        } else if (isQtyField) {
          qtyRefs.current[targetIndex]?.focus();
        } else if (isRateField) {
          rateRefs.current[targetIndex]?.focus();
        }
      }
      return;
    }
    
    // Handle Left/Right arrow navigation between fields
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const cursorAtStart = currentField.selectionStart === 0;
      const cursorAtEnd = currentField.selectionStart === currentField.value.length;
      
      if (e.key === 'ArrowLeft' && cursorAtStart) {
        e.preventDefault();
        if (isRateField) {
          qtyRefs.current[index]?.focus();
        } else if (isQtyField) {
          codeRefs.current[index]?.focus();
        }
        return;
      } else if (e.key === 'ArrowRight' && cursorAtEnd) {
        e.preventDefault();
        if (isCodeField) {
          qtyRefs.current[index]?.focus();
        } else if (isQtyField) {
          rateRefs.current[index]?.focus();
        }
        return;
      }
    }
    
    // Allow all other keys (backspace, delete, typing) to pass through normally
  };

  const validateAndLookupCode = async (index) => {
    const currentCode = items[index].item_code.trim().toUpperCase();
    const originalCode = editingOriginalCode[index];
    
    if (!currentCode) {
      setMessage('Item code cannot be empty');
      if (originalCode) {
        // Revert to original code
        setItems(prev => {
          const copy = [...prev];
          copy[index] = {...copy[index], item_code: originalCode};
          return copy;
        });
      }
      // Clear editing state but keep focus
      delete editingOriginalCode[index];
      setEditingOriginalCode({...editingOriginalCode});
      return;
    }
    
    try {
      const found = await ipcRenderer.invoke('find-item-by-code', currentCode);
      if (found) {
        // Update item with new data
        setItems(prev => {
          const copy = [...prev];
          copy[index] = {
            ...copy[index],
            item_code: currentCode,
            product_id: found.product_id,
            item_description: found.variant_name || `${found.size}+${found.description} ${found.label}`,
            variant_name: found.variant_name,
            size: found.size,
            sale_rate: Math.round(found.sale_rate || 0),
            product_purchase_rate: Math.round(found.purchase_rate || 0),
            available_stock: found.available_stock
          };
          return copy;
        });
        
        // Clear editing state and move to draft row for new item
        delete editingOriginalCode[index];
        setEditingOriginalCode({...editingOriginalCode});
        setMessage('');
        
        // Move to draft row for next entry
        setTimeout(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        }, 0);
      } else {
        // Item not found - revert to original code
        setMessage(`Item ${currentCode} not found`);
        
        // Revert to the previous/original item code
        setItems(prev => {
          const copy = [...prev];
          copy[index] = {...copy[index], item_code: originalCode || ''};
          return copy;
        });
        
        // Clear editing state
        delete editingOriginalCode[index];
        setEditingOriginalCode({...editingOriginalCode});
        
        // Keep focus on code field for retry
        setTimeout(() => {
          codeRefs.current[index]?.focus();
          codeRefs.current[index]?.select();
        }, 100);
      }
    } catch (error) {
      console.error('Error looking up item:', error);
      setMessage('Error looking up item');
      
      // Revert to original code on error
      setItems(prev => {
        const copy = [...prev];
        copy[index] = {...copy[index], item_code: originalCode || ''};
        return copy;
      });
      
      // Clear editing state
      delete editingOriginalCode[index];
      setEditingOriginalCode({...editingOriginalCode});
    }
  };

  const handleCodeFieldFocus = (index, item) => {
    // Store original code when starting to edit (only if not already editing)
    if (editingOriginalCode[index] === undefined) {
      setEditingOriginalCode(prev => ({...prev, [index]: item.item_code}));
    }
    setFocusedItem(item);
    
    // Select all text
    setTimeout(() => {
      codeRefs.current[index]?.select();
    }, 0);
  };

  const handleCodeFieldBlur = (index, e) => {
  if (e?.relatedTarget?.tagName === 'BUTTON') return;

  const currentCode = items[index]?.item_code;
  const originalCode = editingOriginalCode[index];

  if (currentCode === originalCode) {
    delete editingOriginalCode[index];
    setEditingOriginalCode({ ...editingOriginalCode });
  }

  // ✅ only clear if focus really moved away
  if (document.activeElement !== codeRefs.current[index]) {
    setFocusedItem(null);
  }
};

  const handleQtyFieldFocus = (index, item) => {
    setFocusedItem(item);
    // Select all text in quantity field
    setTimeout(() => {
      qtyRefs.current[index]?.select();
    }, 0);
  };

  const handleQtyFieldBlur = (index) => {
    const currentQty = items[index]?.quantity;
    const availableStock = items[index]?.available_stock;
    const parsedQty = parseInt(currentQty);
    
    // Validate and correct the quantity
    let correctedQty = 1; // Default fallback
    
    if (isNaN(parsedQty) || parsedQty <= 0 || currentQty === '') {
      // Invalid input (0, negative, empty, or non-number) - revert to 1
      correctedQty = 1;
      setMessage('Quantity must be at least 1');
    } else if (availableStock !== null && availableStock !== undefined && parsedQty > availableStock) {
      // Over stock - revert to 1
      correctedQty = 1;
      setMessage(`Cannot exceed stock: ${availableStock} available. Reverted to 1.`);
    } else {
      // Valid quantity
      correctedQty = parsedQty;
      setMessage('');
    }
    
    // Update with corrected value
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], quantity: correctedQty };
      return copy;
    });
    
    setFocusedItem(null);
  };


  const handleCodeFocus = (index) => {
    setSelectedIndex(index);
    // Snapshot original row for fallback only when actually starting to edit
    if (!editingOriginal.current[index]) {
      editingOriginal.current[index] = { ...items[index] };
    }
  };

  const addFromDraft = async () => {
    await addItemByCode(draftCode, draftQty);
    inputRef.current?.focus();
  };

  const removeItem = (index) => {
    setItems(prev => prev.filter((_, i) => i !== index));
  };

  const onSave = async () => {
    if (items.length === 0) { setMessage('Add at least one item'); return; }
    const payload = {
      saleDate: saleDate.toISOString().slice(0,10),
      invoiceNo,
      customerName,
      customerPhone,
      items
    };
    const res = await ipcRenderer.invoke('save-sale', payload);
    if (res?.success) {
      setMessage('Sale saved successfully');
      setItems([]);
      const next = await ipcRenderer.invoke('get-next-sale-invoice');
      setInvoiceNo(next);
      inputRef.current?.focus();
    } else {
      setMessage(res?.error || 'Failed to save');
    }
  };

  // No top scan field anymore; continuous entry via bottom draft row

  return (
    <div className="sale-page">
      <div className="sale-topbar">
        <div className="left">
          <h2 className="title">New Sale</h2>
          <div className="meta">
            <span className="inv">Invoice: <strong>{invoiceNo}</strong></span>
            <span className="dt">{saleDate.toLocaleDateString()} {saleDate.toLocaleTimeString()}</span>
          </div>
        </div>
        <div className="right">
          <button className="btn ghost" onClick={() => setActiveTab && setActiveTab('sales')}>View Sales List</button>
          <button className="btn ghost" onClick={onExit}>Exit</button>
          <button className="btn primary" onClick={onSave}>Save Sale</button>
        </div>
      </div>

      <div className="sale-header">
        <div className="field">
          <label>Customer Name</label>
          <input value={customerName} onChange={e=>setCustomerName(e.target.value)} placeholder="Walk-in" />
        </div>
        <div className="field">
          <label>Customer Phone</label>
          <input value={customerPhone} onChange={e=>setCustomerPhone(e.target.value)} placeholder="03XX-XXXXXXX" />
        </div>
        <div className="field readonly">
          <label>Instructions</label>
          <div className="hint">Scan items in bottom row. Use Ctrl+D to delete items. Arrow keys navigate fields.</div>
        </div>
      </div>

      {message && <div className="message">{message}</div>}

      <div className="sale-body">
        <table className="sale-table">
          <thead>
            <tr>
              <th style={{width: '90px'}}>Code</th>
              <th>Description</th>
              <th style={{width: '70px'}}>Size</th>
              <th className="right">Rate</th>
              <th style={{width: '100px'}}>Qty</th>
              <th className="right">Amount</th>
              <th style={{width: '50px'}}></th>
            </tr>
          </thead>
          <tbody>
            {/* Draft entry row at bottom for continuous entry */}
            {items.map((it, idx) => (
              <tr key={`${it.item_code}-${idx}`}>
                <td>
                  <input
                    ref={el => (codeRefs.current[idx] = el)}
                    className="code-field mono"
                    value={it.item_code}
                    readOnly
                    onKeyDown={(e)=>handleItemKeyDown(e, idx)}
                    onFocus={()=>setFocusedItem(it)}
                    onBlur={()=>setFocusedItem(null)}
                  />
                </td>
                <td>
                  <div className="desc-main">{it.item_description}</div>
                </td>
                <td><span className="badge">{it.size}</span></td>
                <td className="right">
                  <input
                    ref={el => (rateRefs.current[idx] = el)}
                    className="rate-field right"
                    type="number"
                    value={it.sale_rate}
                    readOnly
                    onKeyDown={(e)=>handleItemKeyDown(e, idx)}
                    onWheel={(e) => e.target.blur()}
                    onFocus={()=>setFocusedItem(it)}
                    onBlur={()=>setFocusedItem(null)}
                  />
                </td>
                <td>
                  <input
                    ref={el => (qtyRefs.current[idx] = el)}
                    type="number"
                    value={it.quantity}
                    onChange={e=>updateQty(idx,e.target.value)}
                    className="qty-field"
                    onKeyDown={(e)=>handleItemKeyDown(e, idx)}
                    onWheel={(e) => e.target.blur()}
                    onFocus={()=>handleQtyFieldFocus(idx, it)}
                    onBlur={()=>handleQtyFieldBlur(idx)}
                  />
                </td>
                <td className="right">PKR {Math.round(it.quantity*it.sale_rate)}</td>
                <td className="center"><button className="btn-icon" onClick={()=>removeItem(idx)} onMouseDown={(e)=>e.preventDefault()}>✖</button></td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={7} className="empty">Scan or type an item code to add.</td></tr>
            )}
            <tr className="scan-entry">
              <td>
                <div className="scan-cell">
                  <input
                    ref={inputRef}
                    value={draftCode}
                    onChange={(e)=>setDraftCode(e.target.value)}
                    onKeyDown={(e)=>{
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addFromDraft();
                      } else if (e.ctrlKey && e.key.toLowerCase() === 's') {
                        e.preventDefault();
                        onSave();
                      } else if (e.key === 'ArrowUp' && items.length > 0) {
                        e.preventDefault();
                        codeRefs.current[items.length - 1]?.focus();
                      } else if (e.key === 'ArrowRight' && e.target.selectionStart === e.target.value.length) {
                        e.preventDefault();
                        draftQtyRef.current?.focus();
                      }
                    }}
                    placeholder="Scan or type code"
                    className="scan-input-inline"
                  />
                  <button className="btn add" onClick={addFromDraft} onMouseDown={(e)=>e.preventDefault()}>Add</button>
                </div>
              </td>
              <td colSpan={2}><span className="scan-hint">New rows keep adding below</span></td>
              <td className="right">—</td>
              <td>
                <input 
                  ref={draftQtyRef}
                  type="number" 
                  min={1} 
                  value={draftQty} 
                  onChange={(e)=>setDraftQty(e.target.value)}
                  onKeyDown={(e)=>{
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addFromDraft();
                    } else if (e.key === 'ArrowUp' && items.length > 0) {
                      e.preventDefault();
                      qtyRefs.current[items.length - 1]?.focus();
                    } else if (e.key === 'ArrowLeft' && e.target.selectionStart === 0) {
                      e.preventDefault();
                      inputRef.current?.focus();
                    }
                  }}
                  onWheel={(e) => e.target.blur()}
                  className="qty-field" 
                />
              </td>
              <td className="right">—</td>
              <td className="center">—</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="sale-footer">
        <div className="selected-info">
          {focusedItem ? (
            <span>
              <strong>{focusedItem.item_description}</strong> - Stock: <strong>{focusedItem.available_stock ?? 'N/A'}</strong> | Purchase Rate: <strong>PKR {focusedItem.product_purchase_rate ?? 'N/A'}</strong>
            </span>
          ) : (
            <span>Click on an item to see stock and purchase rate</span>
          )}
        </div>
        <div className="totals">
          <div className="row"><span>Subtotal</span><strong>PKR {Math.round(totals.subTotal).toLocaleString()}</strong></div>
          <div className="row grand"><span>Grand Total</span><strong>PKR {Math.round(totals.grandTotal).toLocaleString()}</strong></div>
        </div>
        <div className="actions">
          <button className="btn ghost" onClick={()=>setItems([])}>New</button>
          <button className="btn primary" onClick={onSave}>Save Sale</button>
        </div>
      </div>
    </div>
  );
}

export default NewSale;
