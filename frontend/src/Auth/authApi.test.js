import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cacheAuthenticatedUser,
  dashboardPathForRole,
  dashboardPathForUser,
  normalizeMarketplaceRole,
  secureFetch,
} from './authApi';

describe('authenticated dashboard routing', () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });

  it.each([
    ['buyer', '/buyer'],
    ['seller', '/seller'],
    ['admin', '/admin'],
  ])('routes %s accounts to %s', (role, expectedPath) => {
    expect(dashboardPathForRole(role)).toBe(expectedPath);
  });

  it('uses the owner workspace chooser only for a server-authorized super administrator', () => {
    expect(dashboardPathForUser({ role: 'admin', isSuperAdmin: true })).toBe('/dashboard-choice');
    expect(dashboardPathForUser({ role: 'admin', isSuperAdmin: false })).toBe('/admin');
    expect(dashboardPathForUser({ role: 'buyer', isSuperAdmin: false })).toBe('/buyer');
  });

  it('keeps the existing legacy role mappings and does not grant unknown roles Buyer access', () => {
    expect(normalizeMarketplaceRole('instructor')).toBe('buyer');
    expect(normalizeMarketplaceRole('student')).toBe('seller');
    expect(dashboardPathForRole('unrecognized')).toBe('/login');
  });

  it('caches only recognized server roles consistently for both dashboard readers', () => {
    const user = cacheAuthenticatedUser({
      _id: 'buyer-1',
      email: 'buyer@example.test',
      name: 'Buyer',
      role: 'buyer',
      isSuperAdmin: false,
    });

    expect(user).toMatchObject({ id: 'buyer-1', role: 'buyer' });
    expect(JSON.parse(localStorage.getItem('user_data'))).toEqual(user);
    expect(JSON.parse(localStorage.getItem('carebox_user'))).toEqual(user);
    expect(cacheAuthenticatedUser({ id: 'unknown-1', role: 'trade_partner' })).toBeNull();
  });

  it('marks only buyer-workspace order reads as buyer orders without a custom CORS header', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ status: 200 });
    vi.stubGlobal('fetch', fetchMock);
    window.history.pushState(null, '', '/buyer');

    await secureFetch('/api/orders');

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/orders?workspace=buyer'),
      expect.objectContaining({ credentials: 'include' }),
    );
    expect(fetchMock.mock.calls[0][1].headers.has('X-Marketplace-Workspace')).toBe(false);
  });
});
