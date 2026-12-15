import { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import axios from 'axios';
import { BACKEND_URL, cacheAuthenticatedUser, clearLegacyAuthTokens, dashboardPathForUser, markTabAuthenticated } from './authApi';

export default function OtpVerification() {
  const [otp, setOtp] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  
  // Retrieve the email passed from the Login or Register page
  const email = location.state?.email || sessionStorage.getItem('pending_otp_email');

  useEffect(() => {
    // If someone navigates to /otp-verification directly without logging in, send them back
    if (!email) {
      navigate('/login');
    }
  }, [email, navigate]);

  const handleVerifyOTP = async (e) => {
    e.preventDefault();
    try {
      const response = await axios.post(`${BACKEND_URL}/api/auth/verify-otp`, {
        email,
        otp,
      }, {
        withCredentials: true,
        // NEW: This header tells Ngrok to skip the HTML warning page so the cookie isn't blocked
        headers: {
          'ngrok-skip-browser-warning': 'true'
        }
      });

      const data = response.data;

      clearLegacyAuthTokens();
      const authenticatedUser = cacheAuthenticatedUser(data.user);
      if (!authenticatedUser) {
        alert('The server returned an invalid account role. Please sign in again.');
        return;
      }
      sessionStorage.removeItem('pending_otp_email');
      markTabAuthenticated();
      navigate(dashboardPathForUser(authenticatedUser));
    } catch (error) {
      if (error.response) {
        // Server returned 4xx or 5xx status code
        alert(`Verification failed: ${error.response.data?.error || error.response.data?.message || 'Invalid code'}`);
      } else {
        alert("Could not connect to the server.");
      }
    }
  };

  if (!email) return null; // Prevent flicker before redirect

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      backgroundColor: 'var(--market-bg)', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif', padding: '20px'
    }}>
      <div style={{
        backgroundColor: 'var(--market-surface)', borderRadius: '24px', padding: '40px', width: '100%',
        maxWidth: '440px', boxShadow: 'var(--market-shadow)', border: '1px solid var(--market-border)', textAlign: 'center', boxSizing: 'border-box'
      }}>
        
        <div style={{
          width: '48px', height: '48px', backgroundColor: 'var(--market-purple-soft)', borderRadius: '12px',
          display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px auto', color: 'var(--market-purple-deep)'
        }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
          </svg>
        </div>

        <h2 style={{ fontSize: '28px', fontWeight: '700', color: 'var(--market-purple-deep)', margin: '0 0 8px 0' }}>Enter 2FA Code</h2>
        <p style={{ fontSize: '15px', color: 'var(--market-muted)', margin: '0 0 28px 0' }}>
          We sent a 6-digit code to <br/><strong>{email}</strong>
        </p>

        <form onSubmit={handleVerifyOTP} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <input 
            type="text" 
            placeholder="123456" 
            value={otp} 
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} // Restrict to numbers
            maxLength="6" 
            required 
            style={{ width: '100%', height: '46px', textAlign: 'center', letterSpacing: '4px', borderRadius: '10px', border: '1px solid var(--market-border)', fontSize: '18px', outline: 'none', boxSizing: 'border-box', color: 'var(--market-purple-deep)', backgroundColor: 'var(--market-surface)' }}
          />
          <button type="submit" style={{ width: '100%', height: '48px', backgroundColor: 'var(--market-purple-deep)', color: 'var(--market-surface)', fontSize: '16px', fontWeight: '600', border: 'none', borderRadius: '10px', cursor: 'pointer' }}>
            Verify Code
          </button>
        </form>

        <p style={{ marginTop: '24px', marginBottom: '0', fontSize: '14px', color: 'var(--market-muted)' }}>
          Didn't receive it or want to use a different account?{' '}
          <Link to="/login" style={{ color: 'var(--market-purple)', fontWeight: '600', textDecoration: 'none' }}>
            Back to Login
          </Link>
        </p>
      </div>
    </div>
  );
}