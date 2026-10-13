import React, { useState, useEffect, useMemo } from 'react';
import './PurchaseList.css'; // Reuse table styles
import { useDataVersion } from '../context/DataContext';

const { ipcRenderer } = window.require('electron');

function SalesReturnList({ onEditReturn, currentUser }) {
    const salesVersion = useDataVersion('sales');
    const [returns, setReturns] = useState([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedReturn, setSelectedReturn] = useState(null);
    const [returnItems, setReturnItems] = useState([]);
    const [showDetails, setShowDetails] = useState(false);

    // Post Modal
    const [showPostModal, setShowPostModal] = useState(false);
    const [postStart, setPostStart] = useState('');
    const [postEnd, setPostEnd] = useState('');
    const [postPassword, setPostPassword] = useState('');
    const [postError, setPostError] = useState('');
    const [isPosting, setIsPosting] = useState(false);

    useEffect(() => {
        loadReturns();
    }, [salesVersion]);

    const loadReturns = async () => {
        try {
            const result = await ipcRenderer.invoke('get-sales-returns');
            setReturns(result || []);
        } catch (e) { console.error(e); }
    };

    const filteredReturns = useMemo(() => {
        return returns.filter(r => {
            const s = searchTerm.toLowerCase();
            return (
                (r.return_no && r.return_no.toString().includes(s)) ||
                r.id.toString().includes(s) ||
                (r.customer_name && r.customer_name.toLowerCase().includes(s)) ||
                (r.invoice_no && r.invoice_no.toLowerCase().includes(s)) ||
                (r.return_date && r.return_date.includes(s))
            );
        });
    }, [returns, searchTerm]);

    const viewDetails = async (ret) => {
        setSelectedReturn(ret);
        try {
            const details = await ipcRenderer.invoke('get-sales-return', ret.id);
            if (details) {
                setReturnItems(details.items || []);
            }
            setShowDetails(true);
        } catch (e) {
            console.error(e);
        }
    };

    const closeDetails = () => {
        setShowDetails(false);
        setSelectedReturn(null);
        setReturnItems([]);
    };

    const handleEdit = (ret) => {
        if (onEditReturn) onEditReturn(ret);
    };

    const openPostModal = () => {
        setPostStart('');
        setPostEnd('');
        setPostPassword('');
        setPostError('');
        setShowPostModal(true);
    };

    const handlePostReturns = async (e) => {
        e.preventDefault();
        setPostError('');
        if (!postPassword) { setPostError('Password required'); return; }
        if (postPassword !== currentUser?.password) { setPostError('Incorrect password'); return; }

        const start = parseInt(postStart);
        const end = parseInt(postEnd);
        if (isNaN(start) || isNaN(end)) { setPostError('Invalid range'); return; }

        setIsPosting(true);
        try {
            const res = await ipcRenderer.invoke('post-sales-returns', { start, end });
            if (res.success) {
                setShowPostModal(false);
                loadReturns();
            } else {
                setPostError(res.error || 'Failed to post');
            }
        } catch (err) {
            setPostError(err.message);
        } finally {
            setIsPosting(false);
        }
    };

    return (
        <div className="purchase-list-page">
            <header className="page-header">
                <h2 className="title">Sales Returns</h2>
                <div className="header-controls">
                    <button className="btn-primary" onClick={openPostModal}>Post Returns</button>
                    <div className="search-box">
                        <span className="search-icon">🔍</span>
                        <input
                            className="search-input"
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            placeholder="Search by ID, customer..."
                        />
                    </div>
                </div>
            </header>

            <div className="list-container">
                <div className="list-header">
                    <span className="count">{filteredReturns.length} returns</span>
                </div>
                <div className="table-wrapper">
                    <table className="purchases-table">
                        <thead>
                            <tr>
                                <th>Return #</th>
                                <th>Date</th>
                                <th>Ref Inv#</th>
                                <th>Customer</th>
                                <th>Total Amount</th>
                                <th>Status</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredReturns.length === 0 ? (
                                <tr><td colSpan="7" className="no-data">No returns found</td></tr>
                            ) : (
                                    filteredReturns.map(ret => {
                                        const isOpen = Boolean(ret.is_open_return === 1 || ret.isOpenReturn || !ret.invoice_no || (ret.invoice_no && (ret.invoice_no.toUpperCase().startsWith('ATG-') || ret.invoice_no.toLowerCase().includes('open'))));
                                        return (
                                            <tr key={ret.id}>
                                                <td className="id-cell">
                                                    #{ret.return_no || ret.id}
                                                    {isOpen && (
                                                        <span style={{ fontSize: '0.65rem', background: '#fce7f3', color: '#db2777', padding: '1px 5px', borderRadius: '4px', marginLeft: '5px', fontWeight: 700 }}>
                                                            OPEN
                                                        </span>
                                                    )}
                                                </td>
                                                <td>{ret.return_date}</td>
                                                <td>{ret.invoice_no || <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>Open Return</span>}</td>
                                                <td className="supplier-cell">{ret.customer_name || 'Walk-in'}</td>
                                                <td className="amount-cell">PKR {ret.total_amount?.toLocaleString()}</td>
                                                <td>
                                                    <span className={`status-badge ${ret.is_posted ? 'posted' : 'pending'}`}>
                                                        {ret.is_posted ? 'Posted' : 'Pending'}
                                                    </span>
                                                </td>
                                                <td className="action-cell">
                                                    <button onClick={() => viewDetails(ret)} className="btn-view" title="View Details">Details</button>
                                                    {!ret.is_posted && onEditReturn && (
                                                        <button onClick={() => handleEdit(ret)} className="btn-edit">✏️ Edit</button>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                        </tbody>
                    </table>
                </div>
            </div>

            {showDetails && selectedReturn && (
                <div className="modal-overlay" onClick={closeDetails}>
                    <div className="modal-content" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h3>Return Details - #{selectedReturn.id}</h3>
                            <button className="btn-close" onClick={closeDetails}>✕</button>
                        </div>
                        <div className="modal-body">
                            <div className="info-grid">
                                <div className="info-item">
                                    <label>Date:</label> <span>{selectedReturn.return_date}</span>
                                </div>
                                <div className="info-item">
                                    <label>Customer:</label> <span>{selectedReturn.customer_name || 'Walk-in'}</span>
                                </div>
                                <div className="info-item">
                                    <label>Ref Invoice:</label> <span>{selectedReturn.invoice_no || 'Open Return'}</span>
                                </div>
                                <div className="info-item">
                                    <label>Total Refund:</label> <span className="amount-highlight">PKR {selectedReturn.total_amount?.toLocaleString()}</span>
                                </div>
                            </div>
                            <div className="items-section">
                                <h4>Returned Items</h4>
                                <table className="items-table">
                                    <thead>
                                        <tr>
                                            <th>Code</th>
                                            <th>Description</th>
                                            <th>Qty</th>
                                            <th className="right-text">Refund Rate</th>
                                            <th className="right-text">Amount</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {returnItems.map((item, i) => {
                                            const isWeb = Boolean(
                                                (selectedReturn.invoice_no && (selectedReturn.invoice_no.toUpperCase().startsWith('ATG-') || selectedReturn.invoice_no.toLowerCase().includes('web'))) ||
                                                (item.sold_invoice_no && (item.sold_invoice_no.toUpperCase().startsWith('ATG-') || item.sold_invoice_no.toLowerCase().includes('web'))) ||
                                                (item.is_web_sale === 1 && !selectedReturn.invoice_no)
                                            );
                                            return (
                                                <tr key={i}>
                                                    <td className="item-no-cell">
                                                        {item.item_code}
                                                        {isWeb && (
                                                            <span style={{ marginLeft: '6px', fontSize: '0.68rem', background: '#0284c7', color: '#ffffff', padding: '1px 5px', borderRadius: '3px', fontWeight: 700 }}>
                                                                🌐 Web
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td>{item.item_description}</td>
                                                    <td>{item.quantity}</td>
                                                    <td className="right-text">{item.price?.toLocaleString()}</td>
                                                    <td className="right-text amount-highlight">{item.amount?.toLocaleString()}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {showPostModal && (
                <div className="modal-overlay">
                    <div className="modal-content post-modal">
                        <div className="modal-header">
                            <h3>Post Sales Returns</h3>
                            <button onClick={() => setShowPostModal(false)} className="btn-close">✕</button>
                        </div>
                        <form onSubmit={handlePostReturns}>
                            <div className="modal-body">
                                <p className="modal-description">Enter range of return IDs to lock status.</p>
                                <div className="form-group">
                                    <label>From ID:</label>
                                    <input type="number" value={postStart} onChange={e => setPostStart(e.target.value)} required className="form-input" />
                                </div>
                                <div className="form-group">
                                    <label>To ID:</label>
                                    <input type="number" value={postEnd} onChange={e => setPostEnd(e.target.value)} required className="form-input" />
                                </div>
                                <div className="form-group">
                                    <label>Password:</label>
                                    <input type="password" value={postPassword} onChange={e => setPostPassword(e.target.value)} required className="form-input" />
                                </div>
                                {postError && <div className="error-message">{postError}</div>}
                            </div>
                            <div className="modal-footer">
                                <button type="button" onClick={() => setShowPostModal(false)} className="btn-secondary">Cancel</button>
                                <button type="submit" className="btn-primary" disabled={isPosting}>{isPosting ? 'Posting...' : 'Post Returns'}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default React.memo(SalesReturnList, (prev, next) => prev.isActive === next.isActive && prev.currentUser === next.currentUser);
