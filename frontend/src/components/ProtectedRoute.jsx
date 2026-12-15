import { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import {
  cacheAuthenticatedUser,
  clearAuthenticatedTab,
  clearLegacyAuthTokens,
  dashboardPathForUser,
  hasAuthenticatedTab,
  secureFetch,
} from '../Auth/authApi';

export default function ProtectedRoute({ allowedRoles, ownerOnly = false, children }) {
  const [access, setAccess] = useState('checking');
  const [verificationError, setVerificationError] = useState('');
  const [redirectPath, setRedirectPath] = useState('');
  const authenticatedThisTab = hasAuthenticatedTab();
  const allowedRolesKey = Array.isArray(allowedRoles) ? allowedRoles.join('|') : '';
  const location = useLocation();

  useEffect(() => {
    if (!authenticatedThisTab) return undefined;

    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const response = await secureFetch('/api/auth/me');
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (response.status === 401) {
            clearAuthenticatedTab();
            clearLegacyAuthTokens();
            localStorage.removeItem('user_data');
            localStorage.removeItem('carebox_user');
            if (active) setAccess('login');
          } else if (active) {
            setVerificationError(data.message || 'Unable to verify your account.');
            setAccess('error');
          }
          return;
        }

        if (!active) return;
        const user = cacheAuthenticatedUser(data.user);
        if (!user) {
          setAccess('denied');
          return;
        }

        const roleAllowed = !allowedRolesKey ||
          allowedRolesKey.split('|').includes(user.role);
        const ownerAllowed = !ownerOnly || data.user.isSuperAdmin === true;
        if (roleAllowed && ownerAllowed) {
          setAccess('allowed');
        } else if (!ownerOnly && !roleAllowed) {
          const home = dashboardPathForUser(user);
          if (home !== location.pathname) {
            setRedirectPath(home);
            setAccess('redirect');
          } else {
            setAccess('denied');
          }
        } else {
          setAccess('denied');
        }
      } catch (error) {
        if (active) {
          setVerificationError(error.message || 'The backend could not verify your account. Check the connection and try again.');
          setAccess('error');
        }
      }
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [authenticatedThisTab, allowedRolesKey, ownerOnly, location.pathname]);

  if (!authenticatedThisTab) {
    return <Navigate to="/login" replace />;
  }

  if (access === 'checking') {
    return <main role="status" style={{ minHeight: '100vh', display: 'grid', placeContent: 'center', fontFamily: 'system-ui, sans-serif' }}>Verifying account access…</main>;
  }
  if (access === 'error') {
    return <main style={{ minHeight: '100vh', display: 'grid', placeContent: 'center', gap: 12, textAlign: 'center', fontFamily: 'system-ui, sans-serif' }}><h1>Unable to verify account access</h1><p role="alert">{verificationError}</p><a href="/dashboard">Try again</a></main>;
  }
  if (access === 'login') {
    return <Navigate to="/login" replace />;
  }
  if (access === 'denied') {
    return <Navigate to="/unauthorized" replace />;
  }
  if (access === 'redirect') {
    return <Navigate to={redirectPath} replace />;
  }

  // The backend verifies the current role before the protected workspace renders.
  return children || <Outlet />;
}