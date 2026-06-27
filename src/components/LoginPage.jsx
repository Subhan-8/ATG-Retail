import React, { useState, useRef } from 'react';
import './LoginPage.css';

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
  const passwordRef = useRef(null);
  const codeRef = useRef(null);

  React.useEffect(() => {
    if (twoFA) {
      // Focus the code field as soon as the 2FA screen renders
      setTimeout(() => codeRef.current?.focus(), 0);
    }
  }, [twoFA]);

  React.useEffect(() => {
    ipcRenderer.invoke('check-any-users').then(exists => {
      setUsersExist(exists);
      if (!exists) setIsRegistering(true);
    }).catch(() => {
      // Server unreachable — assume users exist so the login form stays visible
      setUsersExist(true);
    });
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!username || !password) {
      setMessage('❌ Please fill in all fields');
      return;
    }

    setIsLoading(true);
    const result = await ipcRenderer.invoke('login', { username, password });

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
    setIsLoading(false);
  };

  const handleVerifyCode = async (e) => {
    e.preventDefault();
    if (!code || code.length < 6) {
      setMessage('❌ Enter the 6-digit code');
      return;
    }

    setIsLoading(true);
    const result = await ipcRenderer.invoke('verify-2fa', { userId: twoFA.userId, code });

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
    setIsLoading(false);
  };

  const handleResendCode = async () => {
    setIsLoading(true);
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
    setIsLoading(false);
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="login-header">
          <h1 className="app-title">📦 Al-Touheed Garments</h1>
          <p className="app-subtitle">Inventory Management System</p>
        </div>

        {twoFA ? (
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

        {!twoFA && (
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
      </div>
    </div>
  );
}

export default LoginPage;
