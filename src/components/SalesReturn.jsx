import React, { useEffect, useMemo, useRef, useState } from 'react';
import './NewSale.css'; // Reusing NewSale styling for consistency

const { ipcRenderer } = window.require('electron');

function SalesReturn({ onExit, onSaveSuccess, onViewList, returnToEdit, currentUser, isOpenReturn, isActive }) {
    const isInitialOpen = Boolean(
        isOpenReturn ||
        returnToEdit?.is_open_return === 1 ||
        returnToEdit?.is_open_return === true ||
        returnToEdit?.isOpenReturn ||
        (returnToEdit?.notes && returnToEdit.notes.toLowerCase().includes('open return')) ||
        (returnToEdit?.invoice_no && (returnToEdit.invoice_no.toUpperCase().startsWith('ATG-') || returnToEdit.invoice_no.toLowerCase().includes('open'))) ||
        (returnToEdit && !returnToEdit.invoice_no)
    );
    const [isOpenMode, setIsOpenMode] = useState(isInitialOpen);

    useEffect(() => {
        if (isOpenReturn) {
            setIsOpenMode(true);
        } else if (returnToEdit) {
            const isOp = Boolean(
                returnToEdit.is_open_return === 1 ||
                returnToEdit.is_open_return === true ||
                returnToEdit.isOpenReturn ||
                (returnToEdit.notes && returnToEdit.notes.toLowerCase().includes('open return')) ||
                (returnToEdit.invoice_no && (returnToEdit.invoice_no.toUpperCase().startsWith('ATG-') || returnToEdit.invoice_no.toLowerCase().includes('open'))) ||
                (!returnToEdit.invoice_no)
            );
            if (isOp) setIsOpenMode(true);
        }
    }, [isOpenReturn, returnToEdit]);

    const [returnId, setReturnId] = useState(''); // Database ID
    const [returnNo, setReturnNo] = useState(''); // Sequential Number
    const [returnDate, setReturnDate] = useState(new Date());
    const [originalInvoiceNo, setOriginalInvoiceNo] = useState(''); // Original Invoice Ref
    const [customerName, setCustomerName] = useState('');
    const [customerPhone, setCustomerPhone] = useState('');
    const [items, setItems] = useState([]);
    const [customerDetailsOpen, setCustomerDetailsOpen] = useState(true);
    const [message, setMessage] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const savingRef = useRef(false);

    // Image Modal State
    const [showImageModal, setShowImageModal] = useState(false);
    const [previewImage, setPreviewImage] = useState(null);

    const [draftCode, setDraftCode] = useState('');
    const [focusedIndex, setFocusedIndex] = useState(null);
    const focusedItem = (focusedIndex !== null && items[focusedIndex]) ? items[focusedIndex] : null;

    const inputRef = useRef(null);
    const codeRefs = useRef({});
    const qtyRefs = useRef({});
    const rateRefs = useRef({});
    const discRefs = useRef({});

    useEffect(() => {
        if (returnToEdit) {
            setReturnId(returnToEdit.id);
            setReturnNo(returnToEdit.return_no || returnToEdit.id);
            setReturnDate(new Date(returnToEdit.return_date));
            setOriginalInvoiceNo(returnToEdit.invoice_no || '');
            setCustomerName(returnToEdit.customer_name || '');
            // Load items
            ipcRenderer.invoke('get-sales-return', returnToEdit.id).then(async (data) => {
                if (data) {
                    if (data.is_open_return === 1 || data.is_open_return === true || !data.invoice_no || (data.invoice_no && (data.invoice_no.toUpperCase().startsWith('ATG-') || data.invoice_no.toLowerCase().includes('open')))) {
                        setIsOpenMode(true);
                    }
                    setReturnDate(new Date(data.return_date));
                    setOriginalInvoiceNo(data.invoice_no || '');
                    setCustomerName(data.customer_name || '');
                    setReturnNo(data.return_no || data.id);

                    if (data.items) {
                        const enriched = await Promise.all(data.items.map(async (item) => {
                            // Fetch current details for image/stock validation
                            const found = await ipcRenderer.invoke('find-item-by-code', item.item_code);
                            let soldInfo = null;
                            try {
                                soldInfo = await ipcRenderer.invoke('get-item-sold-info', {
                                    itemCode: item.item_code,
                                    invoiceNo: item.sold_invoice_no || data.invoice_no || returnToEdit.invoice_no || ''
                                });
                            } catch (e) {
                                console.warn('Could not query item sold info:', e);
                            }

                            const desktopRate = found ? (found.sale_rate || 0) : (item.price || 0);
                            const webPrice = found ? (found.web_price || found.sale_rate || 0) : (item.web_price || item.price || 0);

                            // Determine if this item was sold on website
                            const isReturnFromWeb = Boolean(
                                (data.invoice_no && (data.invoice_no.toUpperCase().startsWith('ATG-') || data.invoice_no.toLowerCase().includes('web'))) ||
                                (returnToEdit.invoice_no && (returnToEdit.invoice_no.toUpperCase().startsWith('ATG-') || returnToEdit.invoice_no.toLowerCase().includes('web')))
                            );
                            const isItemInvWeb = Boolean(
                                item.sold_invoice_no && (item.sold_invoice_no.toUpperCase().startsWith('ATG-') || item.sold_invoice_no.toLowerCase().includes('web'))
                            );

                            let isWebSale = false;
                            if (isReturnFromWeb || isItemInvWeb) {
                                isWebSale = true;
                            } else if (soldInfo && soldInfo.found) {
                                // If soldInfo queried the sale, its isWebSale flag is authoritative
                                isWebSale = Boolean(soldInfo.isWebSale);
                            } else {
                                // Fallback: only if explicitly flagged as web sale
                                isWebSale = Boolean(item.is_web_sale === 1 || item.is_web_sale === true);
                            }

                            const soldRate = (item.sold_rate !== null && item.sold_rate !== undefined)
                                ? item.sold_rate
                                : (soldInfo?.soldRate || (isWebSale ? (item.web_price || item.price) : item.price));

                            const rawCust = String(item.sold_customer_name || soldInfo?.customerName || data.customer_name || returnToEdit.customer_name || '').trim();
                            const isWalkIn = !rawCust || rawCust.toLowerCase() === 'walk-in' || rawCust.toLowerCase() === 'walk-in customer';
                            const itemCustomerName = isWalkIn ? '' : rawCust;

                            const itemInvoiceNo = item.sold_invoice_no || soldInfo?.webOrderNumber || soldInfo?.invoiceNo || data.invoice_no || returnToEdit.invoice_no || '';

                            return {
                                ...item,
                                product_id: found ? found.product_id : item.product_id,
                                item_description: item.item_description || (found ? (found.variant_name || `${found.size}+${found.description} ${found.label}`) : ''),
                                size: found ? found.size : '',
                                image: found ? found.image : null,
                                stock: found ? found.available_stock : 0,
                                desktopRate: desktopRate,
                                webPrice: webPrice,
                                soldRate: soldRate,
                                isWebSale: isWebSale,
                                soldCustomerName: itemCustomerName,
                                soldInvoiceNo: itemInvoiceNo,
                                discount: item.discount !== undefined ? item.discount : Math.max(0, desktopRate - item.price),
                                price: item.price,
                                quantity: item.quantity
                            };
                        }));
                        setItems(enriched);
                        if (enriched.length > 0) {
                            setFocusedIndex(0);
                            setCustomerName(enriched[0].soldCustomerName || '');
                            setOriginalInvoiceNo(enriched[0].soldInvoiceNo || '');
                        }
                    }
                }
            });
        } else {
            setReturnId('New');
            ipcRenderer.invoke('get-next-sales-return-no').then(setReturnNo);
            setReturnDate(new Date());
        }
    }, [returnToEdit]);

    useEffect(() => {
        if (!returnToEdit) {
            const t = setInterval(() => setReturnDate(new Date()), 1000);
            return () => clearInterval(t);
        }
    }, [returnToEdit]);

    useEffect(() => {
        setTimeout(() => {
            if (!document.activeElement || document.activeElement.tagName !== 'INPUT') {
                inputRef.current?.focus();
            }
            const tableWrap = document.querySelector('.sale-table-wrap');
            if (tableWrap) {
                tableWrap.scrollTo({ top: tableWrap.scrollHeight, behavior: 'smooth' });
            }
        }, 100);
    }, [items.length]);

    const handleExit = () => {
        onExit(); 
    };

    const totals = useMemo(() => {
        const sub = items.reduce((s, it) => s + (Number(it.quantity || 0) * Number(it.price || 0)), 0);
        const totalQty = items.reduce((s, it) => s + Number(it.quantity || 0), 0);
        return { subTotal: sub, grandTotal: sub, totalQty };
    }, [items]);

    const handleFocusItem = (index) => {
        setFocusedIndex(index);
        const it = items[index];
        if (it) {
            const raw = String(it.soldCustomerName || '').trim();
            const isWalkIn = !raw || raw.toLowerCase() === 'walk-in' || raw.toLowerCase() === 'walk-in customer';
            setCustomerName(isWalkIn ? '' : raw);
            setOriginalInvoiceNo(it.soldInvoiceNo || '');
        } else {
            setCustomerName('');
            setOriginalInvoiceNo('');
        }
    };

    const handleCustomerNameChange = (val) => {
        setCustomerName(val);
        if (focusedIndex !== null && items[focusedIndex]) {
            setItems(prev => {
                const copy = [...prev];
                copy[focusedIndex] = { ...copy[focusedIndex], soldCustomerName: val };
                return copy;
            });
        }
    };

    const handleOriginalInvoiceNoChange = (val) => {
        setOriginalInvoiceNo(val);
        if (focusedIndex !== null && items[focusedIndex]) {
            setItems(prev => {
                const copy = [...prev];
                copy[focusedIndex] = { ...copy[focusedIndex], soldInvoiceNo: val };
                return copy;
            });
        }
    };

    const addItemByCode = async (code) => {
        const cleaned = String(code || '').trim().toUpperCase();
        if (!cleaned) return;
        const found = await ipcRenderer.invoke('find-item-by-code', cleaned);
        if (!found) {
            setMessage(`Item ${cleaned} not found`);
            setTimeout(() => setMessage(''), 3000);
            return;
        }

        // Query actual sold rate & web order info for this specific item
        let soldInfo = null;
        try {
            soldInfo = await ipcRenderer.invoke('get-item-sold-info', {
                itemCode: cleaned,
                invoiceNo: originalInvoiceNo
            });
        } catch (e) {
            console.warn('Could not query item sold info:', e);
        }

        // Check returnable quantity (sold - already returned)
        let returnableInfo = { returnable: Infinity, totalSold: '-', totalReturned: '-' };
        
        if (!isOpenMode) {
            returnableInfo = await ipcRenderer.invoke('get-returnable-quantity', cleaned);
            if (returnableInfo.returnable <= 0) {
                setMessage(`⚠️ Cannot return ${cleaned}: No returnable quantity (Sold: ${returnableInfo.totalSold}, Already Returned: ${returnableInfo.totalReturned})`);
                setTimeout(() => setMessage(''), 4000);
                setDraftCode('');
                return;
            }

            // Check if already in current return session
            const inSessionQty = items.filter(it => it.item_code === cleaned).reduce((sum, it) => sum + Number(it.quantity || 0), 0);
            const effectiveReturnable = returnableInfo.returnable - inSessionQty;

            if (effectiveReturnable <= 0) {
                setMessage(`⚠️ ${cleaned}: Returnable: ${returnableInfo.returnable}, but ${inSessionQty} already in this return`);
                setTimeout(() => setMessage(''), 4000);
                setDraftCode('');
                return;
            }
        }

        const desktopRate = found.sale_rate || 0;
        const webPrice = found.web_price || found.sale_rate || 0;

        let initialPrice = desktopRate;
        let isWebSale = false;
        let soldRate = null;
        let itemCustomerName = '';
        let itemInvoiceNo = '';

        if (soldInfo && soldInfo.found) {
            soldRate = soldInfo.soldRate;
            initialPrice = soldInfo.soldRate;
            isWebSale = Boolean(soldInfo.isWebSale);
            const rawCust = String(soldInfo.customerName || '').trim();
            const isWalkIn = !rawCust || rawCust.toLowerCase() === 'walk-in' || rawCust.toLowerCase() === 'walk-in customer';
            if (!isWalkIn) {
                itemCustomerName = rawCust;
            }
            if (soldInfo.webOrderNumber || soldInfo.invoiceNo) {
                itemInvoiceNo = soldInfo.webOrderNumber || soldInfo.invoiceNo;
            }
        } else if (originalInvoiceNo && (originalInvoiceNo.toUpperCase().startsWith('ATG-') || originalInvoiceNo.toLowerCase().includes('web'))) {
            initialPrice = webPrice;
            isWebSale = true;
            itemInvoiceNo = originalInvoiceNo;
        }

        const initialDiscount = Math.max(0, desktopRate - initialPrice);
        const newIndex = items.length;

        setItems(prev => [
            ...prev,
            {
                product_id: found.product_id,
                item_code: cleaned,
                item_description: found.variant_name || `${found.size}+${found.description} ${found.label}`,
                size: found.size,
                image: found.image,
                desktopRate: desktopRate,
                webPrice: webPrice,
                soldRate: soldRate,
                isWebSale: isWebSale,
                soldCustomerName: itemCustomerName,
                soldInvoiceNo: itemInvoiceNo,
                discount: initialDiscount,
                price: initialPrice,
                quantity: 1,
                stock: found.available_stock,
                returnable: returnableInfo.returnable,
                totalSold: returnableInfo.totalSold,
                totalReturned: returnableInfo.totalReturned
            }
        ]);

        // Explicitly update topbar inputs with this item's info only
        setCustomerName(itemCustomerName);
        setOriginalInvoiceNo(itemInvoiceNo);
        setFocusedIndex(newIndex);
        setDraftCode('');

        if (isWebSale) {
            setMessage(`🌐 Web price loaded for ${cleaned}: ${initialPrice}`);
            setTimeout(() => setMessage(''), 3000);
        } else {
            setMessage('');
        }
    };

    const addFromDraft = async () => {
        await addItemByCode(draftCode);
        inputRef.current?.focus();
    };

    const removeItem = (index) => {
        setItems(prev => {
            const next = prev.filter((_, i) => i !== index);
            if (next.length === 0) {
                setFocusedIndex(null);
                setCustomerName('');
                setOriginalInvoiceNo('');
            } else {
                const nextIdx = Math.min(index, next.length - 1);
                setFocusedIndex(nextIdx);
                if (next[nextIdx]) {
                    setCustomerName(next[nextIdx].soldCustomerName || '');
                    setOriginalInvoiceNo(next[nextIdx].soldInvoiceNo || '');
                }
            }
            return next;
        });
    };

    const updateQty = (index, val) => {
        const qty = parseFloat(val);
        const item = items[index];

        // Calculate in-session quantity for this item code (excluding current row)
        const inSessionQty = items.filter((it, idx) => it.item_code === item.item_code && idx !== index)
            .reduce((sum, it) => sum + Number(it.quantity || 0), 0);

        const maxAllowed = item.returnable - inSessionQty;

        if (!isOpenMode && !isNaN(qty) && qty > maxAllowed) {
            setMessage(`⚠️ Cannot return ${qty} of ${item.item_code}. Max returnable: ${maxAllowed} (Sold: ${item.totalSold}, Returned: ${item.totalReturned}, In session: ${inSessionQty})`);
            setTimeout(() => setMessage(''), 4000);
            // Cap at maximum
            setItems(prev => {
                const copy = [...prev];
                copy[index] = { ...copy[index], quantity: Math.max(1, maxAllowed) };
                return copy;
            });
            return;
        }

        setItems(prev => {
            const copy = [...prev];
            copy[index] = { ...copy[index], quantity: isNaN(qty) ? '' : qty };
            return copy;
        });
        setMessage('');
    };

    const updateItemPrice = (index, val) => {
        const num = parseFloat(val);
        setItems(prev => {
            const copy = [...prev];
            const it = copy[index];
            const price = isNaN(num) ? '' : Math.max(0, num);
            const discount = isNaN(num) ? 0 : Math.max(0, (it.desktopRate || 0) - price);
            copy[index] = { ...it, price, discount };
            return copy;
        });
    };

    const updateItemDiscount = (index, val) => {
        const num = parseFloat(val);
        setItems(prev => {
            const copy = [...prev];
            const it = copy[index];
            const discount = isNaN(num) ? '' : Math.max(0, num);
            const price = isNaN(num) ? (it.desktopRate || 0) : Math.max(0, (it.desktopRate || 0) - discount);
            copy[index] = { ...it, discount, price };
            return copy;
        });
    };

    const applyWebPrice = (index) => {
        setItems(prev => {
            const copy = [...prev];
            const it = copy[index];
            const targetPrice = (it.soldRate !== null && it.soldRate !== undefined) ? it.soldRate : (it.webPrice || it.desktopRate);
            const discount = Math.max(0, (it.desktopRate || 0) - targetPrice);
            copy[index] = { ...it, price: targetPrice, discount, isWebSale: true };
            return copy;
        });
    };

    const handleItemKeyDown = (e, index) => {
        const item = items[index];
        if (!item) return;

        const currentField = e.target;
        const isCodeField = codeRefs.current[index] === currentField;
        const isQtyField = qtyRefs.current[index] === currentField;
        const isRateField = rateRefs.current[index] === currentField;
        const isDiscField = discRefs.current[index] === currentField;

        // Handle Ctrl+D to delete item (just like NewSale)
        if (e.ctrlKey && e.key.toLowerCase() === 'd') {
            e.preventDefault();
            removeItem(index);
            setTimeout(() => {
                inputRef.current?.focus();
                inputRef.current?.select();
            }, 0);
            return;
        }

        // Handle Enter - move to next field or scan row (just like NewSale)
        if (e.key === 'Enter') {
            e.preventDefault();
            if (isCodeField) {
                qtyRefs.current[index]?.focus();
                qtyRefs.current[index]?.select();
                return;
            }
            if (isQtyField) {
                rateRefs.current[index]?.focus();
                rateRefs.current[index]?.select();
                return;
            }
            if (isRateField) {
                if (discRefs.current[index]) {
                    discRefs.current[index]?.focus();
                    discRefs.current[index]?.select();
                } else {
                    inputRef.current?.focus();
                    inputRef.current?.select();
                }
                return;
            }
            if (isDiscField) {
                inputRef.current?.focus();
                inputRef.current?.select();
                return;
            }
        }

        // Handle Up/Down arrow navigation (just like NewSale)
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            let targetIndex = index;
            if (e.key === 'ArrowUp') {
                targetIndex = Math.max(0, index - 1);
            } else if (e.key === 'ArrowDown') {
                if (index === items.length - 1) {
                    inputRef.current?.focus();
                    inputRef.current?.select();
                    return;
                }
                targetIndex = Math.min(items.length - 1, index + 1);
            }

            if (targetIndex !== index) {
                handleFocusItem(targetIndex);
                if (isCodeField) {
                    codeRefs.current[targetIndex]?.focus();
                    codeRefs.current[targetIndex]?.select();
                } else if (isQtyField) {
                    qtyRefs.current[targetIndex]?.focus();
                    qtyRefs.current[targetIndex]?.select();
                } else if (isRateField) {
                    rateRefs.current[targetIndex]?.focus();
                    rateRefs.current[targetIndex]?.select();
                } else if (isDiscField) {
                    discRefs.current[targetIndex]?.focus();
                    discRefs.current[targetIndex]?.select();
                }
            }
            return;
        }

        // Left/Right: code <-> qty <-> rate <-> discount navigation (just like NewSale)
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            const cursorAtStart = currentField.selectionStart === 0;
            const cursorAtEnd = currentField.selectionStart === currentField.value?.length;

            if (e.key === 'ArrowLeft' && cursorAtStart) {
                e.preventDefault();
                if (isDiscField) {
                    rateRefs.current[index]?.focus();
                    rateRefs.current[index]?.select();
                } else if (isRateField) {
                    qtyRefs.current[index]?.focus();
                    qtyRefs.current[index]?.select();
                } else if (isQtyField) {
                    codeRefs.current[index]?.focus();
                    codeRefs.current[index]?.select();
                }
                return;
            }

            if (e.key === 'ArrowRight' && cursorAtEnd) {
                e.preventDefault();
                if (isCodeField) {
                    qtyRefs.current[index]?.focus();
                    qtyRefs.current[index]?.select();
                } else if (isQtyField) {
                    rateRefs.current[index]?.focus();
                    rateRefs.current[index]?.select();
                } else if (isRateField) {
                    if (discRefs.current[index]) {
                        discRefs.current[index]?.focus();
                        discRefs.current[index]?.select();
                    }
                }
                return;
            }
        }
    };

    const onSave = async () => {
        if (isSaving || savingRef.current) return;
        if (items.length === 0) { 
            setMessage('Add at least one item'); 
            setTimeout(() => setMessage(''), 3000);
            return; 
        }

        savingRef.current = true;
        setIsSaving(true);
        setMessage('Saving return...');

        try {
            const primaryCustomer = customerName || items.find(i => i.soldCustomerName)?.soldCustomerName || '';
            const primaryInvoice = originalInvoiceNo || items.find(i => i.soldInvoiceNo)?.soldInvoiceNo || '';

            const payload = {
                id: returnToEdit ? returnToEdit.id : null,
                returnNo: returnNo,
                date: new Date(returnDate.getTime() - returnDate.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
                invoiceNo: primaryInvoice,
                customerName: primaryCustomer,
                isOpenReturn: Boolean(isOpenMode),
                items: items.map(i => ({
                    productId: i.product_id,
                    itemCode: i.item_code,
                    description: i.item_description,
                    quantity: Number(i.quantity) || 0,
                    price: Number(i.price) || 0,
                    discount: Number(i.discount) || 0,
                    webPrice: Number(i.webPrice) || null,
                    isWebSale: Boolean(i.isWebSale),
                    soldRate: i.soldRate !== undefined ? i.soldRate : null,
                    soldCustomerName: i.soldCustomerName || '',
                    soldInvoiceNo: i.soldInvoiceNo || ''
                })),
                notes: isOpenMode ? (returnToEdit?.notes || 'Open Return') : '',
                userId: currentUser?.id // Track who processed the return
            };

            const res = await ipcRenderer.invoke('save-sales-return', payload);
            if (res.success) {
                setMessage('Return saved successfully!');
                setTimeout(() => setMessage(''), 3000);
                if (onSaveSuccess) onSaveSuccess();
                else {
                    // Reset if staying on page
                    setItems([]);
                    setCustomerName('');
                    setOriginalInvoiceNo('');
                    setFocusedIndex(null);
                    setReturnId('New');
                    ipcRenderer.invoke('get-next-sales-return-no').then(setReturnNo);
                }
            } else {
                setMessage('Error saving return: ' + res.error);
            }
        } catch (err) {
            setMessage('Error saving return: ' + err.message);
        } finally {
            savingRef.current = false;
            setIsSaving(false);
        }
    };

    useEffect(() => {
        const handleGlobalKeyDown = (e) => {
            if (!isActive) return;
            // Escape to close image modal or exit
            if (e.key === 'Escape') {
                if (showImageModal) {
                    setShowImageModal(false);
                } else {
                    handleExit();
                }
                return;
            }

            // Ctrl+S to save (with duplicate debounce)
            if (e.ctrlKey && e.key.toLowerCase() === 's') {
                e.preventDefault();
                if (!isSaving && !savingRef.current) {
                    onSave();
                }
            }

            // Ctrl+X to exit
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
                const isInput = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA';
                const hasSelection = isInput && e.target.selectionStart !== e.target.selectionEnd;
                
                if (!hasSelection) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    handleExit();
                }
            }
        };

        window.addEventListener('keydown', handleGlobalKeyDown);
        return () => window.removeEventListener('keydown', handleGlobalKeyDown);
    }, [items, originalInvoiceNo, customerName, returnToEdit, showImageModal, isActive, onSave, handleExit, isSaving]);

    return (
        <div className="sale-page">
            <div className="sale-topbar">
                <div className="topbar-left">
                    <span className="topbar-inv">Return #: <strong>{returnNo}</strong></span>
                    <div className="field" style={{ display: 'flex', alignItems: 'center', gap: '5px', marginLeft: '15px' }}>
                        <label style={{ fontSize: '0.75rem', fontWeight: '600' }}>Orig. Invoice / Web #:</label>
                        <input
                            value={originalInvoiceNo}
                            onChange={e => handleOriginalInvoiceNoChange(e.target.value)}
                            placeholder="e.g. 1045 or ATG-..."
                            style={{ padding: '4px', borderRadius: '4px', border: '1px solid #ccc', fontSize: '0.8rem', width: '130px' }}
                        />
                    </div>
                    <span className="topbar-dt">
                        {returnDate.toLocaleString('en-US', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                            hour12: true
                        }).toUpperCase()}
                    </span>
                </div>
                <div className="topbar-center">
                    <span className="topbar-title pink">{isOpenMode ? 'Open Sales Return' : 'Sales Return'}</span>
                </div>
                <div className="topbar-right">
                    <button type="button" className="topbar-btn topbar-btn-secondary" onClick={onViewList}>Return List</button>
                    <button type="button" className="topbar-btn topbar-btn-tertiary" onClick={onExit}>Exit</button>
                    <button 
                        type="button" 
                        className="topbar-btn topbar-btn-primary" 
                        onClick={onSave}
                        disabled={isSaving}
                        style={{ opacity: isSaving ? 0.7 : 1, cursor: isSaving ? 'not-allowed' : 'pointer' }}
                    >
                        {isSaving ? 'Saving...' : (returnToEdit ? 'Update Return' : 'Save Return')}
                    </button>
                </div>
            </div>

            <div className="customer-section">
                <div className={`customer-details open`}>
                    <div className="customer-fields">
                        <div className="field">
                            <label>Customer Name</label>
                            <input 
                                value={customerName} 
                                onChange={e => handleCustomerNameChange(e.target.value)} 
                                placeholder="Walk-in / Online Customer" 
                            />
                        </div>
                    </div>
                </div>
            </div>

            {message && (
                <div className="message" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span>{message}</span>
                    <button 
                        type="button" 
                        onClick={() => setMessage('')} 
                        style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontWeight: 'bold', marginLeft: '12px' }}
                    >
                        ✕
                    </button>
                </div>
            )}

            <div className="sale-body">
                <div className="sale-table-wrap">
                    <table className="sale-table">
                        <thead>
                            <tr>
                                <th style={{ width: '40px' }}>#</th>
                                <th style={{ width: '90px' }}>Code</th>
                                <th>Description</th>
                                <th style={{ width: '70px' }}>Qty</th>
                                <th className="right" style={{ width: '185px' }}>Refund Rate</th>
                                <th className="right" style={{ width: '85px' }}>Discount</th>
                                <th className="right" style={{ width: '100px' }}>Amount</th>
                                <th className="center" style={{ width: '50px' }}>Action</th>
                                <th style={{ width: '60px' }}>Image</th>
                            </tr>
                        </thead>
                        <tbody>
                            {items.map((it, idx) => (
                                <tr 
                                    key={`${it.item_code}-${idx}`} 
                                    className={focusedIndex === idx ? 'row-active' : ''}
                                    onClick={() => handleFocusItem(idx)}
                                >
                                    <td className="center" style={{ color: 'black', fontSize: '1.2rem', fontWeight: '700', width: '30px' }}>{idx + 1}</td>
                                    <td>
                                        <input
                                            ref={el => codeRefs.current[idx] = el}
                                            type="text"
                                            value={it.item_code}
                                            readOnly
                                            className="code-field"
                                            onFocus={e => { handleFocusItem(idx); e.target.select(); }}
                                            onKeyDown={e => handleItemKeyDown(e, idx)}
                                            style={{ cursor: 'pointer' }}
                                        />
                                    </td>
                                    <td>
                                        <div className="desc-cell">
                                            <input
                                                type="text"
                                                value={it.item_description}
                                                readOnly
                                                className="desc-field"
                                                tabIndex="-1"
                                                onFocus={() => handleFocusItem(idx)}
                                            />
                                        </div>
                                    </td>
                                    <td>
                                        <input
                                            ref={el => qtyRefs.current[idx] = el}
                                            type="number"
                                            className="qty-field center"
                                            value={it.quantity}
                                            onChange={e => updateQty(idx, e.target.value)}
                                            onFocus={e => { handleFocusItem(idx); e.target.select(); }}
                                            onKeyDown={e => handleItemKeyDown(e, idx)}
                                            min="1"
                                        />
                                    </td>
                                    <td 
                                        className="right" 
                                        style={{ 
                                            verticalAlign: 'middle',
                                            backgroundColor: it.isWebSale ? (focusedIndex === idx ? '#c7f9cc' : '#f0f9ff') : undefined,
                                            borderLeft: it.isWebSale ? '2px solid #7dd3fc' : undefined,
                                            borderRight: it.isWebSale ? '2px solid #7dd3fc' : undefined
                                        }}
                                    >
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px' }}>
                                            {it.isWebSale && (
                                                <span 
                                                    style={{ 
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '3px',
                                                        background: '#0284c7', 
                                                        color: '#ffffff', 
                                                        padding: '2px 7px', 
                                                        borderRadius: '4px', 
                                                        fontSize: '0.72rem', 
                                                        fontWeight: 700,
                                                        letterSpacing: '0.2px',
                                                        whiteSpace: 'nowrap',
                                                        boxShadow: '0 1px 2px rgba(2, 132, 199, 0.25)'
                                                    }}
                                                    title={it.soldInvoiceNo ? `Sold on web order ${it.soldInvoiceNo}` : 'Sold on website'}
                                                >
                                                    🌐 Web Sold
                                                </span>
                                            )}
                                            {(!it.isWebSale && it.webPrice && it.webPrice !== it.desktopRate) && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => { e.stopPropagation(); applyWebPrice(idx); }}
                                                    style={{ 
                                                        fontSize: '0.68rem', 
                                                        padding: '2px 6px', 
                                                        borderRadius: '4px', 
                                                        background: '#f0f9ff', 
                                                        border: '1px solid #0284c7', 
                                                        color: '#0284c7', 
                                                        cursor: 'pointer', 
                                                        fontWeight: 700,
                                                        whiteSpace: 'nowrap'
                                                    }}
                                                    title="Apply web catalog price"
                                                >
                                                    Web: {it.webPrice.toLocaleString()}
                                                </button>
                                            )}
                                            <input
                                                ref={el => rateRefs.current[idx] = el}
                                                type="number"
                                                value={it.price}
                                                onChange={e => updateItemPrice(idx, e.target.value)}
                                                onFocus={e => { handleFocusItem(idx); e.target.select(); }}
                                                onKeyDown={e => handleItemKeyDown(e, idx)}
                                                className="rate-field right"
                                                style={{ 
                                                    width: '7ch',
                                                    minWidth: '7ch',
                                                    padding: '2px 4px', 
                                                    borderRadius: '4px', 
                                                    fontWeight: 1000, 
                                                    fontSize: '1.4rem', 
                                                    textAlign: 'right',
                                                    border: it.isWebSale ? '2px solid #0284c7' : '1px solid #dc2626',
                                                    background: it.isWebSale ? '#bae6fd' : '#f89191',
                                                    color: it.isWebSale ? '#0369a1' : '#000000'
                                                }}
                                                title="Refund price per item"
                                            />
                                        </div>
                                    </td>
                                    <td className="right" style={{ verticalAlign: 'middle' }}>
                                        <input
                                            ref={el => discRefs.current[idx] = el}
                                            type="number"
                                            className="rate-field right"
                                            value={it.discount ?? ''}
                                            onChange={e => updateItemDiscount(idx, e.target.value)}
                                            onFocus={e => { handleFocusItem(idx); e.target.select(); }}
                                            onKeyDown={e => handleItemKeyDown(e, idx)}
                                            placeholder="0"
                                            style={{ width: '70px', padding: '4px 6px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '0.85rem', textAlign: 'right' }}
                                            title="Discount deducted from original rate"
                                        />
                                    </td>
                                    <td className="right" style={{ verticalAlign: 'middle' }}>
                                        <span style={{ fontWeight: 700, color: '#059669', fontSize: '0.95rem' }}>
                                            {((Number(it.quantity) || 0) * (Number(it.price) || 0)).toLocaleString()}
                                        </span>
                                    </td>
                                    <td className="center">
                                        <button className="btn-icon" onClick={(e) => { e.stopPropagation(); removeItem(idx); }} tabIndex="-1">✖</button>
                                    </td>
                                    <td className="center">
                                        {it.image ? (
                                            <img src={it.image} className="item-thumb" onClick={(e) => { e.stopPropagation(); setPreviewImage(it.image); setShowImageModal(true); }} alt="Item" />
                                        ) : <span className="no-image">-</span>}
                                    </td>
                                </tr>
                            ))}
                            {items.length === 0 && (
                                <tr><td colSpan={9} className="empty">Scan item to return.</td></tr>
                            )}
                        </tbody>
                    </table>

                    <div className="scan-entry">
                        <div className="scan-cell">
                            <input
                                ref={inputRef}
                                value={draftCode}
                                onChange={e => setDraftCode(e.target.value)}
                                onClick={e => {
                                    e.target.focus();
                                    e.target.select();
                                }}
                                onFocus={() => {
                                    setFocusedIndex(null);
                                    setCustomerName('');
                                    setOriginalInvoiceNo('');
                                }}
                                onKeyDown={e => { 
                                    if (e.key === 'Enter') { 
                                        e.preventDefault();
                                        addFromDraft(); 
                                    } else if (e.key === 'ArrowUp' && items.length > 0) {
                                        e.preventDefault();
                                        const lastIdx = items.length - 1;
                                        handleFocusItem(lastIdx);
                                        codeRefs.current[lastIdx]?.focus();
                                        codeRefs.current[lastIdx]?.select();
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
                                autoFocus
                            />
                        </div>
                    </div>
                </div>
            </div>

            <footer className="sale-footer">
                <div className="footer-left-group">
                    {focusedItem && (
                        <>
                            {focusedItem.soldInvoiceNo && (
                                <div className="footer-purchase-box" style={{ minWidth: '130px' }}>
                                    <span className="footer-box-label">Orig. Order / Web #</span>
                                    <strong style={{ color: '#0284c7' }}>{focusedItem.soldInvoiceNo}</strong>
                                </div>
                            )}
                            {Boolean(focusedItem.soldCustomerName && focusedItem.soldCustomerName.trim() && focusedItem.soldCustomerName.toLowerCase() !== 'walk-in' && focusedItem.soldCustomerName.toLowerCase() !== 'walk-in customer') && (
                                <div className="footer-purchase-box" style={{ minWidth: '140px' }}>
                                    <span className="footer-box-label">Customer</span>
                                    <strong>{focusedItem.soldCustomerName}</strong>
                                </div>
                            )}
                            {focusedItem.isWebSale && (
                                <div className="footer-purchase-box" style={{ background: '#e0f2fe', borderColor: '#7dd3fc' }}>
                                    <span className="footer-box-label" style={{ color: '#0369a1' }}>Sale Channel</span>
                                    <strong style={{ color: '#0284c7' }}>🌐 Website Order</strong>
                                </div>
                            )}
                            <div className="footer-stock-box">
                                <span className="footer-box-label">Store Stock</span>
                                <strong>{focusedItem.stock ?? 'N/A'}</strong>
                            </div>
                            {!isOpenMode && (
                                <>
                                    <div className="footer-stock-box">
                                        <span className="footer-box-label">Returnable</span>
                                        <strong>{focusedItem.returnable ?? 'N/A'}</strong>
                                    </div>
                                    <div className="footer-purchase-box">
                                        <span className="footer-box-label">Sold</span>
                                        <strong>{focusedItem.totalSold ?? 'N/A'}</strong>
                                    </div>
                                    <div className="footer-purchase-box">
                                        <span className="footer-box-label">Already Returned</span>
                                        <strong>{focusedItem.totalReturned ?? 'N/A'}</strong>
                                    </div>
                                </>
                            )}
                        </>
                    )}
                </div>
                <div className="footer-grand">
                    <span>Total Refund</span>
                    <strong>{totals.grandTotal.toLocaleString()}</strong>
                </div>
            </footer>

            {showImageModal && (
                <div className="image-modal-overlay" onClick={() => setShowImageModal(false)}>
                    <div className="image-modal-content" onClick={e => e.stopPropagation()}>
                        <img src={previewImage} className="full-preview-image" />
                    </div>
                </div>
            )}
        </div>
    );
}

export default SalesReturn;
