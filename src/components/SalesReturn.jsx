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
                            return {
                                ...item,
                                // If found, enrich
                                product_id: found ? found.product_id : item.product_id,
                                item_description: item.item_description,
                                size: found ? found.size : '',
                                image: found ? found.image : null,
                                stock: found ? found.available_stock : 0,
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
        const sub = items.reduce((s, it) => s + (it.quantity * it.price), 0);
        const totalQty = items.reduce((s, it) => s + Number(it.quantity), 0);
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

        // Add item (Sales Return increases stock, so we don't strict check stock limit here, we just accept return)
        // Default price for return = Sale Rate

        setItems(prev => [
            ...prev,
            {
                product_id: found.product_id,
                item_code: cleaned,
                item_description: found.variant_name || `${found.size}+${found.description} ${found.label}`,
                size: found.size,
                image: found.image,
                price: found.sale_rate || 0,
                quantity: 1,
                stock: found.available_stock,
                returnable: returnableInfo.returnable,
                totalSold: returnableInfo.totalSold,
                totalReturned: returnableInfo.totalReturned
            }
        ]);
        setDraftCode('');
        setMessage('');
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

    const onSave = async () => {
        if (items.length === 0) { setMessage('Add at least one item'); return; }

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
                price: Number(i.price) || 0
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

            // Ctrl+S to save
            if (e.ctrlKey && e.key.toLowerCase() === 's') {
                e.preventDefault();
                onSave();
            }

            // Ctrl+X to exit
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
                // Only prevent if we are NOT cutting text
                const isInput = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA';
                const hasSelection = isInput && e.target.selectionStart !== e.target.selectionEnd;
                
                if (!hasSelection) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation(); // Forcefully stop other listeners on window
                    handleExit();
                }
            }
        };

        window.addEventListener('keydown', handleGlobalKeyDown);
        return () => window.removeEventListener('keydown', handleGlobalKeyDown);
    }, [items, originalInvoiceNo, customerName, returnToEdit, showImageModal, isActive, onSave, handleExit]);

    return (
        <div className="sale-page">
            <div className="sale-topbar">
                <div className="topbar-left">
                    <span className="topbar-title pink" style={{ marginLeft: '40px' }}>{isOpenReturn ? 'Open Sales Return' : 'Sales Return'}</span>
                    <span className="topbar-inv" style={{ marginLeft: '10px' }}>Return #: <strong>{returnNo}</strong></span>
                    <div className="field" style={{ display: 'flex', alignItems: 'center', gap: '5px', marginLeft: '15px' }}>
                        <label style={{ fontSize: '0.75rem', fontWeight: '600' }}>Orig. Invoice:</label>
                        <input
                            value={originalInvoiceNo}
                            onChange={e => setOriginalInvoiceNo(e.target.value)}
                            placeholder="e.g. 1045"
                            style={{ padding: '4px', borderRadius: '4px', border: '1px solid #ccc', fontSize: '0.8rem', width: '100px' }}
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
                <div className="topbar-right">
                    <button type="button" className="topbar-btn topbar-btn-secondary" onClick={onViewList}>Return List</button>
                    <button type="button" className="topbar-btn topbar-btn-tertiary" onClick={onExit}>Exit</button>
                    <button type="button" className="topbar-btn topbar-btn-primary" onClick={onSave}>{returnToEdit ? 'Update Return' : 'Save Return'}</button>
                </div>
            </div>

            <div className="customer-section">
                <div className={`customer-details open`}>
                    <div className="customer-fields">
                        <div className="field">
                            <label>Customer Name</label>
                            <input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Walk-in" />
                        </div>
                        {/* Original Layout had phone too, simplifying for return */}
                    </div>
                </div>
            </div>

            {message && <div className="message">{message}</div>}

            <div className="sale-body">
                <div className="sale-table-wrap">
                    <table className="sale-table">
                        <thead>
                            <tr>
                                <th>#</th>
                                <th>Code</th>
                                <th>Description</th>
                                <th>Qty</th>
                                <th className="right">Rate</th>
                                <th className="center">Action</th>
                                <th>Image</th>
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
                                    <td className="right">
                                        <input
                                            type="number"
                                            value={it.price}
                                            readOnly
                                            className="rate-field right disabled"
                                            disabled
                                        />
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
                                <tr><td colSpan={7} className="empty">Scan item to return.</td></tr>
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
