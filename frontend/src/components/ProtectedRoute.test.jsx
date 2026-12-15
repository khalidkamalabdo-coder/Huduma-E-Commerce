import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { secureFetch } from '../Auth/authApi';
import ProtectedRoute from './ProtectedRoute';

vi.mock('../Auth/authApi', () => ({
  cacheAuthenticatedUser: vi.fn((user) => {
    if (!user || !['admin', 'buyer', 'seller'].includes(user.role)) return null;
    const cachedUser = { ...user, id: user.id || user._id };
    localStorage.setItem('user_data', JSON.stringify(cachedUser));
    localStorage.setItem('carebox_user', JSON.stringify(cachedUser));
    return cachedUser;
  }),
  clearAuthenticatedTab: vi.fn(),
  clearLegacyAuthTokens: vi.fn(),
  dashboardPathForRole: vi.fn(() => '/admin'),
  dashboardPathForUser: vi.fn((user) => user?.isSuperAdmin ? '/dashboard-choice' : `/${user?.role}`),
  hasAuthenticatedTab: () => sessionStorage.getItem('huduma_authenticated_tab') === 'true',
  secureFetch: vi.fn(),
}));

const response = (user, ok = true, status = 200) => ({
  ok,
  status,
  json: async () => ({ user }),
});

const renderProtectedPath = (storedRole, path, allowedRoles, ownerOnly = false, serverUser = {}) => {
  sessionStorage.setItem('huduma_authenticated_tab', 'true');
  localStorage.setItem('user_data', JSON.stringify({ role: storedRole }));
  secureFetch.mockResolvedValue(response({
    id: 'auth-user',
    role: storedRole,
    isSuperAdmin: false,
    ...serverUser,
  }));

  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path={path}
          element={(
            <ProtectedRoute allowedRoles={allowedRoles} ownerOnly={ownerOnly}>
              <p>{allowedRoles?.[0] || storedRole} workspace</p>
            </ProtectedRoute>
          )}
        />
        <Route path="/buyer" element={<p>Buyer marketplace</p>} />
        <Route path="/unauthorized" element={<p>Access restricted</p>} />
      </Routes>
    </MemoryRouter>,
  );
};

describe('ProtectedRoute role boundaries', () => {
  afterEach(() => {
    cleanup();
    sessionStorage.clear();
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('uses the backend role rather than stale local storage on refresh', async () => {
    renderProtectedPath('seller', '/buyer', ['buyer'], false, { role: 'buyer' });
    expect(await screen.findByText('buyer workspace')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('user_data')).role).toBe('buyer');
  });

  it('redirects Buyers away from Seller URLs without rendering the Seller dashboard', async () => {
    renderProtectedPath('buyer', '/seller', ['seller'], false, { role: 'buyer' });
    expect(await screen.findByText('Buyer marketplace')).toBeInTheDocument();
    expect(screen.queryByText('Seller dashboard')).not.toBeInTheDocument();
  });

  it.each(['buyer', 'seller'])('%s accounts cannot directly open Admin URLs', async (role) => {
    renderProtectedPath(role, '/admin', ['admin'], true, { role });
    expect(await screen.findByText('Access restricted')).toBeInTheDocument();
  });

  it('allows a server-authorized Seller into the Seller workspace', async () => {
    renderProtectedPath('seller', '/seller', ['seller'], false, { role: 'seller' });
    expect(await screen.findByText('seller workspace')).toBeInTheDocument();
  });
});
