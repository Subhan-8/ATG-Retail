import React, { useState, useRef, useCallback } from 'react';
import './LoginPage.css';
import NetworkSettings from './NetworkSettings';
import FaceScanner, { preloadFaceModels } from './FaceScanner';

const { ipcRenderer } = window.require('electron');

function LoginPage({ onLoginSuccess }) {
  const [isRegistering, setIsRegistering] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [usersExist, setUsersExist] = useState(true);
  const [twoFA, setTwoFA] = useState(null); // { userId, method, maskedContact }
  const [code, setCode] = useState('');
  const [networkMode, setNetworkMode] = useState('server');
  const [serverUnreachable, setServerUnreachable] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showFaceLogin, setShowFaceLogin] = useState(false);
  const [faceLoginError, setFaceLoginError] = useState('');
  const [faceResetKey, setFaceResetKey] = useState(0);
  const [faceUserId, setFaceUserId] = useState(null); // set while face is required after password
  const passwordRef = useRef(null);
  const codeRef = useRef(null);

  React.useEffect(() => {
    if (twoFA) {
      // Focus the code field as soon as the 2FA screen renders
      setTimeout(() => codeRef.current?.focus(), 0);
    }
  }, [twoFA]);

  React.useEffect(() => {
    // Detect network mode so we can show a client-mode banner
    ipcRenderer.invoke('get-network-settings').then(s => {
      if (s && s.runningMode) setNetworkMode(s.runningMode);
    }).catch(() => {});
  }, []);

  React.useEffect(() => {
    ipcRenderer.invoke('check-any-users').then(exists => {
      setUsersExist(exists);
      if (!exists) setIsRegistering(true);
      setServerUnreachable(false);
    }).catch(() => {
      if (networkMode === 'client') {
        // Client mode and server unreachable — show a clear message
        setServerUnreachable(true);
        setMessage('❌ Cannot reach the server PC. Make sure the server is running and Network Settings are correct.');
      }
      // Assume users exist so the login form stays visible
      setUsersExist(true);
    });

    ipcRenderer.invoke('check-any-face-users').then(has => {
      if (has) {
        // Silently preload models in the background so "Login with Face" opens instantaneously
        preloadFaceModels().catch(() => {});
      }
    }).catch(() => {});
  }, [networkMode]);

  // Ctrl+Shift+F: face-only login, administrators only (deliberately no button)
  React.useEffect(() => {
    const onKey = async (e) => {
      if (!(e.ctrlKey && e.shiftKey && e.code === 'KeyF')) return;
      e.preventDefault();
      if (isRegistering || twoFA || faceUserId || showSettings) return;
      const has = await ipcRenderer.invoke('check-any-face-users').catch(() => false);
      if (!has) return;
      setMessage('');
      setFaceLoginError('');
      setFaceResetKey(k => k + 1);
      setShowFaceLogin(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isRegistering, twoFA, faceUserId, showSettings]);

  const askForFace = (userId) => {
    setTwoFA(null);
    setCode('');
    setMessage('');
    setFaceLoginError('');
    setFaceResetKey(k => k + 1);
    setFaceUserId(userId);
    setShowFaceLogin(true);
    setIsLoading(false);
  };

  const closeFace = () => {
    setShowFaceLogin(false);
    setFaceUserId(null);
    setFaceLoginError('');
    setPassword('');
    setIsLoading(false);
  };

  const handleFaceDescriptor = useCallback(async (descriptor) => {
    setFaceLoginError('');
    try {
      const result = faceUserId
        ? await ipcRenderer.invoke('verify-face', { userId: faceUserId, descriptor })
        : await ipcRenderer.invoke('face-login', { descriptor });
      if (result.restart) {
        closeFace();
        setMessage(`❌ ${result.error}`);
        return;
      }
      if (result.success) {
        setMessage(`✅ Welcome back, ${result.username}!`);
        setShowFaceLogin(false);
        onLoginSuccess(result.userId, result.username, null, result.role, result.permissions);
      } else {
        setFaceLoginError(result.error || 'Face not recognized.');
        setTimeout(() => {
          setFaceResetKey(k => k + 1);
        }, 1200);
      }
    } catch (err) {
      const msg = err.message || String(err);
      setFaceLoginError(networkMode === 'client' ? 'Cannot reach server PC — ' + msg : 'Face login failed — ' + msg);
      setTimeout(() => {
        setFaceResetKey(k => k + 1);
      }, 1500);
    }
  }, [networkMode, onLoginSuccess, faceUserId]);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!username || !password) {
      setMessage('❌ Please fill in all fields');
      return;
    }

    setIsLoading(true);
    try {
      const result = await ipcRenderer.invoke('login', { username, password });

      if (result.requiresFace) {
        askForFace(result.userId);
        return;
      }

      if (result.requires2FA) {
        setTwoFA({ userId: result.userId, maskedContact: result.maskedContact });
        setCode('');
        setMessage('📨 A verification code has been sent.');
      } else if (result.success) {
        setMessage('✅ Login successful!');
        setTimeout(() => {
          onLoginSuccess(result.userId, result.username, result.password, result.role, result.permissions);
        }, 500);
      } else {
        setMessage(`❌ ${result.error}`);
      }
    } catch (err) {
      const msg = err.message || String(err);
      if (networkMode === 'client') {
        setServerUnreachable(true);
        setMessage('❌ Cannot reach the server PC — ' + msg);
      } else {
        setMessage('❌ Login failed — ' + msg);
      }
    }
    setIsLoading(false);
  };

  const handleVerifyCode = async (e) => {
    e.preventDefault();
    if (!code || code.length < 6) {
      setMessage('❌ Enter the 6-digit code');
      return;
    }

    setIsLoading(true);
    try {
      const result = await ipcRenderer.invoke('verify-2fa', { userId: twoFA.userId, code });

      if (result.requiresFace) {
        askForFace(result.userId);
        return;
      }

      if (result.success) {
        setMessage('✅ Login successful!');
        setTimeout(() => {
          onLoginSuccess(result.userId, result.username, result.password, result.role, result.permissions);
        }, 500);
      } else {
        setMessage(`❌ ${result.error}`);
        // On terminal errors, return to the password screen
        if (/log in again/i.test(result.error || '')) {
          setTwoFA(null);
          setCode('');
        }
      }
    } catch (err) {
      setMessage('❌ Verification failed — ' + (err.message || String(err)));
    }
    setIsLoading(false);
  };

  const handleResendCode = async () => {
    setIsLoading(true);
    try {
      const result = await ipcRenderer.invoke('resend-2fa', { userId: twoFA.userId });
      if (result.success) {
        setMessage('📨 A new code has been sent.');
      } else {
        setMessage(`❌ ${result.error}`);
        if (/log in again/i.test(result.error || '')) {
          setTwoFA(null);
          setCode('');
        }
      }
    } catch (err) {
      setMessage('❌ Could not resend code — ' + (err.message || String(err)));
    }
    setIsLoading(false);
  };

  const handleBackToLogin = () => {
    setTwoFA(null);
    setCode('');
    setPassword('');
    setMessage('');
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!username || !password || !confirmPassword) {
      setMessage('❌ Please fill in all fields');
      return;
    }

    if (password !== confirmPassword) {
      setMessage('❌ Passwords do not match');
      return;
    }

    if (password.length < 4) {
      setMessage('❌ Password must be at least 4 characters');
      return;
    }

    setIsLoading(true);
    try {
      const result = await ipcRenderer.invoke('register', { username, password });

      if (result.success) {
        setMessage('✅ Registration successful! Now logging in...');
        setTimeout(() => {
          setUsername('');
          setPassword('');
          setConfirmPassword('');
          setIsRegistering(false);
          setIsRegistering(false);
          setMessage('');
          ipcRenderer.invoke('check-any-users').then(setUsersExist);
        }, 1000);
      } else {
        setMessage(`❌ ${result.error}`);
      }
    } catch (err) {
      const msg = err.message || String(err);
      if (networkMode === 'client') {
        setServerUnreachable(true);
        setMessage('❌ Cannot reach the server PC — ' + msg);
      } else {
        setMessage('❌ Registration failed — ' + msg);
      }
    }
    setIsLoading(false);
  };

  if (showSettings) {
    return (
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '15px 20px', background: '#fff', borderBottom: '1px solid #e1e3ea', display: 'flex', alignItems: 'center' }}>
           <button 
             onClick={() => {
                setShowSettings(false);
                ipcRenderer.invoke('get-network-settings').then(s => {
                  const newMode = s?.runningMode || 'server';
                  setNetworkMode(newMode);
                  ipcRenderer.invoke('check-any-users').then(exists => {
                    setUsersExist(exists);
                    if (!exists) setIsRegistering(true);
                    setServerUnreachable(false);
                  }).catch(() => {
                    if (newMode === 'client') {
                      setServerUnreachable(true);
                    }
                    setUsersExist(true);
                  });
                }).catch(() => {});
             }}
             className="toggle-btn"
             style={{ textDecoration: 'none', fontWeight: 'bold', margin: 0 }}
           >
             ← Back to Login
           </button>
        </div>
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <NetworkSettings />
        </div>
      </div>
    );
  }

  return (
    <div className="login-container">
      <div className="login-wrapper">
        <div className="login-card">
        
        <div className="login-header">
          <h1 className="app-title">📦 Al-Touheed Garments</h1>
          <p className="app-subtitle">Inventory Management System</p>
        </div>

        {networkMode === 'client' && (
          <div style={{
            background: serverUnreachable ? '#fff5f8' : '#eff6ff',
            color: serverUnreachable ? '#f1416c' : '#1d4ed8',
            border: `1px solid ${serverUnreachable ? '#fcd9e2' : '#bfdbfe'}`,
            padding: '12px 16px',
            borderRadius: '8px',
            marginBottom: '24px',
            fontSize: '13px',
            textAlign: 'center',
            lineHeight: '1.4',
            fontWeight: '500'
          }}>
            {serverUnreachable
              ? '⚠️ Cannot connect to server PC. Check Network Settings.'
              : '🔗 Client Mode — Connected to server'}
          </div>
        )}

        {showFaceLogin ? (
          <FaceScanner
            mode="login"
            externalError={faceLoginError}
            resetKey={faceResetKey}
            onMatchDescriptor={handleFaceDescriptor}
            cancelLabel={faceUserId ? 'Cancel' : 'Use Password Instead'}
            onCancel={closeFace}
          />
        ) : twoFA ? (
          <form onSubmit={handleVerifyCode} className="login-form">
            <h2 className="form-title">Two-Step Verification</h2>

            <p className="app-subtitle" style={{ marginBottom: '16px' }}>
              Enter the 6-digit code sent to <strong>{twoFA.maskedContact}</strong>.
            </p>

            <div className="form-group">
              <label>Verification Code</label>
              <input
                ref={codeRef}
                type="text"
                inputMode="numeric"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                placeholder="000000"
                className="form-input"
                maxLength={6}
                disabled={isLoading}
                autoFocus
              />
            </div>

            {message && (
              <div className={`message ${message.includes('✅') || message.includes('📨') ? 'success' : 'error'}`}>
                {message}
              </div>
            )}

            <button type="submit" className="btn-submit" disabled={isLoading}>
              {isLoading ? 'Verifying...' : 'Verify & Login'}
            </button>

            <div className="form-footer" style={{ display: 'flex', justifyContent: 'space-between', marginTop: '12px' }}>
              <button type="button" className="toggle-btn" onClick={handleResendCode} disabled={isLoading}>
                Resend Code
              </button>
              <button type="button" className="toggle-btn" onClick={handleBackToLogin} disabled={isLoading}>
                Back
              </button>
            </div>
          </form>
        ) : (
        <form onSubmit={isRegistering ? handleRegister : handleLogin} className="login-form">
          <h2 className="form-title">
            {isRegistering ? 'Create Account' : 'Login'}
          </h2>

          <div className="form-group">
            <label>Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  passwordRef.current?.focus();
                }
              }}
              placeholder="Enter username"
              className="form-input"
              disabled={isLoading}
              autoFocus
            />
          </div>

          <div className="form-group">
            <label>Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="form-input"
              ref={passwordRef}
              disabled={isLoading}
            />
          </div>

          {isRegistering && (
            <div className="form-group">
              <label>Confirm Password</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm password"
                className="form-input"
                disabled={isLoading}
              />
            </div>
          )}

          {message && (
            <div className={`message ${message.includes('✅') ? 'success' : 'error'}`}>
              {message}
            </div>
          )}

          <button
            type="submit"
            className="btn-submit"
            disabled={isLoading}
          >
            {isLoading ? 'Loading...' : isRegistering ? 'Create Account' : 'Login'}
          </button>

        </form>
        )}

        {!twoFA && !showFaceLogin && (
        <div className="form-footer">
          <p>
            {isRegistering ? 'Already have an account?' : (usersExist ? '' : "Don't have an account?")}
            {!usersExist && (
              <button
                type="button"
                className="toggle-btn"
                onClick={() => {
                  setIsRegistering(!isRegistering);
                  setMessage('');
                  setUsername('');
                  setPassword('');
                  setConfirmPassword('');
                }}
              >
                {isRegistering ? 'Login' : 'Sign Up'}
              </button>
            )}
          </p>
        </div>
        )}

        {/* Network Settings Icon at Top Right */}
        {!twoFA && !isRegistering && !showFaceLogin && (
          <div className="settings-btn-container">
            <button
              type="button"
              className="toggle-btn"
              onClick={() => setShowSettings(true)}
              title="Network Settings"
            >
              ⚙️
            </button>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}

export default LoginPage;
