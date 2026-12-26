import React, { useState, useEffect } from 'react';
import './NewPurchase.css';

const { ipcRenderer } = window.require('electron');

function NewPurchase({ currentUser, purchaseToEdit, autoPurchaseItems, onSaveSuccess, onCancelEdit, isActive }) {
  // Format date as DD/MM/YYYY
  const getTodayDate = () => {
    const today = new Date();
    const d = String(today.getDate()).padStart(2, '0');
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const y = today.getFullYear();
    return `${d}-${m}-${y}`;
  };

  const [date, setDate] = useState(getTodayDate());
  const [invoiceNo, setInvoiceNo] = useState('');
  const [supplier, setSupplier] = useState('');
  const [notes, setNotes] = useState('');
  const [discount, setDiscount] = useState('');
  const [miscCharges, setMiscCharges] = useState('');
  const [items, setItems] = useState([
    { id: 1, itemNo: '', description: '', quantity: '', rate: '', amount: 0 }
  ]);
  const [products, setProducts] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [isAdjustmentsOpen, setIsAdjustmentsOpen] = useState(false);

  // Password Modal State
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const passwordInputRef = React.useRef(null);

  // Refs for navigation
  const dateRef = React.useRef(null);
  const invoiceRef = React.useRef(null);
  const supplierRef = React.useRef(null);
  const notesRef = React.useRef(null);

  // Refs for table input navigation
  const itemNoRefs = React.useRef({});
  const quantityRefs = React.useRef({});
  const rateRefs = React.useRef({});

  useEffect(() => {
    loadProducts();
    // Auto focus date on load
    setTimeout(() => {
      if (dateRef.current) dateRef.current.focus();
    }, 300);
  }, []);

  useEffect(() => {
    if (purchaseToEdit) {
      setDate(purchaseToEdit.date || purchaseToEdit.purchase_date);
      setSupplier(purchaseToEdit.supplier || purchaseToEdit.supplier_name);
      setInvoiceNo(purchaseToEdit.invoice_no || '');
      setNotes(purchaseToEdit.notes || '');
      setDiscount(purchaseToEdit.discount || '');
      setMiscCharges(purchaseToEdit.misc_charges || '');

      const loadItems = async () => {
        try {
          const fetchedItems = await ipcRenderer.invoke('get-purchase-items', purchaseToEdit.id);
          if (fetchedItems && fetchedItems.length > 0) {
            const mappedItems = await Promise.all(fetchedItems.map(async (item, idx) => {
              let displayNo = item.item_code || item.item_no || '';

              // Smart Recovery: If item_code is missing (old data), try to derive 1A/1B from description
              if (!item.item_code && item.item_no && item.product_id) {
                try {
                  const variants = await ipcRenderer.invoke('get-product-variants', item.product_id);
                  if (variants && variants.length > 0) {
                    // Try to match variant by description or size
                    const match = variants.find(v => {
                      if (v.value && item.item_description === v.value) return true;
                      if (item.item_description.includes(`(${v.size})`)) return true;
                      return false;
                    });

                    if (match) {
                      const letter = String.fromCharCode(65 + (match.position !== undefined ? match.position : 0));
                      displayNo = `${item.item_no}${letter}`;
                    }
                  }
                } catch (err) {
                  // Ignore error, fallback to displayNo
                }
              }

              return {
                id: idx + 1,
                itemNo: displayNo,
                productId: item.product_id,
                description: item.item_description || item.description,
                quantity: item.quantity.toString(),
                rate: item.rate,
                amount: item.amount
              };
            }));

            // Append an empty row manually
            const newId = mappedItems.length > 0 ? Math.max(...mappedItems.map(i => i.id)) + 1 : 1;
            mappedItems.push({ id: newId, itemNo: '', description: '', quantity: '', rate: '', amount: 0 });

            setItems(mappedItems);
          } else {
            // If no items found, ensure at least one empty row
            resetFormState();
          }
        } catch (error) {
          console.error("Error loading purchase items:", error);
          resetFormState(); // Fallback
        }
      };
      loadItems();
    } else if (autoPurchaseItems && autoPurchaseItems.length > 0) {
      // Reset header fields without wiping out the rows we're about to load
      setDate(getTodayDate());
      setInvoiceNo('');
      setSupplier('');
      setNotes('');
      setDiscount('');
      setMiscCharges('');

      const loadAutoPurchaseItems = async () => {
        try {
          const allRows = [];
          let rowSeq = 1;
          const baseTs = Date.now();

          for (const prod of autoPurchaseItems) {
            const rate = parseFloat(prod.purchaseRate) || 0;
            let variants = [];
            try {
              variants = await ipcRenderer.invoke('get-product-variants', prod.productId);
            } catch (err) {
              console.error('Error loading variants for auto-purchase item:', prod.itemNo, err);
            }

            if (variants && variants.length > 0) {
              variants.forEach((v, idx) => {
                const letter = String.fromCharCode(65 + (v.position !== undefined ? v.position : idx));
                const code = v.item_code || `${prod.itemNo}${letter}`;
                allRows.push({
                  id: baseTs + rowSeq++,
                  itemNo: code,
                  productId: prod.productId,
                  variantItemCode: code,
                  description: v.value || `${prod.description} (${v.size})`,
                  quantity: '1',
                  rate: rate,
                  amount: rate
                });
              });
            } else {
              allRows.push({
                id: baseTs + rowSeq++,
                itemNo: prod.itemNo || '',
                productId: prod.productId,
                variantItemCode: prod.itemNo || '',
                description: prod.description || '',
                quantity: '1',
                rate: rate,
                amount: rate
              });
            }
          }

          allRows.push({ id: baseTs + rowSeq++, itemNo: '', description: '', quantity: '', rate: '', amount: 0 });
          setItems(allRows);
          setSuccessMsg(`✅ Auto-loaded ${autoPurchaseItems.length} item(s) from session (Qty: 1)`);
          setTimeout(() => setSuccessMsg(''), 4000);
          setTimeout(() => supplierRef.current?.focus(), 150);
        } catch (error) {
          console.error('Error auto-loading session items for purchase:', error);
          resetFormState();
        }
      };

      loadAutoPurchaseItems();
    } else {
      // If creating new purchase, reset to initial state (which already has empty row)
      resetFormState();
    }
  }, [purchaseToEdit, autoPurchaseItems]);


  const loadProducts = async () => {
    const allProducts = await ipcRenderer.invoke('get-all-products');
    setProducts(allProducts);
  };

  const addItem = (shouldFocus = false) => {
    // Check if the last item is already empty to prevent duplicates
    if (items.length > 0) {
      const lastItem = items[items.length - 1];
      if (!lastItem.description && !lastItem.itemNo) {
        return;
      }
    }

    setItems(prev => {
      const newId = prev.length > 0 ? Math.max(...prev.map(i => i.id)) + 1 : 1;
      return [...prev, { id: newId, itemNo: '', description: '', quantity: '', rate: '', amount: 0 }];
    });
  };

  // Handle header field Enter keys
  const handleHeaderKeyDown = (e, field) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (field === 'date') invoiceRef.current?.focus();
      if (field === 'invoice') supplierRef.current?.focus();
      if (field === 'supplier') notesRef.current?.focus();
      if (field === 'notes') {
        // Focus first item number
        const firstId = items[0]?.id;
        if (firstId) itemNoRefs.current[firstId]?.focus();
      }
    }
  };

  // Date hyphen formatting
  const handleDateChange = (e) => {
    let val = e.target.value;
    // Allow user to delete back
    if (val.length < date.length) {
      setDate(val);
      return;
    }

    // Auto-insert hyphen
    val = val.replace(/[^0-9-]/g, '');
    if (val.length === 2 && !val.includes('-')) val += '-';
    if (val.length === 5 && val.split('-').length === 2) val += '-';
    // Limit length to DD-MM-YYYY (10 chars)
    if (val.length <= 10) setDate(val);
  };

  // Handle Enter key in item fields
  const handleItemKeyDown = (e, index) => {
    // Ctrl+D to delete item
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();

      const currentItem = items[index];
      const isCurrentEmpty = !currentItem.itemNo && !currentItem.description && (!currentItem.quantity || currentItem.quantity === '0') && (!currentItem.rate || currentItem.rate === '0');

      if (isCurrentEmpty && index > 0) {
        // If current row is empty (new entry), delete the PREVIOUS row (the one just written)
        removeItem(items[index - 1].id);
      } else {
        // Otherwise delete the current row
        removeItem(items[index].id);
      }
      return;
    }

    // Prevent arrow keys from changing number values
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const currentField = e.target;
      const itemId = items[index].id;
      const isItemNoField = currentField === itemNoRefs.current[itemId];
      const isQuantityField = currentField === quantityRefs.current[itemId];
      const isRateField = currentField === rateRefs.current[itemId];

      // Handle Up/Down navigation
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();

        let targetIndex = index;

        if (e.key === 'ArrowUp') {
          targetIndex = Math.max(0, index - 1);
        } else if (e.key === 'ArrowDown') {
          targetIndex = Math.min(items.length - 1, index + 1);
        }

        if (targetIndex !== index) {
          const targetId = items[targetIndex].id;

          // Move to same field in different row
          if (isItemNoField) {
            itemNoRefs.current[targetId]?.focus();
          } else if (isQuantityField) {
            quantityRefs.current[targetId]?.focus();
          } else if (isRateField) {
            rateRefs.current[targetId]?.focus();
          }
        }
        return;
      }

      // Handle Left/Right navigation
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        // Only navigate if at the edge of the input
        const cursorAtStart = currentField.selectionStart === 0;
        const cursorAtEnd = currentField.selectionStart === currentField.value.length;

        if (e.key === 'ArrowLeft' && cursorAtStart) {
          e.preventDefault();
          if (isRateField) {
            quantityRefs.current[itemId]?.focus();
          } else if (isQuantityField) {
            itemNoRefs.current[itemId]?.focus();
          }
        } else if (e.key === 'ArrowRight' && cursorAtEnd) {
          e.preventDefault();
          if (isItemNoField) {
            quantityRefs.current[itemId]?.focus();
          } else if (isQuantityField) {
            rateRefs.current[itemId]?.focus();
          }
        }
      }
      return;
    }

    // Normal Tab/Enter behavior for table flow
    if (e.key === 'Enter') {
      e.preventDefault();
      const currentField = e.target;
      const itemId = items[index].id;

      if (currentField === itemNoRefs.current[itemId]) {
        quantityRefs.current[itemId]?.focus();
      } else if (currentField === quantityRefs.current[itemId]) {
        rateRefs.current[itemId]?.focus();
      } else if (currentField === rateRefs.current[itemId]) {
        // Should go to next line's item no, or add new line
        if (index === items.length - 1) {
          addItem(true);
        } else {
          const nextId = items[index + 1].id;
          itemNoRefs.current[nextId]?.focus();
        }
      }
    }
  };

  // Color palette for item groups - distinct, soft colors
  const GROUP_COLORS = [
    '#3b82f6', // blue
    '#10b981', // emerald
    '#f59e0b', // amber
    '#8b5cf6', // violet
    '#ef4444', // red
    '#06b6d4', // cyan
    '#f97316', // orange
    '#84cc16', // lime
    '#ec4899', // pink
    '#14b8a6', // teal
  ];

  // Get color for a given productId — assigns deterministically by order first seen
  const getGroupColor = (productId, allItems) => {
    if (!productId) return null;
    const seen = [];
    for (const item of allItems) {
      if (item.productId && !seen.includes(item.productId)) {
        seen.push(item.productId);
      }
    }
    const idx = seen.indexOf(productId);
    return GROUP_COLORS[idx % GROUP_COLORS.length] || null;
  };

  const handleItemNoBlur = async (id, value) => {
    if (!value) return;

    const currentItem = items.find(i => i.id === id);

    // ── Step 1: Try exact item_code lookup (single-variant entry) ──
    // If the user typed something like "446A" or "446A0208", look it up directly
    const upperValue = value.trim().toUpperCase();
    try {
      const exactMatch = await ipcRenderer.invoke('find-item-by-code', upperValue);
      if (exactMatch && exactMatch.found) {
        // Prevent re-processing same variant
        if (currentItem && currentItem.variantItemCode === upperValue) return;

        setItems(prevItems => {
          const newItems = [...prevItems];
          const index = newItems.findIndex(item => item.id === id);
          if (index === -1) return prevItems;

          const singleRow = {
            id,
            itemNo: upperValue,
            productId: exactMatch.productId,
            variantItemCode: upperValue,
            description: exactMatch.description || exactMatch.value,
            quantity: '1',
            rate: exactMatch.purchaseRate || exactMatch.purchase_rate || '',
            amount: parseFloat(exactMatch.purchaseRate || exactMatch.purchase_rate || 0)
          };

          newItems.splice(index, 1, singleRow);

          // Ensure empty row at bottom
          const lastItem = newItems[newItems.length - 1];
          if (lastItem.description || lastItem.itemNo) {
            const newId = Math.max(...newItems.map(i => i.id), id) + 1000;
            newItems.push({ id: newId, itemNo: '', description: '', quantity: '', rate: '', amount: 0 });
          }
          return newItems;
        });
        return; // Done — single variant found, don't expand all variants
      }
    } catch (e) {
      // Ignore lookup errors, fall through to numeric search
    }

    // ── Step 2: Fall back to numeric product search (add all variants) ──
    const cleanValue = value.replace(/[^0-9]/g, '');
    if (!cleanValue) return;
    const product = products.find(p => p.item_no.replace(/[^0-9]/g, '') === cleanValue);

    // Prevent re-processing if already set to this product
    if (currentItem && product && currentItem.productId === product.id) return;

    if (product) {
      const variants = await ipcRenderer.invoke('get-product-variants', product.id);

      if (variants && variants.length > 0) {
        setItems(prevItems => {
          const newItems = [...prevItems];
          const index = newItems.findIndex(item => item.id === id);
          if (index === -1) return prevItems;

          const variantRows = variants.map((v, idx) => {
            const letter = String.fromCharCode(65 + (v.position || idx));
            return {
              id: index === 0 && idx === 0 ? id : Date.now() + idx,
              itemNo: v.item_code || `${product.item_no}${letter}`,
              productId: product.id,
              variantItemCode: v.item_code || `${product.item_no}${letter}`,
              description: v.value || `${product.description} (${v.size})`,
              quantity: '1',
              rate: product.purchase_rate,
              amount: product.purchase_rate * 1
            };
          });

          newItems.splice(index, 1, ...variantRows);

          const lastItem = newItems[newItems.length - 1];
          if (lastItem.description || lastItem.itemNo) {
            const newId = Math.max(...newItems.map(i => i.id), id) + 1000 + Math.random();
            newItems.push({ id: newId, itemNo: '', description: '', quantity: '', rate: '', amount: 0 });
          }

          return newItems;
        });
      } else {
        setItems(prevItems => {
          const newItems = prevItems.map(item => {
            if (item.id === id) {
              return {
                ...item,
                description: product.description,
                quantity: '1',
                rate: product.purchase_rate,
                amount: product.purchase_rate * 1,
                productId: product.id
              };
            }
            return item;
          });

          const lastItem = newItems[newItems.length - 1];
          if (lastItem.description || lastItem.itemNo) {
            const newId = Math.max(...newItems.map(i => i.id)) + 1;
            newItems.push({ id: newId, itemNo: '', description: '', quantity: '', rate: '', amount: 0 });
          }
          return newItems;
        });
      }
    }
  };

  const removeItem = (id) => {
    if (items.length > 1) {
      const index = items.findIndex(item => item.id === id);
      let targetFocusId = null;

      if (index > 0) {
        // Focus previous item
        targetFocusId = items[index - 1].id;
      } else if (items.length > 1) {
        // Focus next item (which becomes first)
        targetFocusId = items[index + 1].id;
      }

      setItems(prev => prev.filter(item => item.id !== id));

      if (targetFocusId) {
        setTimeout(() => {
          itemNoRefs.current[targetFocusId]?.focus();
        }, 50);
      }
    }
  };

  const updateItem = (id, field, value) => {
    setItems(items.map(item => {
      if (item.id === id) {
        const updated = { ...item, [field]: value };

        // Calculate amount if quantity or rate changes
        if (field === 'quantity' || field === 'rate') {
          const qty = parseFloat(field === 'quantity' ? value : updated.quantity) || 0;
          const rate = parseFloat(field === 'rate' ? value : updated.rate) || 0;
          updated.amount = qty * rate;
        }

        return updated;
      }
      return item;
    }));
  };

  const calculateTotal = () => {
    return items.reduce((sum, item) => sum + (item.amount || 0), 0);
  };

  const calculateTotalQty = () => {
    return items.reduce((sum, item) => sum + (parseFloat(item.quantity) || 0), 0);
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;

    if (!supplier.trim()) {
      setSuccessMsg('Error: Supplier name required');
      setTimeout(() => setSuccessMsg(''), 3000);
      return;
    }

    const validItems = items.filter(item =>
      item.description.trim() &&
      parseFloat(item.quantity) > 0 &&
      parseFloat(item.rate) > 0
    );

    if (validItems.length === 0) {
      setSuccessMsg('Error: Add at least one valid item');
      setTimeout(() => setSuccessMsg(''), 3000);
      return;
    }

    // Open Password Modal
    setAuthError('');
    setPassword('');
    setShowPasswordModal(true);
    setTimeout(() => passwordInputRef.current?.focus(), 100);
  };

  const confirmSave = async (e) => {
    e.preventDefault();
    if (!password) {
      setAuthError('Password required');
      return;
    }

    setAuthError('');
    setIsSubmitting(true);

    try {
      // 1. Verify Password
      const loginResult = await ipcRenderer.invoke('login', {
        username: currentUser?.username || 'admin', // Fallback if no user context
        password
      });

      if (!loginResult.success) {
        setAuthError('Incorrect Password');
        setIsSubmitting(false);
        return;
      }

      // 2. Save Purchase
      const validItems = items.filter(item =>
        item.description.trim() &&
        parseFloat(item.quantity) > 0 &&
        parseFloat(item.rate) > 0
      );

      // Convert Date from DD-MM-YYYY to YYYY-MM-DD
      let formattedDate = date;
      if (date && (date.includes('-') || date.includes('/'))) {
        const separator = date.includes('-') ? '-' : '/';
        const [d, m, y] = date.split(separator);
        formattedDate = `${y}-${m}-${d}`;
      }

      const purchaseData = {
        id: purchaseToEdit?.id,
        invoiceNo: invoiceNo.trim(),
        date: formattedDate,
        supplier: supplier.trim(),
        notes: notes.trim(),
        items: validItems.map(item => ({
          productId: item.productId || null,
          itemNo: item.itemNo, // Include itemNo in data sent to backend
          description: item.description.trim(),
          quantity: parseFloat(item.quantity),
          rate: parseFloat(item.rate)
        })),
        discount: parseFloat(discount) || 0,
        miscCharges: parseFloat(miscCharges) || 0
      };

      const result = await ipcRenderer.invoke('save-purchase', purchaseData);

      if (result.success) {
        setShowPasswordModal(false);
        setSuccessMsg(purchaseToEdit ? '✅ Purchase updated successfully!' : '✅ Purchase saved successfully!');
        setTimeout(() => {
          setSuccessMsg('');
          if (onSaveSuccess) {
            onSaveSuccess();
          } else {
            resetFormState();
          }
        }, 2000);
      } else {
        setAuthError(`Save Error: ${result.error}`);
      }
    } catch (err) {
      setAuthError(`System Error: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetFormState = () => {
    setDate(getTodayDate());
    setInvoiceNo('');
    setSupplier('');
    setNotes('');
    setDiscount('');
    setMiscCharges('');
    setItems([{ id: 1, itemNo: '', description: '', quantity: '', rate: '', amount: 0 }]);
  };

  const handleCancelBox = () => {
    if (purchaseToEdit) {
      if (onCancelEdit) onCancelEdit();
    } else {
      resetFormState();
      setTimeout(() => {
        if (dateRef.current) dateRef.current.focus();
      }, 300);
    }
  };

  // Keyboard shortcut for Save (Ctrl+S)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!isActive) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSubmit();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [date, supplier, notes, items, isActive, handleSubmit]); // Dependencies for closure to have latest state

  return (
    <div className="new-purchase-page">
      <header className="page-header">
        <h2 className="title">{purchaseToEdit ? `Edit Purchase #${purchaseToEdit.id}` : 'New Purchase Entry'}</h2>
        <div className="status-msg">
          {successMsg && <span className={successMsg.includes('Error') ? 'error' : 'success'}>{successMsg}</span>}
        </div>
        <div className="header-actions">
          <button type="button" onClick={handleCancelBox} className="btn btn-secondary sm" disabled={isSubmitting}>
            {purchaseToEdit ? 'Cancel' : 'Reset'}
          </button>
          <button type="button" onClick={handleSubmit} className="btn btn-primary sm" disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : (purchaseToEdit ? 'Update Purchase' : 'Save Purchase')}
          </button>
        </div>
      </header>

      <div className="purchase-form">
        <section className="form-card">
          <h3 className="card-title">Purchase Details</h3>
          <div className="details-row">
            <div className="form-group small-width">
              <label>Date</label>
              <input
                ref={dateRef}
                type="text"
                value={date}
                onChange={handleDateChange}
                onKeyDown={(e) => handleHeaderKeyDown(e, 'date')}
                placeholder="DD-MM-YYYY"
                className="form-input center-text"
                required
              />
            </div>
            <div className="form-group small-width">
              <label>Invoice No</label>
              <input
                ref={invoiceRef}
                type="text"
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                onKeyDown={(e) => handleHeaderKeyDown(e, 'invoice')}
                placeholder="Inv#"
                className="form-input"
              />
            </div>
            <div className="form-group medium-width">
              <label>Supplier Name</label>
              <input
                ref={supplierRef}
                type="text"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                onKeyDown={(e) => handleHeaderKeyDown(e, 'supplier')}
                placeholder="Enter supplier name..."
                className="form-input"
                required
              />
            </div>
            <div className="form-group flex-grow">
              <label>Notes</label>
              <input
                ref={notesRef}
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                onKeyDown={(e) => handleHeaderKeyDown(e, 'notes')}
                placeholder="Remarks..."
                className="form-input"
              />
            </div>
          </div>
        </section>

        <section className="form-card">
          <div className="card-header">
            <h3 className="card-title">Purchase Items</h3>
          </div>

          {/* Card 2: Items Table */}
          <div className="items-table">
            <table>
              <thead>
                <tr>
                  <th style={{ width: '30px', textAlign: 'center', color: '#b5b5c3' }}>#</th>
                  <th style={{ width: '15%' }}>No. / Alias</th>
                  <th style={{ width: '40%' }}>Item Name</th>
                  <th style={{ width: '10%' }}>Qty</th>
                  <th style={{ width: '15%' }}>P. Price</th>
                  <th style={{ width: '15%' }}>Amount</th>
                  <th style={{ width: '5%' }}></th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => {
                  const groupColor = getGroupColor(item.productId, items);
                  const rowStyle = groupColor ? {
                    border: `4px solid ${groupColor}`,
                    backgroundColor: `${groupColor}18`,
                  } : {};
                  return (
                    <tr key={item.id} style={rowStyle}>
                      <td style={{ textAlign: 'center', color: '#1e1e2d', fontWeight: '700', fontSize: '1rem' }}>
                        {item.description || item.itemNo ? index + 1 : ''}
                      </td>
                      <td>
                        <input
                          ref={(el) => (itemNoRefs.current[item.id] = el)}
                          type="text"
                          value={item.itemNo || ''}
                          onChange={(e) => updateItem(item.id, 'itemNo', e.target.value)}
                          onBlur={(e) => handleItemNoBlur(item.id, e.target.value)}
                          onKeyDown={(e) => handleItemKeyDown(e, index)}
                          placeholder="Scan/Type"
                          className="form-input center-text fast-entry"
                          autoFocus={index > 0 && !item.description}
                          style={groupColor ? { color: groupColor, fontWeight: '800' } : {}}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={item.description}
                          onChange={(e) => updateItem(item.id, 'description', e.target.value)}
                          placeholder="Item Name"
                          className="form-input"
                          tabIndex="-1"
                        />
                      </td>
                      <td>
                        <input
                          ref={(el) => (quantityRefs.current[item.id] = el)}
                          type="text"
                          inputMode="numeric"
                          value={item.quantity}
                          onChange={(e) => updateItem(item.id, 'quantity', e.target.value.replace(/[^\d.]/g, ''))}
                          onKeyDown={(e) => handleItemKeyDown(e, index)}
                          onWheel={(e) => e.target.blur()}
                          placeholder="1"
                          className="form-input center-text"
                        />
                      </td>
                      <td>
                        <input
                          ref={(el) => (rateRefs.current[item.id] = el)}
                          type="text"
                          inputMode="numeric"
                          value={item.rate}
                          onChange={(e) => updateItem(item.id, 'rate', e.target.value.replace(/[^\d.]/g, ''))}
                          onKeyDown={(e) => handleItemKeyDown(e, index)}
                          onWheel={(e) => e.target.blur()}
                          placeholder="0"
                          className="form-input center-text highlight-rate"
                        />
                      </td>
                      <td className="amount-cell">
                        {item.amount > 0 ? item.amount.toFixed(2) : '-'}
                      </td>
                      <td className="action-cell">
                        {item.description || item.itemNo ? (
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            className="btn-remove"
                            disabled={items.length === 1}
                            title="Remove"
                          >
                            ✕
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}

              </tbody>
              <tfoot>
                <tr className="subtotal-row">
                  <td colSpan="2" className="total-label">Total Qty:</td>
                  <td className="center-text" style={{ fontWeight: 'bold' }}>{calculateTotalQty()}</td>
                  <td className="total-label">Subtotal:</td>
                  <td className="total-amount">{calculateTotal().toFixed(2)}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>

            {/* Compact Professional Summary Section on Right */}
            <div className="purchase-summary-container" style={{
              display: 'flex',
              justifyContent: 'flex-end',
              marginTop: '10px'
            }}>
              <div style={{
                width: '260px',
                background: '#f8fafc',
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
              }}>
                {/* Toggle Adjustments Button */}
                <button
                  onClick={() => setIsAdjustmentsOpen(!isAdjustmentsOpen)}
                  style={{
                    width: '100%',
                    background: 'none',
                    border: 'none',
                    color: '#64748b',
                    fontSize: '0.8rem',
                    textAlign: 'left',
                    padding: '0 0 8px 0',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}
                >
                  <span style={{ fontWeight: '600' }}>
                    Additional Adjustments {isAdjustmentsOpen ? '▼' : '▶'}
                  </span>
                  {(parseFloat(miscCharges) || parseFloat(discount)) ? (
                    <span style={{
                      fontSize: '0.7rem',
                      background: '#dcfce7',
                      color: '#000000ff',
                      padding: '1px 6px',
                      borderRadius: '10px'
                    }}>Active</span>
                  ) : null}
                </button>

                {isAdjustmentsOpen && (
                  <div style={{ paddingBottom: '10px', animation: 'fadeIn 0.2s ease-in' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <span style={{ fontSize: '1rem', color: '#000000ff' }}>Misc Charges (+):</span>
                      <input
                        type="number"
                        value={miscCharges}
                        onChange={(e) => setMiscCharges(e.target.value)}
                        placeholder="0"
                        style={{
                          width: '90px',
                          textAlign: 'right',
                          padding: '4px 8px',
                          borderRadius: '4px',
                          border: '1px solid #cbd5e1',
                          fontWeight: '600',
                          fontSize: '1rem',
                          color: '#059669'
                        }}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '1rem', color: '#000000ff' }}>Discount (-):</span>
                      <input
                        type="number"
                        value={discount}
                        onChange={(e) => setDiscount(e.target.value)}
                        placeholder="0"
                        style={{
                          width: '90px',
                          textAlign: 'right',
                          padding: '4px 8px',
                          borderRadius: '4px',
                          border: '1px solid #cbd5e1',
                          fontWeight: '600',
                          fontSize: '1rem',
                          color: '#ef4444'
                        }}
                      />
                    </div>
                  </div>
                )}

                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingTop: isAdjustmentsOpen ? '8px' : '0',
                  borderTop: isAdjustmentsOpen ? '1px solid #cbd5e1' : 'none'
                }}>
                  <strong style={{ fontSize: '0.95rem', color: '#1e293b' }}>Grand Total:</strong>
                  <strong style={{ fontSize: '1.2rem', color: '#0f172a' }}>
                    PKR {((calculateTotal() + (parseFloat(miscCharges) || 0)) - (parseFloat(discount) || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Password Confirmation Modal */}
      {showPasswordModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3 className="modal-title">Confirm Save</h3>
            <p style={{ marginBottom: '15px' }}>Please enter your password to save this purchase.</p>

            <form onSubmit={confirmSave}>
              <div className="form-group">
                <input
                  ref={passwordInputRef}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter Password"
                  className="form-input"
                  disabled={isSubmitting}
                />
                {authError && <div className="error-text" style={{ color: '#f64e60', marginTop: '5px', fontSize: '0.85rem' }}>{authError}</div>}
              </div>

              <div className="modal-actions" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="btn btn-secondary sm"
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary sm"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Verifying...' : 'Confirm Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default NewPurchase;
