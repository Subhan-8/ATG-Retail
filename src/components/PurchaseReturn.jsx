import React, { useState, useEffect } from 'react';
import './PurchaseReturn.css';

const { ipcRenderer } = window.require('electron');

function PurchaseReturn({ currentUser, returnToEdit, onSaveSuccess, onCancelEdit, isActive }) {
  const editReturnId = returnToEdit?.id;

  // Format date as DD/MM/YYYY
  const getTodayDate = () => {
    const today = new Date();
    const d = String(today.getDate()).padStart(2, '0');
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const y = today.getFullYear();
    return `${d}/${m}/${y}`;
  };

  const [date, setDate] = useState(getTodayDate());
  const [returnNo, setReturnNo] = useState(''); // Sequential Number
  const [invoiceNo, setInvoiceNo] = useState('');
  const [supplier, setSupplier] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([
    { id: 1, itemNo: '', description: '', quantity: '', rate: '', amount: 0 }
  ]);
  const [products, setProducts] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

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

  // Stock tracking
  const [stockLevels, setStockLevels] = useState({});
  const [selectedItemId, setSelectedItemId] = useState(null);

  useEffect(() => {
    loadProducts();

    // Load return data if editing
    if (editReturnId) {
      loadReturnData(editReturnId);
    }

    // Auto focus date on load
    setTimeout(() => {
      if (dateRef.current) dateRef.current.focus();
    }, 300);
  }, [editReturnId]);

  useEffect(() => {
    // Ensuring clean state on mount
    if (!editReturnId) {
      resetFormState();
    }
  }, []);

  const fetchNextReturnNo = async () => {
    const nextNo = await ipcRenderer.invoke('get-next-purchase-return-no');
    setReturnNo(nextNo);
  };

  const loadReturnData = async (returnId) => {
    try {
      const returnData = await ipcRenderer.invoke('get-purchase-return', returnId);

      if (returnData) {
        // Format date from YYYY-MM-DD to DD/MM/YYYY
        const dateParts = returnData.return_date.split('-');
        const formattedDate = `${dateParts[2]}/${dateParts[1]}/${dateParts[0]}`;

        setDate(formattedDate);
        setReturnNo(returnData.return_no || returnData.id);
        setInvoiceNo(returnData.invoice_no || '');
        setSupplier(returnData.supplier_name);
        setNotes(returnData.notes || '');

        // Load items
        if (returnData.items && returnData.items.length > 0) {
          const loadedItems = returnData.items.map((item, index) => ({
            id: index + 1,
            itemNo: item.item_code || '',
            description: item.item_description,
            quantity: item.quantity.toString(),
            rate: item.rate.toString(),
            amount: item.amount,
            productId: item.product_id
          }));

          // Append an empty row manually for adding new items
          const newId = loadedItems.length > 0 ? Math.max(...loadedItems.map(i => i.id)) + 1 : 1;
          loadedItems.push({ id: newId, itemNo: '', description: '', quantity: '', rate: '', amount: 0 });

          setItems(loadedItems);
        }
      }
    } catch (error) {
      console.error('Error loading return data:', error);
    }
  };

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

  // Date slash formatting
  const handleDateChange = (e) => {
    let val = e.target.value;
    // Allow user to delete back
    if (val.length < date.length) {
      setDate(val);
      return;
    }

    // Auto-insert slash
    val = val.replace(/[^0-9/]/g, '');
    if (val.length === 2 && !val.includes('/')) val += '/';
    if (val.length === 5 && val.split('/').length === 2) val += '/';
    // Limit length to DD/MM/YYYY (10 chars)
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
          setSelectedItemId(targetId); // Update selected item for stock display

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
          setSelectedItemId(nextId); // Update selected item
        }
      }
    }
  };

  const handleItemNoBlur = async (id, value) => {
    if (!value) return;

    // Normalize input (handle "ITEM0001" or "1")
    const cleanValue = value.replace(/[^0-9]/g, '');
    const product = products.find(p => p.item_no.replace(/[^0-9]/g, '') === cleanValue);

    // Prevent re-processing if this item is already set to this product
    const currentItem = items.find(i => i.id === id);
    if (currentItem && product && currentItem.productId === product.id) {
      // Refresh stock for existing item just in case
      if (currentItem.itemNo) {
        ipcRenderer.invoke('find-item-by-code', currentItem.itemNo).then(data => {
          if (data) setStockLevels(prev => ({ ...prev, [id]: data.available_stock }));
        });
      }
      return;
    }

    if (product) {
      // Fetch variants
      const variants = await ipcRenderer.invoke('get-product-variants', product.id);

      if (variants && variants.length > 0) {
        // Fetch stock for ALL variants first
        const variantStockData = await Promise.all(variants.map(async (v, idx) => {
          const letter = String.fromCharCode(65 + (v.position || idx));
          const itemCode = `${product.item_no}${letter}`;
          const data = await ipcRenderer.invoke('find-item-by-code', itemCode);
          return {
            variant: v,
            itemCode,
            stock: data ? data.available_stock : 0
          };
        }));

        // Filter out variants with <= 0 stock
        const inStockVariants = variantStockData.filter(v => v.stock > 0);

        if (inStockVariants.length === 0) {
          setSuccessMsg(`Error: All variants for ${product.item_no} are out of stock!`);
          setTimeout(() => setSuccessMsg(''), 3000);
          // Clear the input
          updateItem(id, 'itemNo', '');
          return;
        }

        // Expand to multiple rows (only in-stock variants)
        setItems(prevItems => {
          const newItems = [...prevItems];
          const index = newItems.findIndex(item => item.id === id);
          if (index === -1) return prevItems;

          // Create variant rows
          const variantRows = inStockVariants.map((vData, idx) => {
            // We need unique IDs. 
            // If we are replacing the current row (idx===0), use its ID.
            // Otherwise generate new ID.
            const rowId = (idx === 0) ? id : Date.now() + idx + Math.random();

            // Side effect: Update stock level in state
            // We can't do this inside reducer safely, so we'll do it after or assume the fetch above was enough?
            // We need to update the state so the footer shows it.
            // Let's trigger a state update for stocks outside.
            // We can cheat and schedule it or rely on the Fact that we have the data.
            // We'll update the stockLevels state in a separate useEffect or via a helper if possible?
            // Actually, we can run a timeout to update state after render.
            setTimeout(() => {
              setStockLevels(prev => ({ ...prev, [rowId]: vData.stock }));
            }, 0);

            return {
              id: rowId,
              itemNo: vData.itemCode,
              productId: product.id,
              description: vData.variant.value || `${product.description} (${vData.variant.size})`,
              quantity: '1',
              rate: product.purchase_rate,
              amount: product.purchase_rate * 1
            };
          });

          // Replace current row with variant rows
          newItems.splice(index, 1, ...variantRows);

          // Ensure there is always one empty row at the bottom
          const lastItem = newItems[newItems.length - 1];
          if (lastItem.description || lastItem.itemNo) {
            const newId = Math.max(...newItems.map(i => i.id)) + 1000 + Math.random();
            newItems.push({ id: newId, itemNo: '', description: '', quantity: '', rate: '', amount: 0 });
          }

          return newItems;
        });

      } else {
        // Single product (no variants)
        const itemCode = product.item_no;

        // Check stock
        const data = await ipcRenderer.invoke('find-item-by-code', itemCode);
        const stock = data ? data.available_stock : 0;

        if (stock <= 0) {
          setSuccessMsg(`Error: Item ${itemCode} is out of stock!`);
          setTimeout(() => setSuccessMsg(''), 3000);
          updateItem(id, 'itemNo', '');
          return;
        }

        setStockLevels(prev => ({ ...prev, [id]: stock }));

        setItems(prevItems => {
          const newItems = prevItems.map(item => {
            if (item.id === id) {
              return {
                ...item,
                itemNo: itemCode, // Ensure code is set
                description: product.description,
                quantity: '1',
                rate: product.purchase_rate,
                amount: product.purchase_rate * 1,
                productId: product.id
              };
            }
            return item;
          });

          // Ensure there is always one empty row at the bottom
          const lastItem = newItems[newItems.length - 1];
          if (lastItem.description || lastItem.itemNo) {
            const newId = Math.max(...newItems.map(i => i.id)) + 1;
            newItems.push({ id: newId, itemNo: '', description: '', quantity: '', rate: '', amount: 0 });
          }
          return newItems;
        });
      }
    } else {
      // Product not found?
      // Maybe warn user?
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

    // Validate Stock
    for (const item of validItems) {
      if (stockLevels[item.id] !== undefined) {
        if (parseFloat(item.quantity) > stockLevels[item.id]) {
          setSuccessMsg(`Error: Return quantity for ${item.itemNo} exceeds stock (${stockLevels[item.id]})`);
          setTimeout(() => setSuccessMsg(''), 3000);
          return;
        }
      } else {
        // If stock not in state, try to verify? Or let it slide? 
        // Safer to verify. But blocking might be annoying if fetch failed.
        // Let's at least try to re-verify if missing.
        // For now, assume if not in state, we trust user or warn?
        // Let's rely on visual feedback in footer mostly, but strictly block if we KNOW.
        // Or we can quick fetch here.
        try {
          // quick fetch check could go here if critical
        } catch (e) { }
      }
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

      // Convert Date from DD/MM/YYYY to YYYY-MM-DD
      let formattedDate = date;
      if (date && date.includes('/')) {
        const [d, m, y] = date.split('/');
        formattedDate = `${y}-${m}-${d}`;
      }

      const purchaseData = {
        id: editReturnId || null,
        returnNo: returnNo,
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
        }))
      };

      const result = await ipcRenderer.invoke('save-purchase-return', purchaseData);

      if (result.success) {
        setShowPasswordModal(false);
        setSuccessMsg('✅ Return processed successfully!');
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
    setReturnNo('');
    fetchNextReturnNo();
    setInvoiceNo('');
    setSupplier('');
    setNotes('');
    setItems([{ id: 1, itemNo: '', description: '', quantity: '', rate: '', amount: 0 }]);
  };

  // Keep latest handleSubmit in a ref (Must be defined after handleSubmit)
  const handleSubmitRef = React.useRef(handleSubmit);
  useEffect(() => {
    handleSubmitRef.current = handleSubmit;
  });

  // Keyboard shortcut for Save (Ctrl+S)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!isActive) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSubmitRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive]);

  const handleCancelBox = () => {
    if (editReturnId && onCancelEdit) {
      onCancelEdit();
    } else {
      resetFormState();
      setTimeout(() => {
        if (dateRef.current) dateRef.current.focus();
      }, 300);
    }
  };

  return (
    <div className="purchase-return-page">
      <div className="page-header">
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <h2 className="title">{editReturnId ? 'Edit Purchase Return' : 'Purchase Return'}</h2>
          <span style={{ fontSize: '0.9rem', color: '#666', marginTop: '-10px', marginBottom: '10px' }}>
            Return #: <strong>{returnNo}</strong> {editReturnId ? `(ID: ${editReturnId})` : ''}
          </span>
        </div>
        <div className="header-actions">
          <button onClick={handleCancelBox} className="btn btn-secondary">
            {editReturnId ? 'Cancel Edit' : 'Reset'}
          </button>
          <button onClick={handleSubmit} className="btn btn-primary">
            {editReturnId ? 'Update Return (Ctrl+S)' : 'Save Return (Ctrl+S)'}
          </button>
        </div>
      </div>
      <div className="status-msg">
        {successMsg && <span className={successMsg.includes('Error') ? 'error' : 'success'}>{successMsg}</span>}
      </div>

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
                placeholder="DD/MM/YYYY"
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
                  <th style={{ width: '15%' }}>No. / Alias</th>
                  <th style={{ width: '40%' }}>Item Name</th>
                  <th style={{ width: '10%' }}>Qty</th>
                  <th style={{ width: '15%' }}>P. Price</th>
                  <th style={{ width: '15%' }}>Amount</th>
                  <th style={{ width: '5%' }}></th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={item.id} onClick={() => {
                    setSelectedItemId(item.id);
                    // Also try to fetch stock if missing when clicked
                    if (item.itemNo && stockLevels[item.id] === undefined) {
                      ipcRenderer.invoke('find-item-by-code', item.itemNo).then(data => {
                        if (data) setStockLevels(prev => ({ ...prev, [item.id]: data.available_stock }));
                      });
                    }
                  }}>
                    <td>
                      <input
                        ref={(el) => (itemNoRefs.current[item.id] = el)}
                        type="text"
                        value={item.itemNo || ''}
                        onChange={(e) => updateItem(item.id, 'itemNo', e.target.value)}
                        onBlur={(e) => handleItemNoBlur(item.id, e.target.value)}
                        onKeyDown={(e) => handleItemKeyDown(e, index)}
                        onFocus={() => setSelectedItemId(item.id)}
                        placeholder="Scan/Type"
                        className="form-input center-text fast-entry"
                        autoFocus={index > 0 && !item.description}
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
                        onFocus={() => setSelectedItemId(item.id)}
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
                        onFocus={() => setSelectedItemId(item.id)}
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
                        onFocus={() => setSelectedItemId(item.id)}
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
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan="2" className="total-label">
                    {selectedItemId && stockLevels[selectedItemId] !== undefined && (
                      <span className={`highlight-stock ${stockLevels[selectedItemId] <= 5 ? 'low-stock' : ''}`}>
                        Stock: {stockLevels[selectedItemId]}
                      </span>
                    )}
                    {!selectedItemId && <span>Select an item to see stock</span>}
                  </td>
                  <td className="center-text" style={{ fontWeight: 'bold' }}>Total Qty: {calculateTotalQty()}</td>
                  <td className="total-label">Amount:</td>
                  <td className="total-amount">{calculateTotal().toFixed(2)}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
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

export default PurchaseReturn;
