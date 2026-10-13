import React, { useState, useEffect } from 'react';
import './NewItemForm.css';

const { ipcRenderer } = window.require('electron');

function NewItemForm({ editItemData, onClearEdit, isActive }) {
  const PACKING_OPTIONS = [1, 3, 4, 6, 8];
  const SIZE_CONFIG = {
    'Boy': {
      'Zero': ['Zero'],
      '1-2': ['1', '2'],
      '2-3': ['2', '3'],
      '1-2-3': ['1', '2', '3'],
      'S-M-L': ['S', 'M', 'L'],
      'S-M': ['S', 'M'],
      'M-L': ['M', 'L'],
      'M-L-XL': ['M', 'L', 'XL'],
      '20-22': ['20', '22'],
      '20-22-24': ['20', '22', '24']

    },
    'Girl': {
      'Zero': ['Zero'],
      '1-2': ['1', '2'],
      '2-3': ['2', '3'],
      '1-2-3': ['1', '2', '3'],
      '18-20-22': ['18', '20', '22'],
      '20-22-24': ['20', '22', '24'],
      '24-26-28': ['24', '26', '28'],
      '30-32-34': ['30', '32', '34']
    },
    'New Born': {
      'New Born': ['0']
    },
    'SALE': {
      'S-M-L': ['S', 'M', 'L']
    },
    'Kurta': {
      '1-2': ['1', '2'],
      '14-16-18': ['14', '16', '18'],
      '20-22-24': ['20', '22', '24'],
      '26-28-30': ['26', '28', '30'],
      '32-34-36': ['32', '34', '36']
    }
  };

  const VARIANT_SETS = {
    'AB': ['A', 'B'],
    'ABC': ['A', 'B', 'C'],
    'A-D': ['A', 'B', 'C', 'D'],
    'A-F': ['A', 'B', 'C', 'D', 'E', 'F'],
    'A-H': ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
  };

  const [itemType, setItemType] = useState('F/S'); // New state for Type
  const [category, setCategory] = useState('Boy');
  const [sizeRange, setSizeRange] = useState('S-M-L');
  const [sizes, setSizes] = useState(['S', 'M', 'L']);
  const [packingQuantity, setPackingQuantity] = useState(6);
  const [variantType, setVariantType] = useState('A-F');
  const [itemNo, setItemNo] = useState('Loading...');
  const [description, setDescription] = useState('');
  const [purchaseRate, setPurchaseRate] = useState('');
  const [saleRates, setSaleRates] = useState({});
  const [webRates, setWebRates] = useState({});
  const [webDiscountPercent, setWebDiscountPercent] = useState('');
  const [variantOverrideRates, setVariantOverrideRates] = useState({});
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
  const [showCompanySheet, setShowCompanySheet] = useState(false);
  const [companies, setCompanies] = useState([]);
  const [selectedCompany, setSelectedCompany] = useState('');
  const [newCompanyName, setNewCompanyName] = useState('');
  const [isManualMode, setIsManualMode] = useState(false); // New state for Manual Mode
  const [isLegacyMode, setIsLegacyMode] = useState(false); // Legacy Alphanumeric Mode
  const [legacySize, setLegacySize] = useState('M');
  const [itemName, setItemName] = useState(''); // Website item name override
  const [isLive, setIsLive] = useState(false); // Make live on website
  const [isTogglingLive, setIsTogglingLive] = useState(false);
  const [variantPhotos, setVariantPhotos] = useState({}); // { [letter]: { file, preview, path } }
  // Extra photos & videos shown after the main photo on the website (product_media table).
  // Items: { key, id? (saved), kind: 'image'|'video', preview, file? (new), name?, onWebsite? }
  const [gallery, setGallery] = useState([]);
  const galleryInputRef = React.useRef(null);
  const networkModeRef = React.useRef('server');
  const fileInputRef = React.useRef(null);
  const variantFileInputRef = React.useRef(null);
  const activeVariantLetterRef = React.useRef(null);
  const inputRefs = React.useRef({}); // Combined refs for navigation
  const companyDropdownRef = React.useRef(null);
  const newCompanyInputRef = React.useRef(null);
  const [isEditing, setIsEditing] = useState(false);

  // Get all unique sizes across all categories for legacy dropdown
  const allAvailableSizes = Array.from(new Set(
    Object.values(SIZE_CONFIG).flatMap(cat => Object.values(cat).flat())
  )).sort();

  // Update sizes when category or range changes
  useEffect(() => {
    // Enforce SALE rules: only packing 6 and size range S-M-L
    if (category === 'SALE') {
      if (packingQuantity !== 6) setPackingQuantity(6);
      if (sizeRange !== 'S-M-L') setSizeRange('S-M-L');
      // continue to apply sizes below
    }

    // Enforce packing 1 rules: must set size to zero
    if (packingQuantity === 1) {
      if (!SIZE_CONFIG[category] || !SIZE_CONFIG[category]['Zero']) {
        setCategory('Boy');
      }
      if (sizeRange !== 'Zero') {
        setSizeRange('Zero');
        return;
      }
    }

    // Enforce packing 3 rules: only ranges with 3 sizes
    if (packingQuantity === 3) {
      const allowed3 = Object.keys(SIZE_CONFIG[category] || {}).filter(r => SIZE_CONFIG[category][r].length === 3);
      if (allowed3.length === 0) {
        setCategory('Boy');
        setSizeRange('S-M-L');
        return;
      } else if (!allowed3.includes(sizeRange)) {
        setSizeRange(allowed3[0]);
        return;
      }
      if (variantType !== 'ABC') {
        setVariantType('ABC');
      }
    }

    // If packing changes to 4/8, enforce specific ranges
    if (packingQuantity === 4 || packingQuantity === 8) {
      const allowed = ['Zero', '1-2', '2-3', 'S-M', 'M-L', '20-22'];
      if (!allowed.includes(sizeRange)) {
        // Find if current category has any of these. If not, switch to Boy.
        const hasMatch = Object.keys(SIZE_CONFIG[category]).some(r => allowed.includes(r));

        if (hasMatch) {
          const firstMatched = Object.keys(SIZE_CONFIG[category]).find(r => allowed.includes(r));
          setSizeRange(firstMatched);
        } else {
          setCategory('Boy');
          setSizeRange('Zero');
        }
        return;
      }
    }

    if (SIZE_CONFIG[category] && SIZE_CONFIG[category][sizeRange]) {
      const newSizes = SIZE_CONFIG[category][sizeRange];
      setSizes(newSizes);
      // Reset rate fields when sizes change, unless we are editing an item
      if (!isEditing) {
        setSaleRates({});
        setWebRates({});
      }

      // Set margin percentages from profit sheet (or fallback to default)
      const defaultMargins = {};
      newSizes.forEach(size => {
        // Determine profit sheet category to pull from
        let sheetCategory = category;
        if (category === 'Boy' && sizeRange === 'M-L-XL') {
          sheetCategory = 'MLXL';
        }

        // Pull from profit sheet if available
        if (profitSheet[sheetCategory] && profitSheet[sheetCategory][size]) {
          defaultMargins[size] = profitSheet[sheetCategory][size].percent || 0;
        } else {
          // Fallback to hardcoded defaults if profit sheet not loaded yet
          if (sheetCategory === 'MLXL') {
            if (size === 'M') defaultMargins[size] = 10;
            else if (size === 'L') defaultMargins[size] = 20;
            else if (size === 'XL') defaultMargins[size] = 30;
            else defaultMargins[size] = 20;
          } else if (size === 'Zero' || size === '1' || size === 'S' || size === '18' || size === '24' || size === '30') {
            defaultMargins[size] = 10;
          } else if (size === '2' || size === 'M' || size === '26' || size === '32') {
            defaultMargins[size] = 20;
          } else if (size === '3' || size === 'L' || size === '28' || size === '34') {
            defaultMargins[size] = 30;
          } else if (size === 'XL') {
            defaultMargins[size] = 40;
          } else if (size === '20') {
            defaultMargins[size] = category === 'Boy' ? 10 : 20;
          } else if (size === '22') {
            defaultMargins[size] = category === 'Boy' ? 20 : 30;
          } else if (size === '24') {
            defaultMargins[size] = category === 'Boy' ? 30 : 10;
          } else if (category === 'Kurta') {
            const s = parseInt(size);
            if ([14, 20, 26, 32].includes(s)) defaultMargins[size] = 10;
            else if ([16, 22, 28, 34].includes(s)) defaultMargins[size] = 20;
            else if ([18, 24, 30, 36].includes(s)) defaultMargins[size] = 30;
            else defaultMargins[size] = 20;
          } else {
            defaultMargins[size] = 20;
          }
        }
      });
      setMarginPercentages(defaultMargins);
    } else {
      // Fallback if range doesn't exist in new category
      if (packingQuantity === 1) {
        setSizeRange('Zero');
        setSizes(SIZE_CONFIG[category]?.['Zero'] || ['Zero']);
      } else if (packingQuantity === 3) {
        const allowed3 = Object.keys(SIZE_CONFIG[category] || {}).filter(r => SIZE_CONFIG[category][r].length === 3);
        const targetRange = allowed3[0] || 'S-M-L';
        setSizeRange(targetRange);
        setSizes(SIZE_CONFIG[category]?.[targetRange] || ['S', 'M', 'L']);
      } else {
        const firstRange = Object.keys(SIZE_CONFIG[category])[0];
        setSizeRange(firstRange);
        setSizes(SIZE_CONFIG[category][firstRange]);
      }
    }
  }, [category, sizeRange, packingQuantity, profitSheet, isEditing]); // Added profitSheet, isEditing dep

  const handleVariantTypeChange = (newType) => {
    setVariantType(newType);
    const setSize = VARIANT_SETS[newType].length;
    // Suggest a standard packing that matches the variant count
    if ([4, 6, 8].includes(setSize)) {
      setPackingQuantity(setSize);
    }
  };

  // Suggest packing quantity when variant type changes, but don't lock it
  useEffect(() => {
    if (category === 'SALE' || category === 'New Born' || packingQuantity === 1) return;

    if (packingQuantity === 3) {
      if (variantType !== 'ABC') setVariantType('ABC');
      return;
    }

    // Enforce ABC or AB for Kurta
    if (category === 'Kurta') {
      if (sizeRange === '1-2') {
        if (variantType !== 'AB') setVariantType('AB');
      } else {
        if (variantType !== 'ABC') setVariantType('ABC');
      }
    }

    // Always default back to A-F unless it's Kurta/SALE/New Born 
    // This is handled in handleReset and loadDetails, but keep sanity check?
  }, [variantType, category, sizeRange, packingQuantity]);

  // Load next item number on mount
  useEffect(() => {
    if (!editItemData) {
      loadNextItemNo();
    }
    loadProfitSheet();
    loadCompanies();
  }, []);

  // Set first company as default when companies load (only on initial mount, not in edit mode)
  useEffect(() => {
    if (!editItemData && companies.length > 0 && !selectedCompany) {
      setSelectedCompany(companies[0]);
    }
  }, [companies, editItemData, selectedCompany]);

  // Auto-focus on company dropdown when form loads (not in edit mode)
  useEffect(() => {
    if (!editItemData && !showCompanySheet && companyDropdownRef.current) {
      setTimeout(() => {
        companyDropdownRef.current?.focus();
      }, 200);
    }
  }, [editItemData, companies, showCompanySheet]);

  // Auto-focus on company name input when company sheet opens
  useEffect(() => {
    if (showCompanySheet && newCompanyInputRef.current) {
      setTimeout(() => {
        newCompanyInputRef.current?.focus();
      }, 100);
    }
  }, [showCompanySheet]);

  // Handle Edit Data Population
  useEffect(() => {
    if (editItemData) {
      setIsEditing(true);
      setItemNo(editItemData.item_no);
      setDescription(editItemData.description);
      setItemName(editItemData.item_name || '');
      setIsLive(Boolean(editItemData.is_live));
      setPackingQuantity(editItemData.packing_quantity);
      setSizeRange(editItemData.size_range || editItemData.sizing || 'S-M-L');
      setPurchaseRate(editItemData.purchase_rate.toString());

      // Parse Category/Type
      if (editItemData.category === 'SALE') {
        setCategory('SALE');
        setItemType('F/S');
      } else {
        // Multi-word categories (e.g. "New Born") must be matched BEFORE splitting by space.
        const KNOWN_MULTI_WORD_CATEGORIES = ['New Born'];
        const rawCat = editItemData.category || 'Boy F/S';
        const foundMultiWord = KNOWN_MULTI_WORD_CATEGORIES.find(mc => rawCat.startsWith(mc));

        if (foundMultiWord) {
          setCategory(foundMultiWord);
          // The type comes after the category name, e.g. "New Born F/S" -> "F/S"
          const typeStr = rawCat.slice(foundMultiWord.length).trim();
          setItemType(typeStr || 'F/S');
        } else {
          const parts = rawCat.split(' ');
          if (parts.length >= 2) {
            setCategory(parts[0]);
            setItemType(parts[1]);
          } else {
            setCategory(rawCat);
          }
        }
      }

      // Fetch Details (Variants & Photo)
      const loadDetails = async () => {
        const details = await ipcRenderer.invoke('get-product-details', editItemData.id);

        if (details.itemName) {
          setItemName(details.itemName);
        }

        if (details.isLive !== undefined) {
          setIsLive(Boolean(details.isLive));
        }

        if (details.image) {
          setPhotoPreview(details.image);
          // We don't set photoFile as it's existing on server
        }

        if (details.variants && details.variants.length > 0) {
          // Populate Sale Rates map and Variant Photos
          const map = {};
          const webMap = {};
          const overrides = {};
          const loadedVariantPhotos = {};
          details.variants.forEach(v => {
            map[v.size] = String(v.sale_rate || '');
            if (v.web_price !== null && v.web_price !== undefined) {
              webMap[v.size] = String(v.web_price);
            } else if (v.sale_rate) {
              webMap[v.size] = String(v.sale_rate);
            }
            const vKey = v.item_no_suffix || v.label || '';
            if (vKey) {
              overrides[vKey] = String(v.sale_rate || '');
            }
            if (v.photo && (v.label || v.item_no_suffix)) {
              loadedVariantPhotos[v.label || v.item_no_suffix] = {
                file: null,
                preview: v.photo,
                path: v.photo_path
              };
            }
          });
          setSaleRates(map);
          setWebRates(webMap);
          setVariantOverrideRates(overrides);
          setVariantPhotos(loadedVariantPhotos);

          // Detect Legacy status
          if (details.variants.length === 1 && (details.variants[0].item_code === editItemData.item_no || !details.variants[0].label)) {
            setIsLegacyMode(true);
            setLegacySize(details.variants[0].size);
          } else {
            setIsLegacyMode(false);
            // Detect variantType from existing suffixes
            const suffixes = details.variants.map(v => v.item_no_suffix || v.label || '');
            if (suffixes.some(s => ['F', 'E', 'D'].includes(s))) {
              setVariantType('A-F');
            } else if (suffixes.some(s => s === 'C')) {
              setVariantType('ABC');
            } else if (suffixes.some(s => s === 'A' || s === 'B')) {
              setVariantType('AB');
            }
          }
        }

        // Extra photos & videos
        try {
          const media = await ipcRenderer.invoke('get-product-media', editItemData.id);
          setGallery((media || []).map((m) => ({ key: `m${m.id}`, id: m.id, kind: m.kind, preview: m.preview, onWebsite: m.onWebsite })));
        } catch (_) {
          setGallery([]);
        }
      };
      loadDetails();

    } else {
      setIsEditing(false);
      setGallery([]);
      // Reset if we switched from edit to new (handled by onClearEdit usually unmounting or re-rendering)
      handleReset();
    }
  }, [editItemData]);

  // Sync selectedCompany with description when editing
  useEffect(() => {
    if (editItemData && description) {
      // Check if description starts with any company name
      const matchingCompany = companies.find(comp => description.startsWith(comp));
      if (matchingCompany) {
        setSelectedCompany(matchingCompany);
      } else {
        setSelectedCompany('');
      }
    }
  }, [editItemData, description, companies]);

  // If category is SALE, set default sale rates for S/M/L
  useEffect(() => {
    if (category === 'SALE') {
      setSaleRates({ S: '400', M: '450', L: '500' });
      // Set conservative/default margins (not used for SALE auto calc)
      setMarginPercentages({ S: 0, M: 0, L: 0 });
    }
  }, [category, sizes]);

  const loadCompanies = async () => {
    try {
      const list = await ipcRenderer.invoke('get-companies');
      setCompanies(list || []);
    } catch (error) {
      console.error('Failed to load companies:', error);
    }
  };

  const saveCompany = async () => {
    if (!newCompanyName.trim()) return;
    try {
      await ipcRenderer.invoke('save-company', newCompanyName.trim());
      setNewCompanyName('');
      await loadCompanies();
    } catch (error) {
      console.error('Error saving company:', error);
    }
  };

  const deleteCompany = async (companyName) => {
    try {
      await ipcRenderer.invoke('delete-company', companyName);
      await loadCompanies();
    } catch (error) {
      console.error('Error deleting company:', error);
    }
  };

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
      const map = { Boy: {}, Girl: {}, 'New Born': {}, Kurta: {}, MLXL: {} };

      // Load saved values
      rows.forEach(r => {
        if (!map[r.category]) map[r.category] = {};
        // Skip XL in Boy as it's now handled by MLXL section
        if (r.category === 'Boy' && r.size === 'XL') return;
        map[r.category][r.size] = { percent: r.percent, rs: r.rs };
      });

      // Explicitly ensure Boy doesn't have XL if it somehow got there
      if (map.Boy) delete map.Boy.XL;

      // Define all sizes and populate with defaults from current code logic
      const boySizes = ['Zero', '1', '2', '3', 'S', 'M', 'L', '20', '22', '24'];
      const mlxlSizes = ['M', 'L', 'XL'];
      const girlSizes = ['Zero', '1', '2', '3', '18', '20', '22', '24', '26', '28', '30', '32', '34'];
      const kurtaSizes = ['14', '16', '18', '20', '22', '24', '26', '28', '30', '32', '34', '36'];
      const newbornSizes = ['0'];

      boySizes.forEach(size => {
        if (!map.Boy[size]) {
          // Apply same logic as in useEffect for default margins
          let defaultPercent = 20;
          if (size === 'Zero' || size === '1' || size === 'S') defaultPercent = 10;
          else if (size === '2' || size === 'M') defaultPercent = 20;
          else if (size === '20') defaultPercent = 10;
          else if (size === '22') defaultPercent = 20;
          else if (size === '24') defaultPercent = 30;
          map.Boy[size] = { percent: defaultPercent, rs: 0 };
        }
      });

      mlxlSizes.forEach(size => {
        if (!map.MLXL[size]) {
          let defaultPercent = 20;
          if (size === 'M') defaultPercent = 10;
          else if (size === 'L') defaultPercent = 20;
          else if (size === 'XL') defaultPercent = 30;
          map.MLXL[size] = { percent: defaultPercent, rs: 0 };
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

      kurtaSizes.forEach(size => {
        if (!map.Kurta[size]) {
          let defaultPercent = 20;
          const s = parseInt(size);
          // Set margins based on position in 3-size range (10, 20, 30)
          if ([14, 20, 26, 32].includes(s)) defaultPercent = 10;
          else if ([16, 22, 28, 34].includes(s)) defaultPercent = 20;
          else if ([18, 24, 30, 36].includes(s)) defaultPercent = 30;
          map.Kurta[size] = { percent: defaultPercent, rs: 0 };
        }
      });

      newbornSizes.forEach(size => {
        if (!map['New Born'][size]) {
          map['New Born'][size] = { percent: 10, rs: 0 };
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

    // Special-case packing 1: exactly 1 variant, size Zero, no suffix letter
    if (packingQuantity === 1) {
      const singleSize = sizes[0] || 'Zero';
      return [
        {
          size: singleSize,
          id: `${singleSize}-0`,
          value: `${singleSize}+ ${description || 'DESC'} ${itemType} ${sizeRange} ${category}`,
          letter: '',
          itemNoSuffix: '',
          itemCode: itemNo
        }
      ];
    }

    // Special-case New Born category: exactly 1 variant, no suffix letter
    if (category === 'New Born') {
      return [
        { size: '0', id: `0-0`, value: `${sizes[0]}+ ${description || 'DESC'} ${itemType} ${sizeRange} ${category}`, letter: '', itemNoSuffix: '', itemCode: itemNo }
      ];
    }

    // Special-case Legacy Mode: exactly 1 variant with the explicit code provided
    if (isLegacyMode) {
      return [
        {
          size: legacySize,
          id: `legacy-0`,
          // Standard Format: "20+ Description SizeRange Category"
          value: `${legacySize}+ ${description || 'DESC'} ${itemType} ${sizeRange} ${category}`,
          letter: '',
          itemNoSuffix: '',
          itemCode: itemNo // Use full code provided by user
        }
      ];
    }

    const variants = [];
    const letters = VARIANT_SETS[variantType] || VARIANT_SETS['A-F'];
    const totalToGenerate = letters.length;
    let globalIndex = 0;

    const numSizes = sizes.length || 1;
    const basePerSize = Math.floor(totalToGenerate / numSizes);
    const remainder = totalToGenerate % numSizes;

    sizes.forEach((size, index) => {
      const countForThisSize = basePerSize + (index < remainder ? 1 : 0);

      for (let i = 0; i < countForThisSize; i++) {
        const letter = letters[globalIndex] || '?';
        // Naming Format: "20+F/S Boy 20-22 Cotton Suit A"
        const name = `${size}+ ${description || 'DESC'} ${itemType} ${sizeRange} ${category} ${letter}`;

        variants.push({
          size,
          id: `${size}-${letter}-${globalIndex}`,
          value: name,
          letter,
          itemNoSuffix: letter
        });

        globalIndex++;
      }
    });
    return variants;
  };

  // Handle sale rate changes for each size (by default, web rate syncs unless overridden)
  const handleSaleRateChange = (size, value) => {
    setSaleRates(prev => {
      const prevVal = prev[size] || '';
      const next = { ...prev, [size]: value };
      // By default web rate is same as desktop rate if unchanged
      setWebRates(prevWeb => {
        const currentWeb = prevWeb[size];
        if (currentWeb === undefined || currentWeb === '' || currentWeb === prevVal) {
          return { ...prevWeb, [size]: value };
        }
        return prevWeb;
      });
      return next;
    });

    // Clear overrides for any variant belonging to this size so they sync up
    const variantsInSize = getGeneratedVariants().filter(v => v.size === size);
    setVariantOverrideRates(prev => {
      const copy = { ...prev };
      variantsInSize.forEach(v => {
        delete copy[v.letter];
      });
      return copy;
    });
  };

  // Handle explicit web price change for a size
  const handleWebRateChange = (size, value) => {
    setWebRates(prev => ({
      ...prev,
      [size]: value
    }));
  };

  // Apply quick discount percentage to web prices
  const handleApplyWebDiscount = (percentVal) => {
    const p = parseFloat(percentVal);
    if (isNaN(p) || p < 0 || p > 100) return;
    const newWeb = {};
    sizes.forEach(size => {
      const base = parseFloat(saleRates[size]) || 0;
      if (base > 0) {
        newWeb[size] = String(Math.round(base * (1 - p / 100)));
      }
    });
    if (isLegacyMode && saleRates[legacySize]) {
      const base = parseFloat(saleRates[legacySize]) || 0;
      if (base > 0) {
        newWeb[legacySize] = String(Math.round(base * (1 - p / 100)));
      }
    }
    setWebRates(newWeb);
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
    if (isManualMode || isEditing) return; // Skip auto-calculation in manual mode or when editing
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
      let sheetCategory = category;
      if (category === 'Boy' && sizeRange === 'M-L-XL') {
        sheetCategory = 'MLXL';
      }

      let rsAddition = 0;
      if (profitSheet[sheetCategory] && profitSheet[sheetCategory][size]) {
        rsAddition = parseFloat(profitSheet[sheetCategory][size].rs || 0);
      }

      // Round to nearest 10
      const rounded = Math.round((calculated + rsAddition) / 10) * 10;
      newSaleRates[size] = String(rounded);
    });

    setSaleRates(newSaleRates);
  }, [purchaseRate, marginPercentages, sizes, category, profitSheet, isManualMode, isEditing]);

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

  // Variant photo upload helpers
  const triggerVariantUpload = (letter) => {
    activeVariantLetterRef.current = letter;
    if (variantFileInputRef.current) {
      variantFileInputRef.current.value = '';
      variantFileInputRef.current.click();
    }
  };

  const handleVariantPhotoUpload = (e) => {
    const file = e.target.files?.[0];
    const targetLetter = activeVariantLetterRef.current;
    if (file && targetLetter && file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setVariantPhotos(prev => ({
          ...prev,
          [targetLetter]: {
            file,
            preview: reader.result
          }
        }));
      };
      reader.onerror = () => {
        setSuccessMsg('❌ Error reading variant photo');
      };
      reader.readAsDataURL(file);
    } else if (file) {
      setSuccessMsg('❌ Please select an image file');
    }
  };

  const handleRemoveVariantPhoto = (letter) => {
    setVariantPhotos(prev => {
      const copy = { ...prev };
      delete copy[letter];
      return copy;
    });
  };

  // ── Extra photos & videos ──────────────────────────────────────────────
  const GALLERY_MAX = 20;
  const GALLERY_TYPES = {
    'image/jpeg': 'image', 'image/png': 'image', 'image/webp': 'image', 'image/gif': 'image',
    'video/mp4': 'video', 'video/quicktime': 'video', 'video/webm': 'video',
  };
  const GALLERY_LIMIT = { image: 15 * 1024 * 1024, video: 50 * 1024 * 1024 };

  // Client PCs send file contents (their paths mean nothing on the server PC)
  useEffect(() => {
    ipcRenderer.invoke('get-network-settings')
      .then((s) => { if (s && s.networkMode) networkModeRef.current = s.networkMode; })
      .catch(() => {});
  }, []);

  const handleGalleryAdd = (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    const problems = [];
    const added = [];
    for (const file of files) {
      const kind = GALLERY_TYPES[file.type];
      if (!kind) { problems.push(`${file.name}: use JPG, PNG, WEBP photos or MP4, MOV, WEBM videos`); continue; }
      if (file.size > GALLERY_LIMIT[kind]) {
        problems.push(`${file.name}: ${kind === 'video' ? 'videos must be under 50 MB' : 'photos must be under 15 MB'}`);
        continue;
      }
      added.push({ key: `n${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, kind, file, name: file.name, preview: URL.createObjectURL(file) });
    }
    setGallery((prev) => {
      const room = Math.max(0, GALLERY_MAX - prev.length);
      if (added.length > room) problems.push(`Only ${GALLERY_MAX} extra photos/videos per item`);
      added.slice(room).forEach((g) => URL.revokeObjectURL(g.preview));
      return [...prev, ...added.slice(0, room)];
    });
    if (problems.length) setSuccessMsg(`❌ ${problems.join(' · ')}`);
  };

  const handleGalleryRemove = (key) => {
    setGallery((prev) => {
      const gone = prev.find((g) => g.key === key);
      if (gone && gone.file) URL.revokeObjectURL(gone.preview);
      return prev.filter((g) => g.key !== key);
    });
  };

  const handleGalleryMove = (key, dir) => {
    setGallery((prev) => {
      const i = prev.findIndex((g) => g.key === key);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const copy = [...prev];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  };

  const readAsDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });

  /** Saves the gallery for a product (after the product itself is saved). Returns a note or ''. */
  const saveGallery = async (productId) => {
    if (!productId) return '';
    if (!isEditing && gallery.length === 0) return '';
    const items = [];
    for (const g of gallery) {
      if (g.id) items.push({ id: g.id });
      else if (g.file) {
        // Server PC: copy straight from disk (fast for big videos). Client PC: send the contents.
        if (networkModeRef.current !== 'client' && g.file.path) items.push({ sourcePath: g.file.path, name: g.name });
        else items.push({ data: await readAsDataUrl(g.file), name: g.name });
      }
    }
    const res = await ipcRenderer.invoke('save-product-media', { productId, items });
    if (!res || !res.success) return ` (photos/videos not saved: ${res?.error || 'unknown error'})`;
    if (res.errors && res.errors.length) return ` (${res.errors.length} file(s) skipped: ${res.errors.map((x) => `${x.name} — ${x.error}`).join('; ')})`;
    return gallery.length ? ` + ${gallery.length} photo/video${gallery.length === 1 ? '' : 's'}` : '';
  };

  // Toggle or make item live on website
  const handleToggleLive = async () => {
    const nextLiveState = !isLive;
    if (isEditing && editItemData?.id) {
      setIsTogglingLive(true);
      setSuccessMsg(nextLiveState ? '🌐 Publishing to website...' : 'Taking offline...');

      const effectivePhoto = photoPreview || variantPhotos['A']?.preview || Object.values(variantPhotos)[0]?.preview || null;
      const serializedVariantPhotos = {};
      Object.entries(variantPhotos).forEach(([letter, data]) => {
        if (data && data.preview) {
          serializedVariantPhotos[letter] = data.preview;
        }
      });

      try {
        const res = await ipcRenderer.invoke('make-product-live', {
          productId: editItemData.id,
          isLive: nextLiveState,
          itemName: itemName ? itemName.trim() : null,
          photoPreview: effectivePhoto,
          variantPhotos: serializedVariantPhotos
        });
        if (res && res.success) {
          setIsLive(nextLiveState);
          const web = res.web;
          if (!nextLiveState) {
            setSuccessMsg(web
              ? `Item #${itemNo} is now offline.`
              : `⚠️ Item #${itemNo} is marked offline here, but the website couldn't be reached. It will be taken off the website automatically when the connection is back.`);
          } else if (!web) {
            // Saved locally; the website update is queued (cloud_outbox) and retried every minute
            setSuccessMsg(`⚠️ Item #${itemNo} is marked LIVE, but the website couldn't be reached (no internet?). It will appear on the website automatically when the connection is back.`);
          } else if (web && web.published === false) {
            // Only variants with their own photo go to the website
            setSuccessMsg(`⚠️ Item #${itemNo} is marked live, but it is NOT on the website: none of its variants has its own photo. Add variant photos and save.`);
          } else if (web && web.photoVariants < web.variants) {
            setSuccessMsg(`🚀 Item #${itemNo} is LIVE with ${web.photoVariants} of ${web.variants} variants — variants without their own photo are not shown on the website.`);
          } else {
            setSuccessMsg(`🚀 Item #${itemNo} and photo are now LIVE on website!`);
          }
          setTimeout(() => setSuccessMsg(''), !web || web.published === false ? 9000 : 5000);
        } else {
          setSuccessMsg(`❌ Failed: ${res?.error || 'Could not update live status'}`);
          setTimeout(() => setSuccessMsg(''), 4000);
        }
      } catch (err) {
        setSuccessMsg(`❌ Error: ${err.message}`);
        setTimeout(() => setSuccessMsg(''), 4000);
      } finally {
        setIsTogglingLive(false);
      }
    } else {
      setIsLive(nextLiveState);
      if (nextLiveState) {
        setSuccessMsg('🌐 Item will be published LIVE when saved! Click "Save (Ctrl+S)" to create and upload.');
        setTimeout(() => setSuccessMsg(''), 4000);
      } else {
        setSuccessMsg('Item will be saved as local inventory only.');
        setTimeout(() => setSuccessMsg(''), 3000);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    // Check if all needed rates are filled
    const activeSizes = isLegacyMode ? [legacySize] : sizes;
    const allRatesFilled = activeSizes.every(size => saleRates[size]);

    if (!description || !purchaseRate || !allRatesFilled || !itemNo) {
      setSuccessMsg('❌ Please fill in all required fields (Item No/Code, Description, Rates)');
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
    const lowSaleRates = activeSizes.filter(size => parseFloat(saleRates[size]) < pRate);

    if (lowSaleRates.length > 0) {
      setSuccessMsg(`❌ Sale rate for size ${lowSaleRates.join(', ')} cannot be less than Purchase Rate`);
      setTimeout(() => setSuccessMsg(''), 5000);
      return;
    }

    setIsSubmitting(true);
    setSuccessMsg('Saving...');

    const generated = getGeneratedVariants();
    const variants = generated.map(g => {
      const vLetter = g.letter || (isLegacyMode ? 'Legacy' : 'A');
      const sizeDesktopRate = variantOverrideRates[g.letter] !== undefined ? variantOverrideRates[g.letter] : saleRates[g.size];
      const sizeWebRate = (webRates[g.size] !== undefined && webRates[g.size] !== '') ? webRates[g.size] : sizeDesktopRate;
      return {
        size: g.size,
        label: g.letter,
        value: g.value,
        saleRate: sizeDesktopRate,
        webPrice: sizeWebRate,
        itemCode: g.itemCode, // Passed for Legacy Mode
        photoPreview: variantPhotos[vLetter]?.preview || null
      };
    });

    // Combine Category and Type
    // If user selected "SALE", keep it as "SALE" (ignore type)
    // Otherwise combine: e.g. "Boy F/S"
    const fullCategory = category === 'SALE' ? 'SALE' : `${category} ${itemType}`;

    const serializedVariantPhotos = {};
    Object.entries(variantPhotos).forEach(([letter, data]) => {
      if (data && data.preview) {
        serializedVariantPhotos[letter] = data.preview;
      }
    });

    const effectivePhoto = photoPreview || variantPhotos['A']?.preview || Object.values(variantPhotos)[0]?.preview || null;

    const productData = {
      itemNo,
      itemName: itemName ? itemName.trim() : null,
      isLive,
      description,
      category: fullCategory,
      sizeRange,
      purchaseRate: Math.round(parseFloat(purchaseRate)),
      saleRates: Object.fromEntries(
        Object.entries(saleRates).map(([size, rate]) => [size, Math.round(parseFloat(rate) || 0)])
      ),
      webRates: Object.fromEntries(
        (isLegacyMode ? [legacySize] : sizes).map(size => [size, Math.round(parseFloat(webRates[size]) || parseFloat(saleRates[size]) || 0)])
      ),
      sizing: isLegacyMode ? legacySize : sizes.join(','),
      packingQuantity: isLegacyMode ? 1 : packingQuantity,
      variants,
      variantPhotos: serializedVariantPhotos,
      photoPreview: effectivePhoto
    };

    try {
      let result;
      if (isEditing) {
        // Update Logic
        let finalPhotoPath = editItemData.photo_path;

        // If new photo uploaded or selected, save it first
        if (effectivePhoto && typeof effectivePhoto === 'string' && effectivePhoto.startsWith('data:')) {
          const photoRes = await ipcRenderer.invoke('save-product-photo', {
            productId: editItemData.id,
            photoData: effectivePhoto // Base64
          });
          if (photoRes && photoRes.photoPath) {
            finalPhotoPath = photoRes.photoPath;
          }
        } else if (!effectivePhoto) {
          // Photo removed
          finalPhotoPath = null;
        }

        result = await ipcRenderer.invoke('update-item', {
          ...productData,
          id: editItemData.id,
          photoPath: finalPhotoPath
        });

        if (result.success) {
          const galleryNote = await saveGallery(editItemData.id);
          setSuccessMsg(`✅ Updated! Item No: ${itemNo}${galleryNote}`);
          setTimeout(() => setSuccessMsg(''), galleryNote.includes('not saved') || galleryNote.includes('skipped') ? 8000 : 3000);
          if (onClearEdit) onClearEdit();
          else handleReset();
        } else {
          setSuccessMsg(`❌ Error: ${result.error}`);
        }

      } else {
        // Create Logic
        result = await ipcRenderer.invoke('save-product', productData);

        if (result.success) {
          // Save photo if uploaded separately as fallback
          if (effectivePhoto && typeof effectivePhoto === 'string' && effectivePhoto.startsWith('data:')) {
            await ipcRenderer.invoke('save-product-photo', {
              productId: result.productId,
              photoData: effectivePhoto
            });
          }

          const galleryNote = await saveGallery(result.productId);
          setSuccessMsg(`✅ Saved! Item No: ${result.itemNo}${galleryNote}`);
          setTimeout(() => setSuccessMsg(''), galleryNote.includes('not saved') || galleryNote.includes('skipped') ? 8000 : 3000);
          handleReset();
        } else {
          setSuccessMsg(`❌ Error: ${result.error}`);
        }
      }
    } catch (err) {
      setSuccessMsg(`❌ Error: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    if (isEditing && onClearEdit) {
      onClearEdit(); // Return to New Item mode
      return;
    }

    // Keep category, sizeRange, packingQuantity, and selectedCompany from previous entry
    setDescription('');
    setItemName('');
    setIsLive(false);
    setVariantPhotos({});
    setGallery((prev) => {
      prev.forEach((g) => { if (g.file) URL.revokeObjectURL(g.preview); });
      return [];
    });
    // Keep selectedCompany as is - don't reset it
    setPurchaseRate('');
    setSaleRates({});
    setWebRates({});
    setWebDiscountPercent('');
    setVariantOverrideRates({});
    setPhotoFile(null);
    setPhotoPreview(null);
    setShowProfitSheet(false); // Close profit sheet on reset
    // User wants to STAY in legacy mode after saving
    // setIsLegacyMode(false); 
    // setLegacySize('M');

    // Always default back to A-F and packing 6 unless it's Kurta/SALE/New Born
    if (category !== 'Kurta' && category !== 'SALE' && category !== 'New Born') {
      setVariantType('A-F');
      setPackingQuantity(6);
    }
    if (isManualMode) {
      setItemNo(''); // stay empty in manual mode
    } else {
      loadNextItemNo();
    }
    // Focus Company dropdown after reset (or Item No in manual mode)
    setTimeout(() => {
      if (isManualMode && inputRefs.current.itemNo) {
        inputRefs.current.itemNo.focus();
      } else if (companyDropdownRef.current) {
        companyDropdownRef.current.focus();
      }
    }, 100);
  };

  // Improved Keyboard Navigation with Enter key
  const handleEnterKey = (e, nextFieldKey) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      // If passing a callback or a string key
      if (typeof nextFieldKey === 'function') {
        nextFieldKey();
      } else if (inputRefs.current[nextFieldKey]) {
        // Move focus to next field
        inputRefs.current[nextFieldKey].focus();

        // For selects, they automatically open with Alt+Down or Space, but focusing them is the first step
        // We can optionally trigger a click but standard behavior is usually best
      } else if (nextFieldKey && nextFieldKey.startsWith('saleRate')) {
        if (inputRefs.current[nextFieldKey]) inputRefs.current[nextFieldKey].focus();
      }
    }
  };

  // Add Keyboard Shortcut: Ctrl+S to save
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!isActive) return;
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
  }, [handleSubmit, showProfitSheet, isActive]);

  return (
    <div className="new-item-dashboard">
      <header className="dashboard-header">
        <h2 className="title">{isEditing ? `Edit Item: ${itemNo}` : 'New Stock Entry'}</h2>
        <div className="status-msg">
          {successMsg && <span className={successMsg.includes('Error') ? 'error' : 'success'}>{successMsg}</span>}
        </div>
        <div className="header-actions">
          {!isEditing && (
            <div style={{ display: 'flex', gap: '8px', marginRight: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  const newMode = !isManualMode;
                  setIsManualMode(newMode);
                  if (newMode) setItemNo('');
                  else loadNextItemNo();
                }}
                className={`btn sm ${isManualMode ? 'btn-primary' : 'btn-secondary'}`}
                style={{ backgroundColor: isManualMode ? '#f64e60' : undefined, color: isManualMode ? '#fff' : undefined }}
              >
                {isManualMode ? '⚙️ Manual Mode: ON' : '⚙️ Manual Mode'}
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => setShowProfitSheet(true)}
            className="btn btn-secondary sm"
            style={{ marginRight: '8px' }}
          >
            📊 Profit Sheet
          </button>
          <button
            type="button"
            onClick={() => setShowCompanySheet(true)}
            className="btn btn-secondary sm"
            style={{ marginRight: '8px' }}
          >
            🏢 Companies
          </button>
          <button type="button" onClick={handleReset} className="btn btn-secondary sm" disabled={isSubmitting}>
            {isEditing ? 'Cancel Edit' : 'Reset'}
          </button>
          <button type="button" onClick={handleSubmit} className="btn btn-primary sm" disabled={isSubmitting}>
            {isSubmitting ? (isEditing ? 'Updating...' : 'Saving...') : (isEditing ? 'Update (Ctrl+S)' : 'Save (Ctrl+S)')}
          </button>
        </div>
      </header>

      <div className="dashboard-grid">
        {/* LEFT: Data Entry Column */}
        <div className="dashboard-col inputs-col">
          {/* Card 1: Main Info */}
          <section className="dashboard-card main-info-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <h3 className="card-title" style={{ marginBottom: 0 }}>Basic Information</h3>
              <button
                type="button"
                onClick={() => {
                  const newMode = !isLegacyMode;
                  setIsLegacyMode(newMode);
                  if (newMode) {
                    setIsManualMode(true);
                    if (!isEditing) setItemNo('');
                  }
                }}
                className={`btn sm ${isLegacyMode ? 'btn-primary' : 'btn-secondary'}`}
                style={{
                  backgroundColor: isLegacyMode ? '#8950fc' : undefined,
                  color: isLegacyMode ? '#fff' : undefined,
                  padding: '2px 8px',
                  fontSize: '0.75rem'
                }}
              >
                {isLegacyMode ? '📜 Old Items: ON' : '📜 Old Items'}
              </button>
            </div>
            <div className="form-grid">
              {/* Category & Range Selection */}
              {/* Row 1: Item No & Packing Qty & Company */}
              <div className="form-group" style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: '100px 80px 1fr', gap: '8px' }}>
                <div style={{ visibility: isLegacyMode ? 'visible' : 'visible' }}>
                  <label>{isLegacyMode ? 'Full Code' : 'Item No'}</label>
                  <input
                    ref={el => inputRefs.current.itemNo = el}
                    type="text"
                    value={itemNo}
                    onChange={(e) => {
                      const val = e.target.value;
                      setItemNo(isLegacyMode ? val.toUpperCase() : val.replace(/\D/g, ''));
                    }}
                    onKeyDown={(e) => handleEnterKey(e, isLegacyMode ? 'legacySize' : 'packing')}
                    placeholder={isLegacyMode ? "446A0208" : "Auto"}
                    className="form-input"
                  />
                </div>
                {isLegacyMode ? (
                  <div>
                    <label>Size</label>
                    <select
                      ref={el => inputRefs.current.legacySize = el}
                      value={legacySize}
                      onChange={(e) => setLegacySize(e.target.value)}
                      onKeyDown={(e) => handleEnterKey(e, 'company')}
                      className="form-input"
                    >
                      {allAvailableSizes.map(s => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div style={{ display: isLegacyMode ? 'none' : 'block' }}>
                    <label>Packing Qty</label>
                    <select
                      ref={el => inputRefs.current.packing = el}
                      value={packingQuantity}
                      onChange={(e) => {
                        const newQty = parseInt(e.target.value);
                        setPackingQuantity(newQty);
                        if (newQty === 1) {
                          if (!SIZE_CONFIG[category] || !SIZE_CONFIG[category]['Zero']) setCategory('Boy');
                          setSizeRange('Zero');
                        } else if (newQty === 3) {
                          setVariantType('ABC');
                          const allowed3 = Object.keys(SIZE_CONFIG[category] || {}).filter(r => SIZE_CONFIG[category][r].length === 3);
                          if (!allowed3.includes(sizeRange)) {
                            if (allowed3.length > 0) setSizeRange(allowed3[0]);
                            else { setCategory('Boy'); setSizeRange('S-M-L'); }
                          }
                        } else if (newQty === 4) setVariantType('A-D');
                        else if (newQty === 6) setVariantType('A-F');
                        else if (newQty === 8) setVariantType('A-H');
                      }}
                      onKeyDown={(e) => handleEnterKey(e, 'company')}
                      className="form-input"
                    >
                      {PACKING_OPTIONS
                        .filter(qty => {
                          if (category === 'SALE') return qty === 6;
                          if (category === 'Kurta') return qty !== 1;
                          return true;
                        })
                        .map(qty => (
                          <option key={qty} value={qty}>{qty}</option>
                        ))}
                    </select>
                  </div>
                )}
                <div>
                  <label>Company</label>
                  <select
                    ref={el => {
                      inputRefs.current.company = el;
                      companyDropdownRef.current = el;
                    }}
                    value={selectedCompany}
                    onChange={(e) => setSelectedCompany(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (selectedCompany) {
                          setDescription(selectedCompany + ' ');
                        }
                        inputRefs.current.description?.focus();
                      }
                    }}
                    className="form-input"
                  >
                    {companies.map(comp => (
                      <option key={comp} value={comp}>{comp}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 2: Description (Full Width) */}
              <div className="form-group span-full">
                <label>Description</label>
                <input
                  ref={el => inputRefs.current.description = el}
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  onKeyDown={(e) => handleEnterKey(e, 'itemType')}
                  placeholder="Enter product name (e.g. Cotton Suit)..."
                  className="form-input"
                  required
                />
              </div>

              {/* Row 3: Type | Gender | Size Range */}
              <div className="form-group span-third">
                <label>Type</label>
                <select
                  ref={el => inputRefs.current.itemType = el}
                  value={itemType}
                  onChange={(e) => setItemType(e.target.value)}
                  onKeyDown={(e) => handleEnterKey(e, 'category')}
                  className="form-input"
                >
                  <option value="F/S">F/S</option>
                  <option value="H/S">H/S</option>
                  <option value="WTR">WTR</option>
                </select>
              </div>
              <div className="form-group span-third">
                <label>Gender/Cat</label>
                <select
                  ref={el => inputRefs.current.category = el}
                  value={category}
                  onChange={(e) => {
                    const newCat = e.target.value;
                    setCategory(newCat);
                    if (packingQuantity === 1 && (!SIZE_CONFIG[newCat] || !SIZE_CONFIG[newCat]['Zero'])) {
                      setPackingQuantity(3);
                    }
                  }}
                  onKeyDown={(e) => handleEnterKey(e, 'sizeRange')}
                  className="form-input"
                >
                  <option value="Boy">Boy</option>
                  <option value="Girl">Girl</option>
                  <option value="New Born">New Born</option>
                  <option value="Kurta">Kurta</option>
                  <option value="SALE">SALE</option>
                </select>
              </div>
              <div className="form-group span-third">
                <label>Size Range</label>
                <select
                  ref={el => inputRefs.current.sizeRange = el}
                  value={sizeRange}
                  onChange={(e) => setSizeRange(e.target.value)}
                  onKeyDown={(e) => handleEnterKey(e, 'purchaseRate')}
                  className="form-input"
                  style={{ minWidth: '60px' }}
                >
                  {SIZE_CONFIG[category] && Object.keys(SIZE_CONFIG[category])
                    .filter(range => {
                      if (packingQuantity === 1) return range === 'Zero';
                      if (packingQuantity === 3) return SIZE_CONFIG[category]?.[range]?.length === 3;
                      if (packingQuantity === 4 || packingQuantity === 8) return ['Zero', '1-2', '2-3', 'S-M', 'M-L', '20-22'].includes(range);
                      return true;
                    })
                    .map(range => (
                      <option key={range} value={range}>{range}</option>
                    ))}
                </select>
              </div>



              {/* Row 4: Purchase Rate (Smaller) */}
              {/* Row 4: Purchase Rate & Save Button (Stacked) | Photo (Right) */}
              <div className="form-group span-third" style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <div style={{ flex: 1 }}>
                  <label>Purchase Rate</label>
                  <input
                    ref={el => inputRefs.current.purchaseRate = el}
                    type="text"
                    inputMode="numeric"
                    value={purchaseRate}
                    onChange={(e) => setPurchaseRate(e.target.value.replace(/\D/g, ''))}
                    onKeyDown={(e) => {
                      if (isLegacyMode) handleEnterKey(e, 'saleRate0');
                      else handleEnterKey(e, isManualMode ? 'saleRate0' : 'saveButton');
                    }}
                    placeholder="0"
                    className="form-input purchase-rate-input"
                    required
                    style={{ height: '40px' }} // Restored height to avoid clipping
                  />
                </div>
                <button
                  ref={el => inputRefs.current.saveButton = el}
                  type="button"
                  onClick={handleSubmit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSubmit(e);
                    }
                  }}
                  className="btn btn-primary"
                  disabled={isSubmitting}
                  style={{ width: '100%', height: '32px', fontSize: '0.9rem', fontWeight: 'bold' }} // Smaller button
                >
                  {isSubmitting ? '...' : (isEditing ? 'UPDATE' : 'SAVE')}
                </button>
              </div>

              <div className="form-group span-half-right" style={{ gridColumn: 'span 4' }}>
                <div className="photo-upload-area" style={{ height: '100%', minHeight: '100px', borderRadius: '4px', border: '1px solid #7e8299', position: 'relative', background: '#f9f9f9', marginTop: '0' }}>
                  {photoPreview ? (
                    <div className="photo-preview-container" style={{ width: '100%', height: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                      <img
                        src={photoPreview}
                        alt="Product preview"
                        className="photo-preview"
                        onClick={() => setShowPhotoModal(true)}
                        style={{ cursor: 'pointer', maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                      />
                      <button
                        type="button"
                        onClick={handleRemovePhoto}
                        className="btn-remove-photo"
                        style={{
                          position: 'absolute',
                          top: '5px',
                          right: '5px',
                          width: '28px',
                          height: '28px',
                          fontSize: '1rem',
                          background: 'rgba(246, 78, 96, 0.8)',
                          boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ) : (
                    <label
                      className="photo-input-label"
                      style={{
                        border: 'none',
                        background: 'none',
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'row',
                        gap: '10px',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        margin: 0
                      }}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoUpload}
                        style={{ display: 'none' }}
                      />
                      <div className="upload-icon" style={{ fontSize: '1.2rem', marginBottom: 0 }}>📁</div>
                      <div className="upload-text" style={{ fontSize: '0.8rem' }}>Click to Upload Photo</div>
                    </label>
                  )}
                </div>
              </div>

<<<<<<< HEAD
              {/* Extra photos & videos (shown after the main photo on the website) - only when editing item */}
              {isEditing && (
                <div className="form-group span-full">
                  <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>More Photos &amp; Videos <span style={{ fontWeight: 400, color: '#7e8299' }}>({gallery.length}/{GALLERY_MAX})</span></span>
                    <span style={{ fontWeight: 400, fontSize: '0.72rem', color: '#7e8299' }}>Shown after the main photo on the website · videos up to 50 MB (MP4 best)</span>
                  </label>
                  <input
                    ref={galleryInputRef}
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm"
                    onChange={handleGalleryAdd}
                    style={{ display: 'none' }}
                  />
                  <div className="gallery-strip">
                    {gallery.map((g, i) => (
                      <div key={g.key} className="gallery-tile" title={g.name || (g.kind === 'video' ? 'Video' : 'Photo')}>
                        {g.kind === 'video' ? (
                          g.preview ? (
                            <video
                              src={g.preview}
                              muted
                              playsInline
                              preload="metadata"
                              onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
                              onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }}
                            />
                          ) : (
                            <div className="gallery-tile-empty">🎬</div>
                          )
                        ) : g.preview ? (
                          <img src={g.preview} alt="" />
                        ) : (
                          <div className="gallery-tile-empty">🖼️</div>
                        )}
                        {g.kind === 'video' && <span className="gallery-tile-badge">▶ Video</span>}
                        <button type="button" className="gallery-tile-remove" onClick={() => handleGalleryRemove(g.key)} title="Remove">✕</button>
                        <div className="gallery-tile-move">
                          <button type="button" disabled={i === 0} onClick={() => handleGalleryMove(g.key, -1)} title="Move left">◀</button>
                          <button type="button" disabled={i === gallery.length - 1} onClick={() => handleGalleryMove(g.key, 1)} title="Move right">▶</button>
                        </div>
                      </div>
                    ))}
                    {gallery.length < GALLERY_MAX && (
                      <button type="button" className="gallery-add" onClick={() => galleryInputRef.current && galleryInputRef.current.click()}>
                        <span style={{ fontSize: '1.2rem' }}>＋</span>
                        <span>Add photos / videos</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
=======
              {/* Extra photos & videos (shown after the main photo on the website) */}
              <div className="form-group span-full">
                <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>More Photos &amp; Videos <span style={{ fontWeight: 400, color: '#7e8299' }}>({gallery.length}/{GALLERY_MAX})</span></span>
                  <span style={{ fontWeight: 400, fontSize: '0.72rem', color: '#7e8299' }}>Shown after the main photo on the website · videos up to 50 MB (MP4 best)</span>
                </label>
                <input
                  ref={galleryInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm"
                  onChange={handleGalleryAdd}
                  style={{ display: 'none' }}
                />
                <div className="gallery-strip">
                  {gallery.map((g, i) => (
                    <div key={g.key} className="gallery-tile" title={g.name || (g.kind === 'video' ? 'Video' : 'Photo')}>
                      {g.kind === 'video' ? (
                        g.preview ? (
                          <video
                            src={g.preview}
                            muted
                            playsInline
                            preload="metadata"
                            onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
                            onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }}
                          />
                        ) : (
                          <div className="gallery-tile-empty">🎬</div>
                        )
                      ) : g.preview ? (
                        <img src={g.preview} alt="" />
                      ) : (
                        <div className="gallery-tile-empty">🖼️</div>
                      )}
                      {g.kind === 'video' && <span className="gallery-tile-badge">▶ Video</span>}
                      <button type="button" className="gallery-tile-remove" onClick={() => handleGalleryRemove(g.key)} title="Remove">✕</button>
                      <div className="gallery-tile-move">
                        <button type="button" disabled={i === 0} onClick={() => handleGalleryMove(g.key, -1)} title="Move left">◀</button>
                        <button type="button" disabled={i === gallery.length - 1} onClick={() => handleGalleryMove(g.key, 1)} title="Move right">▶</button>
                      </div>
                    </div>
                  ))}
                  {gallery.length < GALLERY_MAX && (
                    <button type="button" className="gallery-add" onClick={() => galleryInputRef.current && galleryInputRef.current.click()}>
                      <span style={{ fontSize: '1.2rem' }}>＋</span>
                      <span>Add photos / videos</span>
                    </button>
                  )}
                </div>
              </div>
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0

              <div className="form-group span-full">
                <label>Sale Rate (PKR)</label>
                <div className="sale-rates-compact" style={{ display: 'flex', gap: '6px' }}>
                  {isLegacyMode ? (
                    <div style={{ flex: 1 }}>
                      <input
                        ref={el => inputRefs.current.saleRate0 = el}
                        type="text"
                        inputMode="numeric"
                        value={saleRates[legacySize] || ''}
                        onChange={(e) => handleSaleRateChange(legacySize, e.target.value.replace(/\D/g, ''))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSubmit(e);
                          }
                        }}
                        placeholder={`Sale Rate for ${legacySize}`}
                        className="form-input center-text"
                        required
                      />
                    </div>
                  ) : (
                    sizes.map((size, index) => (
                      <div key={size} style={{ flex: 1 }}>
                        <input
                          ref={el => inputRefs.current[`saleRate${index}`] = el}
                          type="text"
                          inputMode="numeric"
                          value={saleRates[size] || ''}
                          onChange={(e) => handleSaleRateChange(size, e.target.value.replace(/\D/g, ''))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (index === sizes.length - 1) {
                                if (isManualMode && category !== 'SALE' && category !== 'New Born' && packingQuantity !== 1) {
                                  inputRefs.current.variantSet?.focus();
                                } else {
                                  handleSubmit(e);
                                }
                              } else {
                                const nextInput = inputRefs.current[`saleRate${index + 1}`];
                                if (nextInput) {
                                  nextInput.focus();
                                  nextInput.select();
                                }
                              }
                            }
                          }}
                          placeholder={size}
                          className="form-input center-text"
                          title={`Sale Rate for ${size}`}
                          required
                        />
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="form-group span-full" style={{ marginTop: '2px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <label style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>🌐 Web Price / Sale Rate (PKR)</span>
                    <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 'normal' }}>
                      (Defaults to desktop rate)
                    </span>
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '0.72rem', color: '#475569' }}>Quick Discount:</span>
                    <input
                      type="number"
                      placeholder="%"
                      value={webDiscountPercent}
                      onChange={(e) => setWebDiscountPercent(e.target.value)}
                      style={{ width: '45px', padding: '2px 4px', fontSize: '0.75rem', borderRadius: '4px', border: '1px solid #cbd5e1', textAlign: 'center' }}
                    />
                    <button
                      type="button"
                      onClick={() => handleApplyWebDiscount(webDiscountPercent)}
                      style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '4px', background: '#0284c7', color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 600 }}
                      title="Apply percentage discount to all desktop rates for web"
                    >
                      Apply
                    </button>
                  </div>
                </div>
                <div className="sale-rates-compact" style={{ display: 'flex', gap: '6px' }}>
                  {isLegacyMode ? (
                    <div style={{ flex: 1 }}>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={webRates[legacySize] !== undefined ? webRates[legacySize] : (saleRates[legacySize] || '')}
                        onChange={(e) => handleWebRateChange(legacySize, e.target.value.replace(/\D/g, ''))}
                        placeholder={saleRates[legacySize] || `Web Price for ${legacySize}`}
                        className="form-input center-text"
                        title="Web Price for Legacy Item"
                      />
                    </div>
                  ) : (
                    sizes.map((size) => (
                      <div key={`web-${size}`} style={{ flex: 1 }}>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={webRates[size] !== undefined ? webRates[size] : (saleRates[size] || '')}
                          onChange={(e) => handleWebRateChange(size, e.target.value.replace(/\D/g, ''))}
                          placeholder={saleRates[size] || size}
                          className="form-input center-text"
                          title={`Web Price for ${size} (defaults to ${saleRates[size] || 'desktop rate'})`}
                        />
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/*<div className="form-group span-full">
                <label>SKU Preview</label>
                <div className="read-only-field">
                  {itemNo || ''}-{description || 'DESC'}
                </div>
              </div>*/}
            </div>
          </section>
        </div>

        {/* Right Column: Preview Table */}
        <div className="dashboard-col preview-col">
          {/* Photo Card Removed */}

          <section className="dashboard-card full-height">
            <h3 className="card-title">Generated Variants Preview</h3>
            {/* Hidden file input for variant photo upload */}
            <input
              ref={variantFileInputRef}
              type="file"
              accept="image/*"
              onChange={handleVariantPhotoUpload}
              style={{ display: 'none' }}
            />
            <div className="table-container">
              <table className="preview-table">
                <thead>
                  <tr>
                    <th>Item No</th>
                    <th>Variant Name</th>
                    <th style={{ textAlign: 'center', width: '70px' }}>Photo</th>
                    <th>SALE Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {getGeneratedVariants().map((variant, idx) => {
                    // Define colors for common sizes
                    const sizeColors = {
                      'S': '#1bc5bd', // Green
                      'M': '#ffa800', // Orange
                      'L': '#f64e60', // Red
                      'Zero': '#8950fc', // Purple
                      '0': '#8950fc', // Purple (New Born)
                      '1': '#3699ff', // Blue
                      '2': '#1bc5bd',
                      '3': '#f64e60',
                      '18': '#8950fc',
                      '20': '#3699ff',
                      '22': '#1bc5bd',
                      '24': '#ffa800',
                      '26': '#f64e60',
                      '28': '#212121', // Dark
                      '30': '#8950fc',
                      '32': '#3699ff',
                      '34': '#1bc5bd'
                    };
                    const bg = sizeColors[variant.size] || 'plum'; // Default fallback
                    const vLetter = variant.letter || (isLegacyMode ? 'Legacy' : 'A');
                    const hasPhoto = Boolean(variantPhotos[vLetter]?.preview);

                    return (
                      <tr key={idx}>
                        <td className="center-text badge-cell">
                          <span className="badge">
                            {isLegacyMode ? (variant.itemCode || itemNo) : (itemNo + variant.letter)}
                          </span>
                        </td>
                        <td>{variant.value}</td>
                        <td className="center-text" style={{ width: '70px', padding: '3px' }}>
                          {hasPhoto ? (
                            <div className="variant-photo-preview-box">
                              <img
                                src={variantPhotos[vLetter].preview}
                                alt={`Variant ${vLetter}`}
                                className="variant-photo-thumb"
                                onClick={() => triggerVariantUpload(vLetter)}
                                title={`Click to change photo for variant ${vLetter}`}
                              />
                              <button
                                type="button"
                                className="variant-photo-remove-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveVariantPhoto(vLetter);
                                }}
                                title={`Remove photo for variant ${vLetter}`}
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="btn-upload-variant-photo"
                              onClick={() => triggerVariantUpload(vLetter)}
                              title={`Upload photo for variant ${vLetter}`}
                            >
                              📷 +{vLetter}
                            </button>
                          )}
                        </td>
                        <td
                          className="right-text"
                          style={{ backgroundColor: bg }}
                        >
                          {variantOverrideRates[variant.letter] !== undefined 
                            ? `${variantOverrideRates[variant.letter]}` 
                            : (saleRates[variant.size] ? `${saleRates[variant.size]}` : '-')}
                          {webRates[variant.size] && webRates[variant.size] !== saleRates[variant.size] && (
                            <div style={{ fontSize: '0.7rem', color: '#0369a1', fontWeight: 700 }} title="Web sale price">
                              🌐 {webRates[variant.size]}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Variant Set Selection (Moved to Right Column) */}
            <div
              ref={el => inputRefs.current.variantSet = el}
              className="variant-selector-container"
              tabIndex="0"
              onKeyDown={(e) => {
                const available = Object.keys(VARIANT_SETS).filter(type => {
                  if (category === 'Kurta') {
                    if (sizeRange === '1-2') return type === 'AB';
                    return type === 'ABC';
                  }
                  if (category === 'SALE') return type === 'ABC';
                  if (category === 'New Born') return false;
                  if (type === 'AB' && sizes.length !== 2) return false;
                  if (type === 'ABC' && sizes.length !== 3) return false;
                  if (packingQuantity === 1) return false;
                  if (packingQuantity === 3) return type === 'ABC';
                  if (packingQuantity === 4) return ['AB', 'A-D'].includes(type);
                  if (packingQuantity === 6) return ['AB', 'ABC', 'A-F'].includes(type) || (category === 'Kurta' && type === 'ABC');
                  if (packingQuantity === 8) return ['AB', 'A-H'].includes(type);
                  return true;
                });

                const currentIdx = available.indexOf(variantType);
                if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  const next = available[(currentIdx + 1) % available.length];
                  if (next) handleVariantTypeChange(next);
                } else if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  const prev = available[(currentIdx - 1 + available.length) % available.length];
                  if (prev) handleVariantTypeChange(prev);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSubmit(e);
                }
              }}
              style={{
                marginTop: '6px',
                padding: '6px 8px',
                background: '#f8f9fa',
                borderRadius: '6px',
                border: '1px solid #e4e6ef',
                display: (isLegacyMode || category === 'SALE' || category === 'New Born' || packingQuantity === 1) ? 'none' : 'block',
                outline: 'none' // Remove focus ring
              }}
            >
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {Object.keys(VARIANT_SETS)
                  .filter(type => {
                    // Logic to hide/show variant sets based on context
                    if (category === 'Kurta') {
                      if (sizeRange === '1-2') return type === 'AB';
                      return type === 'ABC';
                    }
                    if (category === 'SALE') return type === 'ABC';
                    if (category === 'New Born') return false;

                    // AB and ABC are specifically for 2 and 3 size ranges
                    if (type === 'AB' && sizes.length !== 2) return false;
                    if (type === 'ABC' && sizes.length !== 3) return false;

                    // Filter by Packing Quantity
                    if (packingQuantity === 1) return false;
                    if (packingQuantity === 3) return type === 'ABC';
                    if (packingQuantity === 4) return ['AB', 'A-D'].includes(type);
                    if (packingQuantity === 6) return ['AB', 'ABC', 'A-F'].includes(type) || (category === 'Kurta' && type === 'ABC');
                    if (packingQuantity === 8) return ['AB', 'A-H'].includes(type);

                    return true;
                  })
                  .map(type => (
                    <label
                      key={type}
                      className={`variant-type-label ${variantType === type ? 'active' : ''}`}
                    >
                      <input
                        type="radio"
                        name="variantType"
                        value={type}
                        checked={variantType === type}
                        onChange={(e) => handleVariantTypeChange(e.target.value)}
                        style={{ display: 'none' }}
                      />
                      {type}
                    </label>
                  ))}
              </div>
            </div>

            {/* Website Display Name & Live Publishing (Below generated previews/variants) */}
            <div className="website-publishing-panel">
              <div className="website-publishing-header">
                <label className="website-publishing-title">
                  🌐 Website Name & Live Status
                </label>
                <span className="website-publishing-hint">
                  Overrides product title on web store • Toggle to publish
                </span>
              </div>
              <div className="website-publishing-row">
                <input
                  ref={el => inputRefs.current.itemName = el}
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="Website Item Name (Optional - leave empty to use default description)..."
                  className="form-input website-name-input"
                />
                <button
                  type="button"
                  onClick={handleToggleLive}
                  disabled={isTogglingLive || isSubmitting}
                  className={`btn-live-toggle ${isLive ? 'btn-live-card-active' : 'btn-live-card-inactive'}`}
                  title={isLive ? 'Currently live on website. Click to take offline.' : 'Click to make this item live on website'}
                >
                  {isTogglingLive ? '⏳...' : (isLive ? '🟢 Live on Web' : '🌐 Make it Live')}
                </button>
              </div>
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
                    {Object.keys(profitSheet.Boy || {})
                      .filter(size => size !== 'XL') // Completely remove XL from Boy display
                      .map(size => (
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

                {/* Kurta Sizes */}
                <h4 style={{ fontSize: '1rem', marginTop: '24px', marginBottom: '12px', color: '#333', fontWeight: '600' }}>Kurta Sizes</h4>
                <div style={{ maxHeight: '180px', overflowY: 'auto', border: '1px solid #e0e0e0', borderRadius: '4px' }}>
                  <table style={{ width: '100%', fontSize: '0.9rem', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: '#f5f5f5', borderBottom: '2px solid #ddd', position: 'sticky', top: 0, zIndex: 1 }}>
                        <th style={{ padding: '10px', textAlign: 'left', fontWeight: '600' }}>Size</th>
                        <th style={{ padding: '10px', textAlign: 'center', fontWeight: '600' }}>% Margin</th>
                        <th style={{ padding: '10px', textAlign: 'center', fontWeight: '600' }}>+ RS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.keys(profitSheet.Kurta || {}).map(size => (
                        <tr key={size} style={{ borderBottom: '1px solid #e8e8e8' }}>
                          <td style={{ padding: '8px', fontWeight: '600', color: '#555' }}>{size}</td>
                          <td style={{ padding: '6px' }}>
                            <input
                              type="number"
                              value={profitSheet.Kurta[size]?.percent ?? 0}
                              onChange={(e) => handleProfitSheetChange('Kurta', size, 'percent', e.target.value)}
                              onWheel={(e) => e.target.blur()}
                              style={{ width: '100%', padding: '6px', textAlign: 'center', border: '1px solid #ccc', borderRadius: '4px', fontSize: '0.9rem' }}
                            />
                          </td>
                          <td style={{ padding: '6px' }}>
                            <input
                              type="number"
                              value={profitSheet.Kurta[size]?.rs ?? 0}
                              onChange={(e) => handleProfitSheetChange('Kurta', size, 'rs', e.target.value)}
                              onWheel={(e) => e.target.blur()}
                              style={{ width: '100%', padding: '6px', textAlign: 'center', border: '1px solid #ccc', borderRadius: '4px', fontSize: '0.9rem' }}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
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

                {/* MLXL Sizes (New Section) */}
                <h4 style={{ fontSize: '1rem', marginTop: '24px', marginBottom: '12px', color: '#333', fontWeight: '600' }}>Boy MLXL Sizes</h4>
                <div style={{ border: '1px solid #e0e0e0', borderRadius: '4px' }}>
                  <table style={{ width: '100%', fontSize: '0.9rem', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: '#f5f5f5', borderBottom: '2px solid #ddd' }}>
                        <th style={{ padding: '10px', textAlign: 'left', fontWeight: '600' }}>Size</th>
                        <th style={{ padding: '10px', textAlign: 'center', fontWeight: '600' }}>% Margin</th>
                        <th style={{ padding: '10px', textAlign: 'center', fontWeight: '600' }}>+ RS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.keys(profitSheet.MLXL || {}).map(size => (
                        <tr key={size} style={{ borderBottom: '1px solid #e8e8e8' }}>
                          <td style={{ padding: '8px', fontWeight: '600', color: '#555' }}>{size}</td>
                          <td style={{ padding: '6px' }}>
                            <input
                              type="number"
                              value={profitSheet.MLXL[size]?.percent ?? 0}
                              onChange={(e) => handleProfitSheetChange('MLXL', size, 'percent', e.target.value)}
                              onWheel={(e) => e.target.blur()}
                              style={{ width: '100%', padding: '6px', textAlign: 'center', border: '1px solid #ccc', borderRadius: '4px', fontSize: '0.9rem' }}
                            />
                          </td>
                          <td style={{ padding: '6px' }}>
                            <input
                              type="number"
                              value={profitSheet.MLXL[size]?.rs ?? 0}
                              onChange={(e) => handleProfitSheetChange('MLXL', size, 'rs', e.target.value)}
                              onWheel={(e) => e.target.blur()}
                              style={{ width: '100%', padding: '6px', textAlign: 'center', border: '1px solid #ccc', borderRadius: '4px', fontSize: '0.9rem' }}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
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

      {/* Company Sheet Modal */}
      {showCompanySheet && (
        <div
          className="photo-modal-overlay"
          style={{ backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}
          onClick={() => setShowCompanySheet(false)}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '12px',
              padding: '24px',
              maxWidth: '600px',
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
              onClick={() => setShowCompanySheet(false)}
              style={{ position: 'absolute', top: '16px', right: '16px' }}
            >
              ✕
            </button>

            <h3 style={{ margin: '0 0 20px 0', fontSize: '1.3rem', fontWeight: '600' }}>🏢 Company Names</h3>

            {/* Add New Company */}
            <div style={{ marginBottom: '24px', display: 'flex', gap: '8px' }}>
              <input
                ref={newCompanyInputRef}
                type="text"
                value={newCompanyName}
                onChange={(e) => setNewCompanyName(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    await saveCompany();
                    // Restore focus after save completes
                    setTimeout(() => {
                      newCompanyInputRef.current?.focus();
                    }, 0);
                  }
                }}
                placeholder="Enter new company name..."
                style={{
                  flex: 1,
                  padding: '10px 12px',
                  border: '1px solid #d1d5db',
                  borderRadius: '6px',
                  fontSize: '0.95rem'
                }}
              />
              <button
                onClick={saveCompany}
                className="btn btn-primary"
                style={{ padding: '10px 20px', whiteSpace: 'nowrap' }}
              >
                ➕ Add
              </button>
            </div>

            {/* Company List */}
            <div style={{ border: '1px solid #e0e0e0', borderRadius: '8px', overflow: 'hidden' }}>
              <table style={{ width: '100%', fontSize: '0.9rem', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#f5f5f5', borderBottom: '2px solid #ddd' }}>
                    <th style={{ padding: '12px', textAlign: 'left', fontWeight: '600' }}>Company Name</th>
                    <th style={{ padding: '12px', textAlign: 'center', fontWeight: '600', width: '100px' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {companies.length === 0 ? (
                    <tr>
                      <td colSpan="2" style={{ padding: '20px', textAlign: 'center', color: '#999' }}>
                        No companies added yet. Add your first company above.
                      </td>
                    </tr>
                  ) : (
                    companies.map(company => (
                      <tr key={company} style={{ borderBottom: '1px solid #e8e8e8' }}>
                        <td style={{ padding: '12px', fontWeight: '500', color: '#333' }}>{company}</td>
                        <td style={{ padding: '12px', textAlign: 'center' }}>
                          <button
                            onClick={() => {
                              if (window.confirm(`Delete "${company}"?`)) {
                                deleteCompany(company);
                              }
                            }}
                            style={{
                              background: '#ef4444',
                              color: 'white',
                              border: 'none',
                              padding: '6px 12px',
                              borderRadius: '4px',
                              cursor: 'pointer',
                              fontSize: '0.85rem',
                              fontWeight: '600'
                            }}
                          >
                            🗑️ Delete
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div style={{ marginTop: '20px', textAlign: 'center' }}>
              <button
                onClick={() => setShowCompanySheet(false)}
                className="btn btn-secondary"
                style={{ padding: '10px 20px' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default NewItemForm;
