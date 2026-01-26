import React, { useState, useEffect } from 'react';
import './NewItemForm.css';

const { ipcRenderer } = window.require('electron');

function NewItemForm() {
  const SIZES = ['S', 'M', 'L'];
  const PACKING_QUANTITY = 6;
  const FIELDS_PER_SIZE = 2;

  const [itemNo, setItemNo] = useState('Loading...');
  const [description, setDescription] = useState('');
  const [purchaseRate, setPurchaseRate] = useState('');
  const [saleRates, setSaleRates] = useState({ S: '', M: '', L: '' });
  const [descriptionFields, setDescriptionFields] = useState({
    'S-0': '', 'S-1': '',
    'M-0': '', 'M-1': '',
    'L-0': '', 'L-1': ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  const skuPreview = SIZES
    .flatMap((size) => Array.from({ length: FIELDS_PER_SIZE }, (_, i) => descriptionFields[`${size}-${i}`] || ''))
    .join('') || '—';

  // Load next item number on mount
  useEffect(() => {
    loadNextItemNo();
  }, []);

  const loadNextItemNo = async () => {
    const nextNo = await ipcRenderer.invoke('get-next-item-no');
    setItemNo(nextNo);
  };

  const getGeneratedVariants = () => {
    const variants = [];
    const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
    let letterIndex = 0;

    SIZES.forEach(size => {
      for (let i = 0; i < FIELDS_PER_SIZE; i++) {
        const fieldId = `${size}-${i}`;
        const letter = letters[letterIndex] || '';
        const detail = descriptionFields[fieldId] || letter;
        const combinedValue = `${size}+${detail}+${description}`.trim();
        
        variants.push({
          size,
          id: fieldId,
          value: combinedValue,
          letter
        });
        letterIndex++;
      }
    });
    return variants;
  };

  // Handle sale rate changes for each size
  const handleSaleRateChange = (size, value) => {
    setSaleRates(prev => ({
      ...prev,
      [size]: value
    }));
  };

  // Handle description field changes
  const handleDescriptionChange = (fieldId, value) => {
    const cleaned = value.toUpperCase().replace(/[^A-F]/g, '');
    setDescriptionFields(prev => ({
      ...prev,
      [fieldId]: cleaned
    }));
  };


  const handleVariantChange = (id, value) => {
    setVariantFields(prev => 
      prev.map(field => 
        field.id === id ? { ...field, value } : field
      )
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    
    if (!description || !purchaseRate || !Object.values(saleRates).some(rate => rate)) {
      // Simple validation feedback without alert
      setSuccessMsg('❌ Please fill in all required fields');
      setTimeout(() => setSuccessMsg(''), 3000);
      return;
    }

    setIsSubmitting(true);
    setSuccessMsg('Saving...');

    const generated = getGeneratedVariants();
    const variants = generated.map(g => ({
      size: g.size,
      label: `${g.size}+`,
      value: g.value,
      saleRate: saleRates[g.size]
    }));

    const productData = {
      itemNo,
      description,
      purchaseRate: Math.round(parseFloat(purchaseRate)),
      saleRates: Object.fromEntries(
        Object.entries(saleRates).map(([size, rate]) => [size, Math.round(parseFloat(rate) || 0)])
      ),
      sizing: SIZES.join(','),
      packingQuantity: PACKING_QUANTITY,
      variants
    };

    try {
      const result = await ipcRenderer.invoke('save-product', productData);
      
      if (result.success) {
        setSuccessMsg(`✅ Saved! Item No: ${result.itemNo}`);
        setTimeout(() => setSuccessMsg(''), 3000);
        handleReset();
      } else {
        setSuccessMsg(`❌ Error: ${result.error}`);
      }
    } catch (err) {
      setSuccessMsg(`❌ Error: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setDescription('');
    setPurchaseRate('');
    setSaleRates({ S: '', M: '', L: '' });
    setDescriptionFields({
      'S-0': '', 'S-1': '',
      'M-0': '', 'M-1': '',
      'L-0': '', 'L-1': ''
    });
    loadNextItemNo();
  };

  // Add Keyboard Shortcut: Ctrl+S to save
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSubmit(e);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSubmit]);

  return (
    <div className="new-item-dashboard">
      <header className="dashboard-header">
        <h2 className="title">New Stock Entry</h2>
        <div className="status-msg">
          {successMsg && <span className={successMsg.includes('Error') ? 'error' : 'success'}>{successMsg}</span>}
        </div>
        <div className="header-actions">
          <button type="button" onClick={handleReset} className="btn btn-secondary sm" disabled={isSubmitting}>
            Reset
          </button>
          <button type="button" onClick={handleSubmit} className="btn btn-primary sm" disabled={isSubmitting}>
             {isSubmitting ? 'Saving...' : 'Save (Ctrl+S)'}
          </button>
        </div>
      </header>
      
      <div className="dashboard-grid">
        {/* Left Column: Data Entry */}
        <div className="dashboard-col inputs-col">
          {/* Card 1: Main Info */}
          <section className="dashboard-card main-info-card">
            <h3 className="card-title">Basic Information</h3>
            <div className="form-grid">
              <div className="form-group span-half">
                <label>Item No</label>
                <input 
                  type="text" 
                  value={itemNo}
                  onChange={(e) => setItemNo(e.target.value)}
                  className="form-input"
                />
              </div>
              <div className="form-group span-half">
                <label>Purchase Rate (PKR)</label>
                <input 
                  type="text" 
                  inputMode="numeric"
                  value={purchaseRate}
                  onChange={(e) => setPurchaseRate(e.target.value.replace(/\D/g, ''))}
                  placeholder="0"
                  className="form-input"
                  required
                />
              </div>
              <div className="form-group span-full">
                <label>Description</label>
                <input 
                  type="text" 
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Enter product name..."
                  className="form-input"
                  required
                />
              </div>
              <div className="form-group span-full">
                <label>SKU Preview</label>
                <div className="read-only-field">
                  {itemNo || ''}-{description || 'DESC'}
                </div>
              </div>
            </div>
          </section>

          {/* Card 2: Pricing */}
          <section className="dashboard-card pricing-card">
            <h3 className="card-title">Sale Rates (PKR)</h3>
            <div className="sale-rates-compact">
              {SIZES.map(size => (
                <div key={size} className="rate-field">
                  <label>{size}</label>
                  <input 
                    type="text" 
                    inputMode="numeric"
                    value={saleRates[size]}
                    onChange={(e) => handleSaleRateChange(size, e.target.value.replace(/\D/g, ''))}
                    placeholder="0"
                    className="form-input center-text"
                    required
                  />
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right Column: Preview Table */}
        <div className="dashboard-col preview-col">
          <section className="dashboard-card full-height">
            <h3 className="card-title">Generated Variants Preview</h3>
            <div className="table-container">
              <table className="preview-table">
                <thead>
                  <tr>
                    <th>Ref</th>
                    <th>Variant Description (Auto)</th>
                    <th>Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {getGeneratedVariants().map((variant, idx) => (
                    <tr key={idx}>
                      <td className="center-text badge-cell">
                        <span className="badge">{variant.size}-{variant.letter}</span>
                      </td>
                      <td>{variant.value}</td>
                      <td className="right-text">
                        {saleRates[variant.size] ? `PKR ${saleRates[variant.size]}` : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default NewItemForm;
