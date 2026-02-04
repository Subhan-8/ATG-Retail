import React, { useState, useEffect } from 'react';
import './PurchaseList.css'; // Re-use same styles

const { ipcRenderer } = window.require('electron');

function PurchaseReturnList() {
    const [returns, setReturns] = useState([]);
    const [filteredReturns, setFilteredReturns] = useState([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedReturn, setSelectedReturn] = useState(null);
    const [returnItems, setReturnItems] = useState([]);
    const [showDetails, setShowDetails] = useState(false);

    useEffect(() => {
        loadReturns();
    }, []);

    useEffect(() => {
        filterReturns();
    }, [searchTerm, returns]);

    const loadReturns = async () => {
        const data = await ipcRenderer.invoke('get-all-purchase-returns');
        setReturns(data);
        setFilteredReturns(data);
    };

    const filterReturns = () => {
        if (!searchTerm.trim()) {
            setFilteredReturns(returns);
            return;
        }

        const term = searchTerm.toLowerCase();
        const filtered = returns.filter(p =>
            p.supplier_name.toLowerCase().includes(term) ||
            p.return_date.includes(term) ||
            (p.notes && p.notes.toLowerCase().includes(term))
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
                    <div className="search-box">
                        <span className="search-icon">🔍</span>
                        <input
                            type="text"
                            placeholder="Search by supplier, date..."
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
                                <th>ID</th>
                                <th>Date</th>
                                <th>Inv#</th>
                                <th>Supplier</th>
                                <th>Total Amount</th>
                                <th>Notes</th>
                                <th>Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredReturns.length === 0 ? (
                                <tr>
                                    <td colSpan="7" className="no-data">
                                        {searchTerm ? 'No returns found matching your search' : 'No purchase returns recorded yet'}
                                    </td>
                                </tr>
                            ) : (
                                filteredReturns.map((ret) => (
                                    <tr key={ret.id}>
                                        <td className="id-cell">#{ret.id}</td>
                                        <td>{formatDate(ret.return_date)}</td>
                                        <td>{ret.invoice_no || '-'}</td>
                                        <td className="supplier-cell">{ret.supplier_name}</td>
                                        <td className="amount-cell">PKR {parseFloat(ret.total_amount).toFixed(2)}</td>
                                        <td className="notes-cell">{ret.notes || '-'}</td>
                                        <td className="action-cell">
                                            <button
                                                onClick={() => viewDetails(ret)}
                                                className="btn-view"
                                            >
                                                Details
                                            </button>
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
                            <h3>Return Details - #{selectedReturn.id}</h3>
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
                                                <td className="item-no-cell">{item.item_code || item.item_no || '-'}</td>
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
        </div>
    );
}

export default PurchaseReturnList;
