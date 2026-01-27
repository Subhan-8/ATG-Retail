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
      '20-22-24': ['20', '22', '24']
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
  };

  const [category, setCategory] = useState('Boy');
  const [sizeRange, setSizeRange] = useState('S-M-L');
  const [sizes, setSizes] = useState(['S', 'M', 'L']);
  const [packingQuantity, setPackingQuantity] = useState(6);
  
  // Update sizes when category or range changes
  useEffect(() => {
    if (SIZE_CONFIG[category] && SIZE_CONFIG[category][sizeRange]) {
      setSizes(SIZE_CONFIG[category][sizeRange]);
      // Reset rate fields when sizes change
      setSaleRates({});
    } else {
      // Fallback if range doesn't exist in new category
      const firstRange = Object.keys(SIZE_CONFIG[category])[0];
      setSizeRange(firstRange);
      setSizes(SIZE_CONFIG[category][firstRange]);
    }
  }, [category, sizeRange]);

  const [itemNo, setItemNo] = useState('Loading...');
  const [description, setDescription] = useState('');
  const [purchaseRate, setPurchaseRate] = useState('');
  const [saleRates, setSaleRates] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const fileInputRef = React.useRef(null);

  // Load next item number on mount
  useEffect(() => {
    loadNextItemNo();
  }, []);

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

  const getGeneratedVariants = () => {
    const variants = [];
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    let globalIndex = 0;

    // Calculate how many items per size to approximate the packing quantity
    // E.g. Pack 6, Sizes 3 (S,M,L) -> 2 items are S, 2 items are M, 2 items are L
    const perSize = Math.floor(packingQuantity / (sizes.length || 1));

    sizes.forEach(size => {
      for (let i = 0; i < perSize; i++) {
        const letter = letters[globalIndex] || '?';
        // Naming Format: "20 Cotton Suit A"
        const name = `${size} ${description || 'DESC'} ${letter}`;
        
        variants.push({
          size,
          id: `${size}-${i}`,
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
    setDescription('');
    setPurchaseRate('');
    setSaleRates({});
    setPhotoFile(null);
    setPhotoPreview(null);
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
                </select>
              </div>
              <div className="form-group span-half">
                <label>Size Range</label>
                <select 
                  value={sizeRange} 
                  onChange={(e) => setSizeRange(e.target.value)}
                  className="form-input"
                >
                  {SIZE_CONFIG[category] && Object.keys(SIZE_CONFIG[category]).map(range => (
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
                  {PACKING_OPTIONS.map(qty => (
                    <option key={qty} value={qty}>{qty}</option>
                  ))}
                </select>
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

              {/* MOVED: Sale Rates here for better visibility */}
              <div className="form-group span-full">
                <label>Description</label>
                <input 
                  type="text" 
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Enter product name (e.g. Cotton Suit)..."
                  className="form-input"
                  required
                />
              </div>

              <div className="form-group span-full">
                <label>Sale Rates (PKR)</label>
                <div className="sale-rates-compact" style={{ display: 'flex', gap: '8px' }}>
                  {sizes.map(size => (
                    <div key={size} style={{ flex: 1 }}>
                      <input 
                        type="text" 
                        inputMode="numeric"
                        value={saleRates[size] || ''}
                        onChange={(e) => handleSaleRateChange(size, e.target.value.replace(/\D/g, ''))}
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
    </div>
  );
}

export default NewItemForm;
