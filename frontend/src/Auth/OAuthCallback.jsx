import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BACKEND_URL, cacheAuthenticatedUser, clearLegacyAuthTokens, dashboardPathForUser, markTabAuthenticated } from './authApi';

const OAUTH_CODE_KEY = 'huduma_oauth_handoff_code';

export default function OAuthCallback() {
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const exchangePromise = useRef(null);

  useEffect(() => {
    let active = true;

    if (!exchangePromise.current) {
      exchangePromise.current = (async () => {
        const callbackUrl = new URL(window.location.href);
        const code = callbackUrl.searchParams.get('code') ||
          sessionStorage.getItem(OAUTH_CODE_KEY);
        if (code) {
          sessionStorage.setItem(OAUTH_CODE_KEY, code);
        }
        if (!code) {
          throw new Error('The Google sign-in code is missing or expired. Please start sign-in again.');
        }
        callbackUrl.searchParams.delete('code');
        window.history.replaceState(
          {},
          document.title,
          `${callbackUrl.pathname}${callbackUrl.search}${callbackUrl.hash}`,
        );

        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 15000);
        let data;
        try {
          const response = await fetch(`${BACKEND_URL}/api/auth/session`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ code }),
            signal: controller.signal,
          });
          data = await response.json().catch(() => ({}));
          if (!response.ok || !data.token || !data.user) {
            throw new Error(
              data.message || 'Social sign-in could not be completed.',
            );
          }
        } catch (requestError) {
          if (requestError.name === 'AbortError') {
            throw new Error(
              'Google sign-in timed out. Check that the backend and database are running, then try again.',
              { cause: requestError },
            );
          }
          throw requestError;
        } finally {
          window.clearTimeout(timeout);
        }

        return data;
      })();
    }

    exchangePromise.current
      .then((data) => {
        if (!active) return;
        sessionStorage.removeItem(OAUTH_CODE_KEY);
        clearLegacyAuthTokens();
        const authenticatedUser = cacheAuthenticatedUser(data.user);
        if (!authenticatedUser) {
          setError('The server returned an invalid account role. Please sign in again.');
          return;
        }
        markTabAuthenticated();
        navigate(dashboardPathForUser(authenticatedUser), { replace: true });
      })
      .catch((exchangeError) => {
        if (active) {
          setError(exchangeError.message || 'Social sign-in could not be completed.');
        }
      });

    return () => {
      active = false;
    };
  }, [navigate]);

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeContent: 'center', gap: 12, padding: 24, textAlign: 'center', fontFamily: 'system-ui, sans-serif' }}>
      {error ? (
        <>
          <h1>Sign-in could not be completed</h1>
          <p role="alert">{error}</p>
          <Link
            to="/login"
            onClick={() => sessionStorage.removeItem(OAUTH_CODE_KEY)}
          >
            Return to login and try again
          </Link>
        </>
      ) : (
        <p role="status">Completing sign-in…</p>
      )}
    </main>
  );
}
