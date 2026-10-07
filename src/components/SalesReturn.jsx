import React, { useEffect, useMemo, useRef, useState } from 'react';
import './NewSale.css'; // Reusing NewSale styling for consistency

const { ipcRenderer } = window.require('electron');

function SalesReturn({ onExit, onSaveSuccess, onViewList, returnToEdit, currentUser, isOpenReturn, isActive }) {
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
    const [focusedItem, setFocusedItem] = useState(null);

    const inputRef = useRef(null);
    const codeRefs = useRef({});
    const rateRefs = useRef({});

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
                    setReturnDate(new Date(data.return_date));
                    setOriginalInvoiceNo(data.invoice_no || '');
                    setCustomerName(data.customer_name || '');
                    setReturnNo(data.return_no || data.id);

                    if (data.items) {
                        const enriched = await Promise.all(data.items.map(async (item) => {
                            // Fetch current details for image/stock validation
                            const found = await ipcRenderer.invoke('find-item-by-code', item.item_code);
                            const desktopRate = found ? found.sale_rate : item.price;
                            const webPrice = found ? found.web_price : item.price;
                            return {
                                ...item,
                                product_id: found ? found.product_id : item.product_id,
                                item_description: item.item_description,
                                size: found ? found.size : '',
                                image: found ? found.image : null,
                                stock: found ? found.available_stock : 0,
                                desktopRate: desktopRate,
                                webPrice: webPrice,
                                discount: item.discount !== undefined ? item.discount : Math.max(0, desktopRate - item.price),
                                price: item.price,
                                quantity: item.quantity
                            };
                        }));
                        setItems(enriched);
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

    const addItemByCode = async (code) => {
        const cleaned = String(code || '').trim().toUpperCase();
        if (!cleaned) return;
        const found = await ipcRenderer.invoke('find-item-by-code', cleaned);
        if (!found) {
            setMessage(`Item ${cleaned} not found`);
            return;
        }

        // Query actual sold rate & web order info for this item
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
        
        if (!isOpenReturn) {
            returnableInfo = await ipcRenderer.invoke('get-returnable-quantity', cleaned);
            if (returnableInfo.returnable <= 0) {
                setMessage(`⚠️ Cannot return ${cleaned}: No returnable quantity (Sold: ${returnableInfo.totalSold}, Already Returned: ${returnableInfo.totalReturned})`);
                setDraftCode('');
                return;
            }

            // Check if already in current return session
            const inSessionQty = items.filter(it => it.item_code === cleaned).reduce((sum, it) => sum + Number(it.quantity || 0), 0);
            const effectiveReturnable = returnableInfo.returnable - inSessionQty;

            if (effectiveReturnable <= 0) {
                setMessage(`⚠️ ${cleaned}: Returnable: ${returnableInfo.returnable}, but ${inSessionQty} already in this return`);
                setDraftCode('');
                return;
            }
        }

        const desktopRate = found.sale_rate || 0;
        const webPrice = found.web_price || found.sale_rate || 0;

        // Pricing priority:
        // 1. If found in sale history (especially if sold on web), use that exact sold price!
        // 2. If original invoice indicates web or item has web_price and is sold on web, use web_price.
        // 3. By default, use desktop sale_rate.
        let initialPrice = desktopRate;
        let isWebSale = false;
        let soldRate = null;

        if (soldInfo && soldInfo.found) {
            soldRate = soldInfo.soldRate;
            initialPrice = soldInfo.soldRate;
            isWebSale = Boolean(soldInfo.isWebSale);
            if (!customerName && soldInfo.customerName) {
                setCustomerName(soldInfo.customerName);
            }
            if (!originalInvoiceNo && (soldInfo.webOrderNumber || soldInfo.invoiceNo)) {
                setOriginalInvoiceNo(soldInfo.webOrderNumber || soldInfo.invoiceNo);
            }
        } else if (originalInvoiceNo && (originalInvoiceNo.toUpperCase().startsWith('ATG-') || originalInvoiceNo.toLowerCase().includes('web'))) {
            initialPrice = webPrice;
            isWebSale = true;
        }

        const initialDiscount = Math.max(0, desktopRate - initialPrice);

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
                discount: initialDiscount,
                price: initialPrice,
                quantity: 1,
                stock: found.available_stock,
                returnable: returnableInfo.returnable,
                totalSold: returnableInfo.totalSold,
                totalReturned: returnableInfo.totalReturned
            }
        ]);
        setDraftCode('');
        setMessage(isWebSale ? `🌐 Web price loaded for ${cleaned}: PKR ${initialPrice}` : '');
    };

    const addFromDraft = async () => {
        await addItemByCode(draftCode);
        inputRef.current?.focus();
    };

    const removeItem = (index) => {
        setItems(prev => prev.filter((_, i) => i !== index));
    };

    const updateQty = (index, val) => {
        const qty = parseFloat(val);
        const item = items[index];

        // Calculate in-session quantity for this item code (excluding current row)
        const inSessionQty = items.filter((it, idx) => it.item_code === item.item_code && idx !== index)
            .reduce((sum, it) => sum + Number(it.quantity || 0), 0);

        const maxAllowed = item.returnable - inSessionQty;

        if (!isOpenReturn && !isNaN(qty) && qty > maxAllowed) {
            setMessage(`⚠️ Cannot return ${qty} of ${item.item_code}. Max returnable: ${maxAllowed} (Sold: ${item.totalSold}, Returned: ${item.totalReturned}, In session: ${inSessionQty})`);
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

    const applyDesktopPrice = (index) => {
        setItems(prev => {
            const copy = [...prev];
            const it = copy[index];
            copy[index] = { ...it, price: it.desktopRate || 0, discount: 0, isWebSale: false };
            return copy;
        });
    };

    const onSave = async () => {
        if (isSaving || savingRef.current) return;
        if (items.length === 0) { setMessage('Add at least one item'); return; }

        savingRef.current = true;
        setIsSaving(true);
        setMessage('Saving return...');

        try {
            const payload = {
                id: returnToEdit ? returnToEdit.id : null,
                returnNo: returnNo,
                date: new Date(returnDate.getTime() - returnDate.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
                invoiceNo: originalInvoiceNo, // Ref Original Invoice
                customerName,
                items: items.map(i => ({
                    productId: i.product_id,
                    itemCode: i.item_code,
                    description: i.item_description,
                    quantity: Number(i.quantity) || 0,
                    price: Number(i.price) || 0,
                    discount: Number(i.discount) || 0,
                    webPrice: Number(i.webPrice) || null
                })),
                notes: '',
                userId: currentUser?.id // Track who processed the return
            };

            const res = await ipcRenderer.invoke('save-sales-return', payload);
            if (res.success) {
                setMessage('Return saved successfully!');
                if (onSaveSuccess) onSaveSuccess();
                else {
                    // Reset if staying on page
                    setItems([]);
                    setCustomerName('');
                    setOriginalInvoiceNo('');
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
                            onChange={e => setOriginalInvoiceNo(e.target.value)}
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
                    <span className="topbar-title pink">{isOpenReturn ? 'Open Sales Return' : 'Sales Return'}</span>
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
                            <input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Walk-in / Online Customer" />
                        </div>
                    </div>
                </div>
            </div>

            {message && <div className="message">{message}</div>}

            <div className="sale-body">
                <div className="sale-table-wrap">
                    <table className="sale-table">
                        <thead>
                            <tr>
                                <th style={{ width: '40px' }}>#</th>
                                <th style={{ width: '90px' }}>Code</th>
                                <th>Description</th>
                                <th style={{ width: '70px' }}>Qty</th>
                                <th className="right" style={{ width: '90px' }}>Orig. Rate</th>
                                <th className="center" style={{ width: '130px' }}>Web Price</th>
                                <th className="right" style={{ width: '95px' }}>Discount</th>
                                <th className="right" style={{ width: '105px' }}>Refund Rate</th>
                                <th className="right" style={{ width: '95px' }}>Amount</th>
                                <th className="center" style={{ width: '50px' }}>Action</th>
                                <th style={{ width: '60px' }}>Image</th>
                            </tr>
                        </thead>
                        <tbody>
                            {items.map((it, idx) => (
                                <tr key={`${it.item_code}-${idx}`} className={focusedItem === it ? 'row-active' : ''}>
                                    <td className="center" style={{ color: 'black', fontSize: '1.2rem', fontWeight: '700', width: '30px' }}>{idx + 1}</td>
                                    <td>
                                        <input
                                            type="text"
                                            value={it.item_code}
                                            readOnly
                                            className="code-field"
                                            disabled
                                        />
                                    </td>
                                    <td>
                                        <div className="desc-cell">
                                            <input
                                                type="text"
                                                value={it.item_description}
                                                readOnly
                                                className="desc-field"
                                                disabled
                                            />
                                        </div>
                                    </td>
                                    <td>
                                        <input
                                            type="number"
                                            className="qty-field center"
                                            value={it.quantity}
                                            onChange={e => updateQty(idx, e.target.value)}
                                            onFocus={() => setFocusedItem(it)}
                                            onBlur={() => setFocusedItem(null)}
                                            min="1"
                                        />
                                    </td>
                                    <td className="right" style={{ verticalAlign: 'middle' }}>
                                        <span style={{ fontWeight: 600, color: '#475569', fontSize: '0.9rem' }}>
                                            PKR {it.desktopRate || it.price}
                                        </span>
                                    </td>
                                    <td className="center" style={{ verticalAlign: 'middle' }}>
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}>
                                            {it.isWebSale ? (
                                                <span 
                                                    title={`Item sold on web at PKR ${it.soldRate || it.webPrice}`}
                                                    style={{ 
                                                        background: '#e0f2fe', 
                                                        color: '#0369a1', 
                                                        padding: '2px 6px', 
                                                        borderRadius: '4px', 
                                                        fontSize: '0.74rem', 
                                                        fontWeight: 700,
                                                        border: '1px solid #7dd3fc'
                                                    }}
                                                >
                                                    🌐 Sold: {it.soldRate || it.webPrice}
                                                </span>
                                            ) : (
                                                <span style={{ fontSize: '0.8rem', color: it.webPrice !== it.desktopRate ? '#0284c7' : '#64748b', fontWeight: it.webPrice !== it.desktopRate ? 700 : 400 }}>
                                                    PKR {it.webPrice || it.desktopRate}
                                                </span>
                                            )}
                                            {it.price !== (it.isWebSale ? (it.soldRate || it.webPrice) : it.webPrice) && (
                                                <button
                                                    type="button"
                                                    onClick={() => applyWebPrice(idx)}
                                                    style={{
                                                        fontSize: '0.68rem',
                                                        padding: '1px 5px',
                                                        borderRadius: '3px',
                                                        background: '#f0f9ff',
                                                        border: '1px solid #bae6fd',
                                                        color: '#0284c7',
                                                        cursor: 'pointer',
                                                        fontWeight: 600
                                                    }}
                                                    title="Set refund rate to web sale rate"
                                                >
                                                    Apply Web
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                    <td className="right" style={{ verticalAlign: 'middle' }}>
                                        <input
                                            type="number"
                                            className="rate-field right"
                                            value={it.discount ?? ''}
                                            onChange={e => updateItemDiscount(idx, e.target.value)}
                                            placeholder="0"
                                            style={{ width: '80px', padding: '4px 6px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '0.85rem', textAlign: 'right' }}
                                            title="Discount deducted from original rate"
                                        />
                                    </td>
                                    <td className="right" style={{ verticalAlign: 'middle' }}>
                                        <input
                                            type="number"
                                            value={it.price}
                                            onChange={e => updateItemPrice(idx, e.target.value)}
                                            className="rate-field right"
                                            style={{ width: '90px', padding: '4px 6px', border: '1px solid #0284c7', borderRadius: '4px', fontWeight: 700, color: '#0f172a', fontSize: '0.9rem', textAlign: 'right' }}
                                            title="Editable refund price per item"
                                        />
                                    </td>
                                    <td className="right" style={{ verticalAlign: 'middle' }}>
                                        <span style={{ fontWeight: 700, color: '#059669', fontSize: '0.95rem' }}>
                                            PKR {((Number(it.quantity) || 0) * (Number(it.price) || 0)).toLocaleString()}
                                        </span>
                                    </td>
                                    <td className="center">
                                        <button className="btn-icon" onClick={() => removeItem(idx)} tabIndex="-1">✖</button>
                                    </td>
                                    <td className="center">
                                        {it.image ? (
                                            <img src={it.image} className="item-thumb" onClick={() => { setPreviewImage(it.image); setShowImageModal(true); }} alt="Item" />
                                        ) : <span className="no-image">-</span>}
                                    </td>
                                </tr>
                            ))}
                            {items.length === 0 && (
                                <tr><td colSpan={11} className="empty">Scan item to return.</td></tr>
                            )}
                        </tbody>
                    </table>

                    <div className="scan-entry">
                        <div className="scan-cell">
                            <input
                                ref={inputRef}
                                value={draftCode}
                                onChange={e => setDraftCode(e.target.value)}
                                onKeyDown={e => { 
                                    if (e.key === 'Enter') { 
                                        addFromDraft(); 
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
                    {focusedItem && !isOpenReturn && (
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
                </div>
                <div className="footer-grand">
                    <span>Total Refund</span>
                    <strong>PKR {totals.grandTotal.toLocaleString()}</strong>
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
