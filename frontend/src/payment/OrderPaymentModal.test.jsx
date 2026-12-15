import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { secureFetch } from '../Auth/authApi';
import OrderPaymentModal from './OrderPaymentModal';

vi.mock('../Auth/authApi', () => ({
  secureFetch: vi.fn(),
}));

const order = {
  _id: 'order-123',
  productName: 'Marketplace product',
  unitPrice: 1250,
  quantity: 2,
  shippingFee: 150,
  discountAmount: 100,
  couponCode: 'SAVE',
};

describe('OrderPaymentModal', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('shows the actual order summary and validates a phone before calling the payment API', async () => {
    render(<OrderPaymentModal order={order} onClose={vi.fn()} />);

    expect(screen.getByText('KES 2,550.00')).toBeInTheDocument();
    expect(screen.getByText('Coupon · SAVE')).toBeInTheDocument();

    const phone = screen.getByRole('textbox', { name: /safaricom phone number/i });
    fireEvent.change(phone, { target: { value: '0712 123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send payment prompt' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a valid Kenyan mobile number');
    expect(secureFetch).not.toHaveBeenCalled();
  });

  it('normalizes a valid phone, disables duplicate submission while loading, and reports success', async () => {
    let resolveRequest;
    const onClose = vi.fn();
    secureFetch.mockReturnValue(new Promise((resolve) => {
      resolveRequest = resolve;
    }));
    const onInitiated = vi.fn();
    render(<OrderPaymentModal order={order} onClose={onClose} onInitiated={onInitiated} />);

    fireEvent.change(screen.getByRole('textbox', { name: /safaricom phone number/i }), {
      target: { value: '0712 345 678' },
    });
    const submit = screen.getByRole('button', { name: 'Send payment prompt' });
    fireEvent.click(submit);

    expect(await screen.findByRole('button', { name: 'Sending prompt…' })).toBeDisabled();
    expect(secureFetch).toHaveBeenCalledWith('/api/orders/order-123/payment', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ phone: '254712345678' }),
    }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Sending prompt…' }));
    expect(secureFetch).toHaveBeenCalledTimes(1);

    resolveRequest({
      ok: true,
      json: async () => ({ message: 'Payment prompt sent.' }),
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Payment prompt sent.');
    expect(onInitiated).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape without attempting a payment', () => {
    const onClose = vi.fn();
    render(<OrderPaymentModal order={order} onClose={onClose} />);

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(secureFetch).not.toHaveBeenCalled();
  });

  it('surfaces payment API errors without showing a success state', async () => {
    secureFetch.mockResolvedValue({
      ok: false,
      json: async () => ({ message: 'This order has already been paid.' }),
    });
    render(<OrderPaymentModal order={order} onClose={vi.fn()} />);

    fireEvent.change(screen.getByRole('textbox', { name: /safaricom phone number/i }), {
      target: { value: '254712345678' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send payment prompt' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This order has already been paid.');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
