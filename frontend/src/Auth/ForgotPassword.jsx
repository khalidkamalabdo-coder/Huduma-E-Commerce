import { useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { BACKEND_URL } from './authApi';
import './AuthPages.css';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [codeRequested, setCodeRequested] = useState(false);
  const [complete, setComplete] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const requestCode = async (event) => {
    event?.preventDefault();
    setIsLoading(true);
    setError('');
    setMessage('');
    setOtp('');
    setNewPassword('');
    try {
      const response = await axios.post(
        `${BACKEND_URL}/api/auth/forgot-password`,
        { email: email.trim().toLowerCase() },
        { withCredentials: true }
      );
      setCodeRequested(true);
      setMessage(response.data?.message || 'If an eligible account exists, a reset code has been sent.');
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
        'Unable to request a reset code right now. Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const resetPassword = async (event) => {
    event.preventDefault();
    setIsLoading(true);
    setError('');
    setMessage('');
    try {
      const response = await axios.post(
        `${BACKEND_URL}/api/auth/reset-password`,
        {
          email: email.trim().toLowerCase(),
          otp,
          newPassword,
        },
        { withCredentials: true }
      );
      setComplete(true);
      setMessage(response.data?.message || 'Your password has been reset.');
      setOtp('');
      setNewPassword('');
    } catch (resetError) {
      setError(
        resetError.response?.data?.message ||
        'Unable to reset your password. Check the code and try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="register-shell" style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '20px',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    }}>
      <section className="register-card" style={{
        width: '100%',
        maxWidth: '440px',
        padding: '40px',
        backgroundColor: 'var(--market-surface)',
        border: '1px solid var(--market-border)',
        borderRadius: 'var(--market-radius-card)',
        boxShadow: 'var(--market-shadow)',
        boxSizing: 'border-box',
      }}>
        <p style={{ color: 'var(--market-purple)', fontSize: '12px', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase' }}>
          Account recovery
        </p>
        <h1 style={{ color: 'var(--market-purple-deep)', fontSize: '28px', margin: '0 0 8px' }}>
          Reset your password
        </h1>
        <p style={{ color: 'var(--market-muted)', fontSize: '14px', lineHeight: 1.6, margin: '0 0 24px' }}>
          Request a one-time code by email, then use it to choose a new password.
        </p>

        {error && <p role="alert" style={{ color: 'var(--market-purple-deep)' }}>{error}</p>}
        {message && <p role="status" style={{ color: 'var(--market-purple-deep)' }}>{message}</p>}

        {!codeRequested && !complete && (
          <form onSubmit={requestCode} style={{ display: 'grid', gap: '16px' }}>
            <label style={{ display: 'grid', gap: '6px', color: 'var(--market-purple-deep)', fontWeight: 600 }}>
              Email address
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                maxLength={254}
                required
                style={{ height: '46px', padding: '0 12px', border: '1px solid var(--market-border)', borderRadius: 'var(--market-radius-control)', fontSize: '15px' }}
              />
            </label>
            <button type="submit" disabled={isLoading} style={{
              minHeight: '48px',
              color: 'var(--market-surface)',
              background: 'var(--market-purple)',
              border: 0,
              borderRadius: 'var(--market-radius-control)',
              fontWeight: 700,
              cursor: isLoading ? 'wait' : 'pointer',
            }}>
              {isLoading ? 'Sending code…' : 'Send reset code'}
            </button>
          </form>
        )}

        {codeRequested && !complete && (
          <form onSubmit={resetPassword} style={{ display: 'grid', gap: '16px' }}>
            <label style={{ display: 'grid', gap: '6px', color: 'var(--market-purple-deep)', fontWeight: 600 }}>
              Email address
              <input
                type="email"
                value={email}
                readOnly
                style={{ height: '46px', padding: '0 12px', border: '1px solid var(--market-border)', borderRadius: 'var(--market-radius-control)', fontSize: '15px' }}
              />
            </label>
            <label style={{ display: 'grid', gap: '6px', color: 'var(--market-purple-deep)', fontWeight: 600 }}>
              6-digit email code
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                pattern="\d{6}"
                maxLength={6}
                required
                style={{ height: '46px', padding: '0 12px', border: '1px solid var(--market-border)', borderRadius: 'var(--market-radius-control)', fontSize: '15px', letterSpacing: '0.2em' }}
              />
            </label>
            <label style={{ display: 'grid', gap: '6px', color: 'var(--market-purple-deep)', fontWeight: 600 }}>
              New password
              <input
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                minLength={8}
                maxLength={128}
                required
                style={{ height: '46px', padding: '0 12px', border: '1px solid var(--market-border)', borderRadius: 'var(--market-radius-control)', fontSize: '15px' }}
              />
            </label>
            <button type="submit" disabled={isLoading} style={{
              minHeight: '48px',
              color: 'var(--market-surface)',
              background: 'var(--market-purple)',
              border: 0,
              borderRadius: 'var(--market-radius-control)',
              fontWeight: 700,
              cursor: isLoading ? 'wait' : 'pointer',
            }}>
              {isLoading ? 'Updating password…' : 'Set new password'}
            </button>
            <button type="button" onClick={requestCode} disabled={isLoading} style={{
              minHeight: '40px',
              color: 'var(--market-purple)',
              background: 'transparent',
              border: 0,
              fontWeight: 600,
              cursor: isLoading ? 'wait' : 'pointer',
            }}>
              Resend code
            </button>
          </form>
        )}

        {complete && (
          <Link to="/login" style={{ color: 'var(--market-purple)', fontWeight: 700 }}>
            Return to sign in
          </Link>
        )}
        {!complete && (
          <p style={{ margin: '24px 0 0', textAlign: 'center' }}>
            <Link to="/login" style={{ color: 'var(--market-purple)', fontWeight: 600 }}>
              Back to login
            </Link>
          </p>
        )}
      </section>
    </main>
  );
}
