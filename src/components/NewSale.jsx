import React, { useEffect, useMemo, useRef, useState } from 'react';
import './NewSale.css';
import PaymentModal from './PaymentModal';
import { generateA4InvoiceHTML } from '../utils/orderLabelGenerator';

const { ipcRenderer } = window.require('electron');

function NewSale({ onExit, onSaveSuccess, onViewSalesList, onNewSale, saleToEdit, currentUser, isActive }) {
  // Check permissions
  const canEditRate = currentUser?.role === 'admin' || currentUser?.permissions?.includes('modify_sale_rate');
  const canViewStock = currentUser?.role === 'admin' || currentUser?.permissions?.includes('view_stock');
  const canViewPurchaseRate = currentUser?.role === 'admin' || currentUser?.permissions?.includes('view_purchase_rate'); // or just admin
  const canPreview = currentUser?.role === 'admin' || currentUser?.permissions?.includes('view_print_preview');
  const canDeleteRecords = currentUser?.role === 'admin' || currentUser?.permissions?.includes('delete_records');
  const canApplyDiscountMisc = currentUser?.role === 'admin' || currentUser?.permissions?.includes('apply_discount_misc');
  const cashOnly = currentUser?.role !== 'admin' && currentUser?.permissions?.includes('cash_received_only');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [saleDate, setSaleDate] = useState(new Date());
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [saleNotes, setSaleNotes] = useState('');
  const [customerDetailsOpen, setCustomerDetailsOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [receivedPayments, setReceivedPayments] = useState(null); // { Cash: 0, JazzCash: 0... }
  const [selectedIndex, setSelectedIndex] = useState(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentInvoiceNo, setPaymentInvoiceNo] = useState('');
  const [paymentGrandTotal, setPaymentGrandTotal] = useState(0);
  const [isPrintMode, setIsPrintMode] = useState(false);
  const [isDeletingInvoice, setIsDeletingInvoice] = useState(false);

  // Image Modal State
  const [showImageModal, setShowImageModal] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);
  const [showReceiptPreview, setShowReceiptPreview] = useState(false);
  const [previewPaymentData, setPreviewPaymentData] = useState(null);

  const DEFAULT_WEBSITE_QR = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAJQAAACUCAYAAAB1PADUAAAAAklEQVR4AewaftIAAATXSURBVO3BQY4bSRAEwfAC//9lXx3zVECjk7PSIMzwj1QtOaladFK16KRq0UnVopOqRSdVi06qFp1ULTqpWnRSteikatFJ1aKTqkUnVYtOqhZ98hKQn6TmCSBPqLkBcqNmAvKEmgnIT1LzxknVopOqRSdViz5ZpmYTkE1q3lDzhJobIE+o2QRk00nVopOqRSdViz75MiBPqHkCyBNAbtRMQCY1E5BJzQ2QSc0bQJ5Q800nVYtOqhadVC365JdRcwNkUnOj5gkgk5pJzW92UrXopGrRSdWiT34ZIDdqJiBvqJmATECeUPMvO6ladFK16KRq0SdfpuY3AzKp+Ulq/iYnVYtOqhadVC36ZBmQ/5OaCcgTaiYgk5oJyA2QSc0EZFJzA+RvdlK16KRq0UnVIvwj/zAgN2omIE+omYBMam6A3Kj5TU6qFp1ULTqpWvTJS0AmNROQTWomNROQGzVPAHkCyI2aCcikZgKySc03nVQtOqladFK16JMfpmYCcqPmBsikZgIyqXlCzQRkAvIEkBsgb6h5Asik5o2TqkUnVYtOqhZ98pKaTWomIJOaJ9RsUnMDZFJzA+RGzQRkk5pNJ1WLTqoWnVQt+uQlIDdqngAyqXkDyBNqJiCTmgnIpGYCMql5AsiNmgnIpGYCMqnZdFK16KRq0UnVok9eUjMBeUPNBGSTmifUPAFkUnOj5puATGq+6aRq0UnVopOqRZ98GZBJzRNqNgHZpOYGyBNqJiCTmgnIpOYJIJOaN06qFp1ULTqpWvTJl6mZgDwB5EbNjZoJyKRmAvIEkEnNjZobIJOaCcikZgJyo2ZSs+mkatFJ1aKTqkX4RxYBuVHzBpAn1ExAnlAzAZnUPAHkm9TcAJnUbDqpWnRSteikahH+kReAvKFmAnKjZgLyhJoJyKRmAnKjZgIyqbkBMql5A8iNmm86qVp0UrXopGrRJz9MzQRkUnMD5EbNDZAn1ExAJiCTmhsgN0DeUDMBuQEyqXnjpGrRSdWik6pFnyxTswnIjZon1ExAnlDzBJBJzRNAJjUTkDfUbDqpWnRSteikatEnfxkgk5oJyARkUjMBmdRMam6ATGomIJOaGyA3am6APKFmAjKp2XRSteikatFJ1aJPvgzIjZobIJOaN4BMam7UPAFkUjMBuQGyCcgNkEnNGydVi06qFp1ULcI/8g8D8oSaCcgbat4AMql5AsgmNW+cVC06qVp0UrXok5eA/CQ1k5obIN8EZFIzAXkDyKTmDTXfdFK16KRq0UnVok+WqdkE5AbIjZobNROQSc0EZFLzhJoJyI2aJ9T8n06qFp1ULTqpWvTJlwF5Qs0baiYgN2omNROQJ4C8AWQTkEnNBGRS88ZJ1aKTqkUnVYs++WWA3KiZgExqJjUTkAnIJjU3QCY1E5An1Gw6qVp0UrXopGrRJ7+MmhsgN0AmNZOaGyCTmgnIE0BugDwBZFKz6aRq0UnVopOqRZ98mZpvUvOEmgnIpGYCMqmZgExqbtRMQG7UTECeUDMB+aaTqkUnVYtOqhZ9sgzITwIyqZmAPAHkCTU3QG7U3ACZ1ExAJjUTkEnNN51ULTqpWnRStQj/SNWSk6pFJ1WLTqoWnVQtOqladFK16KRq0UnVopOqRSdVi06qFp1ULTqpWnRSteikatF/2uI+OvrS++wAAAAASUVORK5CYII=';

  // Receipt settings - editable business info (synced via server, shared across PCs)
  const [receiptSettings, setReceiptSettings] = useState({
    businessName: 'AL-TOUHEED GARMENTS',
    address: 'Your Address Here',
    phone: 'Contact: 03XX-XXXXXXX',
    footerText: 'Visit Again!',
    paperSize: 'thermal', // 'thermal' or 'a4'
    thermalPrinter: '',
    a4Printer: '',
    thermalCopies: 2,
    a4Copies: 1,
    websiteUrl: 'https://atg-brown.vercel.app/',
    showWebsiteQr: true,
    qrSize: 48,
    qrPosition: 'inline-right',
    websiteQrCode: DEFAULT_WEBSITE_QR
  });
  const [printerList, setPrinterList] = useState([]);
  const [previewPaperFormat, setPreviewPaperFormat] = useState('thermal');

  useEffect(() => {
    ipcRenderer.invoke('get-receipt-settings').then(s => {
      if (s) {
        setReceiptSettings(prev => ({
          ...prev,
          ...s,
          paperSize: s.paperSize || 'thermal',
          thermalPrinter: s.thermalPrinter || s.printer || '',
          a4Printer: s.a4Printer || '',
          thermalCopies: s.thermalCopies || 2,
          a4Copies: s.a4Copies || 1,
          qrSize: s.qrSize || 48,
          qrPosition: s.qrPosition || 'inline-right',
          websiteQrCode: s.websiteQrCode || prev.websiteQrCode || DEFAULT_WEBSITE_QR
        }));
        setPreviewPaperFormat(s.paperSize || 'thermal');
      }
    });

    ipcRenderer.invoke('get-printers').then(p => {
      if (p && p.length) setPrinterList(p);
    }).catch(() => {});
  }, []);

  const persistReceiptSettings = async (updated) => {
    setReceiptSettings(updated);
    try {
      const res = await ipcRenderer.invoke('save-receipt-settings', updated);
      if (res && res.websiteQrCode) {
        setReceiptSettings(prev => ({ ...prev, websiteQrCode: res.websiteQrCode }));
      }
    } catch (e) {
      console.error('Error saving receipt settings:', e);
    }
  };
  const [editingReceipt, setEditingReceipt] = useState(false);

  // Bottom draft row for continuous entry
  const [draftCode, setDraftCode] = useState('');
  const [message, setMessage] = useState('');
  const [focusedItemIndex, setFocusedItemIndex] = useState(null);
  const [stockWarningItem, setStockWarningItem] = useState(null);
  const [resetKey, setResetKey] = useState(0); // Key to force input recreation
  const [lastItemImage, setLastItemImage] = useState(null); // Track last item's image for display
  const [discount, setDiscount] = useState(0); // Discount in rupees
  const [miscCharges, setMiscCharges] = useState(0); // Misc charges
  const [isEditMode, setIsEditMode] = useState(false); // Track if currently in edit mode
  const [companies, setCompanies] = useState([]); // Available companies for autocomplete
  const [showSuggestions, setShowSuggestions] = useState(false); // Show/hide autocomplete dropdown
  const [selectedSuggestionIndex, setSelectedSuggestionIndex] = useState(0); // Currently selected suggestion
  const [suggestionAnchor, setSuggestionAnchor] = useState(null); // Which field is showing suggestions

  const [editHasChanges, setEditHasChanges] = useState(false);

  const inputRef = useRef(null);
  const codeRefs = useRef({});
  const descRefs = useRef({});
  const qtyRefs = useRef({});
  const rateRefs = useRef({});
  const editingOriginal = useRef({});
  const paymentSubmitInProgress = useRef(false);
  const editLoadedRef = useRef(false);

  // Load companies for autocomplete
  useEffect(() => {
    ipcRenderer.invoke('get-companies').then(setCompanies);
  }, []);

  useEffect(() => {
    if (saleToEdit) {
      setIsEditMode(true);
      setInvoiceNo(saleToEdit.invoice_no);
      // Show created_at (original) to ensure the invoice retains its exact timestamp instead of shifting to today upon printing/saving
      const displayDate = saleToEdit.created_at || saleToEdit.sale_date;
      setSaleDate(new Date(displayDate));
      setCustomerName(saleToEdit.customer_name || '');
      setCustomerPhone(saleToEdit.customer_phone || '');
      setSaleNotes(saleToEdit.notes || '');
      if (saleToEdit.customer_name || saleToEdit.customer_phone || saleToEdit.notes) {
        setCustomerDetailsOpen(true);
      }

      // Load items and enrich with current product details (Size, Stock, etc.)
      ipcRenderer.invoke('get-sale-items', saleToEdit.id).then((loadedItems) => {
        const enriched = loadedItems.map((item) => {
          const isPlaceholderN = item.item_code.toUpperCase() === 'N';

          // For placeholder N items, keep the original description
          if (isPlaceholderN) {
            return {
              ...item,
              product_purchase_rate: item.purchase_rate,
              total: (parseFloat(item.sale_rate) || 0) * (parseInt(item.quantity) || 0),
              isPlaceholderN: true,
              available_stock: null,
              image: item.image || null
            };
          }

          // For real items, use current product details (already fetched by backend)
          return {
            ...item,
            product_id: item.product_id || item.current_product_id,
            size: item.current_size || item.size,
            available_stock: item.current_stock !== undefined ? item.current_stock : item.available_stock,
            is_live: Boolean(item.is_live),
            item_description: item.current_variant_name || item.current_description || item.item_description,
            quantity: item.quantity,
            sale_rate: item.sale_rate,
            product_purchase_rate: item.current_purchase_rate || item.purchase_rate,
            total: (parseFloat(item.sale_rate) || 0) * (parseInt(item.quantity) || 0),
            isPlaceholderN: false,
            image: item.image || (item.photo_path && item.photo_path.startsWith('http') ? item.photo_path : null)
          };
        });
        setItems(enriched);

        // Set last item image if items exist - always update, even if null
        if (enriched.length > 0) {
          const lastItem = enriched[enriched.length - 1];
          setLastItemImage(lastItem.image || null);
        }

        // Mark edit load as complete so isDirty only triggers on real user changes
        setTimeout(() => setEditLoadComplete(true), 300);
      });

      // Parse payments
      if (saleToEdit.payment_method) {
        // format: "Cash Received: 500, JazzCash (1234): 200" or "Card Payment: 3500" or "Bank Transfer (Ref: 123456): 3500"
        const methods = saleToEdit.payment_method.split(', ');
        const payments = {};
        let parsedAny = false;
        methods.forEach(m => {
          const splitIdx = m.lastIndexOf(': ');
          if (splitIdx !== -1) {
            const type = m.substring(0, splitIdx).trim();
            const amount = m.substring(splitIdx + 2).trim();
            if (type && amount) {
              payments[type] = parseFloat(amount) || 0;
              parsedAny = true;
            }
          }
        });
        if (!parsedAny) {
          const netAmt = Math.max(0, (saleToEdit.total_amount || 0) + (saleToEdit.misc_charges || 0) - (saleToEdit.discount || 0));
          payments[saleToEdit.payment_method] = netAmt;
        }
        setReceivedPayments(payments);
      }

      // Load discount and misc charges if exists
      if (saleToEdit.discount !== undefined && saleToEdit.discount !== null) {
        setDiscount(saleToEdit.discount);
      }
      if (saleToEdit.misc_charges !== undefined && saleToEdit.misc_charges !== null) {
        setMiscCharges(saleToEdit.misc_charges);
      }
    } else {
      const loadInvoice = async () => {
        const inv = await ipcRenderer.invoke('get-next-sale-invoice');
        setInvoiceNo(inv);
      };
      loadInvoice();
    }
  }, [saleToEdit]);

  useEffect(() => {
    if (!saleToEdit) {
      const t = setInterval(() => setSaleDate(new Date()), 1000);
      return () => clearInterval(t);
    }
  }, [saleToEdit]);

  useEffect(() => {
    setTimeout(() => {
      // Auto-focus scan input when items list changes
      // Skip if actively editing a description or rate field for placeholder N items
      const activeEl = document.activeElement;
      const isEditingPlaceholder = activeEl?.classList.contains('desc-field') ||
        activeEl?.classList.contains('rate-field') ||
        activeEl?.classList.contains('editable-rate');

      if (!isEditingPlaceholder) {
        inputRef.current?.focus();
      }

      // Manually scroll only the table wrapper container
      const tableWrap = document.querySelector('.sale-table-wrap');
      if (tableWrap) {
        tableWrap.scrollTo({
          top: tableWrap.scrollHeight,
          behavior: 'smooth'
        });
      }
    }, 100);
  }, [items.length]); // Only run when item count changes (added/removed)

  // Track if changes were made for "unsaved changes" warning
  const [editLoadComplete, setEditLoadComplete] = React.useState(false);

  // Keep editLoadedRef in sync so the change-detection effect below can check it synchronously
  useEffect(() => {
    if (editLoadComplete) {
      editLoadedRef.current = true;
    } else {
      editLoadedRef.current = false;
      setEditHasChanges(false);
    }
  }, [editLoadComplete]);

  // Detect actual user changes after the initial edit load completes
  useEffect(() => {
    if (editLoadedRef.current && saleToEdit) {
      setEditHasChanges(true);
    }
  }, [items, customerName, customerPhone, saleNotes, discount, miscCharges]);

  const isDirty = useMemo(() => {
    if (!saleToEdit) {
      return items.length > 0 || customerName !== '' || customerPhone !== '' || saleNotes !== '' || parseFloat(discount) !== 0 || parseFloat(miscCharges) !== 0;
    }
    // In edit mode, only flag as dirty once the original sale has been loaded AND user changed something
    if (!editLoadComplete) return false;
    return editHasChanges;
  }, [items, customerName, customerPhone, saleNotes, discount, miscCharges, saleToEdit, editLoadComplete, editHasChanges]);

  const handleExit = () => {
    if (isDirty) {
      ipcRenderer.invoke('show-confirm-dialog', {
        message: 'You have unsaved changes. Are you sure you want to exit without saving?'
      }).then(confirmed => {
        if (confirmed) onExit();
      });
    } else {
      onExit();
    }
  };


  const totals = useMemo(() => {
    const sub = items.reduce((s, it) => s + it.quantity * it.sale_rate, 0);
    const totalQty = items.reduce((s, it) => s + it.quantity, 0);
    const discountAmount = parseFloat(discount) || 0;
    const miscAmount = parseFloat(miscCharges) || 0;
    const grand = Math.max(0, sub + miscAmount - discountAmount); // Ensure grand total doesn't go negative
    return { subTotal: sub, grandTotal: grand, totalQty, discount: discountAmount, miscCharges: miscAmount };
  }, [items, discount, miscCharges]);


  // Count how many of a given item_code are already in the current sale session
  const getInSessionQty = (itemCode) => {
    return items.filter(it => it.item_code === itemCode).reduce((sum, it) => sum + (parseInt(it.quantity) || 1), 0);
  };

  const addItemToList = (found, cleaned) => {
    // Check if this is the special placeholder item "N"
    const isPlaceholderN = cleaned.toUpperCase() === 'N';

    const newIndex = items.length;

    setItems(prev => [
      ...prev,
      {
        product_id: found.product_id,
        item_code: cleaned,
        item_description: isPlaceholderN ? 'New Item' : (found.variant_name || `${found.size}+${found.description} ${found.label}`),
        variant_name: found.variant_name,
        size: found.size,
        image: found.image,
        sale_rate: Math.round(found.sale_rate || 0),
        product_purchase_rate: Math.round(found.purchase_rate || 0),
        quantity: 1,
        available_stock: found.available_stock,
        reserved_stock: found.reserved_stock || 0,
        is_live: Boolean(found.is_live),
        isPlaceholderN: isPlaceholderN,  // Mark if this is a placeholder item
        isLocked: true // Lock item code after adding
      }
    ]);

    // Update last item image - always update, even if null
    setLastItemImage(found.image || null);

    setDraftCode('');
    setStockWarningItem(null);
    setSelectedIndex(newIndex);

    // Use requestAnimationFrame for better timing
    requestAnimationFrame(() => {
      setTimeout(() => {
        // For placeholder N, focus on rate field so user can enter rate immediately
        if (isPlaceholderN) {
          const rateField = rateRefs.current[newIndex];
          if (rateField) {
            rateField.focus();
            rateField.select();
          }
        } else {
          // Focus scan input for rapid next item entry
          inputRef.current?.focus();
          inputRef.current?.select();
        }
      }, 50);
    });
  };

  // The item is on hold in a website checkout, in a website order waiting for confirmation,
  // or a live item with 0 stock / on hold:
  // native alert popup the cashier must press OK on
  const alertWebActivity = async (code, found, effectiveRemaining) => {
    if (!found) return;
    const activity = Array.isArray(found?.web_activity) ? found.web_activity : [];
    const isLiveOnWeb = Boolean(found.is_live);
    const isHeldOnline = (found.reserved_stock || 0) > 0 || activity.some(a => a.type === 'hold');
    const isZeroStock = effectiveRemaining !== null && effectiveRemaining !== undefined && effectiveRemaining <= 0;

    // Case 1: Website activity present (pending orders or active reservations)
    if (activity.length > 0) {
      const lines = activity.map((a) => {
        const who = a.customerName ? ` (${a.customerName})` : '';
        if (a.type === 'hold') {
          const until = a.expiresAt ? new Date(a.expiresAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
          return `• ON HOLD: ${a.quantity} pc for ${a.orderNumber}${who}, paying on the website${until ? ` until ${until}` : ''}`;
        }
        return `• SOLD ON WEBSITE: ${a.quantity} pc in ${a.orderNumber}${who}, waiting for confirmation on the Web Orders page`;
      });
      await ipcRenderer.invoke('show-alert-dialog', {
        title: 'Website order / hold on this item',
        message: isZeroStock
          ? `${code}: no piece left to sell. It is on hold / sold on the website.`
          : `${code} is on hold / sold on the website`,
        detail: `${lines.join('\n')}\n\n${isZeroStock
          ? 'Keep the piece for the website customer.'
          : `${effectiveRemaining} piece(s) free to sell here. Keep the website customer's piece(s) aside.`}`,
      }).catch(() => { });
      return;
    }

    // Case 2: Held in online checkout (reserved_stock > 0) without web_activity rows
    if (isHeldOnline) {
      await ipcRenderer.invoke('show-alert-dialog', {
        title: 'Website Hold on this item',
        message: isZeroStock
          ? `❌ Cannot add ${code}: Temporarily held in an online checkout (${found.reserved_stock} reserved)!`
          : `⚠️ ${code} is on hold on website (${found.reserved_stock} reserved)`,
        detail: isZeroStock
          ? 'A customer is currently checking out with this item on the website.\nNo pieces left to sell in-store.'
          : `${effectiveRemaining} piece(s) free to sell here. Keep the online customer's piece(s) aside.`,
      }).catch(() => { });
      return;
    }

    // Case 3: Live on website with 0 stock
    if (isLiveOnWeb && isZeroStock) {
      await ipcRenderer.invoke('show-alert-dialog', {
        title: 'Live Item - Zero Stock',
        message: `❌ Cannot add ${code}: Item is LIVE on website with 0 stock!`,
        detail: `Available stock is 0. This item is active on the website and cannot be sold in-store with zero stock.`,
      }).catch(() => { });
      return;
    }
  };

  const addItemByCode = async (code) => {
    const cleaned = String(code || '').trim().toUpperCase();
    if (!cleaned) return;
    const found = await ipcRenderer.invoke('find-item-by-code', cleaned);
    if (!found) {
      setMessage(`Item ${cleaned} not found`);
      setDraftCode('');
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 50);
      return;
    }

    // Skip stock validation for placeholder "N" items
    const isPlaceholderN = cleaned === 'N';

    if (!isPlaceholderN) {
      const inSessionQty = getInSessionQty(cleaned);
      const availableStock = found.available_stock;
      const effectiveRemaining = (availableStock !== null && availableStock !== undefined)
        ? availableStock - inSessionQty
        : null;

      await alertWebActivity(cleaned, found, effectiveRemaining);

      const isLiveOnWeb = Boolean(found.is_live);
      const isHeldOnline = (found.reserved_stock || 0) > 0;

      // LIVE-on-website items, and items held in an online checkout, MUST NOT be added when stock is 0
      if ((isLiveOnWeb || isHeldOnline) && effectiveRemaining !== null && effectiveRemaining <= 0) {
        const isReserved = (found.reserved_stock || 0) > 0;
        setMessage(
          isReserved
            ? `❌ Cannot add ${cleaned}: Temporarily held in an online checkout (${found.reserved_stock} reserved)!`
            : `❌ Cannot add ${cleaned}: Item is LIVE on website with 0 stock!`
        );
        setTimeout(() => setMessage(''), 4500);
        setDraftCode('');
        setTimeout(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        }, 50);
        return;
      }

      // If item has active online reservations, inform the cashier
      if (found.reserved_stock > 0) {
        setMessage(`ℹ️ ${cleaned} added. (${found.reserved_stock} piece(s) also on 20-min hold in online checkout)`);
        setTimeout(() => setMessage(''), 3500);
      } else {
        setMessage('');
      }
    } else {
      setMessage('');
    }

    addItemToList(found, cleaned);
  };

  // Force add despite stock warning
  const forceAddItem = () => {
    if (!stockWarningItem) return;
    const { found, cleaned, itemIndex } = stockWarningItem;

    if (itemIndex !== undefined && itemIndex !== null) {
      // Force updating an existing item
      setMessage(`⚠️ Updated to ${cleaned} despite zero stock (override)`);

      // Always use the new item's rate when changing item code
      setItems(prev => {
        const copy = [...prev];
        copy[itemIndex] = {
          ...copy[itemIndex],
          item_code: cleaned,
          product_id: found.product_id,
          item_description: found.variant_name || `${found.size}+${found.description} ${found.label}`,
          variant_name: found.variant_name,
          size: found.size,
          image: found.image,
          sale_rate: Math.round(found.sale_rate || 0),
          product_purchase_rate: Math.round(found.purchase_rate || 0),
          available_stock: found.available_stock,
          isPlaceholderN: false  // No longer a placeholder
        };
        return copy;
      });

      // Update last item image if this is the last item
      if (itemIndex === items.length - 1) {
        setLastItemImage(found.image || null);
      }

      // Clear editing state
      delete editingOriginal.current[itemIndex];
    } else {
      // Force adding a new item
      setMessage(`⚠️ Added ${cleaned} despite zero stock (override)`);
      addItemToList(found, cleaned);
    }

    setStockWarningItem(null);
  };

  const cancelStockWarning = () => {
    setStockWarningItem(null);
    setMessage('');
    inputRef.current?.focus();
  };

  const updateQty = (index, qty) => {
    // Allow empty string or any value temporarily during typing
    const rawValue = qty === '' ? '' : qty;
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], quantity: rawValue };
      return copy;
    });
  };

  const updateRate = (index, rate) => {
    setItems(prev => {
      const copy = [...prev];
      // Allow empty string during editing, otherwise parse to number
      copy[index] = { ...copy[index], sale_rate: rate === '' ? '' : Math.max(0, parseFloat(rate) || 0) };
      return copy;
    });
  };

  const updateDescription = (index, desc) => {
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], item_description: desc };
      return copy;
    });

    // Show suggestions if typing and there are matching companies
    if (desc && items[index]?.isPlaceholderN) {
      const matches = getFilteredCompanies(desc);
      if (matches.length > 0) {
        setShowSuggestions(true);
        setSuggestionAnchor(index);
        setSelectedSuggestionIndex(0);
      } else {
        setShowSuggestions(false);
      }
    } else {
      setShowSuggestions(false);
    }
  };

  const getFilteredCompanies = (text) => {
    if (!text) return [];
    const lastWord = text.split(' ').pop().toLowerCase();
    return companies.filter(c => c.toLowerCase().startsWith(lastWord));
  };

  const applyCompanyAutocomplete = (index) => {
    const currentDesc = items[index].item_description;
    const words = currentDesc.split(' ');
    const lastWord = words.pop();
    const filtered = getFilteredCompanies(lastWord);

    if (filtered.length > 0) {
      const selected = filtered[selectedSuggestionIndex] || filtered[0];
      const newDesc = [...words, selected, ''].join(' ');
      setItems(prev => {
        const copy = [...prev];
        copy[index] = { ...copy[index], item_description: newDesc };
        return copy;
      });
      setShowSuggestions(false);
      return true;
    }
    return false;
  };

  const updateItemCode = (index, code) => {
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], item_code: code };
      return copy;
    });
  };

  const updateCode = async (index, code) => {
    const cleaned = String(code || '').trim().toUpperCase();
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], item_code: cleaned };
      return copy;
    });
    // Don't auto-lookup on change, only on Enter
  };

  const reLookupCode = async (index) => {
    const code = items[index]?.item_code;
    if (!code) return;
    const found = await ipcRenderer.invoke('find-item-by-code', code);
    if (!found) {
      // Fallback to original snapshot
      const original = editingOriginal.current[index];
      if (original) {
        setItems(prev => {
          const copy = [...prev];
          copy[index] = original;
          return copy;
        });
      }
      setMessage(`Item ${code} not found`);
      return;
    }
    setItems(prev => {
      const copy = [...prev];
      copy[index] = {
        ...copy[index],
        product_id: found.product_id,
        item_description: found.variant_name || `${found.size}+${found.description} ${found.label}`,
        variant_name: found.variant_name,
        size: found.size,
        sale_rate: Math.round(found.sale_rate || 0),
        product_purchase_rate: Math.round(found.purchase_rate || 0),
        available_stock: found.available_stock
      };
      return copy;
    });
    // Clear the snapshot after successful update
    delete editingOriginal.current[index];
    setMessage('');
  };

  const handleItemKeyDown = (e, index) => {
    const item = items[index];
    if (!item) return;

    const currentField = e.target;
    const isCodeField = codeRefs.current[index] === currentField;
    const isDescField = descRefs.current[index] === currentField;
    const isRateField = rateRefs.current[index] === currentField;

    // Handle Ctrl+D to delete item
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      if (!canDeleteRecords) {
        setMessage('You do not have permission to delete sale items');
        setTimeout(() => setMessage(''), 2500);
        return;
      }
      removeItem(index);
      setTimeout(() => inputRef.current?.focus(), 0);
      return;
    }

    // Handle Enter - move to next field or scan row
    if (e.key === 'Enter') {
      e.preventDefault();

      if (isCodeField) {
        // Validate and lookup the code, then move to draft row
        validateAndLookupCode(index);
        setTimeout(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        }, 100);
        return;
      }

      if (isDescField) {
        // If suggestions are showing, try to apply one
        if (showSuggestions && suggestionAnchor === index) {
          const applied = applyCompanyAutocomplete(index);
          if (applied) return; // Stay in description to continue typing if needed? Or move to rate?
        }
        // Move from description to rate
        rateRefs.current[index]?.focus();
        return;
      }

      if (isRateField) {
        // Move from rate to scan row
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }
    }

    // Handle Up/Down arrow navigation
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      // Special case: autocomplete suggestions
      if (isDescField && showSuggestions && suggestionAnchor === index) {
        e.preventDefault();
        const matches = getFilteredCompanies(item.item_description);
        if (matches.length > 0) {
          if (e.key === 'ArrowDown') {
            setSelectedSuggestionIndex(prev => Math.min(prev + 1, matches.length - 1));
          } else {
            setSelectedSuggestionIndex(prev => Math.max(prev - 1, 0));
          }
          return;
        }
      }

      e.preventDefault();
      let targetIndex = index;
      if (e.key === 'ArrowUp') {
        targetIndex = Math.max(0, index - 1);
      } else if (e.key === 'ArrowDown') {
        if (index === items.length - 1) {
          inputRef.current?.focus();
          return;
        }
        targetIndex = Math.min(items.length - 1, index + 1);
      }
      if (targetIndex !== index) {
        if (isCodeField) codeRefs.current[targetIndex]?.focus();
        else if (isDescField) descRefs.current[targetIndex]?.focus();
        else if (isRateField) rateRefs.current[targetIndex]?.focus();
      }
      return;
    }

    // Left/Right: code <-> description <-> rate navigation
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const cursorAtStart = currentField.selectionStart === 0;
      const cursorAtEnd = currentField.selectionStart === currentField.value.length;

      if (e.key === 'ArrowLeft' && cursorAtStart) {
        e.preventDefault();
        if (isRateField && item.isPlaceholderN) {
          descRefs.current[index]?.focus();
          return;
        } else if (isRateField && !item.isPlaceholderN) {
          codeRefs.current[index]?.focus();
          return;
        } else if (isDescField) {
          codeRefs.current[index]?.focus();
          return;
        }
      }

      if (e.key === 'ArrowRight' && cursorAtEnd) {
        e.preventDefault();
        if (isCodeField && item.isPlaceholderN) {
          descRefs.current[index]?.focus();
          return;
        } else if (isCodeField && !item.isPlaceholderN) {
          rateRefs.current[index]?.focus();
          return;
        } else if (isDescField) {
          rateRefs.current[index]?.focus();
          return;
        }
      }
    }

    // Allow all other keys (backspace, delete, typing) to pass through normally
  };

  const validateAndLookupCode = async (index) => {
    const currentCode = items[index].item_code.trim().toUpperCase();
    const originalItem = editingOriginal.current[index];

    if (!currentCode) {
      setMessage('Item code cannot be empty');
      if (originalItem) {
        // Revert to original item
        setItems(prev => {
          const copy = [...prev];
          copy[index] = originalItem;
          return copy;
        });
      }
      // Clear editing state
      delete editingOriginal.current[index];
      return;
    }

    // If code hasn't changed, just clear editing state
    if (originalItem && currentCode === originalItem.item_code) {
      delete editingOriginal.current[index];
      return;
    }

    try {
      const found = await ipcRenderer.invoke('find-item-by-code', currentCode);
      if (found) {
        // Check stock including items already in session (excluding current item being edited)
        const inSessionQty = items.reduce((sum, it, idx) => {
          if (idx !== index && it.item_code === currentCode) {
            return sum + (parseFloat(it.quantity) || 0);
          }
          return sum;
        }, 0);

        const availableStock = found.available_stock;
        const effectiveRemaining = (availableStock !== null && availableStock !== undefined)
          ? availableStock - inSessionQty
          : null;

        await alertWebActivity(currentCode, found, effectiveRemaining);

        const isLiveOnWeb = Boolean(found.is_live);
        const isHeldOnline = found.reserved_stock > 0;

        // If the item is LIVE on the website or held in an online checkout, prevent changing to it when no stock remaining
        if ((isLiveOnWeb || isHeldOnline) && effectiveRemaining !== null && effectiveRemaining <= 0) {
          // Revert to original item code
          if (originalItem) {
            setItems(prev => {
              const copy = [...prev];
              copy[index] = { ...copy[index], item_code: originalItem.item_code };
              return copy;
            });
          }

          setMessage(isHeldOnline
            ? `❌ Cannot change to ${currentCode}: Temporarily held in an online checkout (${found.reserved_stock} reserved)!`
            : `❌ Cannot change to ${currentCode}: Item is LIVE on website with 0 stock!`);
          setTimeout(() => setMessage(''), 4000);
          setTimeout(() => {
            inputRef.current?.focus();
            inputRef.current?.select();
          }, 80);
          return;
        }

        setMessage('');

        // Always use the new item's rate when changing item code
        setItems(prev => {
          const copy = [...prev];
          copy[index] = {
            ...copy[index],
            item_code: currentCode,
            product_id: found.product_id,
            item_description: found.variant_name || `${found.size}+${found.description} ${found.label}`,
            variant_name: found.variant_name,
            size: found.size,
            image: found.image,
            sale_rate: Math.round(found.sale_rate || 0),
            product_purchase_rate: Math.round(found.purchase_rate || 0),
            available_stock: found.available_stock,
            reserved_stock: found.reserved_stock || 0,
            is_live: Boolean(found.is_live),
            isPlaceholderN: false  // No longer a placeholder
          };
          return copy;
        });

        // Update last item image if this is the last item
        if (index === items.length - 1) {
          setLastItemImage(found.image || null);
        }

        // Clear editing state
        delete editingOriginal.current[index];
        setMessage('');

        // Move to draft row for next entry
        setTimeout(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        }, 0);
      } else {
        // Item not found - revert to original item
        setMessage(`Item ${currentCode} not found - reverted to original`);

        // Revert to the complete original item
        if (originalItem) {
          setItems(prev => {
            const copy = [...prev];
            copy[index] = originalItem;
            return copy;
          });
        }

        // Clear editing state
        delete editingOriginal.current[index];

        // Keep focus on code field for retry
        setTimeout(() => {
          codeRefs.current[index]?.focus();
          codeRefs.current[index]?.select();
        }, 100);
      }
    } catch (error) {
      console.error('Error looking up item:', error);
      setMessage('Error looking up item');

      // Revert to original code on error
      setItems(prev => {
        const copy = [...prev];
        copy[index] = { ...copy[index], item_code: originalCode || '' };
        return copy;
      });

      // Clear editing state
      delete editingOriginal.current[index];
    }
  };

  const handleCodeFieldFocus = (index, item) => {
    // Store original item when starting to edit (only if not already editing)
    if (!editingOriginal.current[index]) {
      editingOriginal.current[index] = { ...item };
    }
    setFocusedItemIndex(index);

    // Select all text
    setTimeout(() => {
      codeRefs.current[index]?.select();
    }, 0);
  };

  const handleCodeFieldBlur = (index, e) => {
    if (e?.relatedTarget?.tagName === 'BUTTON') return;

    const currentCode = items[index]?.item_code;
    const originalItem = editingOriginal.current[index];

    if (originalItem && currentCode === originalItem.item_code) {
      delete editingOriginal.current[index];
    }

    // ✅ only clear if focus really moved away
    if (document.activeElement !== codeRefs.current[index]) {
      setFocusedItemIndex(null);
    }
  };

  const handleQtyFieldFocus = (index, item) => {
    setFocusedItemIndex(index);
    // Select all text in quantity field
    setTimeout(() => {
      qtyRefs.current[index]?.select();
    }, 0);
  };

  const handleQtyFieldBlur = (index) => {
    const currentQty = items[index]?.quantity;
    const availableStock = items[index]?.available_stock;
    const isLiveOnWeb = Boolean(items[index]?.is_live) || items[index]?.reserved_stock > 0;
    const parsedQty = parseInt(currentQty);

    // Validate and correct the quantity
    let correctedQty = 1; // Default fallback

    if (isNaN(parsedQty) || parsedQty <= 0 || currentQty === '') {
      // Invalid input (0, negative, empty, or non-number) - revert to 1
      correctedQty = 1;
      setMessage('Quantity must be at least 1');
    } else if (isLiveOnWeb && availableStock !== null && availableStock !== undefined && parsedQty > availableStock) {
      // Over stock only restricted for items that are LIVE on website
      correctedQty = Math.max(1, availableStock);
      setMessage(`Cannot exceed website stock: ${availableStock} available.`);
      setTimeout(() => setMessage(''), 4000);
    } else {
      // Valid quantity (regular in-store items can sell without stock restriction)
      correctedQty = parsedQty;
      setMessage('');
    }

    // Update with corrected value
    setItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], quantity: correctedQty };
      return copy;
    });

    setFocusedItemIndex(null);
  };


  const handleCodeFocus = (index) => {
    setSelectedIndex(index);
    // Snapshot original row for fallback only when actually starting to edit
    if (!editingOriginal.current[index]) {
      editingOriginal.current[index] = { ...items[index] };
    }
  };

  const addFromDraft = async () => {
    const code = String(draftCode || '').trim().toUpperCase();
    if (!code) return;
    const isN = code === 'N';
    try {
      await addItemByCode(code);
    } finally {
      // For N item, don't focus back to input - let addItemToList handle focus to rate
      if (!isN) {
        setTimeout(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        }, 60);
      }
    }
  };

  const removeItem = (index) => {
    if (!canDeleteRecords) {
      setMessage('You do not have permission to delete sale items');
      setTimeout(() => setMessage(''), 2500);
      return;
    }
    setItems(prev => {
      const newItems = prev.filter((_, i) => i !== index);
      // Update last item image if items remain
      if (newItems.length > 0) {
        const lastItem = newItems[newItems.length - 1];
        setLastItemImage(lastItem.image || null);
      } else {
        setLastItemImage(null);
      }
      return newItems;
    });
  };

  const onSave = async () => {
    if (items.length === 0) { setMessage('Add at least one item'); return; }

    // Open payment modal for both new and edit
    setIsPrintMode(false);
    setPaymentInvoiceNo(invoiceNo);
    setPaymentGrandTotal(totals.grandTotal);
    setPaymentModalOpen(true);
  };

  const onPrint = async () => {
    if (items.length === 0) { setMessage('Add at least one item'); return; }

    // Open payment modal in print mode
    setIsPrintMode(true);
    setPaymentInvoiceNo(invoiceNo);
    setPaymentGrandTotal(totals.grandTotal);
    setPaymentModalOpen(true);
  };

  const handleDeleteInvoice = async () => {
    if (!saleToEdit?.id || isDeletingInvoice) return;

    if (!canDeleteRecords) {
      setMessage('You do not have permission to delete invoices');
      return;
    }

    const invoiceLabel = saleToEdit.invoice_no || invoiceNo || `ID ${saleToEdit.id}`;
    const confirmed = window.confirm(
      `Delete invoice ${invoiceLabel}? This will permanently remove this sale and its line items.`
    );
    if (!confirmed) return;

    setIsDeletingInvoice(true);
    try {
      const result = await ipcRenderer.invoke('delete-sale', { id: saleToEdit.id });
      if (result?.success) {
        setMessage(`Invoice ${invoiceLabel} deleted successfully`);
        setTimeout(() => {
          if (onExit) onExit();
          if (onViewSalesList) onViewSalesList();
        }, 150);
      } else {
        setMessage(result?.error || 'Failed to delete invoice');
      }
    } catch (error) {
      console.error('Delete invoice failed:', error);
      setMessage('Failed to delete invoice');
    } finally {
      setIsDeletingInvoice(false);
    }
  };

  const handlePaymentConfirm = async (paymentData) => {
    if (paymentSubmitInProgress.current) return;
    paymentSubmitInProgress.current = true;

    try {
      // Construct payment string and structured object for state
      const paymentsObj = {};
      const paymentMethodStr = paymentData.payments.map(p => {
        const accStr = p.accNo ? ` (${p.accNo})` : '';
        const methodKey = `${p.method}${accStr}`;
        paymentsObj[methodKey] = p.amount;
        return `${methodKey}: ${p.amount}`;
      }).join(', ');

      setReceivedPayments(paymentsObj);

      // Use LOCAL date to avoid UTC off-by-one at midnight (e.g. 00:20 PKT = 19:20 UTC prev day)
      const localSaleDate = new Date(saleDate.getTime() - saleDate.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

      const payload = {
        saleDate: localSaleDate,
        invoiceNo,
        customerName,
        customerPhone,
        notes: saleNotes || saleToEdit?.notes || '',
        items,
        paymentMethod: paymentMethodStr,
        discount: parseFloat(discount) || 0,
        miscCharges: parseFloat(miscCharges) || 0,
        userId: currentUser?.id // Track who made the sale
      };

      // Check if editing or creating new
      if (isEditMode && saleToEdit) {
        payload.id = saleToEdit.id;
        const res = await ipcRenderer.invoke('update-sale', payload);
        if (res?.success !== false) {
          setPaymentModalOpen(false);
          if (isPrintMode) {
            printReceipt(paymentData);
          }
          onSaveSuccess();
        } else {
          setMessage(res?.error || 'Failed to update sale');
          setPaymentModalOpen(false);
        }
      } else {
        const res = await ipcRenderer.invoke('save-sale', payload);
        if (res?.success) {
          setPaymentModalOpen(false);
          // Server may have bumped the invoice number (race with another PC).
          // Use the actual saved value for the receipt.
          if (res.invoiceNo && res.invoiceNo !== invoiceNo) {
            setInvoiceNo(res.invoiceNo);
            paymentData.invoiceNo = res.invoiceNo;
          }
          if (isPrintMode) {
            // Print after save
            printReceipt(paymentData);
            // Reset form after print
            setTimeout(() => {
              setItems([]);
              setCustomerName('');
              setCustomerPhone('');
              setSaleNotes('');
              setLastItemImage(null);
              setDiscount(0);
              setMiscCharges(0);
            }, 500);
          } else {
            setMessage('Sale saved successfully');
            setItems([]);
            setCustomerName('');
            setCustomerPhone('');
            setSaleNotes('');
            setLastItemImage(null);
            setDiscount(0);
            setMiscCharges(0);
          }
          const next = await ipcRenderer.invoke('get-next-sale-invoice');
          setInvoiceNo(next);
          inputRef.current?.focus();
        } else {
          setMessage(res?.error || 'Failed to save');
          setPaymentModalOpen(false);
        }
      }
    } catch (error) {
      console.error('Payment confirmation failed:', error);
      setMessage('Failed to save sale');
      setPaymentModalOpen(false);
    } finally {
      paymentSubmitInProgress.current = false;
    }
  };

  const showPreview = () => {
    if (items.length === 0) { setMessage('Add at least one item'); return; }

    const actualPayments = receivedPayments ? Object.entries(receivedPayments).map(([method, amount]) => ({ method, amount })) : (previewPaymentData?.payments || []);
    const actualTotalReceived = receivedPayments ? Object.values(receivedPayments).reduce((a, b) => a + b, 0) : (previewPaymentData?.totalReceived || totals.grandTotal);
    const actualChange = receivedPayments ? Math.max(0, actualTotalReceived - Math.round(totals.grandTotal)) : (previewPaymentData?.change || 0);

    const previewData = {
      payments: actualPayments.length > 0 ? actualPayments : [{ method: 'Cash (Mock)', amount: totals.grandTotal }],
      totalReceived: actualTotalReceived,
      change: actualChange
    };
    setPreviewPaymentData(previewData);
    setShowReceiptPreview(true);
  };

  const renderWebsiteQrSection = (settings) => {
    if (settings.showWebsiteQr === false) {
      return `
        <div style="border-top: 1px dashed #000; margin: 6px 0;"></div>
        <div style="font-size: 16px; text-align: center; margin-top: 4px; font-weight: bold;">${settings.footerText || 'Visit Again!'}</div>
      `;
    }

    const qrSrc = settings.websiteQrCode || DEFAULT_WEBSITE_QR;
    if (!qrSrc) {
      return `
        <div style="border-top: 1px dashed #000; margin: 6px 0;"></div>
        <div style="font-size: 16px; text-align: center; margin-top: 4px; font-weight: bold;">${settings.footerText || 'Visit Again!'}</div>
      `;
    }

    const size = Number(settings.qrSize) || 48;
    const pos = settings.qrPosition || 'inline-right';
    const webUrl = settings.websiteUrl || 'https://atg-brown.vercel.app/';
    const footer = settings.footerText || 'Visit Again!';

    if (pos === 'inline-right') {
      return `
        <div style="border-top: 1px dashed #000; margin: 6px 0;"></div>
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 2px 0; padding: 0 2px;">
          <div style="flex: 1; text-align: left; min-width: 0;">
            <div style="font-size: 15px; font-weight: bold; line-height: 1.15;">${footer}</div>
            <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.5px; margin-top: 3px;">ORDER ONLINE</div>
            <div style="font-size: 8.5px; font-weight: bold; word-break: break-all; margin-top: 1px;">${webUrl}</div>
          </div>
          <img src="${qrSrc}" style="width: ${size}px; height: ${size}px; flex-shrink: 0; image-rendering: pixelated;" alt="ATG Website QR" />
        </div>
      `;
    }

    if (pos === 'inline-left') {
      return `
        <div style="border-top: 1px dashed #000; margin: 6px 0;"></div>
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 2px 0; padding: 0 2px;">
          <img src="${qrSrc}" style="width: ${size}px; height: ${size}px; flex-shrink: 0; image-rendering: pixelated;" alt="ATG Website QR" />
          <div style="flex: 1; text-align: left; min-width: 0;">
            <div style="font-size: 15px; font-weight: bold; line-height: 1.15;">${footer}</div>
            <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.5px; margin-top: 3px;">ORDER ONLINE</div>
            <div style="font-size: 8.5px; font-weight: bold; word-break: break-all; margin-top: 1px;">${webUrl}</div>
          </div>
        </div>
      `;
    }

    if (pos === 'bottom-compact') {
      return `
        <div style="border-top: 1px dashed #000; margin: 6px 0;"></div>
        <div style="font-size: 15px; text-align: center; font-weight: bold;">${footer}</div>
        <div style="display: flex; align-items: center; justify-content: center; gap: 8px; margin: 3px 0 1px;">
          <img src="${qrSrc}" style="width: ${size}px; height: ${size}px; flex-shrink: 0; image-rendering: pixelated;" alt="ATG Website QR" />
          <div style="text-align: left; line-height: 1.2;">
            <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.5px;">ORDER ONLINE</div>
            <div style="font-size: 8.5px; font-weight: bold; word-break: break-all; margin-top: 1px;">${webUrl}</div>
          </div>
        </div>
      `;
    }

    // Default: small-centered
    return `
      <div style="border-top: 1px dashed #000; margin: 6px 0;"></div>
      <div style="font-size: 15px; text-align: center; font-weight: bold;">${footer}</div>
      <div style="text-align: center; margin-top: 3px; padding-bottom: 2px;">
        <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.5px; margin-bottom: 2px;">ORDER ONLINE</div>
        <img src="${qrSrc}" style="width: ${size}px; height: ${size}px; display: block; margin: 0 auto; image-rendering: pixelated;" alt="ATG Website QR" />
        <div style="font-size: 8.5px; font-weight: bold; margin-top: 2px; word-break: break-all;">${webUrl}</div>
      </div>
    `;
  };

  const generateReceiptHTML = (paymentData) => {
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <style>
          @page { margin: 0; size: 76mm auto; }
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body {
            font-family: 'Courier New', Courier, monospace;
            font-weight: 800 !important;
            width: 100%;
            padding: 2mm;
            margin: 0;
            font-size: 14px;
            line-height: 1.2;
            background: white;
            overflow-x: hidden;
            color: #000;
          }
          .center { text-align: center; }
          .bold { font-weight: bold; }
          .header { font-size: 16px; margin-bottom: 4px; font-weight: bold; }
          .subheader { font-size: 14px; margin-bottom: 2px; }
          .line { border-top: 1px dashed #000; margin: 5px 0; }
          .line-solid { border-top: 2px solid #000; margin: 5px 0; }
          .row { display: flex; justify-content: space-between; margin: 2px 0; }
          .item-row { display: flex; align-items: flex-start; gap: 1px; }
          .item-desc-col { flex: 1; font-size: 14px; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
          .qty-col { width: 40px; text-align: center; font-size: 16px; }
          .amt-col { width: 80px; text-align: right; font-size: 16px; }
          .total-row { font-size: 16px; font-weight: bold; margin-top: 10px; border-top: 2px solid #000; padding-top: 5px; }
          .total-items-row { font-size: 16px; font-weight: bold; margin-top: 5px; }
          .footer { margin-top: 10px; font-size: 15px; }
          .payment-section { margin-top: 5px; font-size: 16px; font-weight: bold; }
        </style>
      </head>
      <body>
        <div class="center header">${receiptSettings.businessName}</div>
        <div class="center subheader">${receiptSettings.address}</div>
        <div class="center subheader">${receiptSettings.phone}</div>
        <div class="center" style="margin-top: 5px; font-style: italic; font-size: 12px;">Thank You For Shopping</div>
        <div class="line"></div>
        <div class="row" style="justify-content: flex-start; gap: 10px;"><span>Invoice:</span><span style="font-size: 20px;" class="bold">${invoiceNo}</span></div>
        <div class="row" style="justify-content: flex-start; gap: 10px;"><span>Date:</span><span>${saleDate.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></div>
        ${customerName ? `<div class="row" style="justify-content: flex-start; gap: 10px;"><span>Customer:</span><span>${customerName}</span></div>` : ''}
        ${customerPhone ? `<div class="row" style="justify-content: flex-start; gap: 10px;"><span>Phone:</span><span>${customerPhone}</span></div>` : ''}
        <div class="line-solid"></div>
        <div class="row bold" style="border-bottom: 1px solid #000; padding-bottom: 2px; margin-bottom: 4px;">
          <span style="flex: 1;">Item</span>
          <span class="qty-col">Qty</span>
          <span class="amt-col">Amount</span>
        </div>
        ${items.map(it => `
          <div class="item-row">
            <span class="item-desc-col">${it.item_code} ${it.item_description}</span>
            <span class="qty-col">${it.quantity}</span>
            <span class="amt-col bold">${(it.quantity * it.sale_rate).toLocaleString()}</span>
          </div>
        `).join('')}
        <div class="row total-row"><span>Total:</span><span style="font-size: 22px;">${Math.round(totals.grandTotal).toLocaleString()}</span></div>
        <div class="row" style="justify-content: flex-start; gap: 10px; font-weight: bold; font-size: 16px;"><span>Total Items:</span><span style="font-size: 22px;">${totals.totalQty}</span></div>
        <div class="line"></div>
        <div class="payment-section">
          <div class="bold center" style="margin-bottom: 5px;">Payment Details</div>
          ${paymentData.payments.map(p => `<div class="row"><span>${p.method}:</span><span style="font-size: 22px;">${p.amount.toLocaleString()}</span></div>`).join('')}
          <div class="line"></div>
          <div class="row bold"><span>Change:</span><span style="font-size: 22px;">${paymentData.change.toLocaleString()}</span></div>
        </div>
        ${renderWebsiteQrSection(receiptSettings)}
      </body>
      </html>
    `;
  };

  const printReceipt = async (paymentData) => {
    const isA4 = receiptSettings.paperSize === 'a4';
    const invoiceData = {
      invoiceNo,
      saleDate,
      customerName,
      customerPhone,
      saleNotes,
      items,
      discount,
      miscCharges,
      totals
    };

    // Generate HTML according to chosen paper format
    const receiptHTML = isA4
      ? generateA4InvoiceHTML(paymentData, invoiceData, receiptSettings)
      : generateReceiptHTML(paymentData);

    // Use Electron IPC to print
    try {
      const result = await ipcRenderer.invoke('print-receipt', {
        html: receiptHTML,
        pageSize: isA4 ? 'A4' : undefined,
        printer: isA4
          ? (receiptSettings.a4Printer || receiptSettings.printer || undefined)
          : (receiptSettings.thermalPrinter || receiptSettings.printer || undefined),
        silent: true,
        copies: isA4 ? (receiptSettings.a4Copies || 1) : (receiptSettings.thermalCopies || 2),
        margins: isA4 ? { marginType: 'printableArea' } : { marginType: 'none' }
      });
      if (result.mode === 'window') {
        setMessage('✓ Print dialog opened');
      }
    } catch (error) {
      console.error('Print error:', error);
      setMessage('Print failed: ' + error.message);
    }
  };

  const handlePaymentCancel = () => {
    setPaymentModalOpen(false);
  };

  const resetFormState = async () => {
    // Load new invoice number
    const inv = await ipcRenderer.invoke('get-next-sale-invoice');
    setInvoiceNo(inv);

    // Reset all state to initial values
    setSaleDate(new Date());
    setCustomerName('');
    setCustomerPhone('');
    setItems([]);
    setReceivedPayments(null);
    setSelectedIndex(null);
    setDraftCode('');
    setMessage('Form reset successfully');
    setFocusedItemIndex(null);
    setStockWarningItem(null);
    setSaleNotes('');
    setLastItemImage(null);
    setDiscount(0);
    setMiscCharges(0);
    editingOriginal.current = {};

    // Increment reset key to force input recreation
    setResetKey(prev => prev + 1);

    // Clear the message after 2 seconds
    setTimeout(() => setMessage(''), 2000);

    // Multiple attempts to ensure focus works
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
      }
    }, 0);

    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.click();
      }
    });

    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      }
    }, 100);

    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
      }
    }, 300);
  };

  const handleResetOrCancel = () => {
    if (saleToEdit) {
      // Cancel edit mode - exit back to list
      onExit();
    } else {
      // Reset form for new sale
      if (window.confirm('Reset the form and clear all items?')) {
        resetFormState();
      }
    }
  };

  // Global Ctrl+S, Ctrl+P, Ctrl+L, and Ctrl+X listener
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if (!isActive) return;

      // ESC key to exit (or close modals if open)
      if (e.key === 'Escape') {
        e.preventDefault();
        // Close modals first if any are open, otherwise exit
        if (paymentModalOpen) {
          setPaymentModalOpen(false);
        } else if (showImageModal) {
          setShowImageModal(false);
        } else if (showReceiptPreview) {
          setShowReceiptPreview(false);
        } else if (showSuggestions) {
          setShowSuggestions(false);
        } else {
          handleExit();
        }
        return;
      }

      if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onSave();
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onPrint();
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        if (onViewSalesList) onViewSalesList();
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'x') {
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
  }, [items, invoiceNo, customerName, saleDate, receivedPayments, saleToEdit, paymentModalOpen, showImageModal, showReceiptPreview, showSuggestions, isDirty, isPrintMode, isActive, discount, currentUser, onViewSalesList, onNewSale, onExit, onSave, onPrint]);

  return (
    <div className="sale-page">
      <div className="sale-topbar">
        <div className="topbar-left">
          <span className="topbar-inv">Invoice: <strong>{invoiceNo}</strong></span>
          <span className="topbar-dt">
            {`${String(saleDate.getDate()).padStart(2, '0')}-${String(saleDate.getMonth() + 1).padStart(2, '0')}-${saleDate.getFullYear()}, ${saleDate.toLocaleString('en-US', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: true
            }).toUpperCase()}`}
          </span>
          {saleToEdit?.updated_at && saleToEdit.updated_at !== saleToEdit.created_at && (
            <span className="topbar-dt" style={{ marginLeft: '15px', color: '#dc2626', fontWeight: 'bold' }}>
              (Updated: {`${String(new Date(saleToEdit.updated_at).getDate()).padStart(2, '0')}-${String(new Date(saleToEdit.updated_at).getMonth() + 1).padStart(2, '0')}-${new Date(saleToEdit.updated_at).getFullYear()}, ${new Date(saleToEdit.updated_at).toLocaleString('en-GB', {
                hour: '2-digit', minute: '2-digit', hour12: true
              }).toUpperCase()}`})
            </span>
          )}
          {onNewSale && !saleToEdit && <button type="button" className="topbar-btn topbar-btn-primary" onClick={onNewSale} title="Open another Sale tab" style={{ marginLeft: '10px' }}>+ New Sale</button>}
        </div>
        <div className="topbar-center">
          <span className="topbar-title yellow">{saleToEdit ? 'Sale Invoice' : 'New Sale'}</span>
          {saleToEdit?.payment_method && (
            <span
              style={{
                marginLeft: '8px',
                background: '#ecfdf5',
                border: '1px solid #6ee7b7',
                color: '#065f46',
                fontWeight: '700',
                fontSize: '12px',
                padding: '3px 10px',
                borderRadius: '6px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px'
              }}
              title="Payment method specified for this order"
            >
              <span>💳 Payment:</span>
              <strong>{saleToEdit.payment_method.split(':')[0]}</strong>
            </span>
          )}
        </div>
        <div className="topbar-right">
          <button type="button" className="topbar-btn topbar-btn-secondary" onClick={onViewSalesList}>View Sales List</button>
          {/*<button 
            type="button" 
            className="topbar-btn topbar-btn-secondary" 
            onClick={handleResetOrCancel}
          >
            {saleToEdit ? 'Cancel' : 'Reset'}
          </button>*/}
          <button type="button" className="topbar-btn topbar-btn-tertiary" onClick={handleExit}>Exit</button>
          {saleToEdit && canDeleteRecords && (
            <button
              type="button"
              className="topbar-btn topbar-btn-danger"
              onClick={handleDeleteInvoice}
              disabled={isDeletingInvoice}
            >
              {isDeletingInvoice ? 'Deleting...' : 'Delete Invoice'}
            </button>
          )}
          {canPreview && <button type="button" className="topbar-btn topbar-btn-secondary" onClick={showPreview}>📄 Preview</button>}
          <button type="button" className="topbar-btn topbar-btn-primary" onClick={onSave}>Save Sale</button>
          <button type="button" className="topbar-btn topbar-btn-primary" onClick={onPrint}>🖨️ Print</button>
        </div>
      </div>

      {/* Collapsible Customer Details at Top */}
      <div className="customer-section">
        <button
          type="button"
          className="customer-toggle"
          onClick={() => setCustomerDetailsOpen(!customerDetailsOpen)}
          aria-expanded={customerDetailsOpen}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '6px 12px',
            background: customerDetailsOpen ? '#eff6ff' : '#fafbff',
            borderBottom: '1px solid #dbeafe',
            cursor: 'pointer'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: '700', color: '#1e40af', fontSize: '13px' }}>
              Customer Details {customerDetailsOpen ? '▼' : '▶'}
            </span>
            {customerName && (
              <span style={{ color: '#0f172a', fontWeight: '700', fontSize: '13px' }}>
                👤 {customerName} {customerPhone ? `(${customerPhone})` : ''}
              </span>
            )}
          </div>
        </button>
        <div className={`customer-details ${customerDetailsOpen ? 'open' : ''}`}>
          <div className="customer-fields">
            <div className="field">
              <label>Customer Name</label>
              <input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Walk-in Customer" />
            </div>
            <div className="field">
              <label>Customer Phone</label>
              <input value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} placeholder="03XX-XXXXXXX" />
            </div>
            <div className="field">
              <label>Notes / Remarks</label>
              <input value={saleNotes} onChange={e => setSaleNotes(e.target.value)} placeholder="Sale notes / remarks..." />
            </div>
          </div>
        </div>
      </div>

      {message && <div className={`message ${message.includes('❌') ? 'message-error' : ''}`}>{message}</div>}

      {/* Stock Warning Confirmation */}
      {stockWarningItem && (
        <div className="stock-warning-bar">
          <span className="stock-warning-text">
            ⚠️ <strong>{stockWarningItem.cleaned}</strong> has <strong>{stockWarningItem.availableStock}</strong> in stock,
            but <strong>{stockWarningItem.inSessionQty}</strong> already added to this sale.
            No remaining stock!
          </span>
          <div className="stock-warning-actions">
            <button className="btn-force-add" onClick={forceAddItem}>Add Anyway</button>
            <button className="btn-cancel-add" onClick={cancelStockWarning}>Cancel</button>
          </div>
        </div>
      )}

      <div className="sale-body">
        <div className="sale-table-wrap">
          <table className="sale-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Code</th>
                <th>Description</th>
                {/*<th>Size</th>*/}
                <th>Qty</th>
                <th className="right">Rate</th>
                <th className="center">Action</th>
                <th>Image</th>
              </tr>
            </thead>
            <tbody>
              {/* Draft entry row at bottom for continuous entry */}
              {items.map((item, index) => (
                <tr key={index} className={focusedItemIndex === index ? 'row-active' : ''}>
                  <td className="center" style={{ color: 'black', fontSize: '1.2rem', fontWeight: '700', width: '30px' }}>{index + 1}</td>
                  <td>
                    <input
                      type="text"
                      ref={el => codeRefs.current[index] = el}
                      value={item.item_code}
                      onChange={(e) => updateCode(index, e.target.value)}
                      onKeyDown={(e) => handleItemKeyDown(e, index)}
                      onFocus={() => handleCodeFieldFocus(index, item)}
                      onBlur={(e) => handleCodeFieldBlur(index, e)}
                      className={`code-field ${item.isPlaceholderN ? 'placeholder-n' : ''}`}
                      placeholder="Code"
                      disabled={item.isLocked && !canEditRate} // Lock code if added and no permission (or just always lock if not "N"?) - User said "cannot edit item number once added"
                    />
                  </td>
                  <td>
                    <div className="desc-cell">
                      <input
                        type="text"
                        ref={el => descRefs.current[index] = el}
                        value={item.item_description}
                        onChange={(e) => updateDescription(index, e.target.value)}
                        onKeyDown={(e) => handleItemKeyDown(e, index)}
                        className="desc-field"
                        placeholder="Description"
                        disabled={!item.isPlaceholderN} // Description only editable for N items
                      />
                      {showSuggestions && suggestionAnchor === index && (() => {
                        const filtered = getFilteredCompanies(item.item_description.split(' ').pop());
                        return filtered.length > 0 ? (
                          <div className="autocomplete-dropdown">
                            {filtered.map((company, i) => (
                              <div
                                key={company}
                                className={`suggestion-item ${i === selectedSuggestionIndex ? 'selected' : ''}`}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  setSelectedSuggestionIndex(i);
                                  applyCompanyAutocomplete(index);
                                }}
                              >
                                {company}
                              </div>
                            ))}
                          </div>
                        ) : null;
                      })()}
                    </div>
                  </td>
                  {/*<td><span className="badge">{item.size}</span></td>*/}
                  <td>
                    <input
                      type="number"
                      ref={el => qtyRefs.current[index] = el}
                      value={item.quantity}
                      onChange={(e) => updateQty(index, e.target.value)}
                      onKeyDown={(e) => handleItemKeyDown(e, index)}
                      onFocus={() => handleQtyFieldFocus(index, item)}
                      onBlur={() => handleQtyFieldBlur(index)}
                      className="qty-field center"
                      min="1"
                    />
                  </td>
                  <td className="right">
                    <input
                      type="number"
                      ref={el => rateRefs.current[index] = el}
                      value={item.sale_rate}
                      onChange={(e) => updateRate(index, e.target.value)}
                      onKeyDown={(e) => handleItemKeyDown(e, index)}
                      onFocus={(e) => e.target.select()}
                      className={`rate-field right ${(!canEditRate && !item.isPlaceholderN) ? 'disabled' : ''}`}
                      disabled={!canEditRate && !item.isPlaceholderN}
                    />
                  </td>

                  <td className="center">
                    <button
                      className="btn-icon"
                      onClick={() => removeItem(index)}
                      tabIndex="-1"
                      disabled={!canDeleteRecords}
                      style={!canDeleteRecords ? { opacity: 0.3, cursor: 'not-allowed' } : undefined}
                      title={!canDeleteRecords ? 'You do not have permission to delete sale items' : 'Remove item'}
                    >
                      ✖
                    </button>
                  </td>
                  <td className="center">
                    {item.image ? (
                      <img
                        src={item.image}
                        alt="Item"
                        className="item-thumb"
                        onClick={() => {
                          setPreviewImage(item.image);
                          setShowImageModal(true);
                        }}
                      />
                    ) : (
                      <span className="no-image">-</span>
                    )}
                  </td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr><td colSpan={10} className="empty">Scan or type an item code to add.</td></tr>
              )}
            </tbody>
          </table>
          <div className="scan-entry">
            <div className="scan-cell">
              <input
                key={`scan-input-${resetKey}`}
                ref={inputRef}
                type="text"
                autoFocus
                tabIndex={0}
                value={draftCode}
                onChange={(e) => setDraftCode(e.target.value)}
                onClick={(e) => {
                  e.target.focus();
                  e.target.select();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addFromDraft();
                  } else if (e.key === 'ArrowUp' && items.length > 0) {
                    e.preventDefault();
                    codeRefs.current[items.length - 1]?.focus();
                  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
                    e.preventDefault();
                    if (!canDeleteRecords) {
                      setMessage('You do not have permission to delete sale items');
                      setTimeout(() => setMessage(''), 2500);
                      return;
                    }
                    if (items.length > 0) {
                      removeItem(items.length - 1);
                      setMessage('Last item removed');
                      setTimeout(() => setMessage(''), 2000);
                    }
                  }
                }}
                placeholder=""
                className="scan-input-inline"
              />
              {/*<button className="btn add" onClick={addFromDraft} onMouseDown={(e) => e.preventDefault()}>Add</button>*/}
            </div>
            {/*<span className="scan-hint">New rows keep adding below</span>*/}
          </div>
        </div>

        {/* Edit Mode Side Panel */}
        {saleToEdit && receivedPayments && (
          <div className="edit-side-panel" style={{
            flex: '0 0 350px', // Fixed small width as requested
            background: '#f9fafb',
            borderLeft: '1px solid #e5e7eb',
            padding: '16px',
            boxSizing: 'border-box',
            overflowY: 'auto'
          }}>
            <h3 style={{ marginTop: 0, color: '#111827', fontSize: '1rem' }}>Payment Details</h3>
            <div style={{ background: 'white', padding: '12px', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
              <h4 style={{ margin: '0 0 8px 0', fontSize: '0.9rem', color: '#4b5563' }}>Received Amounts</h4>
              {Object.entries(receivedPayments).map(([method, amount]) => (
                <div key={method} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f3f4f6' }}>
                  <span style={{ fontWeight: 700, fontSize: '1.2rem' }}>{method}</span>
                  <span style={{ fontWeight: 800, fontSize: '1.5rem' }}>PKR {amount.toLocaleString()}</span>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0 0 0', marginTop: '6px', borderTop: '2px solid #e5e7eb' }}>
                <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>Total Received</span>
                <span style={{ fontWeight: 900, color: '#4f46e5', fontSize: '1.5rem' }}>
                  PKR {Object.values(receivedPayments).reduce((a, b) => a + b, 0).toLocaleString()}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0 0 0', marginTop: '6px', borderTop: '1px dashed #e5e7eb' }}>
                <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>Current Bill</span>
                <span style={{ fontWeight: 900, fontSize: '1.4rem' }}>
                  PKR {Math.round(totals.grandTotal).toLocaleString()}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0 0 0', marginTop: '6px', borderTop: '2px solid #e5e7eb' }}>
                <span style={{ fontWeight: 700, fontSize: '1rem' }}>Balance</span>
                <span style={{
                  fontWeight: 900,
                  fontSize: '1.3rem',
                  color: (Math.round(totals.grandTotal) - Object.values(receivedPayments).reduce((a, b) => a + b, 0)) > 0 ? '#dc2626' : '#16a34a'
                }}>
                  PKR {(Math.round(totals.grandTotal) - Object.values(receivedPayments).reduce((a, b) => a + b, 0)).toLocaleString()}
                </span>
              </div>
            </div>
            <div style={{ marginTop: '16px' }}>
              <p style={{ color: '#6b7280', fontSize: '0.8rem', lineHeight: '1.2' }}>
                * Payment amounts shown are original.
              </p>
            </div>
          </div>
        )}

        {/* Last Item Image Panel */}
        {lastItemImage && (
          <div className="last-item-image-panel">
            <h4 className="image-panel-title">Last Item</h4>
            <img
              src={lastItemImage}
              alt="Last Item"
              className="last-item-full-image"
            />
          </div>
        )}
      </div>

      <footer className="sale-footer">
        <div className="footer-left-group">
          <div className="footer-stock-box">
            <span className="footer-box-label">Stock</span>
            {focusedItemIndex !== null && items[focusedItemIndex] ? <strong>{items[focusedItemIndex].available_stock ?? 'N/A'}</strong> : <span className="footer-placeholder">—</span>}
          </div>
          <div className="footer-purchase-box">
            <span className="footer-box-label">Purchase</span>
            {focusedItemIndex !== null && items[focusedItemIndex] ? <strong>PKR {items[focusedItemIndex].product_purchase_rate ?? 'N/A'}</strong> : <span className="footer-placeholder">—</span>}
          </div>
        </div>
        <div className="footer-subtotal">
          <span>Subtotal</span>
          <span>{Math.round(totals.subTotal).toLocaleString()}</span>
        </div>
        {canApplyDiscountMisc && (
          <>
            <div className="footer-discount">
              <span>Misc (+)</span>
              <input
                type="number"
                className="discount-input"
                value={miscCharges}
                onChange={(e) => setMiscCharges(e.target.value)}
                placeholder="+"
                style={{ color: '#059669', borderBottomColor: '#059669' }}
              />
            </div>
            <div className="footer-discount">
              <span>Discount (-)</span>
              <input
                type="number"
                className="discount-input"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                placeholder="-"
              />
            </div>
          </>
        )}
        <div className="footer-total-qty">
          <span>Total Qty</span>
          <strong>{totals.totalQty}</strong>
        </div>
        <div className="footer-grand">
          <span>Grand Total</span>
          <strong>{Math.round(totals.grandTotal).toLocaleString()}</strong>
        </div>
      </footer>

      <PaymentModal
        open={paymentModalOpen}
        invoiceNo={paymentInvoiceNo}
        grandTotal={totals.grandTotal}
        isEditMode={isEditMode}
        existingPayments={isEditMode && receivedPayments ? receivedPayments : null}
        onConfirm={handlePaymentConfirm}
        onCancel={handlePaymentCancel}
        onChange={(data) => {
          setPreviewPaymentData(data);
        }}
        cashOnly={cashOnly}
      />

      {/* Image Preview Modal */}
      {showImageModal && (
        <div className="image-modal-overlay" onClick={() => setShowImageModal(false)}>
          <div className="image-modal-content" onClick={e => e.stopPropagation()}>
            <button className="modal-close-btn" onClick={() => setShowImageModal(false)}>✕</button>
            <img src={previewImage} alt="Full Preview" className="full-preview-image" />
          </div>
        </div>
      )}

      {/* Receipt Preview Modal */}
      {showReceiptPreview && previewPaymentData && (
        <div className="image-modal-overlay" onClick={() => setShowReceiptPreview(false)}>
          <div className="receipt-preview-modal" onClick={e => e.stopPropagation()}>
            <div className="receipt-preview-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <h3 style={{ margin: 0 }}>Receipt & Invoice Preview</h3>
                {!editingReceipt && (
                  <div style={{ display: 'flex', background: '#e2e8f0', padding: '2px', borderRadius: '6px', gap: '2px' }}>
                    <button
                      type="button"
                      style={{
                        padding: '4px 10px',
                        fontSize: '12px',
                        fontWeight: previewPaperFormat === 'thermal' ? 700 : 500,
                        background: previewPaperFormat === 'thermal' ? '#fff' : 'none',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        color: previewPaperFormat === 'thermal' ? '#0f172a' : '#64748b'
                      }}
                      onClick={() => setPreviewPaperFormat('thermal')}
                    >
                      🧾 Thermal (76mm)
                    </button>
                    <button
                      type="button"
                      style={{
                        padding: '4px 10px',
                        fontSize: '12px',
                        fontWeight: previewPaperFormat === 'a4' ? 700 : 500,
                        background: previewPaperFormat === 'a4' ? '#fff' : 'none',
                        border: 'none',
                        borderRadius: '4px',
                        cursor: 'pointer',
                        color: previewPaperFormat === 'a4' ? '#0f172a' : '#64748b'
                      }}
                      onClick={() => setPreviewPaperFormat('a4')}
                    >
                      📄 A4 Sheet
                    </button>
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  className="btn-edit-receipt"
                  onClick={() => setEditingReceipt(!editingReceipt)}
                >
                  {editingReceipt ? '✓ Done' : '⚙️ Print Settings'}
                </button>
                <button className="modal-close-btn" onClick={() => setShowReceiptPreview(false)}>✕</button>
              </div>
            </div>

            {editingReceipt ? (
              <div className="receipt-edit-panel">
                <div className="receipt-edit-form">
                  <div className="receipt-field" style={{ background: '#f0fdf4', padding: '10px', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
                    <label style={{ color: '#166534', fontWeight: 800 }}>Default Invoice Paper Format</label>
                    <select
                      value={receiptSettings.paperSize || 'thermal'}
                      onChange={e => persistReceiptSettings({ ...receiptSettings, paperSize: e.target.value })}
                      style={{ fontWeight: 700 }}
                    >
                      <option value="thermal">🧾 Thermal Receipt (76mm Roll) — Fast POS counter printing</option>
                      <option value="a4">📄 A4 Page (Standard Sheet) — Full branded invoice for laser/inkjet</option>
                    </select>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div className="receipt-field">
                      <label>Thermal Receipt Printer</label>
                      <select
                        value={receiptSettings.thermalPrinter || receiptSettings.printer || ''}
                        onChange={e => persistReceiptSettings({ ...receiptSettings, thermalPrinter: e.target.value })}
                      >
                        <option value="">Default POS Printer</option>
                        {printerList.map(p => (
                          <option key={p.name} value={p.name}>{p.name}{p.isDefault ? ' (Default)' : ''}</option>
                        ))}
                      </select>
                    </div>
                    <div className="receipt-field">
                      <label>A4 Invoice Printer</label>
                      <select
                        value={receiptSettings.a4Printer || ''}
                        onChange={e => persistReceiptSettings({ ...receiptSettings, a4Printer: e.target.value })}
                      >
                        <option value="">Default Office Printer</option>
                        {printerList.map(p => (
                          <option key={p.name} value={p.name}>{p.name}{p.isDefault ? ' (Default)' : ''}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div className="receipt-field">
                      <label>Thermal Copies</label>
                      <input
                        type="number"
                        min="1"
                        max="5"
                        value={receiptSettings.thermalCopies || 2}
                        onChange={e => persistReceiptSettings({ ...receiptSettings, thermalCopies: parseInt(e.target.value, 10) || 1 })}
                      />
                    </div>
                    <div className="receipt-field">
                      <label>A4 Invoice Copies</label>
                      <input
                        type="number"
                        min="1"
                        max="5"
                        value={receiptSettings.a4Copies || 1}
                        onChange={e => persistReceiptSettings({ ...receiptSettings, a4Copies: parseInt(e.target.value, 10) || 1 })}
                      />
                    </div>
                  </div>

                  <div className="receipt-field">
                    <label>Business Name</label>
                    <input
                      type="text"
                      value={receiptSettings.businessName}
                      onChange={e => persistReceiptSettings({ ...receiptSettings, businessName: e.target.value })}
                    />
                  </div>
                  <div className="receipt-field">
                    <label>Address</label>
                    <input
                      type="text"
                      value={receiptSettings.address}
                      onChange={e => persistReceiptSettings({ ...receiptSettings, address: e.target.value })}
                    />
                  </div>
                  <div className="receipt-field">
                    <label>Phone</label>
                    <input
                      type="text"
                      value={receiptSettings.phone}
                      onChange={e => persistReceiptSettings({ ...receiptSettings, phone: e.target.value })}
                    />
                  </div>
                  <div className="receipt-field">
                    <label>Footer Text</label>
                    <input
                      type="text"
                      value={receiptSettings.footerText}
                      onChange={e => persistReceiptSettings({ ...receiptSettings, footerText: e.target.value })}
                    />
                  </div>
                  <div className="receipt-field">
                    <label>Website URL (for QR Code)</label>
                    <input
                      type="text"
                      value={receiptSettings.websiteUrl || ''}
                      placeholder="https://atg-brown.vercel.app/"
                      onChange={async e => {
                        const newUrl = e.target.value;
                        let newQr = receiptSettings.websiteQrCode;
                        try {
                          const qrRes = await ipcRenderer.invoke('generate-qr-code', newUrl);
                          if (qrRes && qrRes.dataUrl) newQr = qrRes.dataUrl;
                        } catch (_) { }
                        persistReceiptSettings({ ...receiptSettings, websiteUrl: newUrl, websiteQrCode: newQr });
                      }}
                    />
                  </div>
                  <div className="receipt-field">
                    <label>QR Code Layout & Position (Thermal)</label>
                    <select
                      value={receiptSettings.qrPosition || 'inline-right'}
                      onChange={e => persistReceiptSettings({ ...receiptSettings, qrPosition: e.target.value })}
                    >
                      <option value="inline-right">Side by Side (QR on Right - Saves most paper)</option>
                      <option value="inline-left">Side by Side (QR on Left - Saves most paper)</option>
                      <option value="bottom-compact">Compact Row (Below Footer)</option>
                      <option value="small-centered">Small Centered</option>
                    </select>
                  </div>
                  <div className="receipt-field">
                    <label>QR Code Size (Thermal)</label>
                    <select
                      value={receiptSettings.qrSize || 48}
                      onChange={e => persistReceiptSettings({ ...receiptSettings, qrSize: Number(e.target.value) })}
                    >
                      <option value="40">Extra Small (40px)</option>
                      <option value="48">Small / Compact (48px - Recommended)</option>
                      <option value="56">Medium (56px)</option>
                      <option value="70">Large (70px)</option>
                    </select>
                  </div>
                  <div className="receipt-field-checkbox" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '10px' }}>
                    <input
                      type="checkbox"
                      id="showWebsiteQr"
                      checked={receiptSettings.showWebsiteQr !== false}
                      onChange={e => persistReceiptSettings({ ...receiptSettings, showWebsiteQr: e.target.checked })}
                    />
                    <label htmlFor="showWebsiteQr" style={{ margin: 0, cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem' }}>
                      Print Website QR Code at bottom of thermal receipt
                    </label>
                  </div>
                </div>
              </div>
            ) : (
              <div className="receipt-preview-content">
                <iframe
                  srcDoc={previewPaperFormat === 'a4'
                    ? generateA4InvoiceHTML(previewPaymentData, { invoiceNo, saleDate, customerName, customerPhone, saleNotes, items, discount, miscCharges, totals }, receiptSettings)
                    : generateReceiptHTML(previewPaymentData)}
                  style={{
                    width: '100%',
                    height: '100%',
                    border: 'none',
                    background: 'white'
                  }}
                  title="Receipt Preview"
                />
              </div>
            )}

            <div className="receipt-preview-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '12px', color: '#64748b' }}>
                Default Format: <strong>{receiptSettings.paperSize === 'a4' ? 'A4 Page (Standard Sheet)' : 'Thermal (76mm Roll)'}</strong>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    printReceipt(previewPaymentData);
                    setShowReceiptPreview(false);
                  }}
                >
                  🖨️ Print Now
                </button>
                <button className="btn btn-secondary" onClick={() => setShowReceiptPreview(false)}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default NewSale;
