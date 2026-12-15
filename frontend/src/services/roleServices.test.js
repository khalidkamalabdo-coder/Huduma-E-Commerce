import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requestJson } = vi.hoisted(() => ({ requestJson: vi.fn() }));
vi.mock('./requestJson', () => ({ requestJson }));

import { adminService } from './adminService';
import { buyerService } from './buyerService';
import { sellerService } from './sellerService';

describe('role service APIs', () => {
  beforeEach(() => {
    requestJson.mockReset();
    requestJson.mockResolvedValue({ data: [] });
  });

  it('uses the dedicated Buyer API for saved shopping data', async () => {
    await buyerService.getTrendingProducts();
    expect(requestJson).toHaveBeenCalledWith('/api/buyer/trending');

    await buyerService.getWishlist();
    expect(requestJson).toHaveBeenCalledWith('/api/buyer/wishlist');

    await buyerService.createAddress({ city: 'Nairobi' });
    expect(requestJson).toHaveBeenLastCalledWith('/api/buyer/addresses', {
      method: 'POST',
      body: JSON.stringify({ city: 'Nairobi' }),
    });
  });

  it('routes Seller fulfillment changes through the Seller service', async () => {
    await sellerService.updateOrderStatus('order-1', 'shipped');
    expect(requestJson).toHaveBeenCalledWith('/api/orders/order-1/status', {
      method: 'PATCH',
      body: JSON.stringify({ status: 'shipped' }),
    });
  });

  it('loads Admin dashboard data through the Admin service', async () => {
    await adminService.getDashboardOverview();
    expect(requestJson.mock.calls.map(([path]) => path)).toEqual([
      '/api/auth/me',
      '/api/auth/admin/users',
      '/api/auth/admin/stats',
      '/api/auth/admin/audit-logs?limit=100',
    ]);
  });
});
