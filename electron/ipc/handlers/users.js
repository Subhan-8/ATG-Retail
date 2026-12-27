const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const { sendMessageDirect } = require('../../whatsapp-bridge');

module.exports = function registerUsersHandlers(ipcMain, db, saveDatabase, store) {
  // Authentication Handlers
  
  
  // Authentication Handlers
  // ==================== TWO-FACTOR AUTHENTICATION HELPERS ====================
  
  // One-time login codes live only in main-process memory (never persisted).
  const pending2FA = new Map(); // userId -> { code, expiresAt, attempts, payload, method, contact }
  const TWOFA_TTL_MS = 5 * 60 * 1000;   // codes expire after 5 minutes
  const TWOFA_MAX_ATTEMPTS = 5;
  
  // Parses the (possibly double-encoded) permissions string and assembles the
  // login payload. Shared by the non-2FA login path and verify-2fa so the
  // historical triple-fallback parser lives in exactly one place.
  function buildLoginPayload(userId, dbUsername, role, permissions) {
    const userRole = role || 'user';
    let userPermissions = [];
    if (permissions) {
      try {
        userPermissions = JSON.parse(permissions);
        // Handle double-encoded JSON (if it's a string containing a JSON array)
        if (typeof userPermissions === 'string') {
          userPermissions = JSON.parse(userPermissions);
        }
      } catch (e) {
        console.warn('Permission parse failed, attempting cleanup:', e.message);
        try {
          // Cleanup escaped quotes and surrounding quotes
          let cleaned = permissions.replace(/\\"/g, '"');
          if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
            cleaned = cleaned.substring(1, cleaned.length - 1);
          }
          userPermissions = JSON.parse(cleaned);
        } catch (err2) {
          console.error('Final permission parse failure:', err2.message);
          userPermissions = (userRole === 'admin') ? ['all'] : [];
        }
      }
    } else {
      userPermissions = (userRole === 'admin') ? ['all'] : [];
    }
  
    // Ensure it's an array
    if (!Array.isArray(userPermissions)) {
      userPermissions = (userRole === 'admin') ? ['all'] : [];
    }
  
    return {
      success: true,
      userId,
      username: dbUsername,
      role: userRole,
      permissions: userPermissions
    };
  }
  
  // Masks a contact for display on the code-entry screen.
  function maskEmail(c) {
    c = String(c || '');
    const at = c.indexOf('@');
    if (at <= 0) return c;
    const name = c.substring(0, at);
    const domain = c.substring(at);
    const shown = name.substring(0, Math.min(2, name.length));
    return `${shown}${'*'.repeat(Math.max(2, name.length - shown.length))}${domain}`;
  }
  function maskPhone(c) {
    const digits = String(c || '').replace(/[^0-9]/g, '');
    if (digits.length <= 4) return digits;
    return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
  }
  
  // Builds the masked "sent to ..." label from whatever channels are configured.
  function maskedDestinations(email, phone) {
    const parts = [];
    if (email) parts.push(maskEmail(email));
    if (phone) parts.push(maskPhone(phone));
    return parts.join(' and ');
  }
  
  const TWOFA_MESSAGE = (code) => `Al-Touheed Garments login code: ${code}\nThis code expires in 5 minutes. If you did not try to log in, ignore this message.`;
  
  async function sendCodeViaEmail(contact, code) {
    const settings = store.get('emailSettings');
    if (!settings || !settings.smtpUser || !settings.smtpPass) {
      throw new Error('Email is not configured. Set up SMTP in Email Settings first.');
    }
    const transporter = nodemailer.createTransport({
      host: settings.smtpHost,
      port: parseInt(settings.smtpPort),
      secure: settings.smtpSecure,
      auth: { user: settings.smtpUser, pass: settings.smtpPass }
    });
    await transporter.sendMail({
      from: `"${settings.senderName || 'Al-Touheed Garments'}" <${settings.smtpUser}>`,
      to: contact,
      subject: 'Your login verification code',
      text: TWOFA_MESSAGE(code),
      html: `<p>Your Al-Touheed Garments login code is:</p><h2 style="letter-spacing:4px">${code}</h2><p>This code expires in 5 minutes. If you did not try to log in, ignore this message.</p>`
    });
  }
  
  async function sendCodeViaWhatsApp(contact, code) {
    const settings = store.get('whatsappSettings');
    if (!settings || !settings.enabled) {
      throw new Error('WhatsApp is not enabled. Configure it in WhatsApp Settings first.');
    }
    const message = TWOFA_MESSAGE(code);
  
    // --- MODE 1: WhatsApp Web (internal engine) ---
    if (settings.mode === 'web') {
      const result = await sendMessageDirect(contact, message);
      if (!result) throw new Error('Failed to send via internal WhatsApp engine');
      return;
    }
  
    // --- MODE 2: Meta Cloud API (business-initiated free text needs an open
    // 24h window or an approved template; web mode is more reliable here) ---
    if (!settings.phoneNumberId || !settings.accessToken) {
      throw new Error('WhatsApp API details missing (Phone Number ID / Access Token).');
    }
    let phoneStr = String(contact).replace(/[^0-9]/g, '');
    if (phoneStr.startsWith('0')) phoneStr = '92' + phoneStr.substring(1);
    if (!phoneStr.startsWith('92')) phoneStr = '92' + phoneStr;
  
    const res = await fetch(`https://graph.facebook.com/v18.0/${settings.phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${settings.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: phoneStr,
        type: 'text',
        text: { body: message }
      })
    });
    if (!res.ok) {
      const respText = await res.text();
      throw new Error(`WhatsApp send error ${res.status}: ${respText}`);
    }
  }
  
  // Sends the one-time code to every configured channel in parallel. Resolves if
  // at least one channel succeeds; throws (with the combined reasons) only if all
  // configured channels fail.
  async function sendTwoFactorCode(email, phone, code) {
    const jobs = [];
    if (email) jobs.push({ label: 'email', run: () => sendCodeViaEmail(email, code) });
    if (phone) jobs.push({ label: 'WhatsApp', run: () => sendCodeViaWhatsApp(phone, code) });
    if (jobs.length === 0) throw new Error('No 2FA destination configured');
  
    const results = await Promise.allSettled(jobs.map(j => j.run()));
    const errors = [];
    let anySent = false;
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        anySent = true;
      } else {
        const msg = r.reason && r.reason.message ? r.reason.message : String(r.reason);
        console.error(`[LOGIN] 2FA ${jobs[i].label} send failed:`, msg);
        errors.push(`${jobs[i].label}: ${msg}`);
      }
    });
  
    if (!anySent) {
      throw new Error(errors.join(' | '));
    }
  }
  
  ipcMain.handle('register', async (event, { username, password, role, permissions, twoFactorEnabled, twoFactorEmail, twoFactorPhone }) => {
    try {
      if (!username || !password) {
        return { success: false, error: 'Username and password required' };
      }
  
      const tfEmail = twoFactorEnabled ? String(twoFactorEmail || '').trim() : '';
      const tfPhone = twoFactorEnabled ? String(twoFactorPhone || '').trim() : '';
      if (twoFactorEnabled && !tfEmail && !tfPhone) {
        return { success: false, error: 'Enter an email and/or WhatsApp number to enable 2FA' };
      }
  
      const hashedPassword = await bcrypt.hash(password, 10);
  
      // Check if this is the first user
      const userCount = db.exec('SELECT COUNT(*) as count FROM users')[0].values[0][0];
      const isFirstUser = userCount === 0;
  
      const userRole = isFirstUser ? 'admin' : (role || 'user');
      const userPermissions = permissions ? JSON.stringify(permissions) : (isFirstUser ? '["all"]' : '[]');
      const tfEnabled = twoFactorEnabled ? 1 : 0;
  
      db.run('INSERT INTO users (username, password_hash, role, permissions, two_factor_enabled, two_factor_email, two_factor_phone) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [username, hashedPassword, userRole, userPermissions, tfEnabled, tfEmail, tfPhone]);
      saveDatabase();
  
      return { success: true, message: 'User created successfully' };
    } catch (error) {
      if (error.message.includes('UNIQUE constraint failed')) {
        return { success: false, error: 'Username already exists' };
      }
      return { success: false, error: error.message };
    }
  });
  
  ipcMain.handle('login', async (event, { username, password }) => {
    try {
      if (!username || !password) {
        return { success: false, error: 'Username and password required' };
      }
  
      const result = db.exec('SELECT id, username, password_hash, role, permissions, two_factor_enabled, two_factor_email, two_factor_phone FROM users WHERE username = ?', [username]);
      if (result.length === 0 || result[0].values.length === 0) {
        return { success: false, error: 'Invalid username or password' };
      }
  
      const user = result[0].values[0];
      const [userId, dbUsername, passwordHash, role, permissions, twoFactorEnabled, twoFactorEmail, twoFactorPhone] = user;
  
      const passwordMatch = await bcrypt.compare(password, passwordHash);
      if (!passwordMatch) {
        return { success: false, error: 'Invalid username or password' };
      }
  
      console.log(`[LOGIN] User: ${dbUsername}, Role: ${role || 'user'}, Raw Permissions:`, permissions);
  
      const payload = buildLoginPayload(userId, dbUsername, role, permissions);
  
      const tfEmail = String(twoFactorEmail || '').trim();
      const tfPhone = String(twoFactorPhone || '').trim();
  
      // No 2FA -> log in directly
      if (!twoFactorEnabled || (!tfEmail && !tfPhone)) {
        return finishLogin(userId, payload);
      }
  
      // 2FA enabled -> generate, store and send a one-time code to every channel
      const code = String(Math.floor(100000 + Math.random() * 900000));
      pending2FA.set(userId, { code, expiresAt: Date.now() + TWOFA_TTL_MS, attempts: 0, payload, email: tfEmail, phone: tfPhone });
  
      try {
        await sendTwoFactorCode(tfEmail, tfPhone, code);
      } catch (sendErr) {
        pending2FA.delete(userId);
        console.error('[LOGIN] 2FA code send failed (all channels):', sendErr.message);
        return { success: false, error: 'Could not send verification code: ' + sendErr.message };
      }
  
      console.log(`[LOGIN] 2FA code sent to user ${dbUsername}`);
      return { success: true, requires2FA: true, userId, maskedContact: maskedDestinations(tfEmail, tfPhone) };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });
  
  ipcMain.handle('verify-2fa', async (event, { userId, code }) => {
    try {
      const entry = pending2FA.get(userId);
      if (!entry) {
        return { success: false, error: 'No pending verification. Please log in again.' };
      }
      if (Date.now() > entry.expiresAt) {
        pending2FA.delete(userId);
        return { success: false, error: 'Code expired. Please log in again.' };
      }
  
      entry.attempts += 1;
      if (entry.attempts > TWOFA_MAX_ATTEMPTS) {
        pending2FA.delete(userId);
        return { success: false, error: 'Too many attempts. Please log in again.' };
      }
  
      if (String(code || '').trim() !== entry.code) {
        return { success: false, error: 'Invalid code' };
      }
  
      const payload = entry.payload;
      pending2FA.delete(userId);
      return finishLogin(userId, payload);
    } catch (error) {
      return { success: false, error: error.message };
    }
  });
  
  ipcMain.handle('resend-2fa', async (event, { userId }) => {
    try {
      const entry = pending2FA.get(userId);
      if (!entry) {
        return { success: false, error: 'No pending verification. Please log in again.' };
      }
      const code = String(Math.floor(100000 + Math.random() * 900000));
      entry.code = code;
      entry.expiresAt = Date.now() + TWOFA_TTL_MS;
      entry.attempts = 0;
      try {
        await sendTwoFactorCode(entry.email, entry.phone, code);
      } catch (sendErr) {
        return { success: false, error: 'Could not resend code: ' + sendErr.message };
      }
      return { success: true, maskedContact: maskedDestinations(entry.email, entry.phone) };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });
  
  ipcMain.handle('check-auth', async (event) => {
    try {
      const result = db.exec('SELECT COUNT(*) as count FROM users');
      const hasUsers = result.length > 0 && result[0].values[0][0] > 0;
      return { hasUsers };
    } catch (error) {
      return { hasUsers: false };
    }
  });
  
  // User Management Handlers
  ipcMain.handle('get-users', async () => {
    try {
      const result = db.exec('SELECT id, username, role, permissions, two_factor_enabled, two_factor_email, two_factor_phone, face_enabled, face_required, face_updated_at, created_at FROM users ORDER BY id ASC');
      if (result.length === 0) return [];
  
      const columns = result[0].columns;
      return result[0].values.map(row => {
        const user = {};
        columns.forEach((col, idx) => {
          user[col] = row[idx];
        });
        // Parse permissions if it's a string
        try {
          if (typeof user.permissions === 'string') {
            user.permissions = JSON.parse(user.permissions);
          }
        } catch (e) {
          user.permissions = [];
        }
        return user;
      });
    } catch (error) {
      console.error('Error fetching users:', error);
      return [];
    }
  });
  
  ipcMain.handle('update-user', async (event, userData) => {
    try {
      const { id, username, password, role, permissions, twoFactorEnabled, twoFactorEmail, twoFactorPhone } = userData;
  
      const tfEmail = twoFactorEnabled ? String(twoFactorEmail || '').trim() : '';
      const tfPhone = twoFactorEnabled ? String(twoFactorPhone || '').trim() : '';
      if (twoFactorEnabled && !tfEmail && !tfPhone) {
        return { success: false, error: 'Enter an email and/or WhatsApp number to enable 2FA' };
      }
  
      const tfEnabled = twoFactorEnabled ? 1 : 0;
  
      if (password) {
        const hashedPassword = await bcrypt.hash(password, 10);
        db.run('UPDATE users SET username = ?, password_hash = ?, role = ?, permissions = ?, two_factor_enabled = ?, two_factor_email = ?, two_factor_phone = ? WHERE id = ?',
          [username, hashedPassword, role, JSON.stringify(permissions), tfEnabled, tfEmail, tfPhone, id]);
      } else {
        db.run('UPDATE users SET username = ?, role = ?, permissions = ?, two_factor_enabled = ?, two_factor_email = ?, two_factor_phone = ? WHERE id = ?',
          [username, role, JSON.stringify(permissions), tfEnabled, tfEmail, tfPhone, id]);
      }
  
      saveDatabase();
      return { success: true };
    } catch (error) {
      console.error('Error updating user:', error);
      return { success: false, error: error.message };
    }
  });
  
  ipcMain.handle('delete-user', async (event, userId) => {
    try {
      // Prevent deleting the last admin or self (though frontend should handle self)
      // For now just basic delete
      db.run('DELETE FROM users WHERE id = ?', [userId]);
      saveDatabase();
      return { success: true };
    } catch (error) {
      console.error('Error deleting user:', error);
      return { success: false, error: error.message };
    }
  });
  
  ipcMain.handle('check-any-users', async () => {
    try {
      const result = db.exec('SELECT COUNT(*) as count FROM users');
      const count = result[0].values[0][0];
      return count > 0;
    } catch (error) {
      console.error('Error checking users:', error);
      return false;
    }
  });

  // ==================== FACIAL RECOGNITION LOGIN ====================
  const FACE_MATCH_THRESHOLD = 0.48; // Lower = stricter matching

  function euclideanDistance(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== 128 || b.length !== 128) {
      return Infinity;
    }
    let sum = 0;
    for (let i = 0; i < 128; i++) {
      const d = Number(a[i]) - Number(b[i]);
      sum += d * d;
    }
    return Math.sqrt(sum);
  }

  function parseFaceDescriptors(raw) {
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(v => Array.isArray(v) && v.length === 128 && v.every(n => typeof n === 'number' && Number.isFinite(n)));
    } catch (e) {
      return [];
    }
  }

  function isAdminUser(userId) {
    if (!userId) return false;
    const res = db.exec('SELECT role FROM users WHERE id = ?', [userId]);
    if (res.length === 0 || res[0].values.length === 0) return false;
    return res[0].values[0][0] === 'admin';
  }

  ipcMain.handle('check-any-face-users', async () => {
    try {
      const result = db.exec('SELECT COUNT(*) FROM users WHERE role = \'admin\' AND IFNULL(face_required, 0) = 0 AND face_enabled = 1 AND IFNULL(face_descriptors, \'[]\') <> \'[]\'');
      return result.length > 0 && result[0].values[0][0] > 0;
    } catch (error) {
      console.error('Error checking face users:', error);
      return false;
    }
  });

  function saveFace(userId, descriptors) {
    const validDescriptors = parseFaceDescriptors(descriptors);
    if (validDescriptors.length === 0) {
      return { success: false, error: 'No valid face descriptors received. Please try scanning again.' };
    }

    // Confirm target user exists
    const targetRes = db.exec('SELECT id, username FROM users WHERE id = ?', [userId]);
    if (targetRes.length === 0 || targetRes[0].values.length === 0) {
      return { success: false, error: 'User not found.' };
    }

    // Check that this face is not already enrolled under a different user
    const existing = db.exec('SELECT id, username, face_descriptors FROM users WHERE face_enabled = 1 AND id <> ?', [userId]);
    if (existing.length > 0 && existing[0].values.length > 0) {
      for (const row of existing[0].values) {
        const [, otherUsername, otherRaw] = row;
        const otherDescriptors = parseFaceDescriptors(otherRaw);
        for (const candidate of validDescriptors) {
          for (const saved of otherDescriptors) {
            const dist = euclideanDistance(candidate, saved);
            if (dist < FACE_MATCH_THRESHOLD) {
              return {
                success: false,
                error: `This face is already registered to user "${otherUsername}".`
              };
            }
          }
        }
      }
    }

    const now = new Date().toISOString();
    db.run(
      'UPDATE users SET face_enabled = 1, face_descriptors = ?, face_updated_at = ? WHERE id = ?',
      [JSON.stringify(validDescriptors), now, userId]
    );
    saveDatabase();
    console.log(`[FACE] Enrolled ${validDescriptors.length} sample(s) for user ID ${userId}`);
    return { success: true, sampleCount: validDescriptors.length, updatedAt: now };
  }

  // Admin-only: ask for this user's face after their password (like 2FA)
  ipcMain.handle('set-face-required', async (event, { userId, required, actorUserId }) => {
    try {
      if (!isAdminUser(actorUserId)) {
        return { success: false, error: 'Only administrators can change this.' };
      }
      if (required) {
        const res = db.exec('SELECT face_enabled, role FROM users WHERE id = ?', [userId]);
        const [enrolled, role] = res[0]?.values[0] || [];
        if (!enrolled) return { success: false, error: 'Enroll this user\'s face first.' };
        // Keep one admin who can get in without a camera
        const others = db.exec("SELECT COUNT(*) FROM users WHERE role = 'admin' AND IFNULL(face_required, 0) = 0 AND id <> ?", [userId]);
        if (role === 'admin' && !others[0].values[0][0]) {
          return { success: false, error: 'At least one admin must be able to log in without a face scan (in case the camera fails).' };
        }
      }
      db.run('UPDATE users SET face_required = ? WHERE id = ?', [required ? 1 : 0, userId]);
      saveDatabase();
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  const pendingFace = new Map(); // userId -> { payload, expiresAt, attempts }

  // Called once the password (and 2FA, if on) has passed
  function finishLogin(userId, payload) {
    const res = db.exec('SELECT face_required FROM users WHERE id = ?', [userId]);
    if (!res[0]?.values[0]?.[0]) return payload;
    pendingFace.set(userId, { payload, expiresAt: Date.now() + TWOFA_TTL_MS, attempts: 0 });
    return { success: true, requiresFace: true, userId };
  }

  ipcMain.handle('verify-face', async (event, { userId, descriptor }) => {
    try {
      const entry = pendingFace.get(userId);
      entry && (entry.attempts += 1);
      if (!entry || Date.now() > entry.expiresAt || entry.attempts > TWOFA_MAX_ATTEMPTS) {
        pendingFace.delete(userId);
        return { success: false, restart: true, error: 'Face check expired or failed too many times. Please log in again.' };
      }
      const res = db.exec('SELECT face_descriptors FROM users WHERE id = ?', [userId]);
      const saved = parseFaceDescriptors(res[0]?.values[0]?.[0]);
      if (!saved.some((d) => euclideanDistance(descriptor, d) <= FACE_MATCH_THRESHOLD)) {
        return { success: false, error: 'Face does not match this account.' };
      }
      pendingFace.delete(userId);
      return entry.payload;
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('enroll-face', async (event, { userId, descriptors, actorUserId }) => {
    try {
      if (!isAdminUser(actorUserId)) {
        return { success: false, error: 'Only administrators can enroll face scans.' };
      }
      if (!userId) {
        return { success: false, error: 'User ID is required.' };
      }

      return saveFace(userId, descriptors);
    } catch (error) {
      console.error('[FACE] Enroll error:', error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle('remove-face', async (event, { userId, actorUserId }) => {
    try {
      if (!isAdminUser(actorUserId)) {
        return { success: false, error: 'Only administrators can remove face scans.' };
      }
      if (!userId) {
        return { success: false, error: 'User ID is required.' };
      }
      db.run(
        "UPDATE users SET face_enabled = 0, face_descriptors = '[]', face_required = 0, face_updated_at = NULL WHERE id = ?",
        [userId]
      );
      saveDatabase();
      console.log(`[FACE] Removed face scan for user ID ${userId}`);
      return { success: true };
    } catch (error) {
      console.error('[FACE] Remove error:', error);
      return { success: false, error: error.message };
    }
  });

  // Matches an incoming 128-float descriptor against all enrolled users.
  // Skips 2FA on successful face match per user preference.
  ipcMain.handle('face-login', async (event, { descriptor }) => {
    try {
      if (!Array.isArray(descriptor) || descriptor.length !== 128) {
        return { success: false, error: 'Invalid face scan data.' };
      }

      const result = db.exec(
        "SELECT id, username, role, permissions, face_descriptors FROM users WHERE role = 'admin' AND IFNULL(face_required, 0) = 0 AND face_enabled = 1"
      );
      if (result.length === 0 || result[0].values.length === 0) {
        return { success: false, error: 'No administrator has Face Login set up.' };
      }

      let bestMatch = null;
      let bestDistance = Infinity;

      for (const row of result[0].values) {
        const [userId, dbUsername, role, permissions, rawDescriptors] = row;
        const savedDescriptors = parseFaceDescriptors(rawDescriptors);
        if (savedDescriptors.length === 0) continue;

        let minForUser = Infinity;
        for (const saved of savedDescriptors) {
          const d = euclideanDistance(descriptor, saved);
          if (d < minForUser) minForUser = d;
        }

        if (minForUser < bestDistance) {
          bestDistance = minForUser;
          bestMatch = { userId, dbUsername, role, permissions };
        }
      }

      if (!bestMatch || bestDistance > FACE_MATCH_THRESHOLD) {
        return {
          success: false,
          error: 'Face not recognized. Please try again or log in with your password.'
        };
      }

      console.log(`[FACE LOGIN] Matched user: ${bestMatch.dbUsername} (distance: ${bestDistance.toFixed(3)})`);
      return {
        ...buildLoginPayload(bestMatch.userId, bestMatch.dbUsername, bestMatch.role, bestMatch.permissions),
        distance: Number(bestDistance.toFixed(3))
      };
    } catch (error) {
      console.error('[FACE LOGIN] Error:', error);
      return { success: false, error: error.message };
    }
  });
};
