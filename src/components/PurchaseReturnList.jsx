import React, { useState, useEffect } from 'react';
import './PurchaseList.css'; // Re-use same styles
import { useDataVersion } from '../context/DataContext';

const { ipcRenderer } = window.require('electron');

function PurchaseReturnList({ currentUser, onEditReturn, isActive }) {
    const purchasesVersion = useDataVersion('purchases');
    const [returns, setReturns] = useState([]);
    const [filteredReturns, setFilteredReturns] = useState([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedReturn, setSelectedReturn] = useState(null);
    const [returnItems, setReturnItems] = useState([]);
    const [showDetails, setShowDetails] = useState(false);

    // Post Returns State
    const [showPostModal, setShowPostModal] = useState(false);
    const [postStart, setPostStart] = useState('');
    const [postEnd, setPostEnd] = useState('');
    const [postPassword, setPostPassword] = useState('');
    const [postError, setPostError] = useState('');
    const [isPosting, setIsPosting] = useState(false);



    useEffect(() => {
        loadReturns();

        // Ctrl+E shortcut for posting
        const handleKeyDown = (e) => {
            if (!isActive) return;
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
                e.preventDefault();
                openPostModal();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isActive, purchasesVersion]);

    useEffect(() => {
        filterReturns();
    }, [searchTerm, returns]);

    const loadReturns = async () => {
        const data = await ipcRenderer.invoke('get-purchase-returns');
        setReturns(data);
        setFilteredReturns(data);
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
        setIsPosting(true);

        if (!postStart || !postEnd) {
            setPostError('Start and End IDs are required');
            setIsPosting(false);
            return;
        }

        if (!postPassword) {
            setPostError('Password is required');
            setIsPosting(false);
            return;
        }

        // Verify password
        if (postPassword !== currentUser?.password) {
            setPostError('Incorrect password');
            setIsPosting(false);
            return;
        }

        try {
            const result = await ipcRenderer.invoke('post-purchase-returns', {
                start: parseInt(postStart),
                end: parseInt(postEnd)
            });

            if (result.success) {
                setShowPostModal(false);
                loadReturns(); // Reload to see changes
            } else {
                setPostError(result.error || 'Failed to post returns');
            }
        } catch (err) {
            setPostError('An unexpected error occurred');
            console.error(err);
        } finally {
            setIsPosting(false);
        }
    };

    const filterReturns = () => {
        if (!searchTerm.trim()) {
            setFilteredReturns(returns);
            return;
        }

        const term = searchTerm.toLowerCase();
        const filtered = returns.filter(r =>
            r.supplier_name.toLowerCase().includes(term) ||
            r.return_date.includes(term) ||
            (r.notes && r.notes.toLowerCase().includes(term)) ||
            (r.return_no && r.return_no.toString().includes(term)) ||
            r.id.toString().includes(term)
        );
        setFilteredReturns(filtered);
    };

    const viewDetails = async (ret) => {
        setSelectedReturn(ret);
        const items = await ipcRenderer.invoke('get-purchase-return-items', ret.id);
        setReturnItems(items);
        setShowDetails(true);
    };

    const closeDetails = () => {
        setShowDetails(false);
        setSelectedReturn(null);
        setReturnItems([]);
    };

    const handleEdit = (returnId) => {
        // Navigate to purchase return page with edit mode
        if (onEditReturn) {
            onEditReturn({ id: returnId });
        }
    };



    const formatDate = (dateStr) => {
        if (!dateStr) return '-';
        const date = new Date(dateStr);
        return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    };

    return (
        <div className="purchase-list-page">
            <header className="page-header">
                <h2 className="title">Purchase Returns</h2>
                <div className="header-controls">
                    <button
                        className="btn-primary"
                        onClick={openPostModal}
                        title="Post Returns (Ctrl+E)"
                    >
                        Post Returns
                    </button>
                    <div className="search-box">
                        <span className="search-icon">🔍</span>
                        <input
                            type="text"
                            placeholder="Search by ID, supplier, date..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="search-input"
                        />
                    </div>
                </div>
            </header>

            <div className="list-container">
                <div className="list-header">
                    <span className="count">{filteredReturns.length} return{filteredReturns.length !== 1 ? 's' : ''}</span>
                </div>

                <div className="table-wrapper">
                    <table className="purchases-table">
                        <thead>
                            <tr>
                                <th>Return #</th>
                                <th>Date</th>
                                <th>Inv#</th>
                                <th>Supplier</th>
                                <th>Total Amount</th>
                                <th>Status</th>
                                <th>Notes</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredReturns.length === 0 ? (
                                <tr>
                                    <td colSpan="8" className="no-data">
                                        {searchTerm ? 'No returns found matching your search' : 'No purchase returns recorded yet'}
                                    </td>
                                </tr>
                            ) : (
                                filteredReturns.map((ret) => (
                                    <tr key={ret.id}>
                                        <td className="id-cell">#{ret.return_no || ret.id}</td>
                                        <td>{formatDate(ret.return_date)}</td>
                                        <td>{ret.invoice_no || '-'}</td>
                                        <td className="supplier-cell">{ret.supplier_name}</td>
                                        <td className="amount-cell">PKR {parseFloat(ret.total_amount).toFixed(2)}</td>
                                        <td>
                                            <span className={`status-badge ${ret.is_posted ? 'posted' : 'pending'}`}>
                                                {ret.is_posted ? 'Posted' : 'Pending'}
                                            </span>
                                        </td>
                                        <td className="notes-cell">{ret.notes || '-'}</td>
                                        <td className="action-cell">
                                            <button
                                                onClick={() => viewDetails(ret)}
                                                className="btn-view"
                                                title="View Details"
                                            >
                                                Details
                                            </button>
                                            {!ret.is_posted && onEditReturn && (
                                                <button
                                                    onClick={() => handleEdit(ret.id)}
                                                    className="btn-edit"
                                                    title="Edit Return"
                                                >
                                                    ✏️ Edit
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Details Modal */}
            {showDetails && selectedReturn && (
                <div className="modal-overlay" onClick={closeDetails}>
                    <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h3>Return Details - #{selectedReturn.return_no || selectedReturn.id}</h3>
                            <button onClick={closeDetails} className="btn-close">✕</button>
                        </div>

                        <div className="modal-body">
                            <div className="info-grid">
                                <div className="info-item">
                                    <label>Return Date:</label>
                                    <span>{formatDate(selectedReturn.return_date)}</span>
                                </div>
                                <div className="info-item">
                                    <label>Supplier:</label>
                                    <span>{selectedReturn.supplier_name}</span>
                                </div>
                                <div className="info-item">
                                    <label>Invoice #:</label>
                                    <span>{selectedReturn.invoice_no || '-'}</span>
                                </div>
                                <div className="info-item">
                                    <label>Status:</label>
                                    <span className={`status-badge ${selectedReturn.is_posted ? 'posted' : 'pending'}`}>
                                        {selectedReturn.is_posted ? 'Posted' : 'Pending'}
                                    </span>
                                </div>
                                <div className="info-item">
                                    <label>Total Amount:</label>
                                    <span className="amount-highlight">PKR {parseFloat(selectedReturn.total_amount).toFixed(2)}</span>
                                </div>
                                {selectedReturn.notes && (
                                    <div className="info-item full-width">
                                        <label>Notes:</label>
                                        <span>{selectedReturn.notes}</span>
                                    </div>
                                )}
                            </div>

                            <div className="items-section">
                                <h4>Returned Items</h4>
                                <table className="items-table">
                                    <thead>
                                        <tr>
                                            <th>Item No</th>
                                            <th>Description</th>
                                            <th className="center-text">Quantity</th>
                                            <th className="right-text">Rate</th>
                                            <th className="right-text">Amount</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {returnItems.map((item) => (
                                            <tr key={item.id}>
                                                <td className="item-no-cell">{item.item_code || '-'}</td>
                                                <td>{item.item_description}</td>
                                                <td className="center-text">{item.quantity}</td>
                                                <td className="right-text">PKR {parseFloat(item.rate).toFixed(2)}</td>
                                                <td className="right-text amount-highlight">PKR {parseFloat(item.amount).toFixed(2)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Post Returns Modal */}
            {showPostModal && (
                <div className="modal-overlay">
                    <div className="modal-content post-modal">
                        <div className="modal-header">
                            <h3>Post Purchase Returns</h3>
                            <button onClick={() => setShowPostModal(false)} className="btn-close">✕</button>
                        </div>

                        <form onSubmit={handlePostReturns}>
                            <div className="modal-body">
                                <p className="modal-description">
                                    Enter the range of return IDs to post. Posted returns will affect stock levels.
                                </p>

                                <div className="form-group">
                                    <label>From ID:</label>
                                    <input
                                        type="number"
                                        value={postStart}
                                        onChange={(e) => setPostStart(e.target.value)}
                                        placeholder="Start ID"
                                        className="form-input"
                                        min="1"
                                        required
                                    />
                                </div>

                                <div className="form-group">
                                    <label>To ID:</label>
                                    <input
                                        type="number"
                                        value={postEnd}
                                        onChange={(e) => setPostEnd(e.target.value)}
                                        placeholder="End ID"
                                        className="form-input"
                                        min="1"
                                        required
                                    />
                                </div>

                                <div className="form-group">
                                    <label>Password:</label>
                                    <input
                                        type="password"
                                        value={postPassword}
                                        onChange={(e) => setPostPassword(e.target.value)}
                                        placeholder="Enter your password"
                                        className="form-input"
                                        required
                                    />
                                </div>

                                {postError && <div className="error-message">{postError}</div>}
                            </div>

                            <div className="modal-footer">
                                <button
                                    type="button"
                                    onClick={() => setShowPostModal(false)}
                                    className="btn-secondary"
                                    disabled={isPosting}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="btn-primary"
                                    disabled={isPosting}
                                >
                                    {isPosting ? 'Posting...' : 'Post Returns'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}


        </div>
    );
}

export default React.memo(PurchaseReturnList, (prev, next) => prev.isActive === next.isActive && prev.currentUser === next.currentUser);
