import React, { useEffect, useRef, useState } from 'react';
import './PaymentModal.css';

const PAYMENT_METHODS_NEW = ['Cash Received'];
const PAYMENT_METHODS_EDIT = ['Cash Received', 'JazzCash', 'EasyPaisa'];

const initialAmounts = () => ({ 'Cash Received': '', JazzCash: '', EasyPaisa: '' });

function PaymentModal({ open, invoiceNo, grandTotal, isEditMode, existingPayments, onConfirm, onCancel }) {
  const [amounts, setAmounts] = useState(initialAmounts);
  const inputRef = useRef({});

  const total = Math.round(grandTotal) || 0;
  const cash = parseFloat(amounts['Cash Received']) || 0;
  const jazzCash = parseFloat(amounts.JazzCash) || 0;
  const easyPaisa = parseFloat(amounts.EasyPaisa) || 0;
  const totalReceived = cash + jazzCash + easyPaisa;
  const hasInput = amounts['Cash Received'] || amounts.JazzCash || amounts.EasyPaisa;
  const change = hasInput ? totalReceived - total : 0;
  const canConfirm = totalReceived >= total && totalReceived > 0;

  const updateAmount = (method, value) => {
    setAmounts(prev => ({ ...prev, [method]: value }));
  };

  useEffect(() => {
    if (open) {
      // If existingPayments provided, pre-fill; otherwise reset
      if (existingPayments) {
        setAmounts(existingPayments);
      } else {
        setAmounts(initialAmounts());
      }
      setTimeout(() => inputRef.current[0]?.focus(), 50);
    }
  }, [open, existingPayments]);

  useEffect(() => {
    const handleKey = (e) => {
      if (!open) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onCancel]);

  const handleConfirm = () => {
    if (!canConfirm) return;
    const paymentMethods = isEditMode ? PAYMENT_METHODS_EDIT : PAYMENT_METHODS_NEW;
    const payments = paymentMethods
      .filter(m => (parseFloat(amounts[m]) || 0) > 0)
      .map(method => ({ method, amount: parseFloat(amounts[method]) || 0 }));
    onConfirm({ payments, totalReceived, change });
  };

  if (!open) return null;

  return (
    <div className="payment-modal-overlay" onClick={onCancel}>
      <div className="payment-modal" onClick={(e) => e.stopPropagation()}>
        <div className="payment-modal-header">
          <h3>Payment</h3>
          <button type="button" className="payment-modal-close" onClick={onCancel} aria-label="Close">&times;</button>
        </div>
        <div className="payment-modal-body">
          {/*<div className="payment-row">
            <span>Invoice</span>
            <strong>{invoiceNo}</strong>
          </div>*/}
          <div className="payment-row payment-grand">
            <span>Bill</span>
            <strong>{total.toLocaleString()}</strong>
          </div>
          {/*<div className="payment-split-label">Amount per method (PKR)</div>}*/}
          {(isEditMode ? PAYMENT_METHODS_EDIT : PAYMENT_METHODS_NEW).map((method, index) => (
            <div key={method} className="payment-field-row">
              <label>{method}</label>
              <input
                ref={el => (inputRef.current[index] = el)}
                type="number"
                min="0"
                step="1"
                value={amounts[method]}
                onChange={(e) => updateAmount(method, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirm();
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    const prevIndex = Math.max(0, index - 1);
                    inputRef.current[prevIndex]?.focus();
                    inputRef.current[prevIndex]?.select();
                  }
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    const paymentMethods = isEditMode ? PAYMENT_METHODS_EDIT : PAYMENT_METHODS_NEW;
                    const nextIndex = Math.min(paymentMethods.length - 1, index + 1);
                    inputRef.current[nextIndex]?.focus();
                    inputRef.current[nextIndex]?.select();
                  }
                }}
                placeholder="0"
              />
            </div>
          ))}
          {/*<div className="payment-row payment-total-received">
            <span>Total Received</span>
            <strong>{totalReceived.toLocaleString()}</strong>
          </div>}*/}
          <div className="payment-row payment-change">
            <span>Change</span>
            <strong>{change.toLocaleString()}</strong>
          </div>
        </div>
        <div className="payment-modal-footer">
          <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn primary" onClick={handleConfirm} disabled={!canConfirm}>
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}

export default PaymentModal;
