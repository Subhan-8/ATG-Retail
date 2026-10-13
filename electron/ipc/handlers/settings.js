const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const QRCode = require('qrcode');
const PDFDocument = require('pdfkit');
const FormData = require('form-data');
const { sendPDFDirect, sendMessageDirect, startWhatsAppEngine, stopWhatsAppEngine } = require('../../whatsapp-bridge');
const nodeFetch = require('node-fetch');
const { URLSearchParams } = require('url');
const { getCloudConfig, DEFAULT_CLOUD_SETTINGS, testCloudConnection, fetchWebOrderReceipt, supabase: cloudSupabase } = require('../../cloud-sync');
const { sendShopWhatsapp, rs: rsShort } = require('../../shop-alerts');

module.exports = function registerSettingsHandlers(ipcMain, store, reloadCloudSettings, db, saveDatabase, getWebOrderHandler = () => null) {
    /**
     * Copies Email Settings + WhatsApp Settings → "Website alerts (CallMeBot)" to the private
     * Supabase table shop_notify_settings (supabase/migrations/shop_notifications.sql), so the
     * website can alert the shop about holds and new orders while this PC is off
     * (web/src/lib/shop-alerts.ts). Only the server PC calls this (save handlers run there).
     */
    async function pushShopNotifySettings() {
      try {
        const cloud = getCloudConfig();
        if (!cloud.supabaseUrl || !cloud.supabaseServiceKey) return { pushed: false, reason: 'Cloud settings missing' };
        const email = store.get('emailSettings') || {};
        const wa = store.get('whatsappSettings') || {};
        const row = {
          id: 1,
          smtp_host: email.smtpHost || null,
          smtp_port: parseInt(email.smtpPort || '587', 10) || 587,
          smtp_secure: Boolean(email.smtpSecure),
          smtp_user: email.smtpUser || null,
          smtp_pass: email.smtpPass || null,
          sender_name: email.senderName || null,
          recipient_email: email.recipientEmail || null,
          callmebot_phone: null,
          callmebot_apikey: null,
          shop_name: (store.get('receiptSettings') || {}).businessName || null,
          updated_at: new Date().toISOString(),
        };
        const { error } = await cloudSupabase.from('shop_notify_settings').upsert(row, { onConflict: 'id' });
        if (error) {
          const missing = /shop_notify_settings/i.test(error.message || '') || ['42P01', 'PGRST205'].includes(error.code);
          const reason = missing ? 'Run supabase/migrations/shop_notifications.sql in Supabase to turn on website alerts.' : error.message;
          console.warn('[SHOP-ALERT] Could not copy alert settings to the website:', reason);
          return { pushed: false, reason };
        }
        console.log('[SHOP-ALERT] Alert settings copied to the website');
        return { pushed: true, email: Boolean(row.smtp_host && row.smtp_user && row.smtp_pass), whatsapp: false };
      } catch (err) {
        console.warn('[SHOP-ALERT] Could not copy alert settings to the website:', err.message);
        return { pushed: false, reason: err.message };
      }
    }

    // ==================== PAYMENT ACCOUNTS HANDLERS ====================
    // Stored in the server's electron-store so all PCs share the same saved
    // JazzCash/EasyPaisa account numbers and per-method defaults.
  
    ipcMain.handle('get-payment-accounts', async () => {
      return store.get('paymentAccounts', { savedAccounts: [], defaultAccounts: {} });
    });
  
    ipcMain.handle('save-payment-accounts', async (event, { savedAccounts, defaultAccounts }) => {
      store.set('paymentAccounts', { savedAccounts, defaultAccounts });
      return { success: true };
    });
  
    // ==================== RECEIPT SETTINGS HANDLERS ====================
    // Stored in the server's electron-store so both PCs print receipts with
    // the same business name / address / phone / footer and QR code.
  
    ipcMain.handle('get-receipt-settings', async () => {
      try {
        const settings = store.get('receiptSettings') || {};
        const cloud = getCloudConfig();
        const websiteUrl = settings.websiteUrl || cloud.websiteUrl || 'https://atg-brown.vercel.app/';
        const showWebsiteQr = settings.showWebsiteQr !== undefined ? settings.showWebsiteQr : true;
        let websiteQrCode = '';
        try {
          websiteQrCode = await QRCode.toDataURL(websiteUrl, { margin: 1, width: 140 });
        } catch (_) {}
  
        return {
          businessName: settings.businessName || 'AL-TOUHEED GARMENTS',
          address: settings.address || 'Your Address Here',
          phone: settings.phone || 'Contact: 03XX-XXXXXXX',
          footerText: settings.footerText || 'Visit Again!',
          printer: settings.printer || '',
          websiteUrl,
          showWebsiteQr,
          websiteQrCode
        };
      } catch (error) {
        console.error('Error getting receipt settings:', error);
        return null;
      }
    });
  
    ipcMain.handle('save-receipt-settings', async (event, settings) => {
      try {
        store.set('receiptSettings', settings);
        let websiteQrCode = '';
        if (settings.websiteUrl) {
          try {
            websiteQrCode = await QRCode.toDataURL(settings.websiteUrl, { margin: 1, width: 140 });
          } catch (_) {}
        }
        return { success: true, websiteQrCode };
      } catch (error) {
        console.error('Error saving receipt settings:', error);
        return { success: false, error: error.message };
      }
    });
  
    // ==================== CLOUD / SUPABASE SETTINGS HANDLERS ====================
  
    ipcMain.handle('get-cloud-settings', async () => {
      try {
        const config = getCloudConfig();
        let websiteQrCode = '';
        try {
          websiteQrCode = await QRCode.toDataURL(config.websiteUrl || 'https://atg-brown.vercel.app/', { margin: 1, width: 160 });
        } catch (_) {}
        return { ...config, websiteQrCode };
      } catch (error) {
        console.error('Error getting cloud settings:', error);
        return DEFAULT_CLOUD_SETTINGS;
      }
    });
  
    ipcMain.handle('save-cloud-settings', async (event, settings) => {
      try {
        store.set('cloudSettings', {
          supabaseUrl: (settings.supabaseUrl || '').trim(),
          supabaseAnonKey: (settings.supabaseAnonKey || '').trim(),
          supabaseServiceKey: (settings.supabaseServiceKey || '').trim(),
          websiteUrl: (settings.websiteUrl || '').trim() || 'https://atg-brown.vercel.app/'
        });
  
        // Also sync websiteUrl to receiptSettings so thermal invoices get the updated URL
        const rSettings = store.get('receiptSettings') || {};
        rSettings.websiteUrl = (settings.websiteUrl || '').trim() || 'https://atg-brown.vercel.app/';
        store.set('receiptSettings', rSettings);
  
        // Re-initialize cloud sync with new credentials & restart order listener
        reloadCloudSettings(db, getWebOrderHandler());
  
        let websiteQrCode = '';
        try {
          websiteQrCode = await QRCode.toDataURL(rSettings.websiteUrl, { margin: 1, width: 160 });
        } catch (_) {}
  
        return { success: true, websiteQrCode };
      } catch (error) {
        console.error('Error saving cloud settings:', error);
        return { success: false, error: error.message };
      }
    });
  
    ipcMain.handle('test-cloud-settings', async (event, settings) => {
      try {
        return await testCloudConnection(settings);
      } catch (error) {
        return { success: false, error: error.message };
      }
    });
  
    ipcMain.handle('generate-qr-code', async (event, text, options = {}) => {
      try {
        const dataUrl = await QRCode.toDataURL(text || 'https://atg-brown.vercel.app/', {
          margin: options.margin !== undefined ? options.margin : 1,
          width: options.width || 160
        });
        return { success: true, dataUrl };
      } catch (err) {
        return { success: false, error: err.message };
      }
    });
  
    ipcMain.handle('get-web-order-receipt', async (event, payload = {}) => {
      try {
        const res = await fetchWebOrderReceipt(db, payload.webOrderNumber, payload.saleId);
        if (res && res.success) {
          saveDatabase();
        }
        return res;
      } catch (err) {
        return { success: false, error: err.message };
      }
    });
  
    // ==================== EMAIL SETTINGS HANDLERS ====================
  
    ipcMain.handle('get-email-settings', async () => {
      try {
        const settings = store.get('emailSettings');
        return settings || {
          enabled: false,
          smtpHost: 'smtp.gmail.com',
          smtpPort: '587',
          smtpSecure: false,
          smtpUser: '',
          smtpPass: '',
          recipientEmail: '',
          senderName: 'Al-Touheed Garments'
        };
      } catch (error) {
        console.error('Error getting email settings:', error);
        return null;
      }
    });
  
    ipcMain.handle('save-email-settings', async (event, settings) => {
      try {
        store.set('emailSettings', settings);
        // The website sends order alerts with these too (works when this PC is off)
        const website = await pushShopNotifySettings();
        return { success: true, website };
      } catch (error) {
        console.error('Error saving email settings:', error);
        return { success: false, error: error.message };
      }
    });
  
    ipcMain.handle('test-email', async (event, settings) => {
      try {
        const transporter = nodemailer.createTransport({
          host: settings.smtpHost,
          port: parseInt(settings.smtpPort),
          secure: settings.smtpSecure,
          auth: {
            user: settings.smtpUser,
            pass: settings.smtpPass
          }
        });
  
        await transporter.sendMail({
          from: `"${settings.senderName}" < ${settings.smtpUser}> `,
          to: settings.recipientEmail || settings.smtpUser,
          subject: 'Test Email - Al-Touheed Garments',
          text: 'This is a test email from Al-Touheed Garments billing system.',
          html: '<p>This is a <b>test email</b> from Al-Touheed Garments billing system.</p><p>Your email settings are working correctly!</p>'
        });
  
        return { success: true };
      } catch (error) {
        console.error('Error sending test email:', error);
        return { success: false, error: error.message };
      }
    });
  
    // ==================== WHATSAPP SETTINGS HANDLERS ====================
  
    ipcMain.handle('get-whatsapp-settings', async () => {
      try {
        const settings = store.get('whatsappSettings');
        return settings || {
          enabled: false,
          phoneNumberId: '',
          accessToken: '',
          alwaysSendTo: ''
        };
      } catch (error) {
        console.error('Error getting whatsapp settings:', error);
        return null;
      }
    });
  
    // WhatsApp Settings → "Website alerts (CallMeBot)" → Send Test (form values, not yet saved)
    ipcMain.handle('test-callmebot', async (event, { phone, apiKey } = {}) => {
      try {
        let to = String(phone || '').replace(/[^\d+]/g, '');
        if (to.startsWith('0')) to = `+92${to.slice(1)}`;
        if (!to.startsWith('+')) to = `+${to}`;
        if (to.replace(/\D/g, '').length < 10 || !apiKey) return { success: false, error: 'Enter your WhatsApp number and the CallMeBot API key first.' };
        const url = `https://api.callmebot.com/whatsapp.php?${new URLSearchParams({ phone: to, text: '✅ Test from ATG — website order alerts will arrive here, even when the shop PC is off.', apikey: String(apiKey).trim() })}`;
        const res = await nodeFetch(url, { timeout: 15000 });
        const body = await res.text();
        if (!res.ok || /APIKey is invalid|not allowed|ERROR:/i.test(body.slice(0, 600))) {
          return { success: false, error: body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) || `HTTP ${res.status}` };
        }
        return { success: true };
      } catch (err) {
        return { success: false, error: err.message };
      }
    });

    // WhatsApp Settings → "Web Order Alerts To" → Send Test (uses the form's unsaved values)
    ipcMain.handle('test-shop-whatsapp', async (event, settings) => {
      const formStore = { get: (key) => (key === 'whatsappSettings' ? { ...(store.get('whatsappSettings') || {}), ...(settings || {}) } : store.get(key)) };
      return sendShopWhatsapp(formStore, '✅ Test alert from ATG — web order alerts will arrive on this number.', 'test');
    });

    ipcMain.handle('save-whatsapp-settings', async (event, settings) => {
      try {
        store.set('whatsappSettings', settings);
        if (settings && settings.enabled && settings.mode === 'web') {
          startWhatsAppEngine();
        } else {
          stopWhatsAppEngine();
        }
        const website = await pushShopNotifySettings();
        return { success: true, website };
      } catch (error) {
        console.error('Error saving whatsapp settings:', error);
        return { success: false, error: error.message };
      }
    });
  
    ipcMain.handle('test-whatsapp-connection', async (event, settings) => {
      try {
        if (settings.mode === 'web') {
          return { success: true };
        }
  
        console.log(`[WHATSAPP] Testing connection for Phone ID: ${settings.phoneNumberId}`);
        const res = await fetch(`https://graph.facebook.com/v18.0/${settings.phoneNumberId}?fields=display_phone_number,quality_rating`, {
          headers: {
            'Authorization': `Bearer ${settings.accessToken}`
          }
        });
  
        if (!res.ok) {
          const errorText = await res.text();
          let parsed;
          try { parsed = JSON.parse(errorText); } catch (e) { parsed = { error: { message: errorText } }; }
  
          const errMsg = parsed.error?.message || errorText;
          const errCode = parsed.error?.code;
  
          if (errCode === 190) {
            throw new Error('Access Token is invalid or expired. Please check your Meta App System User settings.');
          } else if (errCode === 100) {
            throw new Error('Invalid Phone Number ID. Please ensure you are using the ID from the "WhatsApp Setup" page.');
          }
          throw new Error(`WhatsApp API Error (${res.status}): ${errMsg}`);
        }
  
        const data = await res.json();
        return { success: true, phone: data.display_phone_number };
      } catch (error) {
        console.error('[WHATSAPP] Connection test failed:', error.message);
        return { success: false, error: error.message };
      }
    });
  
    // ==================== PDF GENERATION & EMAIL/WHATSAPP SENDING ====================
  
    async function generateInvoicePDF(saleId, saleData, items) {
      return new Promise((resolve, reject) => {
        try {
          const doc = new PDFDocument({ size: 'A4', margin: 50 });
          const chunks = [];
  
          doc.on('data', chunk => chunks.push(chunk));
          doc.on('end', () => resolve(Buffer.concat(chunks)));
          doc.on('error', reject);
  
          // Header
          doc.fontSize(24).font('Helvetica-Bold').text('AL-TOUHEED GARMENTS', { align: 'center' });
          doc.fontSize(12).font('Helvetica-Bold').text('Invoice', { align: 'center' });
          doc.moveDown();
  
          // Invoice Details
          doc.fontSize(12);
          doc.font('Helvetica-Bold').text('Invoice #:', 50, 120);
          doc.font('Helvetica').text(`${saleData.invoiceNo} `, 120, 120);
  
          // Fetch the actual save time from database to avoid timezone issues
          let displayDate = saleData.saleDate;
          if (saleId) {
            try {
              const timeStmt = db.prepare('SELECT created_at FROM sales WHERE id = ?');
              timeStmt.bind([saleId]);
              if (timeStmt.step()) {
                displayDate = timeStmt.getAsObject().created_at;
              }
              timeStmt.free();
            } catch (e) {
              console.error('Failed to fetch sale time:', e);
            }
          }
  
          // Format date/time
          const formattedDate = new Date(displayDate.replace(' ', 'T')).toLocaleString('en-GB', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
          }).toUpperCase();
  
          doc.font('Helvetica-Bold').text('Date:', 50, 140);
          doc.font('Helvetica').text(formattedDate, 120, 140);
  
          if (saleData.customerName) {
            doc.font('Helvetica-Bold').text('Customer:', 50, 160);
            doc.font('Helvetica').text(saleData.customerName, 120, 160);
            if (saleData.customerPhone) {
              doc.font('Helvetica-Bold').text('Phone:', 50, 180);
              doc.font('Helvetica').text(saleData.customerPhone, 120, 180);
            }
          }
  
          // Items Table Header
          const tableTop = saleData.customerName ? 220 : 180;
          doc.moveDown();
          doc.fontSize(12).font('Helvetica-Bold');
  
          const colX = { no: 50, code: 80, desc: 150, qty: 350, rate: 410, total: 480 };
          const lineY = tableTop - 5;
  
          doc.text('#', colX.no, tableTop);
          doc.text('Code', colX.code, tableTop);
          doc.text('Description', colX.desc, tableTop);
          doc.text('Qty', colX.qty, tableTop);
          doc.text('Rate', colX.rate, tableTop);
          doc.text('Total', colX.total, tableTop);
  
          doc.moveTo(50, lineY + 20).lineTo(550, lineY + 20).stroke();
  
          // Items
          doc.font('Helvetica').fontSize(11);
          let yPos = tableTop + 25;
          const lineHeight = 20;
  
          items.forEach((item, index) => {
            // Check if we need a new page
            if (yPos > 700) {
              doc.addPage();
              yPos = 50;
              doc.fontSize(11).font('Helvetica');
            }
  
            const total = (item.quantity || 0) * (item.sale_rate || 0);
  
            doc.text(`${index + 1} `, colX.no, yPos, { width: 25 });
            doc.text(item.item_code || '', colX.code, yPos, { width: 65 });
            doc.text(item.item_description || '', colX.desc, yPos, { width: 195 });
            doc.text(`${item.quantity} `, colX.qty, yPos, { width: 55 });
            doc.text(`${item.sale_rate} `, colX.rate, yPos, { width: 65 });
            doc.text(`${total.toFixed(0)} `, colX.total, yPos, { width: 65 });
  
            yPos += lineHeight;
  
            // Add image if available
            if (item.image && item.image.startsWith('data:image')) {
              try {
                // Extract base64 data
                const base64Data = item.image.split(',')[1];
                const imgBuffer = Buffer.from(base64Data, 'base64');
  
                // Check if we need a new page for image
                if (yPos > 650) {
                  doc.addPage();
                  yPos = 50;
                  doc.fontSize(11).font('Helvetica');
                }
  
                doc.image(imgBuffer, colX.desc, yPos, { width: 80, height: 80 });
                yPos += 90;
              } catch (imgError) {
                console.error('Error adding image to PDF:', imgError);
              }
            }
          });
  
          // Totals Section
          yPos += 20;
          if (yPos > 680) {
            doc.addPage();
            yPos = 50;
          }
  
          doc.moveTo(350, yPos).lineTo(550, yPos).stroke();
          yPos += 10;
  
          const subtotal = items.reduce((sum, item) => sum + (item.quantity * item.sale_rate), 0);
          const discount = parseFloat(saleData.discount) || 0;
          const grandTotal = subtotal - discount;
  
          doc.fontSize(12).font('Helvetica-Bold');
          doc.text('Subtotal:', 350, yPos);
          doc.font('Helvetica').text(`PKR ${subtotal.toFixed(0)} `, 480, yPos, { align: 'right' });
  
          if (discount > 0) {
            yPos += 20;
            doc.font('Helvetica-Bold').text('Discount:', 350, yPos);
            doc.font('Helvetica').text(`PKR ${discount.toFixed(0)} `, 480, yPos, { align: 'right' });
          }
  
          yPos += 20;
          doc.fontSize(14).font('Helvetica-Bold');
          doc.text('Grand Total:', 350, yPos);
          doc.text(`PKR ${grandTotal.toFixed(0)} `, 480, yPos, { align: 'right' });
  
          if (saleData.paymentMethod) {
            yPos += 25;
            doc.fontSize(11).font('Helvetica-Bold');
            doc.text('Payment:', 350, yPos);
            doc.font('Helvetica').text(saleData.paymentMethod, 450, yPos);
          }
  
          // Footer
          doc.fontSize(10).font('Helvetica-Oblique');
          doc.text('Thank you for your business!', 50, 750, { align: 'center', width: 500 });
  
          doc.end();
        } catch (error) {
          reject(error);
        }
      });
    }
  
    async function sendInvoiceEmail(saleId, saleData, items) {
      try {
        const settings = store.get('emailSettings');
  
        if (!settings || !settings.enabled) {
          console.log('Email sending is disabled');
          return { success: false, reason: 'disabled' };
        }
  
        if (!settings.recipientEmail) {
          console.log('No recipient email configured');
          return { success: false, reason: 'no-recipient' };
        }
  
        // Generate PDF
        const pdfBuffer = await generateInvoicePDF(saleId, saleData, items);
  
        // Create transporter
        const transporter = nodemailer.createTransport({
          host: settings.smtpHost,
          port: parseInt(settings.smtpPort),
          secure: settings.smtpSecure,
          auth: {
            user: settings.smtpUser,
            pass: settings.smtpPass
          }
        });
  
        // Send email with PDF attachment
        await transporter.sendMail({
          from: `"${settings.senderName}" < ${settings.smtpUser}> `,
          to: settings.recipientEmail,
          subject: `Invoice #${saleData.invoiceNo} - Al - Touheed Garments`,
          text: `Please find attached invoice #${saleData.invoiceNo} from Al - Touheed Garments.`,
          html: `
        < div style = "font-family: Arial, sans-serif; padding: 20px;" >
            <h2>Invoice #${saleData.invoiceNo}</h2>
            <p>Date: ${new Date(saleData.saleDate).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>
            ${saleData.customerName ? `<p>Customer: ${saleData.customerName}</p>` : ''}
            <p>Total Amount: <strong>PKR ${items.reduce((sum, item) => sum + (item.quantity * item.sale_rate), 0) - (parseFloat(saleData.discount) || 0)}</strong></p>
            <p>Please find the detailed invoice attached as PDF.</p>
            <p style="color: #666; font-size: 12px; margin-top: 30px;">Thank you for your business!</p>
            <p style="color: #666; font-size: 12px;">Al-Touheed Garments</p>
          </div >
        `,
          attachments: [
            {
              filename: `Invoice - ${saleData.invoiceNo}.pdf`,
              content: pdfBuffer,
              contentType: 'application/pdf'
            }
          ]
        });
  
        console.log(`Invoice email sent successfully for sale #${saleId}`);
        return { success: true };
      } catch (error) {
        console.error('Error sending invoice email:', error);
        return { success: false, error: error.message };
      }
    }
  
    async function sendInvoiceWhatsapp(saleId, saleData, items) {
      try {
        const settings = store.get('whatsappSettings');
  
        if (!settings || !settings.enabled) {
          console.log('WhatsApp sending is disabled');
          return { success: false, reason: 'disabled' };
        }
  
        const recipient = settings.alwaysSendTo || saleData.customerPhone;
        if (!recipient) {
          console.log('No recipient phone number provided');
          return { success: false, reason: 'no-phone' };
        }
  
        // --- MODE 1: WhatsApp Web (Direct Internal Engine) ---
        if (settings.mode === 'web') {
          console.log('[WHATSAPP-WEB] Sending via internal engine...');
  
          // Generate PDF
          const pdfBuffer = await generateInvoicePDF(saleId, saleData, items);
  
          // Call bridge directly
          const result = await sendPDFDirect(
            recipient,
            pdfBuffer,
            `Invoice-${saleData.invoiceNo}.pdf`,
            `Here is your invoice #${saleData.invoiceNo} from Al-Touheed Garments.`
          );
  
          if (result) {
            console.log(`Invoice sent via WhatsApp Web for sale #${saleId}`);
            return { success: true };
          } else {
            throw new Error('Failed to send via internal WhatsApp engine');
          }
        }
  
        // --- MODE 2: WhatsApp Cloud API (Existing Meta implementation) ---
        if (!settings.phoneNumberId || !settings.accessToken) {
          console.log('WhatsApp API details missing');
          return { success: false, reason: 'no-credentials' };
        }
  
        // Generate PDF
        const pdfBuffer = await generateInvoicePDF(saleId, saleData, items);
  
        // Format phone for Meta API (No plus, no leading zero for Pak)
        let phoneStr = recipient.replace(/[^0-9]/g, '');
        if (phoneStr.startsWith('0')) {
          phoneStr = '92' + phoneStr.substring(1);
        }
  
        // 1. Upload Media Document
        const formData = new FormData();
        formData.append('messaging_product', 'whatsapp');
        formData.append('file', pdfBuffer, {
          filename: `Invoice-${saleData.invoiceNo}.pdf`,
          contentType: 'application/pdf'
        });
  
        const uploadRes = await fetch(`https://graph.facebook.com/v18.0/${settings.phoneNumberId}/media`, {
          method: 'POST',
          body: formData,
          headers: {
            'Authorization': `Bearer ${settings.accessToken}`
          }
        });
  
        if (!uploadRes.ok) {
          const respText = await uploadRes.text();
          throw new Error(`Media upload error ${uploadRes.status}: ${respText}`);
        }
  
        const uploadData = await uploadRes.json();
        const mediaId = uploadData.id;
  
        // 2. Send Message Payload
        const payload = {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: phoneStr,
          type: "document",
          document: {
            id: mediaId,
            caption: `Here is your invoice #${saleData.invoiceNo} from Al-Touheed Garments.`,
            filename: `Invoice-${saleData.invoiceNo}.pdf`
          }
        };
  
        const sendRes = await fetch(`https://graph.facebook.com/v18.0/${settings.phoneNumberId}/messages`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${settings.accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload)
        });
  
        if (!sendRes.ok) {
          const respText = await sendRes.text();
          throw new Error(`Message send error ${sendRes.status}: ${respText}`);
        }
  
        return { success: true };
      } catch (error) {
        console.error('Error sending invoice whatsapp:', error);
        return { success: false, error: error.message };
      }
    }
  
    // Note: Local WhatsApp Service Handlers moved to electron/whatsapp-bridge.js
  
    // ==================== STORE SETTINGS HANDLERS ====================
    // Delivery charges, free delivery threshold, bank account details, and store info.
    // Stored in electron-store AND synced to Supabase `store_settings` table so the
    // web store can read them dynamically (no hardcoded values in the web frontend).

    // Bank/WhatsApp defaults are blank on purpose: saving the form must never publish an
    // example account number that isn't the shop's (the website shows these to customers).
    const STORE_SETTINGS_DEFAULTS = {
      deliveryCharges: 250,
      freeDeliveryThreshold: 3000,
      // Per-city delivery offers (website: web/src/lib/delivery.ts). Lahore: free delivery.
      cityDeliveryRules: [{ city: 'Lahore', free: true, charge: '', freeAbove: '', discountType: 'none', discountValue: '' }],
      bankName: '',
      accountTitle: 'Al-Touheed Garments',
      accountNumber: '',
      iban: '',
      raastId: '',
      branchName: '',
      whatsappNumber: '',
      paymentInstructions: 'Transfer the payable amount to our bank account and send the payment screenshot with your Order ID via WhatsApp to confirm your order.',
      storeName: 'Al-Touheed Garments',
      storeAddress: '',
      storePhone: '',
      storeEmail: '',
      storeInstagram: '',
      storeFacebook: '',
    };

    // Same shape the website reads (web/src/lib/delivery.ts → normalizeCityRules)
    const normalizeCityRules = (rules) => {
      const num = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.round(Number(v)));
      const seen = new Set();
      return (Array.isArray(rules) ? rules : [])
        .filter((r) => r && String(r.city || '').trim())
        .filter((r) => { const k = String(r.city).trim().toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
        .map((r) => {
          const type = ['delivery_rs', 'order_pct', 'order_rs'].includes(r.discountType) ? r.discountType : 'none';
          let value = num(r.discountValue) || 0;
          if (type === 'order_pct') value = Math.min(100, value);
          return {
            city: String(r.city).trim(),
            free: Boolean(r.free),
            charge: num(r.charge),
            freeAbove: num(r.freeAbove),
            discountType: type,
            discountValue: type === 'none' ? 0 : value,
          };
        });
    };

    ipcMain.handle('get-store-settings', async () => {
      const saved = store.get('storeSettings', {});
      return { ...STORE_SETTINGS_DEFAULTS, ...saved };
    });

    ipcMain.handle('save-store-settings', async (event, settings) => {
      let cloudWarning = null;
      try {
        // Persist locally
        store.set('storeSettings', settings);

        // Also sync store name/phone/address into receiptSettings so thermal receipts stay in sync
        const rSettings = store.get('receiptSettings') || {};
        if (settings.storeName) rSettings.businessName = settings.storeName;
        if (settings.storeAddress) rSettings.address = settings.storeAddress;
        if (settings.storePhone) rSettings.phone = settings.storePhone;
        store.set('receiptSettings', rSettings);

        // Sync to Supabase `store_settings` table
        try {
          const { createClient } = require('@supabase/supabase-js');
          const cloud = getCloudConfig();
          const supabase = createClient(cloud.supabaseUrl, cloud.supabaseServiceKey);

          const payload = {
            id: 1, // single-row config
            // 0 is a real value here (free delivery / free on every order), so no `|| default`
            delivery_charges: settings.deliveryCharges === '' || !Number.isFinite(Number(settings.deliveryCharges)) ? 250 : Math.max(0, Number(settings.deliveryCharges)),
            free_delivery_threshold: settings.freeDeliveryThreshold === '' || !Number.isFinite(Number(settings.freeDeliveryThreshold)) ? 3000 : Math.max(0, Number(settings.freeDeliveryThreshold)),
            bank_name: settings.bankName || '',
            account_title: settings.accountTitle || '',
            account_number: settings.accountNumber || '',
            iban: settings.iban || '',
            raast_id: settings.raastId || '',
            branch_name: settings.branchName || '',
            whatsapp_number: settings.whatsappNumber || '',
            payment_instructions: settings.paymentInstructions || '',
            store_name: settings.storeName || '',
            store_address: settings.storeAddress || '',
            store_phone: settings.storePhone || '',
            store_email: settings.storeEmail || '',
            store_instagram: settings.storeInstagram || '',
            store_facebook: settings.storeFacebook || '',
            city_delivery_rules: normalizeCityRules(settings.cityDeliveryRules),
            updated_at: new Date().toISOString(),
          };

          let { error } = await supabase
            .from('store_settings')
            .upsert(payload, { onConflict: 'id' });

          // city_delivery_rules needs supabase/migrations/city_delivery.sql — save the rest anyway
          if (error && (error.code === 'PGRST204' || /city_delivery_rules/i.test(error.message || ''))) {
            const { city_delivery_rules, ...withoutCities } = payload;
            ({ error } = await supabase.from('store_settings').upsert(withoutCities, { onConflict: 'id' }));
            if (!error && city_delivery_rules.length) {
              cloudWarning = 'Saved, but city offers are not on the website yet: run supabase/migrations/city_delivery.sql in the Supabase SQL Editor, then save again.';
            }
          }

          if (error) {
            console.warn('[STORE-SETTINGS] Supabase sync warning:', error.message);
            // Don't fail the save if cloud sync fails — local save is the source of truth
            cloudWarning = `Saved on this PC, but the website could not be updated: ${error.message}`;
          } else {
            console.log('[STORE-SETTINGS] Synced to Supabase successfully');
          }
        } catch (cloudErr) {
          console.warn('[STORE-SETTINGS] Could not sync to cloud:', cloudErr.message);
          cloudWarning = `Saved on this PC, but the website could not be updated: ${cloudErr.message}`;
        }

        return { success: true, warning: cloudWarning };
      } catch (error) {
        console.error('Error saving store settings:', error);
        return { success: false, error: error.message };
      }
    });


  // ==================== WEBSITE ORDER CONFIRMATION (to the customer) ====================
  // Sent when the shop confirms a website order on the Web Orders page (web-orders.js).
  // Goes to the CUSTOMER's email/phone — unlike sendInvoiceEmail (shop's recipientEmail)
  // and sendInvoiceWhatsapp (alwaysSendTo override). The "enabled" toggles in Email/WhatsApp
  // settings only control those shop invoice copies; this needs the channel to be set up.

  const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function formatInvoiceDateTime(dt) {
    const m = String(dt || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (!m) return String(dt || '');
    const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
  }

  // `only`: resend just these channels (the catch-up queue retries the ones that failed)
  async function sendOrderConfirmation(order, { only = null } = {}) {
    const status = { email: 'skipped', whatsapp: 'skipped' };
    const wanted = (ch) => !only || only.includes(ch);
    if (!order || !order.orderCode) return status;

    const shopName = (store.get('receiptSettings') || {}).businessName || 'Al-Touheed Garments';
    const when = formatInvoiceDateTime(order.invoiceDateTime);
    const amount = `Rs. ${Math.round(Number(order.totalAmount) || 0).toLocaleString()}`;
    // Web orders are numbered ATG-12 themselves; only older ones also had a separate invoice no.
    const separateInvoice = order.invoiceNo && String(order.invoiceNo) !== String(order.orderNumber);
    const text =
      `Assalam-o-Alaikum ${order.customerName || ''}!\n\n` +
      `Your order #${order.orderNumber} at ${shopName} is confirmed.\n\n` +
      `${separateInvoice ? `Invoice No: ${order.invoiceNo}\n` : ''}Date & Time: ${when}\nAmount: ${amount}\n\n` +
      `Confirmation Code: ${order.orderCode}\n\n` +
      'Please keep this code. You may be asked for it when you receive your parcel or contact us about this order.';

    // Email
    const email = store.get('emailSettings') || {};
    if (!wanted('email')) {
      status.email = 'skipped';
    } else if (!order.customerEmail) {
      status.email = 'no customer email';
    } else if (!email.smtpHost || !email.smtpUser || !email.smtpPass) {
      status.email = 'SMTP not configured';
    } else {
      try {
        const transporter = nodemailer.createTransport({
          host: email.smtpHost,
          port: parseInt(email.smtpPort),
          secure: email.smtpSecure,
          auth: { user: email.smtpUser, pass: email.smtpPass },
        });
        await transporter.sendMail({
          from: `"${email.senderName || shopName}" <${email.smtpUser}>`,
          to: order.customerEmail,
          subject: `Order #${order.orderNumber} confirmed — ${shopName}`,
          text,
          html: `
            <div style="font-family: Arial, sans-serif; padding: 20px; color: #1c1917; max-width: 520px;">
              <h2 style="margin: 0 0 12px;">Your order is confirmed</h2>
              <p>Assalam-o-Alaikum ${escapeHtml(order.customerName)},</p>
              <p>Thank you for shopping with ${escapeHtml(shopName)}. Your order <strong>#${escapeHtml(order.orderNumber)}</strong> is confirmed.</p>
              <table style="border-collapse: collapse; margin: 16px 0; font-size: 14px;">
                ${separateInvoice ? `<tr><td style="padding: 4px 16px 4px 0; color: #78716c;">Invoice No</td><td><strong>${escapeHtml(order.invoiceNo)}</strong></td></tr>` : ''}
                <tr><td style="padding: 4px 16px 4px 0; color: #78716c;">Date &amp; Time</td><td>${escapeHtml(when)}</td></tr>
                <tr><td style="padding: 4px 16px 4px 0; color: #78716c;">Amount</td><td>${escapeHtml(amount)}</td></tr>
              </table>
              <p style="margin: 0 0 6px; color: #78716c; font-size: 13px;">Confirmation Code</p>
              <p style="font-family: 'Courier New', monospace; font-size: 22px; font-weight: bold; letter-spacing: 2px; background: #f5f5f4; padding: 12px 16px; border-radius: 8px; display: inline-block; margin: 0;">${escapeHtml(order.orderCode)}</p>
              <p style="font-size: 13px; color: #57534e;">Please keep this code. You may be asked for it when you receive your parcel or contact us about this order.</p>
            </div>`,
        });
        status.email = 'sent';
      } catch (err) {
        status.email = `failed: ${err.message}`;
      }
    }

<<<<<<< HEAD
    // WhatsApp is handled directly by the external Supabase WhatsApp agent
    status.whatsapp = 'skipped (handled by Supabase agent)';
=======
    // WhatsApp
    const wa = store.get('whatsappSettings') || {};
    if (!wanted('whatsapp')) {
      status.whatsapp = 'skipped';
    } else if (!order.customerPhone) {
      status.whatsapp = 'no customer phone';
    } else if (wa.mode === 'web') {
      try {
        await sendMessageDirect(order.customerPhone, text);
        status.whatsapp = 'sent';
      } catch (err) {
        status.whatsapp = `failed: ${err.message}`;
      }
    } else if (wa.phoneNumberId && wa.accessToken) {
      try {
        let to = order.customerPhone.replace(/[^0-9]/g, '');
        if (to.startsWith('0')) to = '92' + to.substring(1);
        const res = await nodeFetch(`https://graph.facebook.com/v18.0/${wa.phoneNumberId}/messages`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${wa.accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: text } }),
        });
        const json = await res.json().catch(() => ({}));
        status.whatsapp = res.ok ? 'sent' : `failed: ${json?.error?.message || `HTTP ${res.status}`}`;
      } catch (err) {
        status.whatsapp = `failed: ${err.message}`;
      }
    } else {
      status.whatsapp = 'WhatsApp not configured';
    }
>>>>>>> a2b6607ba875439a71632335fa67d24f53143df0

    console.log(`[ORDER-CONFIRM] #${order.orderNumber} (invoice ${order.invoiceNo}) → email: ${status.email}, whatsapp: ${status.whatsapp}`);
    return status;
  }

  // ==================== WEBSITE ORDER DETAILS (to the shop) ====================
  // Full order sheet for the shop's own inbox (Email Settings → recipient, else the SMTP account):
  // stage 'new' when the order arrives (awaiting confirmation), 'confirmed' when the shop confirms.
  // `order` is the object built by loadWebOrder() in ipc/handlers/web-orders.js.

  async function sendShopOrderEmail(order, stage = 'new') {
    const email = store.get('emailSettings') || {};
    if (!order) return 'no order';
    if (!email.smtpHost || !email.smtpUser || !email.smtpPass) return 'SMTP not configured';

    const shopName = (store.get('receiptSettings') || {}).businessName || 'Al-Touheed Garments';
    const recipient = email.recipientEmail || email.smtpUser;
    const rs = (n) => `Rs. ${Math.round(Number(n) || 0).toLocaleString()}`;
    const confirmed = stage === 'confirmed';
    const row = (label, value) => value
      ? `<tr><td style="padding: 5px 14px 5px 0; color: #64748b; vertical-align: top; white-space: nowrap;">${label}</td><td style="padding: 5px 0; color: #0f172a;">${value}</td></tr>`
      : '';

    const isUrl = (u) => typeof u === 'string' && /^https?:\/\//.test(u);
    const itemRows = order.items.map((it) => `
      <tr style="border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 8px; width: 60px;">${isUrl(it.photo) ? `<a href="${escapeHtml(it.photo)}"><img src="${escapeHtml(it.photo)}" width="52" height="64" alt="" style="display: block; width: 52px; height: 64px; object-fit: cover; border-radius: 6px; border: 1px solid #e2e8f0;"></a>` : ''}</td>
        <td style="padding: 8px; font-family: Consolas, monospace; font-weight: bold;">${escapeHtml(it.itemCode || '—')}</td>
        <td style="padding: 8px;">${escapeHtml(it.description || 'Item')}</td>
        <td style="padding: 8px; text-align: center; font-weight: bold;">${it.quantity}</td>
        <td style="padding: 8px; text-align: right;">${rs(it.rate)}</td>
        <td style="padding: 8px; text-align: right; font-weight: bold;">${rs(it.amount)}</td>
      </tr>`).join('');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; padding: 22px; border: 1px solid #e2e8f0; border-radius: 12px; color: #0f172a; font-size: 14px;">
        <h2 style="margin: 0 0 4px; font-size: 20px;">${confirmed ? '✅ Web order confirmed' : '🛒 New web order — please confirm'}: ${escapeHtml(order.orderNumber)}</h2>
        <div style="color: #64748b; font-size: 13px; margin-bottom: 16px;">
          ${confirmed
            ? `Confirmed${order.statusBy ? ` by ${escapeHtml(order.statusBy)}` : ''}. The confirmation code has been sent to the customer and the amount is now in your reports.`
            : 'Check the payment, then Confirm or Cancel it on the Web Orders page of the desktop app. Its stock is held until then.'}
        </div>

        <table style="border-collapse: collapse; margin-bottom: 14px;">
          ${row('Order No', `<strong>${escapeHtml(order.orderNumber)}</strong>`)}
          ${row('Confirmation Code', order.orderCode ? `<strong style="font-family: Consolas, monospace; font-size: 17px; letter-spacing: 2px;">${escapeHtml(order.orderCode)}</strong>` : '')}
          ${row('Placed', escapeHtml(formatInvoiceDateTime(order.placedAt)))}
          ${row('Payment', `${escapeHtml(order.paymentMethod || '—')}${order.paymentStatus ? ` (${escapeHtml(order.paymentStatus)})` : ''}`)}
          ${row('Payment Screenshot', order.receiptUrl ? `<a href="${escapeHtml(order.receiptUrl)}">View screenshot</a>` : '')}
        </table>

        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; margin-bottom: 16px;">
          <div style="font-size: 12px; font-weight: bold; text-transform: uppercase; color: #64748b; margin-bottom: 6px;">Customer &amp; Delivery</div>
          <table style="border-collapse: collapse;">
            ${row('Name', `<strong>${escapeHtml(order.customerName)}</strong>`)}
            ${row('Phone', order.customerPhone ? `<a href="tel:${escapeHtml(order.customerPhone)}">${escapeHtml(order.customerPhone)}</a>` : '')}
            ${row('Email', escapeHtml(order.email))}
            ${row('Address', escapeHtml([order.address, order.city].filter(Boolean).join(', ')))}
            ${row('Location Pin', order.locationUrl ? `<a href="${escapeHtml(order.locationUrl)}" style="font-weight: bold;">📍 Open in Google Maps</a>` : '<span style="color: #94a3b8;">Not pinned</span>')}
          </table>
        </div>

        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <thead>
            <tr style="background: #f1f5f9; text-align: left; color: #475569;">
              <th style="padding: 8px;"></th><th style="padding: 8px;">Code</th><th style="padding: 8px;">Item</th>
              <th style="padding: 8px; text-align: center;">Qty</th><th style="padding: 8px; text-align: right;">Rate</th><th style="padding: 8px; text-align: right;">Amount</th>
            </tr>
          </thead>
          <tbody>${itemRows}</tbody>
        </table>

        <table style="margin: 12px 0 0 auto; border-collapse: collapse; font-size: 14px;">
          ${row('Items', rs(order.subtotal))}
          ${order.delivery ? row('Delivery', rs(order.delivery)) : ''}
          ${order.discount ? row('Discount', `− ${rs(order.discount)}`) : ''}
          <tr><td style="padding: 8px 14px 0 0; font-weight: bold;">Total</td><td style="padding: 8px 0 0; font-size: 18px; font-weight: bold;">${rs(order.total)}</td></tr>
        </table>
        ${isUrl(order.receiptUrl) ? `
        <div style="margin: 18px 0 8px; font-weight: bold;">Payment screenshot</div>
        <a href="${escapeHtml(order.receiptUrl)}"><img src="${escapeHtml(order.receiptUrl)}" alt="Payment screenshot" style="display: block; max-width: 320px; width: 100%; border: 1px solid #e2e8f0; border-radius: 8px;"></a>` : ''}
      </div>`;

    try {
      const transporter = nodemailer.createTransport({
        host: email.smtpHost,
        port: parseInt(email.smtpPort || '587', 10),
        secure: Boolean(email.smtpSecure),
        auth: { user: email.smtpUser, pass: email.smtpPass },
      });
      await transporter.sendMail({
        from: `"${email.senderName || shopName}" <${email.smtpUser}>`,
        to: recipient,
        subject: confirmed
          ? `✅ Confirmed: Web order ${order.orderNumber} — ${rs(order.total)}`
          : `🛒 New web order ${order.orderNumber} — ${order.customerName} — ${rs(order.total)} (awaiting confirmation)`,
        html,
      });
      console.log(`[WEB-ORDERS] 📧 ${stage} order email for ${order.orderNumber} sent to ${recipient}`);
      return 'sent';
    } catch (err) {
      console.error(`[WEB-ORDERS] ${stage} order email for ${order.orderNumber} failed:`, err.message);
      return `failed: ${err.message}`;
    }
  }

  /** WhatsApp version of the shop order email (same moments, same details) */
  function shopOrderText(order, stage) {
    const lines = order.items.map((it) => `• ${it.itemCode || ''} ${it.description || 'Item'} × ${it.quantity} = ${rsShort(it.amount)}`);
    if (stage === 'confirmed') {
      return `✅ *Confirmed — ${order.orderNumber}*\n` +
        `${order.customerName} · ${rsShort(order.total)}${order.statusBy ? ` · by ${order.statusBy}` : ''}\n` +
        `${order.orderCode ? `Code ${order.orderCode} sent to the customer. ` : ''}Now counted in reports.`;
    }
    // null = leave the line out; '' = a deliberate blank line
    return [
      `🛒 *NEW WEB ORDER — ${order.orderNumber}*`,
      'Waiting for your confirmation on the Web Orders page.',
      '',
      order.orderCode ? `Code: ${order.orderCode}` : null,
      `${order.customerName}${order.customerPhone ? ` · ${order.customerPhone}` : ''}`,
      order.email || null,
      `📍 ${[order.address, order.city].filter(Boolean).join(', ') || '—'}`,
      order.locationUrl ? `Map: ${order.locationUrl}` : 'No map pin',
      '',
      ...lines,
      order.delivery ? `Delivery: ${rsShort(order.delivery)}` : null,
      order.discount ? `Discount: −${rsShort(order.discount)}` : null,
      `*Total: ${rsShort(order.total)}*`,
      '',
      `Payment: ${order.paymentMethod || '—'}${order.paymentStatus ? ` (${order.paymentStatus})` : ''}`,
      order.receiptUrl ? `Screenshot: ${order.receiptUrl}` : null,
    ].filter((l) => l !== null).join('\n');
  }

  /**
   * Email to the shop for a web order ('new' on arrival, 'confirmed' on confirm).
   * WhatsApp alerts are handled directly by the external Supabase WhatsApp agent.
   */
  async function notifyShopOrder(order, stage = 'new', { skip = [] } = {}) {
    if (!order) return { email: 'no order', whatsapp: 'no order' };
    const email = skip.includes('email') ? 'sent by website' : await sendShopOrderEmail(order, stage);
    return { email, whatsapp: 'skipped (handled by Supabase agent)' };
  }

  return { sendInvoiceEmail, sendInvoiceWhatsapp, sendOrderConfirmation, sendShopOrderEmail, notifyShopOrder, shopOrderText, pushShopNotifySettings };
};
