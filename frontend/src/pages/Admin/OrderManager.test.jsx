import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { secureFetch } from '../../Auth/authApi';
import OrderManager from './OrderManager';

vi.mock('../../Auth/authApi', () => ({
  secureFetch: vi.fn(),
}));

describe('OrderManager fulfillment actions', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('offers shipment actions only after payment is confirmed', async () => {
    secureFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          { _id: 'order-unpaid-1', status: 'pending', paymentStatus: 'unpaid', shippingStatus: 'pending' },
          { _id: 'order-pending-1', status: 'pending', paymentStatus: 'pending', shippingStatus: 'pending' },
          { _id: 'order-failed-1', status: 'pending', paymentStatus: 'failed', shippingStatus: 'pending' },
          { _id: 'order-paid-001', status: 'pending', paymentStatus: 'paid', shippingStatus: 'pending' },
        ],
      }),
    });

    render(<OrderManager />);

    expect(await screen.findAllByText('Awaiting payment confirmation')).toHaveLength(2);
    expect(screen.getByText('Payment pending')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Update shipping for order paid-001' })).toBeInTheDocument();
    for (const id of ['unpaid-1', 'ending-1', 'failed-1']) {
      expect(screen.queryByRole('combobox', { name: `Update shipping for order ${id}` })).not.toBeInTheDocument();
    }
  });
});
