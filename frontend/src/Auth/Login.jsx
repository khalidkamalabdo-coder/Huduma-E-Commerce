import { useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { BACKEND_URL, cacheAuthenticatedUser, clearAuthenticatedTab, clearLegacyAuthTokens, dashboardPathForUser, markTabAuthenticated } from './authApi';
import './AuthPages.css';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [ownerAccountMissing, setOwnerAccountMissing] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const socialLoginError = searchParams.get('error');
  const socialLoginMessage = socialLoginError === 'database_unavailable'
    ? 'Social sign-in is temporarily unavailable because the marketplace database cannot be reached. Please try again later.'
    : socialLoginError?.endsWith('_not_configured')
      ? 'This social sign-in option is not configured yet. Use email and password for now, or ask the administrator to configure it.'
      : 'Social sign-in could not be completed. Please try again or sign in with your email and password.';

  const handleLogin = async (e) => {
    e.preventDefault();
    clearAuthenticatedTab();
    setLoginError('');
    setOwnerAccountMissing(false);
    setIsLoading(true);
    try {
      const response = await axios.post(`${BACKEND_URL}/api/auth/login`, {
        email: email.trim().toLowerCase(),
        password,
      }, {
        withCredentials: true,
        // NEW: This header tells Ngrok to skip the HTML warning page and let the request through to your Node server.
        headers: {
          'ngrok-skip-browser-warning': 'true' 
        }
      });

      const data = response.data;

      clearLegacyAuthTokens();

      if (data.requiresOTP) {
        sessionStorage.removeItem('huduma_authenticated_tab');
        sessionStorage.setItem('pending_otp_email', email.trim().toLowerCase());
        navigate('/otp-verification', { state: { email: email.trim().toLowerCase() } });
      } else {
        const authenticatedUser = data.user ? cacheAuthenticatedUser(data.user) : null;
        if (!authenticatedUser) {
          setLoginError('The server returned an invalid account role. Please try signing in again.');
          return;
        }
        markTabAuthenticated();
        navigate(dashboardPathForUser(authenticatedUser));
      }
    } catch (error) {
      if (error.response) {
        const message = error.response.data?.message || error.response.data?.error || 'Invalid credentials';
        if (message.includes('No account exists for the configured owner email')) {
          setOwnerAccountMissing(true);
          setLoginError(message);
        } else {
          setLoginError(`Login failed: ${message}`);
        }
      } else {
        setLoginError('Could not connect to the server. Check the backend URL and make sure the API is running.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="login-shell" style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'linear-gradient(135deg, var(--market-surface) 0%, var(--market-bg) 35%, var(--market-surface) 100%)',
      padding: '32px 20px',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
    }}>
      <div className="login-layout" style={{
        width: '100%',
        maxWidth: '1100px',
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 0.9fr) minmax(0, 1.1fr)',
        backgroundColor: 'var(--market-surface)',
        borderRadius: 'var(--market-radius-card)',
        overflow: 'hidden',
        boxShadow: '0 24px 80px rgba(91, 52, 127, 0.12)',
        border: '1px solid rgba(91, 52, 127, 0.2)' 
      }}>
        <div className="login-visual" style={{
          background: 'linear-gradient(180deg, var(--market-bg) 0%, var(--market-bg) 100%)',
          padding: '52px 42px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          borderRight: '1px solid rgba(91, 52, 127, 0.2)'
        }}>
          <div className="login-form-panel" style={{
            width: '72px',
            height: '72px',
            borderRadius: 'var(--market-radius-card)',
            backgroundColor: 'var(--market-surface)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 10px 30px rgba(91, 52, 127, 0.12)',
            marginBottom: '28px'
          }}>
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="var(--market-purple)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>
            </svg>
          </div>

          <div style={{
            fontSize: '13px',
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: 'var(--market-purple)',
            fontWeight: 700,
            marginBottom: '12px'
          }}>
            Secure portal
          </div>

          <h1 style={{
            margin: 0,
            fontSize: 'clamp(2.4rem, 4vw, 4.3rem)',
            lineHeight: 0.92,
            letterSpacing: '-0.06em',
            color: 'var(--market-purple-deep)',
            fontWeight: 800
          }}>
            Welcome Back
          </h1>

          <p style={{
            margin: '18px 0 0',
            fontSize: '1.08rem',
            lineHeight: 1.7,
            color: 'var(--market-purple-deep)',
            maxWidth: '420px'
          }}>
            Please enter your credentials to sign in and continue to your marketplace dashboard.
          </p>

          <div style={{
            marginTop: '28px',
            display: 'flex',
            gap: '14px',
            flexWrap: 'wrap'
          }}>
            {[
              'Managed access',
              'Secure sign-in',
              'Business ready'
            ].map((badge) => (
              <span key={badge} style={{
                backgroundColor: 'rgba(255, 255, 255, 0.7)',
                border: '1px solid rgba(91, 52, 127, 0.12)',
                color: 'var(--market-purple-deep)',
                borderRadius: 'var(--market-radius-pill)',
                fontSize: '12px',
                fontWeight: 600,
                padding: '8px 12px'
              }}>
                {badge}
              </span>
            ))}
          </div>
        </div>

        <div style={{
          padding: '52px 42px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'var(--market-surface)'
        }}>
          <div style={{ width: '100%', maxWidth: '420px' }}>
            <div style={{ marginBottom: '26px', textAlign: 'left' }}>
              <p style={{
                margin: 0,
                fontSize: '12px',
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: 'var(--market-purple)',
                fontWeight: 700,
                marginBottom: '10px'
              }}>
                Account access
              </p>
              <h2 style={{
                margin: 0,
                fontSize: '2rem',
                lineHeight: 1.1,
                letterSpacing: '-0.05em',
                color: 'var(--market-purple-deep)',
                fontWeight: 800
              }}>
                Sign in
              </h2>
            </div>

            {socialLoginError && (
              <p role="alert" style={{
                color: 'var(--market-purple-deep)',
                fontSize: '14px',
                lineHeight: 1.55,
                margin: '0 0 18px',
                padding: '12px 14px',
                backgroundColor: 'var(--market-status-bg)',
                border: '1px solid var(--market-status-border)',
                borderRadius: 'var(--market-radius-control)'
              }}>
                {socialLoginMessage}
              </p>
            )}
            {loginError && (
              <div role="alert" style={{
                color: 'var(--market-purple-deep)',
                fontSize: '14px',
                lineHeight: 1.5,
                margin: '0 0 18px',
                padding: '12px 14px',
                backgroundColor: 'var(--market-status-bg)',
                border: '1px solid var(--market-status-border)',
                borderRadius: 'var(--market-radius-control)'
              }}>
                <p style={{ margin: 0 }}>{loginError}</p>
                {ownerAccountMissing && (
                  <Link
                    to={`/register?email=${encodeURIComponent(email.trim().toLowerCase())}`}
                    style={{ display: 'inline-block', marginTop: 8, color: 'var(--market-purple)', fontWeight: 700 }}
                  >
                    Create and verify this owner account
                  </Link>
                )}
              </div>
            )}

            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div style={{ textAlign: 'left' }}>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '700', color: 'var(--market-purple-deep)', marginBottom: '8px' }}>Email Address</label>
                <div style={{ position: 'relative' }}>
                  <input type="email" placeholder="you@example.com" value={email} onChange={(e) => { setEmail(e.target.value); setLoginError(''); setOwnerAccountMissing(false); }} required
                    style={{
                      width: '100%', height: '50px', padding: '0 14px', borderRadius: 'var(--market-radius-control)', border: '1px solid var(--market-border)',
                      fontSize: '15px', outline: 'none', boxSizing: 'border-box', backgroundColor: 'var(--market-surface)', transition: 'all var(--market-motion-standard)',
                      boxShadow: '0 1px 2px rgba(91, 52, 127, 0.04)'
                    }}
                  />
                </div>
              </div>

              <div style={{ textAlign: 'left' }}>
                <label style={{ display: 'block', fontSize: '14px', fontWeight: '700', color: 'var(--market-purple-deep)', marginBottom: '8px' }}>Password</label>
                <div style={{ position: 'relative' }}>
                  <input type={showPassword ? 'text' : 'password'} placeholder="••••••••••••" value={password} onChange={(e) => setPassword(e.target.value)} required
                    style={{
                      width: '100%', height: '50px', padding: '0 46px 0 14px', borderRadius: 'var(--market-radius-control)', border: '1px solid var(--market-border)',
                      fontSize: '15px', outline: 'none', boxSizing: 'border-box', backgroundColor: 'var(--market-surface)', transition: 'all var(--market-motion-standard)',
                      boxShadow: '0 1px 2px rgba(91, 52, 127, 0.04)'
                    }}
                  />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} style={{
                    position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)',
                    background: 'none', border: 'none', color: 'var(--market-purple)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center'
                  }}>
                    {showPassword ? (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22"/></svg>
                    ) : (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                    )}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={isLoading} style={{
                width: '100%',
                height: '50px',
                background: isLoading ? 'linear-gradient(135deg, var(--market-purple) 0%, var(--market-purple) 100%)' : 'linear-gradient(135deg, var(--market-purple) 0%, var(--market-purple-deep) 100%)',
                color: 'var(--market-surface)',
                fontSize: '16px',
                fontWeight: '700',
                border: 'none',
                borderRadius: 'var(--market-radius-control)',
                cursor: isLoading ? 'not-allowed' : 'pointer',
                boxShadow: '0 14px 24px rgba(91, 52, 127, 0.2)',
                marginTop: '6px'
              }}>
                {isLoading ? 'Logging in...' : 'Login'}
              </button>
            </form>

            <p style={{ margin: '14px 0 0', textAlign: 'right', fontSize: '14px' }}>
              <Link to="/forgot-password" style={{ color: 'var(--market-purple)', fontWeight: 600, textDecoration: 'none' }}>
                Forgot your password?
              </Link>
            </p>

            <div style={{ marginTop: '22px' }}>
              <div style={{ display: 'flex', alignItems: 'center', margin: '18px 0 16px' }}>
                <div style={{ flex: 1, height: '1px', backgroundColor: 'var(--market-bg)' }}></div>
                <span style={{ padding: '0 10px', color: 'var(--market-purple)', fontSize: '13px', fontWeight: 600 }}>Or continue with</span>
                <div style={{ flex: 1, height: '1px', backgroundColor: 'var(--market-bg)' }}></div>
              </div>

              <a href={`${BACKEND_URL}/auth/google?prompt=select_account`}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  width: '100%', height: '48px', backgroundColor: 'var(--market-surface)',
                  color: 'var(--market-purple-deep)', border: '1px solid var(--market-border)', borderRadius: 'var(--market-radius-control)',
                  fontSize: '15px', fontWeight: '600', textDecoration: 'none', cursor: 'pointer',
                  marginBottom: '10px', boxShadow: '0 1px 2px rgba(91, 52, 127, 0.04)'
                }}>
                <img src="https://www.svgrepo.com/show/475656/google-color.svg" alt="Google" style={{ width: '20px', marginRight: '10px', filter: 'grayscale(1) sepia(.35) saturate(1.5) hue-rotate(220deg)' }} />
                Continue with Google
              </a>

              <a href={`${BACKEND_URL}/auth/facebook`}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  width: '100%', height: '48px', backgroundColor: 'var(--market-purple)',
                  color: 'var(--market-surface)', border: 'none', borderRadius: 'var(--market-radius-control)',
                  fontSize: '15px', fontWeight: '600', textDecoration: 'none', cursor: 'pointer',
                  marginBottom: '10px', boxShadow: '0 10px 20px rgba(91, 52, 127, 0.18)'
                }}>
                <svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24" style={{ marginRight: '10px' }}><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                Continue with Facebook
              </a>

              <a href={`${BACKEND_URL}/auth/tiktok`}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  width: '100%', height: '48px', backgroundColor: 'var(--market-purple-deep)',
                  color: 'var(--market-surface)', border: 'none', borderRadius: 'var(--market-radius-control)',
                  fontSize: '15px', fontWeight: '600', textDecoration: 'none', cursor: 'pointer',
                  boxShadow: '0 10px 20px rgba(91, 52, 127, 0.2)'
                }}>
                <svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24" style={{ marginRight: '10px' }}><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.12-3.44-3.17-3.42-5.46.02-3.33 2.87-5.96 6.18-5.83.17 0 .33.02.5.04v4.06c-.84-.11-1.74-.01-2.48.46-.8.47-1.35 1.25-1.42 2.18-.08 1.2.66 2.45 1.82 2.9 1.15.42 2.52.26 3.46-.48.96-.75 1.48-1.93 1.48-3.15.01-4.73 0-9.45.02-14.18z"/></svg>
                Continue with TikTok
              </a>
            </div>

            <p style={{ marginTop: '24px', marginBottom: '0', fontSize: '14px', color: 'var(--market-purple)', textAlign: 'center' }}>
              Don't have an account?{' '}
              <Link to="/register" style={{ color: 'var(--market-purple)', fontWeight: '700', textDecoration: 'none' }}>
                Sign up
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}