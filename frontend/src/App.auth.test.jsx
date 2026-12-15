import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { secureFetch } from './Auth/authApi';
import { DashboardRedirect } from './App';

vi.mock('./Auth/authApi', () => ({
  BACKEND_URL: 'http://localhost:5000',
  cacheAuthenticatedUser: vi.fn((user) => {
    if (!user || !['admin', 'buyer', 'seller'].includes(user.role)) return null;
    const cachedUser = { ...user, id: user.id || user._id };
    localStorage.setItem('user_data', JSON.stringify(cachedUser));
    localStorage.setItem('carebox_user', JSON.stringify(cachedUser));
    return cachedUser;
  }),
  clearAuthenticatedTab: vi.fn(),
  clearLegacyAuthTokens: vi.fn(),
  dashboardPathForRole: vi.fn((role) => `/${role}`),
  dashboardPathForUser: vi.fn((user) => user?.isSuperAdmin ? '/dashboard-choice' : `/${user?.role}`),
  hasAuthenticatedTab: () => sessionStorage.getItem('huduma_authenticated_tab') === 'true',
  markTabAuthenticated: vi.fn(),
  secureFetch: vi.fn(),
}));

describe('DashboardRedirect', () => {
  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('uses the current backend role rather than a stale Seller role after refresh', async () => {
    sessionStorage.setItem('huduma_authenticated_tab', 'true');
    localStorage.setItem('user_data', JSON.stringify({ role: 'seller' }));
    secureFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        user: { id: 'buyer-1', role: 'buyer', isSuperAdmin: false },
      }),
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/dashboard" element={<DashboardRedirect />} />
          <Route path="/buyer" element={<p>Buyer marketplace</p>} />
          <Route path="/seller" element={<p>Seller dashboard</p>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Buyer marketplace')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('carebox_user')).role).toBe('buyer');
    expect(secureFetch).toHaveBeenCalledWith('/api/auth/me');
  });
});
