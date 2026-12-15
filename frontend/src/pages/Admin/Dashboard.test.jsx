import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { secureFetch } from '../../Auth/authApi';
import AdminDashboard from './Dashboard';

vi.mock('../../Auth/authApi', () => ({
  BACKEND_URL: 'http://localhost:5000',
  clearAuthenticatedTab: vi.fn(),
  clearLegacyAuthTokens: vi.fn(),
  secureFetch: vi.fn(),
}));

vi.mock('../../Auth/NotificationBell', () => ({ default: () => null }));
vi.mock('./ProductCatalog', () => ({ default: () => null }));
vi.mock('./OrderManager', () => ({ default: () => null }));
vi.mock('./ShippingManager', () => ({ default: () => null }));
vi.mock('./PromotionManager', () => ({ default: () => null }));
vi.mock('./SettingsManager', () => ({ default: () => null }));
vi.mock('./AnalyticsDashboard', () => ({ default: () => null }));
vi.mock('./ReviewManager', () => ({ default: () => <div>Review moderation panel</div> }));

const auditPath = '/api/auth/admin/audit-logs?limit=100';
const response = (body, ok = true) => ({
  ok,
  json: async () => body,
});

const defaultPayloads = {
  '/api/auth/me': {
    user: {
      name: 'Owner',
      email: 'owner@example.test',
      role: 'admin',
      isSuperAdmin: true,
    },
  },
  '/api/auth/admin/users': { users: [] },
  '/api/auth/admin/stats': {
    total: 1,
    active: 1,
    verified: 1,
    roles: { admin: 1, buyer: 0, seller: 0 },
  },
};

function mockDashboard({ logs = [], auditResponse } = {}) {
  secureFetch.mockImplementation(async (path) => {
    if (path === auditPath) {
      return auditResponse || response({ logs });
    }
    return response(defaultPayloads[path] || {});
  });
}

async function openSecurityAudit() {
  fireEvent.click(await screen.findByRole('button', { name: /security audit/i }));
}

describe('Super Admin Security Audit view', () => {
  beforeEach(() => {
    localStorage.clear();
    mockDashboard();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('opens the review moderation panel from the admin navigation', async () => {
    mockDashboard();
    render(<AdminDashboard />);

    fireEvent.click(await screen.findByRole('button', { name: /^Reviews$/i }));

    expect(await screen.findByText('Review moderation panel')).toBeInTheDocument();
  });

  it('shows real commission ledger amounts in the protected admin view', async () => {
    const entries = [{
      _id: 'commission-1',
      order: { _id: 'order12345678' },
      seller: { name: 'Huduma Seller' },
      buyer: { name: 'Huduma Buyer' },
      grossAmountMinor: 12345,
      commissionRateBasisPoints: 500,
      commissionAmountMinor: 1234,
      sellerNetAmountMinor: 11111,
      status: 'posted',
      recordedAt: '2026-04-03T10:15:00.000Z',
    }];
    secureFetch.mockImplementation(async (path) => {
      if (path === '/api/auth/admin/commission-ledger') {
        return response({ data: entries });
      }
      if (path === auditPath) return response({ logs: [] });
      return response(defaultPayloads[path] || {});
    });

    render(<AdminDashboard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Commissions' }));

    expect(await screen.findByRole('heading', { name: 'Commission tracking' })).toBeInTheDocument();
    expect(await screen.findByText('Huduma Seller')).toBeInTheDocument();
    expect(screen.getByText('Huduma Buyer')).toBeInTheDocument();
    expect(screen.getByText('12345678')).toBeInTheDocument();
    expect(screen.getByText('5%')).toBeInTheDocument();
    expect(await screen.findAllByText('KES 12.34')).not.toHaveLength(0);
    expect(secureFetch).toHaveBeenCalledWith('/api/auth/admin/commission-ledger', { headers: {} });
  });

  it('keeps the loading state visible until the audit request resolves', async () => {
    let resolveAudit;
    secureFetch.mockImplementation(async (path) => {
      if (path === auditPath) {
        return new Promise((resolve) => {
          resolveAudit = resolve;
        });
      }
      return response(defaultPayloads[path] || {});
    });

    render(<AdminDashboard />);
    expect(screen.getByText('Loading futuristic administration nexus…')).toBeInTheDocument();

    await waitFor(() => expect(resolveAudit).toBeTypeOf('function'));
    await act(async () => {
      resolveAudit(response({ logs: [] }));
    });
    expect(await screen.findByRole('heading', { name: 'Command Center' })).toBeInTheDocument();
  });

  it('shows a distinct empty state when the API returns no events', async () => {
    mockDashboard({ logs: [] });
    render(<AdminDashboard />);

    await openSecurityAudit();
    expect(await screen.findByText('No audit events are available.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Showing 0 of 0 loaded events');
  });

  it('renders events, formats timestamps, filters, resets, and omits sensitive fields', async () => {
    const timestamp = '2026-04-03T10:15:00.000Z';
    const logs = [
      {
        id: 'audit-success',
        event: 'SECURITY_POLICY_CHANGED',
        success: true,
        createdAt: timestamp,
        user: { name: 'Avery Admin', email: 'avery@example.test', role: 'admin' },
        targetType: 'Staff',
        targetId: 'target-staff-42',
        details: { secret: 'private-audit-payload' },
        ipAddress: '203.0.113.42',
      },
      {
        id: 'audit-failed',
        event: 'LOGIN_FAILED',
        success: false,
        createdAt: '2026-04-02T09:00:00.000Z',
        user: { name: 'Casey User', email: 'casey@example.test', role: 'buyer' },
      },
      {
        id: 'audit-other',
        event: 'SETTINGS_UPDATED',
        success: true,
        createdAt: '2026-04-01T08:00:00.000Z',
        user: { name: 'Jordan Admin', role: 'admin' },
      },
    ];
    mockDashboard({ logs });
    render(<AdminDashboard />);

    await openSecurityAudit();
    expect(await screen.findByText('SECURITY POLICY CHANGED')).toBeInTheDocument();
    expect(screen.getByText('LOGIN FAILED')).toBeInTheDocument();
    expect(screen.getByText(new Date(timestamp).toLocaleString())).toBeInTheDocument();
    expect(screen.queryByText('private-audit-payload')).not.toBeInTheDocument();
    expect(screen.queryByText('203.0.113.42')).not.toBeInTheDocument();

    const search = screen.getByRole('searchbox', { name: 'Search audit events' });
    fireEvent.change(search, { target: { value: 'target-staff-42' } });
    expect(screen.getByRole('status')).toHaveTextContent('Showing 1 of 3 loaded events');
    expect(screen.queryByText('LOGIN FAILED')).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: 'Filter audit events by outcome' }), {
      target: { value: 'failed' },
    });
    expect(screen.getByText('No audit events match the current filters.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(screen.getByRole('status')).toHaveTextContent('Showing 3 of 3 loaded events');
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter audit events by outcome' }), {
      target: { value: 'failed' },
    });
    expect(screen.getByText('LOGIN FAILED')).toBeInTheDocument();
    expect(screen.queryByText('SECURITY POLICY CHANGED')).not.toBeInTheDocument();
  });

  it('surfaces protected API errors and keeps the empty state explicit', async () => {
    mockDashboard({
      auditResponse: response({ message: 'Owner access is required.' }, false),
    });
    render(<AdminDashboard />);

    expect(await screen.findByText('Owner access is required.')).toBeInTheDocument();
    await openSecurityAudit();
    expect(screen.getByText('No audit events are available.')).toBeInTheDocument();
  });
});
