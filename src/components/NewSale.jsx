import React, { useEffect, useMemo, useRef, useState } from 'react';
import './NewSale.css';
import PaymentModal from './PaymentModal';

const { ipcRenderer } = window.require('electron');

function NewSale({ onExit, onSaveSuccess, onViewSalesList, saleToEdit }) {
  const [invoiceNo, setInvoiceNo] = useState('');
  const [saleDate, setSaleDate] = useState(new Date());
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [items, setItems] = useState([]);
  const [receivedPayments, setReceivedPayments] = useState(null); // { Cash: 0, JazzCash: 0... }
  const [selectedIndex, setSelectedIndex] = useState(null);
  const [customerDetailsOpen, setCustomerDetailsOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentInvoiceNo, setPaymentInvoiceNo] = useState('');
  const [paymentGrandTotal, setPaymentGrandTotal] = useState(0);
  const [isPrintMode, setIsPrintMode] = useState(false);

  // Image Modal State
  const [showImageModal, setShowImageModal] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);
  const [showReceiptPreview, setShowReceiptPreview] = useState(false);
  const [previewPaymentData, setPreviewPaymentData] = useState(null);
  
  // Receipt settings - editable business info
  const [receiptSettings, setReceiptSettings] = useState(() => {
    const saved = localStorage.getItem('receiptSettings');
    return saved ? JSON.parse(saved) : {
      businessName: 'AL-TOUHEED GARMENTS',
      address: 'Your Address Here',
      phone: 'Contact: 03XX-XXXXXXX',
      footerText: 'Visit Again!'
    };
  });
  const [editingReceipt, setEditingReceipt] = useState(false);

  // Bottom draft row for continuous entry
  const [draftCode, setDraftCode] = useState('');
  const [message, setMessage] = useState('');
  const [focusedItemIndex, setFocusedItemIndex] = useState(null);
  const [stockWarningItem, setStockWarningItem] = useState(null);
  const [resetKey, setResetKey] = useState(0); // Key to force input recreation
  const [lastItemImage, setLastItemImage] = useState(null); // Track last item's image for display
  const [discount, setDiscount] = useState(0); // Discount in rupees
  const [isEditMode, setIsEditMode] = useState(false); // Track if currently in edit mode
  const [companies, setCompanies] = useState([]); // Available companies for autocomplete
  const [showSuggestions, setShowSuggestions] = useState(false); // Show/hide autocomplete dropdown
  const [selectedSuggestionIndex, setSelectedSuggestionIndex] = useState(0); // Currently selected suggestion
  const [suggestionAnchor, setSuggestionAnchor] = useState(null); // Which field is showing suggestions

  const inputRef = useRef(null);
  const codeRefs = useRef({});
  const descRefs = useRef({});
  const qtyRefs = useRef({});
  const rateRefs = useRef({});
  const editingOriginal = useRef({});

  // Load companies for autocomplete
  useEffect(() => {
    ipcRenderer.invoke('get-companies').then(setCompanies);
  }, []);

  useEffect(() => {
    if (saleToEdit) {
      setIsEditMode(true);
      setInvoiceNo(saleToEdit.invoice_no);
      // Show updated_at if exists (edited), otherwise created_at (original)
      const displayDate = saleToEdit.updated_at || saleToEdit.created_at || saleToEdit.sale_date;
      setSaleDate(new Date(displayDate));
      setCustomerName(saleToEdit.customer_name || '');
      setCustomerPhone(saleToEdit.customer_phone || '');

      // Load items and enrich with current product details (Size, Stock, etc.)
      ipcRenderer.invoke('get-sale-items', saleToEdit.id).then((loadedItems) => {
        const enriched = loadedItems.map((item) => {
          const isPlaceholderN = item.item_code.toUpperCase() === 'N';
          
          // For placeholder N items, keep the original description
          if (isPlaceholderN) {
            return {
              ...item,
              product_purchase_rate: item.purchase_rate,
              total: (parseFloat(item.sale_rate) || 0) * (parseInt(item.quantity) || 0),
              isPlaceholderN: true,
              available_stock: null
            };
          }
          
          // For real items, use current product details (already fetched by backend)
          return {
            ...item,
            product_id: item.product_id || item.current_product_id,
            size: item.current_size || item.size,
            available_stock: item.current_stock !== undefined ? item.current_stock : item.available_stock,
            item_description: item.current_description_formatted || item.item_description,
            quantity: item.quantity,
            sale_rate: item.sale_rate,
            product_purchase_rate: item.current_purchase_rate || item.purchase_rate,
            total: (parseFloat(item.sale_rate) || 0) * (parseInt(item.quantity) || 0),
            isPlaceholderN: false
          };
        });
        setItems(enriched);
        
        // Set last item image if items exist - always update, even if null
        if (enriched.length > 0) {
          const lastItem = enriched[enriched.length - 1];
          setLastItemImage(lastItem.image || null);
        }
      });

      // Parse payments
      if (saleToEdit.payment_method) {
        // format: "Cash: 500, JazzCash: 200"
        const methods = saleToEdit.payment_method.split(', ');
        const payments = {};
        methods.forEach(m => {
          const [type, amount] = m.split(': ');
          if (type && amount) payments[type] = parseFloat(amount);
        });
        setReceivedPayments(payments);
      }

      // Load discount if exists
      if (saleToEdit.discount !== undefined && saleToEdit.discount !== null) {
        setDiscount(saleToEdit.discount);
      }
    } else {
      const loadInvoice = async () => {
        const inv = await ipcRenderer.invoke('get-next-sale-invoice');
        setInvoiceNo(inv);
      };
      loadInvoice();
    }
  }, [saleToEdit]);

  useEffect(() => {
    if (!saleToEdit) {
      const t = setInterval(() => setSaleDate(new Date()), 1000);
      return () => clearInterval(t);
    }
  }, [saleToEdit]);

  useEffect(() => {
    setTimeout(() => {
      // Auto-focus scan input when items list changes
      // Skip if actively editing a description or rate field for placeholder N items
      const activeEl = document.activeElement;
      const isEditingPlaceholder = activeEl?.classList.contains('desc-field') || 
                                    (activeEl?.classList.contains('editable-rate'));
      
      if (!isEditingPlaceholder) {
        inputRef.current?.focus();
      }

      // Manually scroll only the table wrapper container
      const tableWrap = document.querySelector('.sale-table-wrap');
      if (tableWrap) {
        tableWrap.scrollTo({
          top: tableWrap.scrollHeight,
          behavior: 'smooth'
        });
      }
    }, 100);
  }, [items.length]); // Only run when item count changes (added/removed)

  // Global Ctrl+S, Ctrl+P, Ctrl+L, and Ctrl+E listener
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      // ESC key to exit (or close modals if open)
      if (e.key === 'Escape') {
        e.preventDefault();
        // Close modals first if any are open, otherwise exit
        if (paymentModalOpen) {
          setPaymentModalOpen(false);
        } else if (showImageModal) {
          setShowImageModal(false);
        } else if (showReceiptPreview) {
          setShowReceiptPreview(false);
        } else if (showSuggestions) {
          setShowSuggestions(false);
        } else {
          onExit();
        }
        return;
      }
      
      if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        onSave();
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        onPrint();
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        onViewSalesList();
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        if (isEditMode) {
          // Cancel edit and go to new sale
          setIsEditMode(false);
          resetFormState();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [items, invoiceNo, customerName, saleDate, receivedPayments, saleToEdit, paymentModalOpen, showImageModal, showReceiptPreview, showSuggestions]); // Dependencies needed for onSave closure context

  const totals = useMemo(() => {
    const sub = items.reduce((s, it) => s + it.quantity * it.sale_rate, 0);
    const totalQty = items.reduce((s, it) => s + it.quantity, 0);
    const discountAmount = parseFloat(discount) || 0;
    const grand = Math.max(0, sub - discountAmount); // Ensure grand total doesn't go negative
    return { subTotal: sub, grandTotal: grand, totalQty, discount: discountAmount };
  }, [items, discount]);


  // Count how many of a given item_code are already in the current sale session
  const getInSessionQty = (itemCode) => {
    return items.filter(it => it.item_code === itemCode).reduce((sum, it) => sum + (parseInt(it.quantity) || 1), 0);
  };

  const addItemToList = (found, cleaned) => {
    // Check if this is the special placeholder item "N"
    const isPlaceholderN = cleaned.toUpperCase() === 'N';
    
    const newIndex = items.length;
    
    setItems(prev => [
      ...prev,
      {
        product_id: found.product_id,
        item_code: cleaned,
        item_description: isPlaceholderN ? '' : (found.variant_name || `${found.size}+${found.description} ${found.label}`),
        variant_name: found.variant_name,
        size: found.size,
        image: found.image,
        sale_rate: Math.round(found.sale_rate || 0),
        product_purchase_rate: Math.round(found.purchase_rate || 0),
        quantity: 1,
        available_stock: found.available_stock,
        isPlaceholderN: isPlaceholderN  // Mark if this is a placeholder item
      }
    ]);
    
    // Update last item image - always update, even if null
    setLastItemImage(found.image || null);
    
    setDraftCode('');
    setStockWarningItem(null);
    setSelectedIndex(newIndex);
    
    // Use requestAnimationFrame for better timing
    requestAnimationFrame(() => {
      setTimeout(() => {
        // For placeholder N, focus on description field, otherwise on code field
        if (isPlaceholderN) {
          const descField = descRefs.current[newIndex];
          if (descField) {
            descField.focus();
          }
        } else {
          codeRefs.current[newIndex]?.focus();
        }
      }, 50);
    });
  };

  const addItemByCode = async (code) => {
    const cleaned = String(code || '').trim().toUpperCase();
    if (!cleaned) return;
    const found = await ipcRenderer.invoke('find-item-by-code', cleaned);
    if (!found) {
      setMessage(`Item ${cleaned} not found`);
      return;
    }

    // Skip stock validation for placeholder "N" items
    const isPlaceholderN = cleaned === 'N';
    
    if (!isPlaceholderN) {
      const inSessionQty = getInSessionQty(cleaned);
      const availableStock = found.available_stock;
      const effectiveRemaining = (availableStock !== null && availableStock !== undefined)
        ? availableStock - inSessionQty
        : null;

      // If no stock remaining (considering items already added in this sale)
      if (effectiveRemaining !== null && effectiveRemaining <= 0) {
        setStockWarningItem({ found, cleaned, availableStock, inSessionQty });
        setMessage(`⚠️ ${cleaned}: Only ${availableStock} in stock, ${inSessionQty} already in this sale. No stock remaining!`);
        setDraftCode('');
        return;
      }
    }

    setMessage('');
    addItemToList(found, cleaned);
  };

  // Force add despite stock warning
  const forceAddItem = () => {
    if (!stockWarningItem) return;
    const { found, cleaned, itemIndex } = stockWarningItem;
    
    if (itemIndex !== undefined && itemIndex !== null) {
      // Force updating an existing item
      setMessage(`⚠️ Updated to ${cleaned} despite zero stock (override)`);
      
      // Always use the new item's rate when changing item code
      setItems(prev => {
        const copy = [...prev];
        copy[itemIndex] = {
          ...copy[itemIndex],
          item_code: cleaned,
          product_id: found.product_id,
          item_description: found.variant_name || `${found.size}+${found.description} ${found.label}`,
          variant_name: found.variant_name,
          size: found.size,
          image: found.image,
          sale_rate: Math.round(found.sale_rate || 0),
          product_purchase_rate: Math.round(found.purchase_rate || 0),
          available_stock: found.available_stock,
          isPlaceholderN: false  // No longer a placeholder
        };
        return copy;
      });
      
      // Update last item image if this is the last item
      if (itemIndex === items.length - 1) {
        setLastItemImage(found.image || null);
      }
      
      // Clear editing state
      delete editingOriginal.current[itemIndex];
    } else {
      // Force adding a new item
      setMessage(`⚠️ Added ${cleaned} despite zero stock (override)`);
      addItemToList(found, cleaned);
    }
    
    setStockWarningItem(null);
  };

  const cancelStockWarning = () => {
    setStockWarningItem(null);
    setMessage('');
    inputRef.current?.focus();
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
      // Allow empty string during editing, otherwise parse to number
      copy[index] = { ...copy[index], sale_rate: rate === '' ? '' : Math.max(0, parseFloat(rate) || 0) };
      return copy;
    });
  };

  const updateDescription = (index, desc) => {
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], item_description: desc };
      return copy;
    });
    
    // Show suggestions if typing and there are matching companies
    if (desc && items[index]?.isPlaceholderN) {
      const matches = getFilteredCompanies(desc);
      if (matches.length > 0) {
        setShowSuggestions(true);
        setSuggestionAnchor(index);
        setSelectedSuggestionIndex(0);
      } else {
        setShowSuggestions(false);
      }
    } else {
      setShowSuggestions(false);
    }
  };

  const getFilteredCompanies = (text) => {
    if (!text) return [];
    const lastWord = text.split(' ').pop().toLowerCase();
    return companies.filter(c => c.toLowerCase().startsWith(lastWord));
  };

  const applyCompanyAutocomplete = (index) => {
    const currentDesc = items[index].item_description;
    const words = currentDesc.split(' ');
    const lastWord = words.pop();
    const filtered = getFilteredCompanies(lastWord);
    
    if (filtered.length > 0) {
      const selected = filtered[selectedSuggestionIndex] || filtered[0];
      const newDesc = [...words, selected, ''].join(' ');
      setItems(prev => {
        const copy = [...prev];
        copy[index] = { ...copy[index], item_description: newDesc };
        return copy;
      });
      setShowSuggestions(false);
      return true;
    }
    return false;
  };

  const updateItemCode = (index, code) => {
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], item_code: code };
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
    const isDescField = descRefs.current[index] === currentField;
    const isRateField = rateRefs.current[index] === currentField;

    // Handle Ctrl+D to delete item
    if (e.ctrlKey && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      removeItem(index);
      setTimeout(() => inputRef.current?.focus(), 0);
      return;
    }

    // Handle Enter - move to next field or scan row
    if (e.key === 'Enter') {
      e.preventDefault();
      if (isCodeField) {
        // Validate and lookup the code, then move to draft row
        validateAndLookupCode(index);
        setTimeout(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        }, 100);
        return;
      }
      if (isDescField) {
        // Move from description to rate
        rateRefs.current[index]?.focus();
        return;
      }
      if (isRateField) {
        // Move from rate to scan row
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }
    }

    // Handle Up/Down arrow navigation
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      let targetIndex = index;
      if (e.key === 'ArrowUp') {
        targetIndex = Math.max(0, index - 1);
      } else if (e.key === 'ArrowDown') {
        if (index === items.length - 1) {
          inputRef.current?.focus();
          return;
        }
        targetIndex = Math.min(items.length - 1, index + 1);
      }
      if (targetIndex !== index) {
        if (isCodeField) codeRefs.current[targetIndex]?.focus();
        else if (isDescField) descRefs.current[targetIndex]?.focus();
        else if (isRateField) rateRefs.current[targetIndex]?.focus();
      }
      return;
    }

    // Left/Right: code <-> description <-> rate navigation
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const cursorAtStart = currentField.selectionStart === 0;
      const cursorAtEnd = currentField.selectionStart === currentField.value.length;
      
      if (e.key === 'ArrowLeft' && cursorAtStart) {
        e.preventDefault();
        if (isRateField && item.isPlaceholderN) {
          descRefs.current[index]?.focus();
          return;
        } else if (isRateField && !item.isPlaceholderN) {
          codeRefs.current[index]?.focus();
          return;
        } else if (isDescField) {
          codeRefs.current[index]?.focus();
          return;
        }
      }
      
      if (e.key === 'ArrowRight' && cursorAtEnd) {
        e.preventDefault();
        if (isCodeField && item.isPlaceholderN) {
          descRefs.current[index]?.focus();
          return;
        } else if (isCodeField && !item.isPlaceholderN) {
          rateRefs.current[index]?.focus();
          return;
        } else if (isDescField) {
          rateRefs.current[index]?.focus();
          return;
        }
      }
    }

    // Allow all other keys (backspace, delete, typing) to pass through normally
  };

  const validateAndLookupCode = async (index) => {
    const currentCode = items[index].item_code.trim().toUpperCase();
    const originalItem = editingOriginal.current[index];

    if (!currentCode) {
      setMessage('Item code cannot be empty');
      if (originalItem) {
        // Revert to original item
        setItems(prev => {
          const copy = [...prev];
          copy[index] = originalItem;
          return copy;
        });
      }
      // Clear editing state
      delete editingOriginal.current[index];
      return;
    }

    // If code hasn't changed, just clear editing state
    if (originalItem && currentCode === originalItem.item_code) {
      delete editingOriginal.current[index];
      return;
    }

    try {
      const found = await ipcRenderer.invoke('find-item-by-code', currentCode);
      if (found) {
        // Check stock including items already in session (excluding current item being edited)
        const inSessionQty = items.reduce((sum, it, idx) => {
          if (idx !== index && it.item_code === currentCode) {
            return sum + (parseFloat(it.quantity) || 0);
          }
          return sum;
        }, 0);
        
        const availableStock = found.available_stock;
        const effectiveRemaining = (availableStock !== null && availableStock !== undefined)
          ? availableStock - inSessionQty
          : null;

        // If no stock remaining (considering items already added in this sale), prevent the change
        if (effectiveRemaining !== null && effectiveRemaining <= 0) {
          // Revert to original item code
          if (originalItem) {
            setItems(prev => {
              const copy = [...prev];
              copy[index] = { ...copy[index], item_code: originalItem.item_code };
              return copy;
            });
          }
          
          setStockWarningItem({ found, cleaned: currentCode, availableStock, inSessionQty, itemIndex: index });
          setMessage(`⚠️ ${currentCode}: Only ${availableStock} in stock, ${inSessionQty} already in this sale. No stock remaining!`);
          return;
        }

        setMessage('');

        // Always use the new item's rate when changing item code
        setItems(prev => {
          const copy = [...prev];
          copy[index] = {
            ...copy[index],
            item_code: currentCode,
            product_id: found.product_id,
            item_description: found.variant_name || `${found.size}+${found.description} ${found.label}`,
            variant_name: found.variant_name,
            size: found.size,
            image: found.image,
            sale_rate: Math.round(found.sale_rate || 0),
            product_purchase_rate: Math.round(found.purchase_rate || 0),
            available_stock: found.available_stock,
            isPlaceholderN: false  // No longer a placeholder
          };
          return copy;
        });

        // Update last item image if this is the last item
        if (index === items.length - 1) {
          setLastItemImage(found.image || null);
        }

        // Clear editing state
        delete editingOriginal.current[index];
        setMessage('');

        // Move to draft row for next entry
        setTimeout(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        }, 0);
      } else {
        // Item not found - revert to original item
        setMessage(`Item ${currentCode} not found - reverted to original`);

        // Revert to the complete original item
        if (originalItem) {
          setItems(prev => {
            const copy = [...prev];
            copy[index] = originalItem;
            return copy;
          });
        }

        // Clear editing state
        delete editingOriginal.current[index];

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
        copy[index] = { ...copy[index], item_code: originalCode || '' };
        return copy;
      });

      // Clear editing state
      delete editingOriginal.current[index];
    }
  };

  const handleCodeFieldFocus = (index, item) => {
    // Store original item when starting to edit (only if not already editing)
    if (!editingOriginal.current[index]) {
      editingOriginal.current[index] = { ...item };
    }
    setFocusedItemIndex(index);

    // Select all text
    setTimeout(() => {
      codeRefs.current[index]?.select();
    }, 0);
  };

  const handleCodeFieldBlur = (index, e) => {
    if (e?.relatedTarget?.tagName === 'BUTTON') return;

    const currentCode = items[index]?.item_code;
    const originalItem = editingOriginal.current[index];

    if (originalItem && currentCode === originalItem.item_code) {
      delete editingOriginal.current[index];
    }

    // ✅ only clear if focus really moved away
    if (document.activeElement !== codeRefs.current[index]) {
      setFocusedItemIndex(null);
    }
  };

  const handleQtyFieldFocus = (index, item) => {
    setFocusedItemIndex(index);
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

    setFocusedItemIndex(null);
  };


  const handleCodeFocus = (index) => {
    setSelectedIndex(index);
    // Snapshot original row for fallback only when actually starting to edit
    if (!editingOriginal.current[index]) {
      editingOriginal.current[index] = { ...items[index] };
    }
  };

  const addFromDraft = async () => {
    const code = String(draftCode || '').trim().toUpperCase();
    const isN = code === 'N';
    await addItemByCode(draftCode);
    // For N item, don't focus back to input - let addItemToList handle focus
    // Add a small delay to ensure addItemToList has finished its focus operation
    if (!isN) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 200);
    }
  };

  const removeItem = (index) => {
    setItems(prev => {
      const newItems = prev.filter((_, i) => i !== index);
      // Update last item image if items remain
      if (newItems.length > 0) {
        const lastItem = newItems[newItems.length - 1];
        setLastItemImage(lastItem.image || null);
      } else {
        setLastItemImage(null);
      }
      return newItems;
    });
  };

  const onSave = async () => {
    if (items.length === 0) { setMessage('Add at least one item'); return; }

    // Open payment modal for both new and edit
    setIsPrintMode(false);
    setPaymentInvoiceNo(invoiceNo);
    setPaymentGrandTotal(totals.grandTotal);
    setPaymentModalOpen(true);
  };

  const onPrint = async () => {
    if (items.length === 0) { setMessage('Add at least one item'); return; }

    // Open payment modal in print mode
    setIsPrintMode(true);
    setPaymentInvoiceNo(invoiceNo);
    setPaymentGrandTotal(totals.grandTotal);
    setPaymentModalOpen(true);
  };

  const handlePaymentConfirm = async (paymentData) => {
    // Construct payment string
    const paymentMethodStr = paymentData.payments.map(p => `${p.method}: ${p.amount}`).join(', ');

    const payload = {
      saleDate: saleDate.toISOString().slice(0, 10),
      invoiceNo,
      customerName,
      customerPhone,
      items,
      paymentMethod: paymentMethodStr,
      discount: parseFloat(discount) || 0
    };

    // Check if editing or creating new
    if (isEditMode && saleToEdit) {
      payload.id = saleToEdit.id;
      const res = await ipcRenderer.invoke('update-sale', payload);
      if (res?.success !== false) {
        setPaymentModalOpen(false);
        if (isPrintMode) {
          // Print after save
          printReceipt(paymentData);
        }
        setMessage('Sale updated successfully!');
        // Go to new sale after saving edit
        setIsEditMode(false);
        setTimeout(() => {
          resetFormState();
        }, 500);
      } else {
        setMessage(res?.error || 'Failed to update sale');
        setPaymentModalOpen(false);
      }
    } else {
      const res = await ipcRenderer.invoke('save-sale', payload);
      if (res?.success) {
        setPaymentModalOpen(false);
        if (isPrintMode) {
          // Print after save
          printReceipt(paymentData);
          // Reset form after print
          setTimeout(() => {
            setItems([]);
            setCustomerName('');
            setCustomerPhone('');
            setLastItemImage(null);
            setDiscount(0);
          }, 500);
        } else {
          setMessage('Sale saved successfully');
          setItems([]);
          setCustomerName('');
          setCustomerPhone('');
          setLastItemImage(null);
          setDiscount(0);
        }
        const next = await ipcRenderer.invoke('get-next-sale-invoice');
        setInvoiceNo(next);
        inputRef.current?.focus();
      } else {
        setMessage(res?.error || 'Failed to save');
        setPaymentModalOpen(false);
      }
    }
  };

  const showPreview = () => {
    if (items.length === 0) { setMessage('Add at least one item'); return; }
    
    // Show preview with mock payment data
    const mockPaymentData = {
      payments: [{ method: 'Cash', amount: totals.grandTotal }],
      totalReceived: totals.grandTotal,
      change: 0
    };
    setPreviewPaymentData(mockPaymentData);
    setShowReceiptPreview(true);
  };

  const generateReceiptHTML = (paymentData) => {
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <style>
          @page { margin: 0; size: 80mm auto; }
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body {
            font-family: 'Courier New', Courier, monospace;
            width: 63.5mm;
            max-width: 100%;
            padding: 5mm;
            margin: 0 auto;
            font-size: 12px;
            line-height: 1.4;
            background: white;
            overflow-x: hidden;
          }
          .center { text-align: center; }
          .bold { font-weight: bold; }
          .header { font-size: 16px; margin-bottom: 4px; font-weight: bold; }
          .subheader { font-size: 10px; margin-bottom: 2px; }
          .line { border-top: 1px dashed #000; margin: 5px 0; }
          .line-solid { border-top: 2px solid #000; margin: 5px 0; }
          .row { display: flex; justify-content: space-between; margin: 2px 0; }
          .item-row { margin-bottom: 5px; }
          .item-code { font-weight: bold; font-size: 11px; }
          .item-desc { font-size: 10px; color: #333; }
          .item-calc { font-size: 11px; margin-top: 2px; }
          .total-row { font-size: 14px; font-weight: bold; margin-top: 5px; }
          .footer { margin-top: 10px; font-size: 11px; }
          .payment-section { margin-top: 5px; }
        </style>
      </head>
      <body>
        <div class="center header">${receiptSettings.businessName}</div>
        <div class="center subheader">${receiptSettings.address}</div>
        <div class="center subheader">${receiptSettings.phone}</div>
        <div class="center" style="margin-top: 5px; font-style: italic; font-size: 10px;">Thank You For Shopping</div>
        <div class="line"></div>
        <div class="row"><span>Invoice:</span><span class="bold">${invoiceNo}</span></div>
        <div class="row"><span>Date:</span><span>${saleDate.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></div>
        ${customerName ? `<div class="row"><span>Customer:</span><span>${customerName}</span></div>` : ''}
        ${customerPhone ? `<div class="row"><span>Phone:</span><span>${customerPhone}</span></div>` : ''}
        <div class="line-solid"></div>
        <div class="row bold"><span>Item</span><span>Amount</span></div>
        <div class="line"></div>
        ${items.map(it => `
          <div class="item-row">
            <div class="item-code">${it.item_code}</div>
            <div class="item-desc">${it.item_description}</div>
            <div class="row item-calc">
              <span>${it.quantity} x ${it.sale_rate}</span>
              <span class="bold">PKR ${(it.quantity * it.sale_rate).toLocaleString()}</span>
            </div>
          </div>
        `).join('')}
        <div class="line-solid"></div>
        <div class="row total-row"><span>TOTAL:</span><span>PKR ${Math.round(totals.grandTotal).toLocaleString()}</span></div>
        <div class="row"><span>Total Items:</span><span>${totals.totalQty}</span></div>
        <div class="line"></div>
        <div class="payment-section">
          <div class="bold center" style="margin-bottom: 5px;">Payment Details</div>
          ${paymentData.payments.map(p => `<div class="row"><span>${p.method}:</span><span>PKR ${p.amount.toLocaleString()}</span></div>`).join('')}
          <div class="line"></div>
          <div class="row bold"><span>Total Paid:</span><span>PKR ${paymentData.totalReceived.toLocaleString()}</span></div>
          ${paymentData.change > 0 ? `<div class="row bold"><span>Change:</span><span>PKR ${paymentData.change.toLocaleString()}</span></div>` : ''}
        </div>
        <div class="line"></div>
        <div class="center footer">${receiptSettings.footerText}</div>
      </body>
      </html>
    `;
  };

  const printReceipt = async (paymentData) => {
    // Create receipt HTML
    const receiptHTML = generateReceiptHTML(paymentData);

    // Use Electron IPC to print
    try {
      const result = await ipcRenderer.invoke('print-receipt', receiptHTML);
      if (result.mode === 'window') {
        setMessage('✓ Print dialog opened');
      } else {
        setMessage('✓ Receipt sent to thermal printer');
      }
    } catch (error) {
      console.error('Print error:', error);
      setMessage('Print failed: ' + error.message);
    }
  };

  const handlePaymentCancel = () => {
    setPaymentModalOpen(false);
  };

  const resetFormState = async () => {
    // Load new invoice number
    const inv = await ipcRenderer.invoke('get-next-sale-invoice');
    setInvoiceNo(inv);
    
    // Reset all state to initial values
    setSaleDate(new Date());
    setCustomerName('');
    setCustomerPhone('');
    setItems([]);
    setReceivedPayments(null);
    setSelectedIndex(null);
    setDraftCode('');
    setMessage('Form reset successfully');
    setFocusedItemIndex(null);
    setStockWarningItem(null);
    setCustomerDetailsOpen(false);
    setLastItemImage(null);
    setDiscount(0);
    editingOriginal.current = {};
    
    // Increment reset key to force input recreation
    setResetKey(prev => prev + 1);
    
    // Clear the message after 2 seconds
    setTimeout(() => setMessage(''), 2000);
    
    // Multiple attempts to ensure focus works
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
      }
    }, 0);
    
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.click();
      }
    });
    
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      }
    }, 100);
    
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
      }
    }, 300);
  };

  const handleResetOrCancel = () => {
    if (saleToEdit) {
      // Cancel edit mode - exit back to list
      onExit();
    } else {
      // Reset form for new sale
      if (window.confirm('Reset the form and clear all items?')) {
        resetFormState();
      }
    }
  };

  return (
    <div className="sale-page">
      <div className="sale-topbar">
        <div className="topbar-left">
          <span className="topbar-inv">Invoice: <strong>{invoiceNo}</strong></span>
          <span className="topbar-dt">
            {saleDate.toLocaleString('en-GB', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: true
            }).toUpperCase()}
          </span>
          <span className="topbar-title">New Sale</span>
        </div>
        <div className="topbar-right">
          <button type="button" className="topbar-btn topbar-btn-secondary" onClick={onViewSalesList}>View Sales List</button>
          {/*<button 
            type="button" 
            className="topbar-btn topbar-btn-secondary" 
            onClick={handleResetOrCancel}
          >
            {saleToEdit ? 'Cancel' : 'Reset'}
          </button>*/}
          <button type="button" className="topbar-btn topbar-btn-tertiary" onClick={onExit}>Exit</button>
          <button type="button" className="topbar-btn topbar-btn-secondary" onClick={showPreview}>📄 Preview</button>
          <button type="button" className="topbar-btn topbar-btn-primary" onClick={onSave}>Save Sale</button>
          <button type="button" className="topbar-btn topbar-btn-primary" onClick={onPrint}>🖨️ Print</button>
        </div>
      </div>

      <div className="customer-section">
        <button type="button" className="customer-toggle" onClick={() => setCustomerDetailsOpen(!customerDetailsOpen)} aria-expanded={customerDetailsOpen}>
          Customer Details {customerDetailsOpen ? '▼' : '▶'}
        </button>
        <div className={`customer-details ${customerDetailsOpen ? 'open' : ''}`}>
          <div className="customer-fields">
            <div className="field">
              <label>Customer Name</label>
              <input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Walk-in" />
            </div>
            <div className="field">
              <label>Customer Phone</label>
              <input value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} placeholder="03XX-XXXXXXX" />
            </div>
          </div>
        </div>
      </div>

      {message && <div className="message">{message}</div>}

      {/* Stock Warning Confirmation */}
      {stockWarningItem && (
        <div className="stock-warning-bar">
          <span className="stock-warning-text">
            ⚠️ <strong>{stockWarningItem.cleaned}</strong> has <strong>{stockWarningItem.availableStock}</strong> in stock,
            but <strong>{stockWarningItem.inSessionQty}</strong> already added to this sale.
            No remaining stock!
          </span>
          <div className="stock-warning-actions">
            <button className="btn-force-add" onClick={forceAddItem}>Add Anyway</button>
            <button className="btn-cancel-add" onClick={cancelStockWarning}>Cancel</button>
          </div>
        </div>
      )}

      <div className="sale-body">
        <div className="sale-table-wrap">
          <table className="sale-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Code</th>
                <th>Description</th>
                {/*<th>Size</th>*/}
                <th>Qty</th>
                <th className="right">Rate</th>
                {/* <th className="right">Amount</th> */}
                <th>Image</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {/* Draft entry row at bottom for continuous entry */}
              {items.map((it, idx) => (
                <tr key={idx} className={focusedItemIndex === idx ? 'row-active' : ''}>
                  <td className="center" style={{ color: 'black', fontSize: '1.2rem',fontWeight: '700', width: '30px' }}>{idx + 1}</td>
                  <td>
                    <input
                      ref={el => (codeRefs.current[idx] = el)}
                      className="code-field mono item-number"
                      value={it.item_code}
                      onChange={(e) => updateItemCode(idx, e.target.value.toUpperCase())}
                      onKeyDown={(e) => handleItemKeyDown(e, idx)}
                      onFocus={(e) => {
                        setFocusedItemIndex(idx);
                        if (!editingOriginal.current[idx]) {
                          // Store the complete original item (only in ref, no state update)
                          editingOriginal.current[idx] = { ...it };
                        }
                        // Don't select immediately to allow typing
                        setTimeout(() => {
                          if (document.activeElement === e.target) {
                            e.target.select();
                          }
                        }, 0);
                      }}
                      onBlur={(e) => {
                        // Only validate if focus is moving outside, not to another field in the row
                        const relatedTarget = e.relatedTarget;
                        const isFocusStayingInTable = relatedTarget && 
                          (relatedTarget.classList.contains('code-field') ||
                           relatedTarget.classList.contains('desc-field') ||
                           relatedTarget.classList.contains('rate-field') ||
                           relatedTarget.classList.contains('btn-icon'));
                        
                        // Only clear focused item if leaving the row completely
                        if (!isFocusStayingInTable) {
                          setFocusedItemIndex(null);
                        }
                        
                        // Delay validation slightly to allow state updates
                        setTimeout(() => {
                          if (!isFocusStayingInTable || !document.activeElement || 
                              !document.activeElement.closest('tr')) {
                            validateAndLookupCode(idx);
                          }
                        }, 50);
                      }}
                    />
                  </td>
                  <td>
                    {it.isPlaceholderN ? (
                      <div style={{ position: 'relative' }}>
                        <input
                          ref={el => (descRefs.current[idx] = el)}
                          className="desc-field"
                          value={it.item_description}
                          onChange={(e) => updateDescription(idx, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Tab' && showSuggestions && suggestionAnchor === idx) {
                              e.preventDefault();
                              applyCompanyAutocomplete(idx);
                            } else if (e.key === 'ArrowDown' && showSuggestions && suggestionAnchor === idx) {
                              e.preventDefault();
                              const filtered = getFilteredCompanies(it.item_description.split(' ').pop());
                              setSelectedSuggestionIndex(prev => Math.min(prev + 1, filtered.length - 1));
                            } else if (e.key === 'ArrowUp' && showSuggestions && suggestionAnchor === idx) {
                              e.preventDefault();
                              setSelectedSuggestionIndex(prev => Math.max(prev - 1, 0));
                            } else if (e.key === 'Escape' && showSuggestions) {
                              setShowSuggestions(false);
                            } else {
                              handleItemKeyDown(e, idx);
                            }
                          }}
                          onFocus={() => {
                            setFocusedItemIndex(idx);
                            const filtered = getFilteredCompanies(it.item_description.split(' ').pop());
                            if (it.item_description && filtered.length > 0) {
                              setShowSuggestions(true);
                              setSuggestionAnchor(idx);
                            }
                          }}
                          onBlur={(e) => {
                            const relatedTarget = e.relatedTarget;
                            const isFocusStayingInTable = relatedTarget && 
                              (relatedTarget.classList.contains('code-field') ||
                               relatedTarget.classList.contains('desc-field') ||
                               relatedTarget.classList.contains('rate-field') ||
                               relatedTarget.classList.contains('btn-icon') ||
                               relatedTarget.classList.contains('suggestion-item'));
                            if (!isFocusStayingInTable) {
                              setFocusedItemIndex(null);
                              setTimeout(() => setShowSuggestions(false), 150);
                            } else {
                              setTimeout(() => setShowSuggestions(false), 150);
                            }
                          }}
                          placeholder="Enter description..."
                        />
                        {showSuggestions && suggestionAnchor === idx && (() => {
                          const filtered = getFilteredCompanies(it.item_description.split(' ').pop());
                          return filtered.length > 0 ? (
                            <div className="autocomplete-dropdown">
                              {filtered.map((company, i) => (
                                <div
                                  key={company}
                                  className={`suggestion-item ${i === selectedSuggestionIndex ? 'selected' : ''}`}
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    setSelectedSuggestionIndex(i);
                                    applyCompanyAutocomplete(idx);
                                  }}
                                >
                                  {company}
                                </div>
                              ))}
                            </div>
                          ) : null;
                        })()}
                      </div>
                    ) : (
                      <div className="desc-main" title={it.item_description}>{it.item_description}</div>
                    )}
                  </td>
                  {/*<td><span className="badge">{it.size}</span></td>*/}
                  <td>
                    <span className="qty-fixed item-number">1</span>
                  </td>
                  <td className="right">
                    <input
                      ref={el => (rateRefs.current[idx] = el)}
                      className="rate-field right item-number editable-rate"
                      type="number"
                      value={it.sale_rate}
                      onChange={(e) => updateRate(idx, e.target.value)}
                      onKeyDown={(e) => handleItemKeyDown(e, idx)}
                      onWheel={(e) => e.target.blur()}
                      onFocus={(e) => {
                        setFocusedItemIndex(idx);
                        e.target.select();
                      }}
                      onBlur={(e) => {
                        const relatedTarget = e.relatedTarget;
                        const isFocusStayingInTable = relatedTarget && 
                          (relatedTarget.classList.contains('code-field') ||
                           relatedTarget.classList.contains('desc-field') ||
                           relatedTarget.classList.contains('rate-field') ||
                           relatedTarget.classList.contains('btn-icon'));
                        if (!isFocusStayingInTable) {
                          setFocusedItemIndex(null);
                        }
                        // Ensure rate is a valid number when leaving field
                        if (e.target.value === '' || isNaN(parseFloat(e.target.value))) {
                          updateRate(idx, '0');
                        }
                      }}
                    />
                  </td>
                  {/* <td className="right item-number">PKR {Math.round(it.quantity * it.sale_rate)}</td> */}
                  <td className="center">
                    {it.image ? (
                      <img
                        src={it.image}
                        alt="Item"
                        className="item-thumb"
                        onClick={() => {
                          setPreviewImage(it.image);
                          setShowImageModal(true);
                        }}
                      />
                    ) : (
                      <span className="no-image">-</span>
                    )}
                  </td>
                  <td className="center"><button className="btn-icon" onClick={() => removeItem(idx)} onMouseDown={(e) => e.preventDefault()}>✖</button></td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr><td colSpan={8} className="empty">Scan or type an item code to add.</td></tr>
              )}
            </tbody>
          </table>
          <div className="scan-entry">
            <div className="scan-cell">
              <input
                key={`scan-input-${resetKey}`}
                ref={inputRef}
                type="text"
                autoFocus
                tabIndex={0}
                value={draftCode}
                onChange={(e) => setDraftCode(e.target.value)}
                onClick={(e) => {
                  e.target.focus();
                  e.target.select();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addFromDraft();
                  } else if (e.key === 'ArrowUp' && items.length > 0) {
                    e.preventDefault();
                    codeRefs.current[items.length - 1]?.focus();
                  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
                    e.preventDefault();
                    if (items.length > 0) {
                      removeItem(items.length - 1);
                      setMessage('Last item removed');
                      setTimeout(() => setMessage(''), 2000);
                    }
                  }
                }}
                placeholder=""
                className="scan-input-inline"
              />
              {/*<button className="btn add" onClick={addFromDraft} onMouseDown={(e) => e.preventDefault()}>Add</button>*/}
            </div>
            {/*<span className="scan-hint">New rows keep adding below</span>*/}
          </div>
        </div>

        {/* Edit Mode Side Panel */}
        {saleToEdit && receivedPayments && (
          <div className="edit-side-panel" style={{
            flex: '0 0 350px', // Fixed small width as requested
            background: '#f9fafb',
            borderLeft: '1px solid #e5e7eb',
            padding: '16px',
            boxSizing: 'border-box',
            overflowY: 'auto'
          }}>
            <h3 style={{ marginTop: 0, color: '#111827', fontSize: '1rem' }}>Payment Details</h3>
            <div style={{ background: 'white', padding: '12px', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
              <h4 style={{ margin: '0 0 8px 0', fontSize: '0.9rem', color: '#4b5563' }}>Received Amounts</h4>
              {Object.entries(receivedPayments).map(([method, amount]) => (
                <div key={method} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f3f4f6' }}>
                  <span style={{ fontWeight: 700, fontSize: '1.2rem' }}>{method}</span>
                  <span style={{ fontWeight: 800, fontSize: '1.5rem' }}>PKR {amount.toLocaleString()}</span>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0 0 0', marginTop: '6px', borderTop: '2px solid #e5e7eb' }}>
                <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>Total Received</span>
                <span style={{ fontWeight: 900, color: '#4f46e5', fontSize: '1.5rem' }}>
                  PKR {Object.values(receivedPayments).reduce((a, b) => a + b, 0).toLocaleString()}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0 0 0', marginTop: '6px', borderTop: '1px dashed #e5e7eb' }}>
                <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>Current Bill</span>
                <span style={{ fontWeight: 900, fontSize: '1.4rem' }}>
                  PKR {Math.round(totals.grandTotal).toLocaleString()}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0 0 0', marginTop: '6px', borderTop: '2px solid #e5e7eb' }}>
                <span style={{ fontWeight: 700, fontSize: '1rem' }}>Balance</span>
                <span style={{
                  fontWeight: 900,
                  fontSize: '1.3rem',
                  color: (Math.round(totals.grandTotal) - Object.values(receivedPayments).reduce((a, b) => a + b, 0)) > 0 ? '#dc2626' : '#16a34a'
                }}>
                  PKR {(Math.round(totals.grandTotal) - Object.values(receivedPayments).reduce((a, b) => a + b, 0)).toLocaleString()}
                </span>
              </div>
            </div>
            <div style={{ marginTop: '16px' }}>
              <p style={{ color: '#6b7280', fontSize: '0.8rem', lineHeight: '1.2' }}>
                * Payment amounts shown are original.
              </p>
            </div>
          </div>
        )}
        
        {/* Last Item Image Panel */}
        {lastItemImage && (
          <div className="last-item-image-panel">
            <h4 className="image-panel-title">Last Item</h4>
            <img 
              src={lastItemImage} 
              alt="Last Item" 
              className="last-item-full-image"
            />
          </div>
        )}
      </div>

      <footer className="sale-footer">
        <div className="footer-left-group">
          <div className="footer-stock-box">
            <span className="footer-box-label">Stock</span>
            {focusedItemIndex !== null && items[focusedItemIndex] ? <strong>{items[focusedItemIndex].available_stock ?? 'N/A'}</strong> : <span className="footer-placeholder">—</span>}
          </div>
          <div className="footer-purchase-box">
            <span className="footer-box-label">Purchase</span>
            {focusedItemIndex !== null && items[focusedItemIndex] ? <strong>PKR {items[focusedItemIndex].product_purchase_rate ?? 'N/A'}</strong> : <span className="footer-placeholder">—</span>}
          </div>
        </div>
        <div className="footer-subtotal">
          <span>Subtotal</span>
          <span>{Math.round(totals.subTotal).toLocaleString()}</span>
        </div>
        <div className="footer-discount">
          <span>Discount</span>
          <input 
            type="number" 
            className="discount-input"
            value={discount}
            onChange={(e) => setDiscount(e.target.value)}
            placeholder="0"
            min="0"
          />
        </div>
        <div className="footer-total-qty">
          <span>Total Qty</span>
          <strong>{totals.totalQty}</strong>
        </div>
        <div className="footer-grand">
          <span>Grand Total</span>
          <strong>{Math.round(totals.grandTotal).toLocaleString()}</strong>
        </div>
      </footer>

      <PaymentModal
        open={paymentModalOpen}
        invoiceNo={paymentInvoiceNo}
        grandTotal={totals.grandTotal}
        isEditMode={isEditMode}
        existingPayments={isEditMode && receivedPayments ? receivedPayments : null}
        onConfirm={handlePaymentConfirm}
        onCancel={handlePaymentCancel}
      />

      {/* Image Preview Modal */}
      {showImageModal && (
        <div className="image-modal-overlay" onClick={() => setShowImageModal(false)}>
          <div className="image-modal-content" onClick={e => e.stopPropagation()}>
            <button className="modal-close-btn" onClick={() => setShowImageModal(false)}>✕</button>
            <img src={previewImage} alt="Full Preview" className="full-preview-image" />
          </div>
        </div>
      )}

      {/* Receipt Preview Modal */}
      {showReceiptPreview && previewPaymentData && (
        <div className="image-modal-overlay" onClick={() => setShowReceiptPreview(false)}>
          <div className="receipt-preview-modal" onClick={e => e.stopPropagation()}>
            <div className="receipt-preview-header">
              <h3>Receipt Preview</h3>
              <button 
                className="btn-edit-receipt" 
                onClick={() => setEditingReceipt(!editingReceipt)}
              >
                {editingReceipt ? '✓ Done' : '✏️ Edit'}
              </button>
              <button className="modal-close-btn" onClick={() => setShowReceiptPreview(false)}>✕</button>
            </div>
            
            {editingReceipt ? (
              <div className="receipt-edit-panel">
                <div className="receipt-edit-form">
                  <div className="receipt-field">
                    <label>Business Name</label>
                    <input 
                      type="text" 
                      value={receiptSettings.businessName}
                      onChange={e => {
                        const updated = { ...receiptSettings, businessName: e.target.value };
                        setReceiptSettings(updated);
                        localStorage.setItem('receiptSettings', JSON.stringify(updated));
                      }}
                    />
                  </div>
                  <div className="receipt-field">
                    <label>Address</label>
                    <input 
                      type="text" 
                      value={receiptSettings.address}
                      onChange={e => {
                        const updated = { ...receiptSettings, address: e.target.value };
                        setReceiptSettings(updated);
                        localStorage.setItem('receiptSettings', JSON.stringify(updated));
                      }}
                    />
                  </div>
                  <div className="receipt-field">
                    <label>Phone</label>
                    <input 
                      type="text" 
                      value={receiptSettings.phone}
                      onChange={e => {
                        const updated = { ...receiptSettings, phone: e.target.value };
                        setReceiptSettings(updated);
                        localStorage.setItem('receiptSettings', JSON.stringify(updated));
                      }}
                    />
                  </div>
                  <div className="receipt-field">
                    <label>Footer Text</label>
                    <input 
                      type="text" 
                      value={receiptSettings.footerText}
                      onChange={e => {
                        const updated = { ...receiptSettings, footerText: e.target.value };
                        setReceiptSettings(updated);
                        localStorage.setItem('receiptSettings', JSON.stringify(updated));
                      }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="receipt-preview-content">
                <iframe 
                  srcDoc={generateReceiptHTML(previewPaymentData)}
                  style={{ 
                    width: '100%', 
                    height: '100%', 
                    border: 'none', 
                    background: 'white'
                  }}
                  title="Receipt Preview"
                />
              </div>
            )}
            
            
            <div className="receipt-preview-footer">
              <button className="btn btn-secondary" onClick={() => setShowReceiptPreview(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

    </div >
  );
}

export default NewSale;
