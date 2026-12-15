import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buyerService } from '../../services/buyerService';
import HelpSupportView from './HelpSupportView';
import MyAccountView from './MyAccountView';

vi.mock('../../services/buyerService', () => ({
  buyerService: {
    getAccount: vi.fn(),
    updateAccount: vi.fn(),
    updateProfilePhoto: vi.fn(),
    changePassword: vi.fn(),
    getAddresses: vi.fn(),
  },
}));

const account = {
  id: 'buyer-1',
  name: 'Huduma Buyer',
  email: 'buyer@example.test',
  phone: '',
  avatar: '',
  createdAt: '2025-01-15T12:00:00.000Z',
};

function renderAccount() {
  const props = {
    user: { ...account, role: 'buyer' },
    setUser: vi.fn(),
    onNavigate: vi.fn(),
    onPasswordChanged: vi.fn(),
  };
  render(<MyAccountView {...props} />);
  return props;
}

describe('Buyer account and support pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    buyerService.getAccount.mockResolvedValue({ data: account });
    buyerService.getAddresses.mockResolvedValue({ data: [] });
    buyerService.updateAccount.mockImplementation(async (changes) => ({
      data: { ...account, ...changes },
    }));
    buyerService.updateProfilePhoto.mockImplementation(async (formData) => ({
      data: { ...account, name: formData.get('name'), avatar: '/uploads/buyer-photo.png' },
    }));
    buyerService.changePassword.mockResolvedValue({ message: 'Password updated.' });
  });

  it('saves supported profile fields and presents unavailable controls as read-only information', async () => {
    const props = renderAccount();
    expect(await screen.findByText('buyer@example.test')).toBeInTheDocument();
    expect(screen.getByText('Jan 15, 2025')).toBeInTheDocument();
    expect(screen.getByText(/Use a JPG, PNG, GIF, or WEBP image up to 10 MB/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
    expect(screen.getByDisplayValue('buyer@example.test')).toHaveAttribute('readonly');
    const phonePattern = screen.getByRole('textbox', { name: 'Phone number' }).getAttribute('pattern');
    expect(() => new RegExp(phonePattern, 'v')).not.toThrow();
    fireEvent.change(screen.getByRole('textbox', { name: 'Full name' }), {
      target: { value: 'Updated Buyer' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Phone number' }), {
      target: { value: '+254 700 123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(buyerService.updateAccount).toHaveBeenCalledWith({
        name: 'Updated Buyer',
        phone: '+254 700 123456',
      });
    });
    expect(await screen.findByText('Your profile details have been saved.')).toBeInTheDocument();
    expect(screen.getAllByText('Updated Buyer')).toHaveLength(2);
    expect(screen.getByText(/Sign-in email changes, notification and profile-visibility controls, and account deletion are not available/)).toBeInTheDocument();

    const photo = new File(['image content'], 'buyer.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Profile photo'), { target: { files: [photo] } });
    await waitFor(() => {
      expect(buyerService.updateProfilePhoto).toHaveBeenCalledWith(expect.any(FormData));
    });
    expect(await screen.findByText('Your profile photo has been updated.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Manage delivery addresses' }));
    expect(props.onNavigate).toHaveBeenCalledWith('addresses');
  });

  it('confirms password changes and uses the existing secured password endpoint', async () => {
    const props = renderAccount();
    await screen.findByText('buyer@example.test');
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    fireEvent.change(screen.getByLabelText('Current password'), {
      target: { value: 'current-password' },
    });
    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'new-password-123' },
    });
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'new-password-123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));

    await waitFor(() => {
      expect(buyerService.changePassword).toHaveBeenCalledWith({
        currentPassword: 'current-password',
        newPassword: 'new-password-123',
      });
    });
    expect(confirmSpy).toHaveBeenCalled();
    expect(props.onPasswordChanged).toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it('searches and filters FAQ topics, expands answers, and prioritizes support chat', async () => {
    const onContactSupport = vi.fn();
    const onNavigate = vi.fn();
    render(<HelpSupportView onContactSupport={onContactSupport} onNavigate={onNavigate} />);

    const search = screen.getByRole('searchbox', { name: 'Search help topics' });
    fireEvent.change(search, { target: { value: 'refund' } });
    const question = await screen.findByText('Can I request a refund from this page?');
    fireEvent.click(question);
    expect(await screen.findByText(/This help center does not process refunds/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Go to My orders' })).toHaveLength(2);
    expect(screen.getByText(/Support-ticket submission and ticket-status tracking are not available/)).toBeInTheDocument();

    fireEvent.change(search, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Payments' }));
    expect(screen.getByRole('button', { name: 'Payments' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('How do I check whether a payment was recorded?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Chat with support agent' }));
    expect(onContactSupport).toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Go to My orders' })[0]);
    expect(onNavigate).toHaveBeenCalledWith('orders');
  });
});
