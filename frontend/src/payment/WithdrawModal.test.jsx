import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { secureFetch } from '../Auth/authApi';
import WithdrawModal from './WithdrawModal';

vi.mock('../Auth/authApi', () => ({
  secureFetch: vi.fn(),
}));

describe('WithdrawModal', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('shows a live recipient and amount summary without submitting a withdrawal', () => {
    render(<WithdrawModal onClose={vi.fn()} availableBalance={10000} />);

    const phone = screen.getByRole('textbox', { name: /phone number \(recipient\)/i });
    fireEvent.change(phone, { target: { value: '0700' } });
    fireEvent.blur(phone);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid Safaricom number');
    fireEvent.change(phone, {
      target: { value: '0712345678' },
    });
    const amount = screen.getByPlaceholderText('1');
    fireEvent.change(amount, { target: { value: '0' } });
    fireEvent.blur(amount);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a whole amount');
    fireEvent.change(amount, {
      target: { value: '2500' },
    });

    const summary = screen.getByRole('region', { name: 'Withdrawal summary' });
    expect(summary).toHaveTextContent('+254 712 345 678');
    expect(summary).toHaveTextContent('KES 2,500');
    expect(secureFetch).not.toHaveBeenCalled();
  });
});
