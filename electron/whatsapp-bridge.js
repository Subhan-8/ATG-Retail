const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const qrcodeImage = require('qrcode');
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

let client = null;
let connectionStatus = 'Disconnected';
let lastQR = '';

// Shared folder for session storage
const userDataPath = app.getPath('userData');
const sessionPath = path.join(userDataPath, '.wwebjs_auth');

function getBrowserExecutablePath() {
    const paths = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
    ];
    for (const p of paths) {
        if (fs.existsSync(p)) return p;
    }
    return null; // fallback
}

async function startWhatsAppEngine() {
    console.log('[WHATSAPP-BRIDGE] Initializing WhatsApp Engine...');
    
    // Clean up existing client if any
    if (client) {
        try {
            console.log('[WHATSAPP-BRIDGE] Destroying existing client before restart...');
            await client.destroy();
        } catch (e) {
            console.error('[WHATSAPP-BRIDGE] Error destroying old client:', e);
        }
        client = null;
    }

    connectionStatus = 'Starting';
    lastQR = '';

    const browserPath = getBrowserExecutablePath();
    if (!browserPath) {
        console.error('[WHATSAPP-BRIDGE] No supported browser found!');
        connectionStatus = 'Offline';
        return;
    }

    client = new Client({
        authStrategy: new LocalAuth({
            dataPath: sessionPath
        }),
        webVersionCache: {
            type: 'remote',
            remotePath: 'https://raw.githubusercontent.com/wppconnect-team/wa-version/main/html/2.2412.54.html',
        },
        authTimeoutMs: 60000,
        puppeteer: {
            headless: 'new',
            executablePath: browserPath || undefined,
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--disable-accelerated-2d-canvas',
                '--no-first-run',
                '--no-zygote',
                '--disable-gpu',
                '--disable-extensions',
                '--disable-software-rasterizer',
                '--disable-background-timer-throttling',
                '--disable-backgrounding-occluded-windows',
                '--disable-breakpad',
                '--disable-component-extensions-with-background-pages',
                '--disable-ipc-flooding-protection',
                '--disable-renderer-backgrounding',
                '--disable-canvas-aa',
                '--disable-2d-canvas-clip-aa',
                '--disable-gl-drawing-for-tests'
            ]
        }
    });

    client.on('qr', (qr) => {
        console.log('[WHATSAPP-BRIDGE] QR RECEIVED');
        qrcodeImage.toDataURL(qr, (err, url) => {
            lastQR = url;
            connectionStatus = 'QR_Ready';
        });
    });

    let authTimeout = null;

    client.on('ready', () => {
        console.log('[WHATSAPP-BRIDGE] Client is READY!');
        connectionStatus = 'Connected';
        lastQR = '';
        if (authTimeout) clearTimeout(authTimeout);
    });

    client.on('authenticated', () => {
        console.log('[WHATSAPP-BRIDGE] AUTHENTICATED');
        connectionStatus = 'Authenticated';
        lastQR = ''; // Clear QR once authenticated

        if (authTimeout) clearTimeout(authTimeout);
        authTimeout = setTimeout(() => {
            if (connectionStatus === 'Authenticated') {
                console.warn('[WHATSAPP-BRIDGE] Stuck in Authenticated state for too long. Auto-restarting...');
                connectionStatus = 'Connection Hung';
                startWhatsAppEngine();
            }
        }, 45000);
    });

    client.on('auth_failure', (msg) => {
        console.error('[WHATSAPP-BRIDGE] AUTHENTICATION FAILURE', msg);
        connectionStatus = 'Disconnected';
        if (authTimeout) clearTimeout(authTimeout);
    });

    client.on('disconnected', (reason) => {
        console.log('[WHATSAPP-BRIDGE] Disconnected:', reason);
        connectionStatus = 'Disconnected';
        if (authTimeout) clearTimeout(authTimeout);
        // Auto-restart if it wasn't a manual logout
        if (reason !== 'NAVIGATION') {
            setTimeout(() => {
                console.log('[WHATSAPP-BRIDGE] Auto-restarting engine after disconnect...');
                startWhatsAppEngine();
            }, 5000);
        }
    });

    client.initialize().catch(err => {
        console.error('[WHATSAPP-BRIDGE] Initialization failed:', err);
        connectionStatus = 'Disconnected';
    });
}

let appStore = null;

async function stopWhatsAppEngine() {
    if (client) {
        console.log('[WHATSAPP-BRIDGE] Stopping WhatsApp Engine...');
        try {
            await client.destroy();
        } catch (e) {
            console.error('[WHATSAPP-BRIDGE] Error destroying client on stop:', e);
        }
        client = null;
    }
    connectionStatus = 'Disconnected';
    lastQR = '';
}

function initWhatsApp(ipcMain, store = null) {
    appStore = store;
    const settings = store ? store.get('whatsappSettings') : null;
    if (settings && settings.enabled && settings.mode === 'web') {
        startWhatsAppEngine();
    } else {
        console.log('[WHATSAPP-BRIDGE] WhatsApp Web auto-start skipped (disabled or not in web mode)');
    }

    // --- IPC Handlers (Register ONLY ONCE) ---

    ipcMain.handle('whatsapp-web-get-status', async () => {
        const currentSettings = appStore ? appStore.get('whatsappSettings') : null;
        if (currentSettings && currentSettings.enabled && currentSettings.mode === 'web' && !client && connectionStatus === 'Disconnected') {
            startWhatsAppEngine();
        }
        return { status: connectionStatus, qr: lastQR };
    });

    ipcMain.handle('whatsapp-web-logout', async () => {
        console.log('[WHATSAPP-BRIDGE] Logging out and clearing session...');
        try {
            if (client) {
                try {
                    await client.logout();
                } catch (e) {
                    console.warn('[WHATSAPP-BRIDGE] Logout request failed, proceeding to destroy.');
                }
                await client.destroy();
                client = null;
            }
            
            // Critical: Delete the session folder to force a fresh QR scan
            // We use a small delay to allow processes to unlock files
            await new Promise(resolve => setTimeout(resolve, 1000));

            if (fs.existsSync(sessionPath)) {
                try {
                    fs.rmSync(sessionPath, { recursive: true, force: true });
                    console.log('[WHATSAPP-BRIDGE] Session path cleared.');
                } catch (rmErr) {
                    console.error('[WHATSAPP-BRIDGE] Failed to delete session path:', rmErr);
                    // If deletion fails, it's likely a file lock. 
                }
            }
            
            connectionStatus = 'Disconnected';
            lastQR = '';
            
            // Start a fresh engine
            await startWhatsAppEngine();
            return { success: true };
        } catch (err) {
            console.error('[WHATSAPP-BRIDGE] Logout/Reset failed:', err);
            return { success: false, error: err.message };
        }
    });

    ipcMain.handle('whatsapp-web-restart', async () => {
        console.log('[WHATSAPP-BRIDGE] Restarting engine (keeping session)...');
        try {
            await startWhatsAppEngine();
            return { success: true };
        } catch (err) {
            console.error('[WHATSAPP-BRIDGE] Restart failed:', err);
            return { success: false, error: err.message };
        }
    });

    ipcMain.handle('whatsapp-web-send-message', async (event, { phone, message }) => {
        if (connectionStatus !== 'Connected') return { success: false, error: 'WhatsApp not connected' };
        try {
            const formatted = formatPhone(phone);
            const response = await client.sendMessage(formatted, message);
            return { success: true, responseId: response.id.id };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });

    // Helper for PDF sending
    ipcMain.handle('whatsapp-web-send-pdf-direct', async (event, { phone, pdfBuffer, filename, caption }) => {
        if (connectionStatus !== 'Connected') return { success: false, error: 'WhatsApp not connected' };
        try {
            const formatted = formatPhone(phone);
            const media = new MessageMedia('application/pdf', pdfBuffer.toString('base64'), filename);
            const response = await client.sendMessage(formatted, media, { caption: caption || '' });
            return { success: true, responseId: response.id.id };
        } catch (err) {
            return { success: false, error: err.message };
        }
    });
}

function formatPhone(phone) {
    let cleaned = phone.replace(/[^0-9]/g, '');
    if (cleaned.startsWith('0')) cleaned = '92' + cleaned.substring(1);
    if (!cleaned.startsWith('92')) cleaned = '92' + cleaned;
    return `${cleaned}@c.us`;
}

async function sendMessageDirect(phone, message) {
    if (connectionStatus !== 'Connected') throw new Error('WhatsApp not connected');
    const formatted = formatPhone(phone);
    try {
        return await client.sendMessage(formatted, message);
    } catch (err) {
        // The puppeteer page can be momentarily stale right after a reconnect
        // ("Attempted to use detached Frame", "Execution context was destroyed",
        // "Target/Session closed"). Wait briefly and retry once.
        if (/detached frame|execution context|session closed|target closed/i.test(err.message || '')) {
            console.warn('[WHATSAPP-BRIDGE] sendMessage hit a stale page, retrying once:', err.message);
            await new Promise(r => setTimeout(r, 2500));
            return await client.sendMessage(formatted, message);
        }
        throw err;
    }
}

async function sendPDFDirect(phone, pdfBuffer, filename, caption) {
    if (connectionStatus !== 'Connected') throw new Error('WhatsApp not connected');
    const formatted = formatPhone(phone);
    const media = new MessageMedia('application/pdf', pdfBuffer.toString('base64'), filename);
    return await client.sendMessage(formatted, media, { caption: caption || '' });
}

module.exports = { initWhatsApp, startWhatsAppEngine, stopWhatsAppEngine, sendMessageDirect, sendPDFDirect };
