import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import ForgotPassword from './ForgotPassword';

vi.mock('axios', () => ({
  default: { post: vi.fn() },
}));

describe('ForgotPassword', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requests a code and submits it with the new password', async () => {
    axios.post
      .mockResolvedValueOnce({ data: { message: 'If an eligible account exists, a code has been sent.' } })
      .mockResolvedValueOnce({ data: { message: 'Your password has been reset.' } });

    render(
      <MemoryRouter>
        <ForgotPassword />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: ' Buyer@example.test ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset code' }));

    await screen.findByLabelText('6-digit email code');
    expect(axios.post).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/\/api\/auth\/forgot-password$/),
      { email: 'buyer@example.test' },
      { withCredentials: true }
    );

    fireEvent.change(screen.getByLabelText('6-digit email code'), {
      target: { value: '123456' },
    });
    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'new-password-123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }));

    await waitFor(() => {
      expect(axios.post).toHaveBeenNthCalledWith(
        2,
        expect.stringMatching(/\/api\/auth\/reset-password$/),
        {
          email: 'buyer@example.test',
          otp: '123456',
          newPassword: 'new-password-123',
        },
        { withCredentials: true }
      );
    });
    expect(await screen.findByRole('link', { name: 'Return to sign in' })).toBeInTheDocument();
  });
});
