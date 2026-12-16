import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter as Router, Link, Navigate, Route, Routes } from 'react-router-dom';
import Login from './Auth/Login';
import OtpVerification from './Auth/OtpVerification';
import OAuthCallback from './Auth/OAuthCallback';
import Register from './Auth/Register';
import ForgotPassword from './Auth/ForgotPassword';
import ProtectedRoute from './components/ProtectedRoute';
import ChatPage from './components/ChatPage';
import {
  cacheAuthenticatedUser,
  clearAuthenticatedTab,
  dashboardPathForUser,
  hasAuthenticatedTab,
  secureFetch,
} from './Auth/authApi';
import DashboardChoice from './pages/DashboardChoice';
import PublicLandingPage from './pages/PublicLandingPage';

const AdminDashboard = lazy(() => import('./pages/Admin/Dashboard'));
const BuyerDashboard = lazy(() => import('./pages/Buyer/Dashboard'));
const MarketplaceDashboard = lazy(() => import('./pages/MarketplaceDashboard'));
const SellerPortal = lazy(() => import('./pages/SellerPortal'));

export function DashboardRedirect() {
  const [destination, setDestination] = useState('');
  const [error, setError] = useState('');
  const authenticated = hasAuthenticatedTab();

  useEffect(() => {
    if (!authenticated) return undefined;

    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const response = await secureFetch('/api/auth/me');
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (response.status === 401) {
            clearAuthenticatedTab();
            localStorage.removeItem('user_data');
            localStorage.removeItem('carebox_user');
            if (active) setDestination('/login');
          } else if (active) {
            setError(data.message || 'Unable to verify your account.');
          }
          return;
        }

        if (!active) return;
        const user = cacheAuthenticatedUser(data.user);
        if (!user) {
          throw new Error('The server returned an invalid account role.');
        }
        setDestination(dashboardPathForUser(user));
      } catch (resolveError) {
        if (active) setError(resolveError.message || 'Unable to verify your account.');
      }
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [authenticated]);

  if (!authenticated) return <Navigate to="/login" replace />;
  if (error) {
    return (
      <main style={{ minHeight: '100vh', display: 'grid', placeContent: 'center', gap: 12, textAlign: 'center', fontFamily: 'system-ui, sans-serif' }}>
        <h1>Unable to verify your account</h1>
        <p role="alert">{error}</p>
        <Link to="/login">Return to login</Link>
      </main>
    );
  }
  if (!destination) {
    return <main role="status" style={{ minHeight: '100vh', display: 'grid', placeContent: 'center' }}>Verifying your account…</main>;
  }
  return <Navigate to={destination} replace />;
}

function Unauthorized() {
  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeContent: 'center', gap: 12, textAlign: 'center', fontFamily: 'system-ui, sans-serif' }}>
      <h1>Access restricted</h1>
      <p>This account does not have permission to open that workspace.</p>
      <a href="/dashboard">Go to your Huduma Market workspace</a>
    </main>
  );
}

export default function App() {
  return (
    <Router>
      <Suspense fallback={<main style={{ padding: 24 }}>Loading workspace…</main>}>
        <Routes>
          <Route path="/" element={<PublicLandingPage />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/dashboard" element={<DashboardRedirect />} />
          <Route
            path="/dashboard-choice"
            element={
              <ProtectedRoute allowedRoles={['admin']} ownerOnly>
                <DashboardChoice />
              </ProtectedRoute>
            }
          />
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/seller-portal" element={<SellerPortal />} />
          <Route path="/register" element={<Register />} />
          <Route path="/otp-verification" element={<OtpVerification />} />
          <Route path="/auth/callback" element={<OAuthCallback />} />
          <Route path="/unauthorized" element={<Unauthorized />} />

          <Route
            path="/admin/*"
            element={
              <ProtectedRoute allowedRoles={['admin']} ownerOnly>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/marketplace/*"
            element={
              <ProtectedRoute allowedRoles={['admin']} ownerOnly>
                <MarketplaceDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/buyer/*"
            element={
              <ProtectedRoute allowedRoles={['buyer', 'seller']}>
                <BuyerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/seller/*"
            element={
              <ProtectedRoute allowedRoles={['seller']}>
                <MarketplaceDashboard />
              </ProtectedRoute>
            }
          />

          <Route path="/instructor/*" element={<Navigate to="/buyer" replace />} />
          <Route path="/student/*" element={<Navigate to="/seller" replace />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
    </Router>
  );
}
