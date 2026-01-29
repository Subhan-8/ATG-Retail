import React, { useState, useEffect } from 'react';
import './NewItemForm.css';

const { ipcRenderer } = window.require('electron');

function NewItemForm() {
  const PACKING_OPTIONS = [4, 6, 8];
  const SIZE_CONFIG = {
    'Boy': {
      'Zero': ['Zero'],
      '1-2': ['1', '2'],
      '2-3': ['2', '3'],
      '1-2-3': ['1', '2', '3'],
      'S-M-L': ['S', 'M', 'L'],
      '20-22': ['20', '22']
    },
    'Girl': {
      'Zero': ['Zero'],
      '1-2': ['1', '2'],
      '2-3': ['2', '3'],
      '1-2-3': ['1', '2', '3'],
      '18-20-22': ['18', '20', '22'],
      '24-26-28': ['24', '26', '28'],
      '30-32-34': ['30', '32', '34']
    }
    ,
    'SALE': {
      'S-M-L': ['S', 'M', 'L']
    }
  };

  const [category, setCategory] = useState('Boy');
  const [sizeRange, setSizeRange] = useState('S-M-L');
  const [sizes, setSizes] = useState(['S', 'M', 'L']);
  const [packingQuantity, setPackingQuantity] = useState(6);
  const [itemNo, setItemNo] = useState('Loading...');
  const [description, setDescription] = useState('');
  const [purchaseRate, setPurchaseRate] = useState('');
  const [saleRates, setSaleRates] = useState({});
  const [marginPercentages, setMarginPercentages] = useState({});
  const [showMarginPanel, setShowMarginPanel] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [showProfitSheet, setShowProfitSheet] = useState(false);
  const [profitSheet, setProfitSheet] = useState({ Boy: {}, Girl: {} });
  const [profitSheetStatus, setProfitSheetStatus] = useState('');
  const fileInputRef = React.useRef(null);
  const purchaseRateRef = React.useRef(null);
  
  // Update sizes when category or range changes
  useEffect(() => {
    // Enforce SALE rules: only packing 6 and size range S-M-L
    if (category === 'SALE') {
      if (packingQuantity !== 6) setPackingQuantity(6);
      if (sizeRange !== 'S-M-L') setSizeRange('S-M-L');
      // continue to apply sizes below
    }

    // If packing changes to 4/8 and current range is invalid, reset to allowed
    if ((packingQuantity === 4 || packingQuantity === 8) && !['Zero', '1-2', '2-3'].includes(sizeRange)) {
      setSizeRange('Zero');
      return; // Next render will process the sizeRange change
    }

    if (SIZE_CONFIG[category] && SIZE_CONFIG[category][sizeRange]) {
      const newSizes = SIZE_CONFIG[category][sizeRange];
      setSizes(newSizes);
      // Reset rate fields when sizes change
      setSaleRates({});
      
      // Set margin percentages from profit sheet (or fallback to default)
      const defaultMargins = {};
      newSizes.forEach(size => {
        // Pull from profit sheet if available
        if (profitSheet[category] && profitSheet[category][size]) {
          defaultMargins[size] = profitSheet[category][size].percent || 0;
        } else {
          // Fallback to hardcoded defaults if profit sheet not loaded yet
          if (size === 'Zero' || size === '1' || size === 'S' || size === '18' || size === '24' || size === '30') {
            defaultMargins[size] = 10;
          } else if (size === '2' || size === 'M' || size === '26' || size === '32') {
            defaultMargins[size] = 20;
          } else if (size === '3' || size === 'L' || size === '28' || size === '34') {
            defaultMargins[size] = 30;
          } else if (size === '20') {
            defaultMargins[size] = category === 'Boy' ? 10 : 20;
          } else if (size === '22') {
            defaultMargins[size] = category === 'Boy' ? 20 : 30;
          } else {
            defaultMargins[size] = 20;
          }
        }
      });
      setMarginPercentages(defaultMargins);
    } else {
      // Fallback if range doesn't exist in new category
      const firstRange = Object.keys(SIZE_CONFIG[category])[0];
      setSizeRange(firstRange);
      setSizes(SIZE_CONFIG[category][firstRange]);
    }
  }, [category, sizeRange, packingQuantity, profitSheet]); // Added profitSheet dep

  // Load next item number on mount
  useEffect(() => {
    loadNextItemNo();
    loadProfitSheet();
  }, []);

  // If category is SALE, set default sale rates for S/M/L
  useEffect(() => {
    if (category === 'SALE') {
      setSaleRates({ S: '400', M: '450', L: '500' });
      // Set conservative/default margins (not used for SALE auto calc)
      setMarginPercentages({ S: 0, M: 0, L: 0 });
    }
  }, [category, sizes]);

  const loadNextItemNo = async () => {
    try {
      const nextNo = await ipcRenderer.invoke('get-next-item-no');
      if (nextNo === 'Error') {
        throw new Error('Backend returned error');
      }
      setItemNo(nextNo);
    } catch (error) {
      console.error('Failed to load next item no:', error);
      setItemNo('');
      setSuccessMsg('⚠️ Manual Entry Required (Auto-load failed)');
    }
  };

  const loadProfitSheet = async () => {
    try {
      const rows = await ipcRenderer.invoke('get-profit-sheet');
      const map = { Boy: {}, Girl: {} };
      
      // Load saved values
      rows.forEach(r => {
        if (!map[r.category]) map[r.category] = {};
        map[r.category][r.size] = { percent: r.percent, rs: r.rs };
      });

      // Define all sizes and populate with defaults from current code logic
      const boySizes = ['Zero', '1', '2', '3', 'S', 'M', 'L', '20', '22'];
      const girlSizes = ['Zero', '1', '2', '3', '18', '20', '22', '24', '26', '28', '30', '32', '34'];
      
      boySizes.forEach(size => {
        if (!map.Boy[size]) {
          // Apply same logic as in useEffect for default margins
          let defaultPercent = 20;
          if (size === 'Zero' || size === '1' || size === 'S') defaultPercent = 10;
          else if (size === '2' || size === 'M') defaultPercent = 20;
          else if (size === '3' || size === 'L') defaultPercent = 30;
          else if (size === '20') defaultPercent = 10;
          else if (size === '22') defaultPercent = 20;
          map.Boy[size] = { percent: defaultPercent, rs: 0 };
        }
      });

      girlSizes.forEach(size => {
        if (!map.Girl[size]) {
          let defaultPercent = 20;
          if (size === 'Zero' || size === '1' || size === '18' || size === '24' || size === '30') defaultPercent = 10;
          else if (size === '2' || size === '26' || size === '32') defaultPercent = 20;
          else if (size === '3' || size === '28' || size === '34') defaultPercent = 30;
          else if (size === '20') defaultPercent = 20;
          else if (size === '22') defaultPercent = 30;
          map.Girl[size] = { percent: defaultPercent, rs: 0 };
        }
      });

      setProfitSheet(map);
    } catch (error) {
      console.error('Failed to load profit sheet:', error);
    }
  };

  const handleProfitSheetChange = (category, size, field, value) => {
    setProfitSheet(prev => ({
      ...prev,
      [category]: {
        ...prev[category],
        [size]: {
          ...prev[category][size],
          [field]: value
        }
      }
    }));
  };

  const handleSaveProfitSheet = async () => {
    try {
      const payload = [];
      Object.keys(profitSheet).forEach(category => {
        Object.keys(profitSheet[category]).forEach(size => {
          const e = profitSheet[category][size];
          payload.push({ category, size, percent: parseFloat(e.percent) || 0, rs: parseFloat(e.rs) || 0 });
        });
      });

      console.log('Saving profit sheet:', payload);
      setProfitSheetStatus('Saving...');
      const res = await ipcRenderer.invoke('save-profit-sheet', payload);
      console.log('Save response:', res);
      
      if (res && res.success) {
        setProfitSheetStatus('✅ Saved Successfully');
        setTimeout(() => setProfitSheetStatus(''), 3000);
      } else {
        setProfitSheetStatus(`❌ Error: ${res?.error || 'unknown'}`);
        setTimeout(() => setProfitSheetStatus(''), 4000);
      }
    } catch (error) {
      console.error('Error saving profit sheet:', error);
      setProfitSheetStatus(`❌ Error: ${error.message}`);
      setTimeout(() => setProfitSheetStatus(''), 4000);
    }
  };

  const getGeneratedVariants = () => {
    // Special-case SALE category: exactly 3 variants with fixed suffixes A/B/C
    if (category === 'SALE') {
      return [
        { size: 'S', id: `S-0`, value: `S+${description || 'DESC'} A`, letter: 'A', itemNoSuffix: 'A' },
        { size: 'M', id: `M-0`, value: `M+${description || 'DESC'} B`, letter: 'B', itemNoSuffix: 'B' },
        { size: 'L', id: `L-0`, value: `L+${description || 'DESC'} C`, letter: 'C', itemNoSuffix: 'C' }
      ];
    }

    const variants = [];
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    let globalIndex = 0;

    // Distribute packing quantity evenly across sizes
    const numSizes = sizes.length || 1;
    const basePerSize = Math.floor(packingQuantity / numSizes);
    const remainder = packingQuantity % numSizes;

    sizes.forEach((size, index) => {
      // Add one extra item to first 'remainder' sizes to distribute evenly
      const countForThisSize = basePerSize + (index < remainder ? 1 : 0);
      
      for (let i = 0; i < countForThisSize; i++) {
        const letter = letters[globalIndex] || '?';
        // Naming Format: "20+Cotton Suit A"
        const name = `${size}+${description || 'DESC'} ${letter}`;
        
        variants.push({
          size,
          id: `${size}-${i}-${globalIndex}`,
          value: name,
          letter,
          itemNoSuffix: letter
        });
        
        globalIndex++;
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

  // Handle margin percentage change
  const handleMarginChange = (size, value) => {
    setMarginPercentages(prev => ({
      ...prev,
      [size]: value
    }));
  };

  // Auto-calculate sale rates dynamically when purchase rate or margins change
  useEffect(() => {
    // Do not auto-calculate sale rates for SALE category (they are fixed)
    if (category === 'SALE') return;
    if (!purchaseRate || sizes.length === 0) return;

    const baseRate = parseFloat(purchaseRate);
    if (isNaN(baseRate)) return;

    const newSaleRates = {};

    sizes.forEach(size => {
      const margin = parseFloat(marginPercentages[size] || 20);
      const calculated = baseRate * (1 + margin / 100);
      
      // Add RS value from profit sheet if available
      let rsAddition = 0;
      if (profitSheet[category] && profitSheet[category][size]) {
        rsAddition = parseFloat(profitSheet[category][size].rs || 0);
      }
      
      // Round to nearest 10
      const rounded = Math.round((calculated + rsAddition) / 10) * 10;
      newSaleRates[size] = String(rounded);
    });

    setSaleRates(newSaleRates);
  }, [purchaseRate, marginPercentages, sizes, category, profitSheet]);

  // Handle photo upload
  const handlePhotoUpload = (e) => {
    const file = e.target.files?.[0];
    if (file && file.type.startsWith('image/')) {
      setPhotoFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhotoPreview(reader.result);
      };
      reader.onerror = () => {
        setSuccessMsg('❌ Error reading file');
      };
      reader.readAsDataURL(file);
    } else if (file) {
      setSuccessMsg('❌ Please select an image file');
    }
  };

  // Remove photo
  const handleRemovePhoto = () => {
    setPhotoFile(null);
    setPhotoPreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    
    // Check if all needed rates are filled
    const allRatesFilled = sizes.every(size => saleRates[size]);

    if (!description || !purchaseRate || !allRatesFilled) {
      setSuccessMsg('❌ Please fill in all required fields');
      setTimeout(() => setSuccessMsg(''), 3000);
      return;
    }

    // For SALE category, purchase rate must be less than 400
    if (category === 'SALE') {
      const pVal = parseFloat(purchaseRate);
      if (isNaN(pVal) || pVal >= 400) {
        setSuccessMsg('❌ For SALE category, Purchase Rate must be less than 400');
        setTimeout(() => setSuccessMsg(''), 4000);
        return;
      }
    }

    // Validate that Sale Rate is not less than Purchase Rate
    const pRate = parseFloat(purchaseRate);
    const lowSaleRates = sizes.filter(size => parseFloat(saleRates[size]) < pRate);

    if (lowSaleRates.length > 0) {
      setSuccessMsg(`❌ Sale rate for size ${lowSaleRates.join(', ')} cannot be less than Purchase Rate`);
      setTimeout(() => setSuccessMsg(''), 5000);
      return;
    }

    setIsSubmitting(true);
    setSuccessMsg('Saving...');

    const generated = getGeneratedVariants();
    const variants = generated.map(g => ({
      size: g.size,
      label: g.letter,
      value: g.value,
      saleRate: saleRates[g.size]
    }));

    const productData = {
      itemNo,
      description,
      category,
      sizeRange,
      purchaseRate: Math.round(parseFloat(purchaseRate)),
      saleRates: Object.fromEntries(
        Object.entries(saleRates).map(([size, rate]) => [size, Math.round(parseFloat(rate) || 0)])
      ),
      sizing: sizes.join(','),
      packingQuantity: packingQuantity,
      variants
    };

    try {
      const result = await ipcRenderer.invoke('save-product', productData);
      
      if (result.success) {
        // Save photo if uploaded
        if (photoFile) {
          await ipcRenderer.invoke('save-product-photo', {
            productId: result.productId,
            photoData: photoPreview
          });
        }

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
    // Keep category, sizeRange, and packingQuantity from previous entry
    setDescription('');
    setPurchaseRate('');
    setSaleRates({});
    setPhotoFile(null);
    setPhotoPreview(null);
    setShowProfitSheet(false); // Close profit sheet on reset
    loadNextItemNo();
    // Focus purchase rate field after reset
    setTimeout(() => purchaseRateRef.current?.focus(), 100);
  };

  // Handle Enter key to move to next field
  const handleEnterKey = (e, nextFieldCallback) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (nextFieldCallback) nextFieldCallback();
    }
  };

  // Add Keyboard Shortcut: Ctrl+S to save
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (showProfitSheet) {
          // Save profit sheet and close modal immediately
          handleSaveProfitSheet();
          setShowProfitSheet(false);
        } else {
          // Save item
          handleSubmit(e);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSubmit, showProfitSheet]);

  return (
    <div className="new-item-dashboard">
      <header className="dashboard-header">
        <h2 className="title">New Stock Entry</h2>
        <div className="status-msg">
          {successMsg && <span className={successMsg.includes('Error') ? 'error' : 'success'}>{successMsg}</span>}
        </div>
        <div className="header-actions">
          <button 
            type="button" 
            onClick={() => setShowProfitSheet(true)} 
            className="btn btn-secondary sm"
            style={{marginRight: '8px'}}
          >
            📊 Profit Sheet
          </button>
          <button type="button" onClick={handleReset} className="btn btn-secondary sm" disabled={isSubmitting}>
            Reset
          </button>
          <button type="button" onClick={handleSubmit} className="btn btn-primary sm" disabled={isSubmitting}>
             {isSubmitting ? 'Saving...' : 'Save (Ctrl+S)'}
          </button>
        </div>
      </header>
      
      <div className="dashboard-grid">
        {/* LEFT: Data Entry Column */}
        <div className="dashboard-col inputs-col">
          {/* Card 1: Main Info */}
          <section className="dashboard-card main-info-card">
            <h3 className="card-title">Basic Information</h3>
            <div className="form-grid">
              {/* Category & Range Selection */}
              <div className="form-group span-half">
                <label>Category</label>
                <select 
                  value={category} 
                  onChange={(e) => setCategory(e.target.value)}
                  className="form-input"
                >
                  <option value="Boy">Boy</option>
                  <option value="Girl">Girl</option>
                  <option value="SALE">SALE</option>
                </select>
              </div>
              <div className="form-group span-half">
                <label>Size Range</label>
                <select 
                  value={sizeRange} 
                  onChange={(e) => setSizeRange(e.target.value)}
                  className="form-input"
                >
                  {SIZE_CONFIG[category] && Object.keys(SIZE_CONFIG[category])
                    .filter(range => {
                      // Filter logic: If packing is 4 or 8, ONLY allow Zero, 1-2, 2-3
                      if (packingQuantity === 4 || packingQuantity === 8) {
                        return ['Zero', '1-2', '2-3'].includes(range);
                      }
                      return true;
                    })
                    .map(range => (
                    <option key={range} value={range}>{range}</option>
                  ))}
                </select>
              </div>

              <div className="form-group span-half">
                <label>Item No</label>
                <input 
                  type="text"
                  inputMode="numeric" 
                  value={itemNo}
                  onChange={(e) => setItemNo(e.target.value.replace(/\D/g, ''))}
                  placeholder="Auto"
                  className="form-input"
                />
              </div>
              <div className="form-group span-half">
                <label>Packing Qty</label>
                <select 
                  value={packingQuantity}
                  onChange={(e) => setPackingQuantity(parseInt(e.target.value))}
                  className="form-input"
                >
                  {PACKING_OPTIONS
                    .filter(qty => (category === 'SALE' ? qty === 6 : true))
                    .map(qty => (
                      <option key={qty} value={qty}>{qty}</option>
                    ))}
                </select>
              </div>
              <div className="form-group span-half">
                <label>Purchase Rate (PKR)</label>
                <input 
                  ref={purchaseRateRef}
                  type="text" 
                  inputMode="numeric"
                  value={purchaseRate}
                  onChange={(e) => setPurchaseRate(e.target.value.replace(/\D/g, ''))}
                  onKeyDown={(e) => handleEnterKey(e, () => document.querySelector('input[placeholder="Enter product name (e.g. Cotton Suit)..."]')?.focus())}
                  placeholder="0"
                  className="form-input"
                  required
                />
              </div>

              {/* MOVED: Sale Rates here for better visibility */}
              <div className="form-group span-full">
                <label>Description</label>
                <input 
                  type="text" 
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  onKeyDown={(e) => handleEnterKey(e, () => {
                    const firstSaleRateInput = document.querySelector('.sale-rates-compact input');
                    if (firstSaleRateInput) firstSaleRateInput.focus();
                  })}
                  placeholder="Enter product name (e.g. Cotton Suit)..."
                  className="form-input"
                  required
                />
              </div>

              {/* Margin Calculator Panel - Hidden since Profit Sheet is now used */}
              {/* 
              <div className="form-group span-full">
                <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px'}}>
                  <label style={{margin: 0}}>Profit Margin (%) - Auto-calculates Sale Rates</label>
                  <button 
                    type="button" 
                    onClick={() => setShowMarginPanel(!showMarginPanel)} 
                    className="btn-toggle"
                    style={{fontSize: '0.75rem', padding: '4px 8px', background: '#e4e6ef', border: 'none', borderRadius: '4px', cursor: 'pointer'}}
                  >
                    {showMarginPanel ? '▼ Hide' : '▶ Show'}
                  </button>
                </div>
                {showMarginPanel && (
                  <div className="margin-panel" style={{ display: 'flex', gap: '8px', padding: '10px', background: '#f9fafb', borderRadius: '6px', border: '1px solid #e4e6ef' }}>
                    {sizes.map(size => (
                      <div key={size} style={{ flex: 1, textAlign: 'center' }}>
                        <label style={{fontSize: '0.75rem', color: '#7e8299', display: 'block', marginBottom: '4px', fontWeight: '600'}}>{size}</label>
                        <input 
                          type="number" 
                          value={marginPercentages[size] || ''}
                          onChange={(e) => handleMarginChange(size, e.target.value)}
                          placeholder="%"
                          className="form-input center-text"
                          style={{padding: '6px', fontSize: '0.9rem'}}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
              */}

              <div className="form-group span-full">
                <label>Sale Rates (PKR)</label>
                <div className="sale-rates-compact" style={{ display: 'flex', gap: '8px' }}>
                  {sizes.map((size, index) => (
                    <div key={size} style={{ flex: 1 }}>
                      <input 
                        type="text" 
                        inputMode="numeric"
                        value={saleRates[size] || ''}
                        onChange={(e) => handleSaleRateChange(size, e.target.value.replace(/\D/g, ''))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (index === sizes.length - 1) {
                              // Last sale rate field - submit the form
                              handleSubmit(e);
                            } else {
                              // Move to next sale rate field
                              const inputs = document.querySelectorAll('.sale-rates-compact input');
                              if (inputs[index + 1]) inputs[index + 1].focus();
                            }
                          }
                        }}
                        placeholder={size}
                        className="form-input center-text"
                        title={`Sale Rate for ${size}`}
                        required
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="form-group span-full">
                <label>SKU Preview</label>
                <div className="read-only-field">
                  {itemNo || ''}-{description || 'DESC'}
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Right Column: Preview Table */}
        <div className="dashboard-col preview-col">
          {/* Photo Card */}
          <section className="dashboard-card photo-card-compact">
            <h3 className="card-title">📸 Photo</h3>
            <div className="photo-upload-area">
              {photoPreview ? (
                <div className="photo-preview-container">
                  <img 
                    src={photoPreview} 
                    alt="Product preview" 
                    className="photo-preview"
                    onClick={() => setShowPhotoModal(true)}
                    style={{cursor: 'pointer'}}
                  />
                  <button 
                    type="button" 
                    onClick={handleRemovePhoto}
                    className="btn-remove-photo"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <div style={{position: 'relative', width: '100%', height: '100%'}}>
                  <input 
                    ref={fileInputRef}
                    type="file" 
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    style={{display: 'none'}}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="photo-input-label"
                    style={{border: 'none', background: 'none', width: '100%', height: '100%'}}
                  >
                    <div className="upload-icon">📁</div>
                    <div className="upload-text">Click</div>
                  </button>
                </div>
              )}
            </div>
          </section>

          <section className="dashboard-card full-height">
            <h3 className="card-title">Generated Variants Preview</h3>
            <div className="table-container">
              <table className="preview-table">
                <thead>
                  <tr>
                    <th>Item No</th>
                    <th>Variant Name</th>
                    <th>Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {getGeneratedVariants().map((variant, idx) => (
                    <tr key={idx}>
                      <td className="center-text badge-cell">
                        <span className="badge">{itemNo}{variant.letter}</span>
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

      {/* Photo Preview Modal */}
      {showPhotoModal && (
        <div className="photo-modal-overlay" onClick={() => setShowPhotoModal(false)}>
          <div className="photo-modal-content" onClick={(e) => e.stopPropagation()}>
            <button 
              className="photo-modal-close"
              onClick={() => setShowPhotoModal(false)}
            >
              ✕
            </button>
            <img src={photoPreview} alt="Full preview" className="photo-modal-image" />
          </div>
        </div>
      )}

      {/* Profit Sheet Modal */}
      {showProfitSheet && (
        <div 
          className="photo-modal-overlay" 
          style={{ backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}
          onClick={() => setShowProfitSheet(false)}
        >
          <div 
            style={{
              background: '#fff',
              borderRadius: '12px',
              padding: '24px',
              maxWidth: '900px',
              width: '90%',
              maxHeight: '85vh',
              overflow: 'auto',
              boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
              position: 'relative'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button 
              className="photo-modal-close"
              onClick={() => setShowProfitSheet(false)}
              style={{ position: 'absolute', top: '16px', right: '16px' }}
            >
              ✕
            </button>
            
            <h3 style={{ margin: '0 0 20px 0', fontSize: '1.3rem', fontWeight: '600' }}>📊 Profit Sheet - Default Margins</h3>
            
            <div style={{ display: 'flex', gap: '20px', marginBottom: '20px' }}>
              <div style={{ flex: 1 }}>
                <h4 style={{ fontSize: '1rem', marginBottom: '12px', color: '#333', fontWeight: '600' }}>Boy Sizes</h4>
                <table style={{ width: '100%', fontSize: '0.9rem', borderCollapse: 'collapse', border: '1px solid #e0e0e0' }}>
                  <thead>
                    <tr style={{ background: '#f5f5f5', borderBottom: '2px solid #ddd' }}>
                      <th style={{ padding: '10px', textAlign: 'left', fontWeight: '600' }}>Size</th>
                      <th style={{ padding: '10px', textAlign: 'center', fontWeight: '600' }}>% Margin</th>
                      <th style={{ padding: '10px', textAlign: 'center', fontWeight: '600' }}>+ RS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.keys(profitSheet.Boy || {}).map(size => (
                      <tr key={size} style={{ borderBottom: '1px solid #e8e8e8' }}>
                        <td style={{ padding: '8px', fontWeight: '600', color: '#555' }}>{size}</td>
                        <td style={{ padding: '6px' }}>
                          <input
                            type="number"
                            value={profitSheet.Boy[size]?.percent ?? 0}
                            onChange={(e) => handleProfitSheetChange('Boy', size, 'percent', e.target.value)}
                            onWheel={(e) => e.target.blur()}
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowRight' || e.key === 'Enter') {
                                e.preventDefault();
                                e.target.parentElement.nextElementSibling?.querySelector('input')?.focus();
                              } else if (e.key === 'ArrowLeft') {
                                e.preventDefault();
                                e.target.parentElement.previousElementSibling?.querySelector('input')?.focus();
                              } else if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                const currentRow = e.target.closest('tr');
                                const prevRow = currentRow?.previousElementSibling;
                                prevRow?.querySelector('td:nth-child(2) input')?.focus();
                              } else if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                const currentRow = e.target.closest('tr');
                                const nextRow = currentRow?.nextElementSibling;
                                nextRow?.querySelector('td:nth-child(2) input')?.focus();
                              }
                            }}
                            style={{ width: '100%', padding: '6px', textAlign: 'center', border: '1px solid #ccc', borderRadius: '4px', fontSize: '0.9rem' }}
                          />
                        </td>
                        <td style={{ padding: '6px' }}>
                          <input
                            type="number"
                            value={profitSheet.Boy[size]?.rs ?? 0}
                            onChange={(e) => handleProfitSheetChange('Boy', size, 'rs', e.target.value)}
                            onWheel={(e) => e.target.blur()}
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowRight' || e.key === 'Enter') {
                                e.preventDefault();
                                const currentRow = e.target.closest('tr');
                                const nextRow = currentRow?.nextElementSibling;
                                nextRow?.querySelector('td:nth-child(2) input')?.focus();
                              } else if (e.key === 'ArrowLeft') {
                                e.preventDefault();
                                e.target.parentElement.previousElementSibling?.querySelector('input')?.focus();
                              } else if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                const currentRow = e.target.closest('tr');
                                const prevRow = currentRow?.previousElementSibling;
                                prevRow?.querySelector('td:nth-child(3) input')?.focus();
                              } else if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                const currentRow = e.target.closest('tr');
                                const nextRow = currentRow?.nextElementSibling;
                                nextRow?.querySelector('td:nth-child(3) input')?.focus();
                              }
                            }}
                            style={{ width: '100%', padding: '6px', textAlign: 'center', border: '1px solid #ccc', borderRadius: '4px', fontSize: '0.9rem' }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ flex: 1 }}>
                <h4 style={{ fontSize: '1rem', marginBottom: '12px', color: '#333', fontWeight: '600' }}>Girl Sizes</h4>
                <table style={{ width: '100%', fontSize: '0.9rem', borderCollapse: 'collapse', border: '1px solid #e0e0e0' }}>
                  <thead>
                    <tr style={{ background: '#f5f5f5', borderBottom: '2px solid #ddd' }}>
                      <th style={{ padding: '10px', textAlign: 'left', fontWeight: '600' }}>Size</th>
                      <th style={{ padding: '10px', textAlign: 'center', fontWeight: '600' }}>% Margin</th>
                      <th style={{ padding: '10px', textAlign: 'center', fontWeight: '600' }}>+ RS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.keys(profitSheet.Girl || {}).map(size => (
                      <tr key={size} style={{ borderBottom: '1px solid #e8e8e8' }}>
                        <td style={{ padding: '8px', fontWeight: '600', color: '#555' }}>{size}</td>
                        <td style={{ padding: '6px' }}>
                          <input
                            type="number"
                            value={profitSheet.Girl[size]?.percent ?? 0}
                            onChange={(e) => handleProfitSheetChange('Girl', size, 'percent', e.target.value)}
                            onWheel={(e) => e.target.blur()}
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowRight' || e.key === 'Enter') {
                                e.preventDefault();
                                e.target.parentElement.nextElementSibling?.querySelector('input')?.focus();
                              } else if (e.key === 'ArrowLeft') {
                                e.preventDefault();
                                e.target.parentElement.previousElementSibling?.querySelector('input')?.focus();
                              } else if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                const currentRow = e.target.closest('tr');
                                const prevRow = currentRow?.previousElementSibling;
                                prevRow?.querySelector('td:nth-child(2) input')?.focus();
                              } else if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                const currentRow = e.target.closest('tr');
                                const nextRow = currentRow?.nextElementSibling;
                                nextRow?.querySelector('td:nth-child(2) input')?.focus();
                              }
                            }}
                            style={{ width: '100%', padding: '6px', textAlign: 'center', border: '1px solid #ccc', borderRadius: '4px', fontSize: '0.9rem' }}
                          />
                        </td>
                        <td style={{ padding: '6px' }}>
                          <input
                            type="number"
                            value={profitSheet.Girl[size]?.rs ?? 0}
                            onChange={(e) => handleProfitSheetChange('Girl', size, 'rs', e.target.value)}
                            onWheel={(e) => e.target.blur()}
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowRight' || e.key === 'Enter') {
                                e.preventDefault();
                                const currentRow = e.target.closest('tr');
                                const nextRow = currentRow?.nextElementSibling;
                                nextRow?.querySelector('td:nth-child(2) input')?.focus();
                              } else if (e.key === 'ArrowLeft') {
                                e.preventDefault();
                                e.target.parentElement.previousElementSibling?.querySelector('input')?.focus();
                              } else if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                const currentRow = e.target.closest('tr');
                                const prevRow = currentRow?.previousElementSibling;
                                prevRow?.querySelector('td:nth-child(3) input')?.focus();
                              } else if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                const currentRow = e.target.closest('tr');
                                const nextRow = currentRow?.nextElementSibling;
                                nextRow?.querySelector('td:nth-child(3) input')?.focus();
                              }
                            }}
                            style={{ width: '100%', padding: '6px', textAlign: 'center', border: '1px solid #ccc', borderRadius: '4px', fontSize: '0.9rem' }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            
            <div style={{ background: '#f9f9f9', padding: '12px', borderRadius: '6px', marginBottom: '16px' }}>
              <p style={{ fontSize: '0.85rem', color: '#666', margin: 0 }}>
                💡 These are the default profit margins for each size. When you change category/size range, the form will auto-populate margins from this sheet.
              </p>
            </div>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.9rem', color: profitSheetStatus.includes('✅') ? '#4caf50' : profitSheetStatus.includes('❌') ? '#f44336' : '#666', fontWeight: '500' }}>
                {profitSheetStatus}
              </span>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button 
                  onClick={() => setShowProfitSheet(false)} 
                  className="btn btn-secondary"
                  style={{ padding: '10px 20px' }}
                >
                  Close
                </button>
                <button 
                  onClick={() => {
                    handleSaveProfitSheet();
                    setShowProfitSheet(false);
                  }} 
                  className="btn btn-primary"
                  style={{ padding: '10px 20px' }}
                >
                  💾 Save Profit Sheet
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default NewItemForm;
