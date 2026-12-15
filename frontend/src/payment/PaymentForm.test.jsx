import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { secureFetch } from '../Auth/authApi';
import PaymentForm from './PaymentForm';

vi.mock('../Auth/authApi', () => ({
  secureFetch: vi.fn(),
}));

describe('PaymentForm', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('keeps the summary in sync with the entered recipient and amount', () => {
    render(<PaymentForm />);

    const summary = screen.getByRole('region', { name: 'Payment summary' });
    expect(summary).toHaveTextContent('+254 708 374 149');
    expect(summary).toHaveTextContent('KES 1');

    const phone = screen.getByRole('textbox', { name: 'Safaricom phone number' });
    fireEvent.change(phone, {
      target: { value: '0700' },
    });
    fireEvent.blur(phone);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid Safaricom number');

    fireEvent.change(phone, {
      target: { value: '0712345678' },
    });
    const amount = screen.getByRole('textbox', { name: 'Amount in Kenyan shillings' });
    fireEvent.change(amount, { target: { value: '0' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a whole amount');
    fireEvent.change(amount, {
      target: { value: '2500' },
    });

    expect(summary).toHaveTextContent('+254 712 345 678');
    expect(summary).toHaveTextContent('KES 2,500');
    expect(secureFetch).not.toHaveBeenCalled();
  });
});
