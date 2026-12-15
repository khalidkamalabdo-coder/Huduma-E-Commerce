import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { secureFetch } from '../../Auth/authApi';
import SellerApplicationsManager from './SellerApplicationsManager';

vi.mock('../../Auth/authApi', () => ({
  secureFetch: vi.fn(),
}));

describe('SellerApplicationsManager', () => {
  beforeEach(() => {
    secureFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [{
          _id: 'application-1',
          sellerType: 'business',
          status: 'pending',
          businessName: 'Sample Market',
          applicant: { name: 'Sample Applicant', email: 'sample@example.test' },
          documents: [
            { name: 'Business license', url: 'https://documents.example.test/license.pdf' },
            { name: 'Unsafe file', url: 'javascript:alert(1)' },
          ],
        }],
      }),
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('presents submitted documents and refuses unsafe document links', async () => {
    render(<SellerApplicationsManager />);

    const documentLink = await screen.findByRole('link', { name: 'Business license' });
    expect(documentLink).toHaveAttribute('href', 'https://documents.example.test/license.pdf');
    expect(documentLink).toHaveAttribute('target', '_blank');
    expect(documentLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText('Unsafe file · link unavailable')).toBeInTheDocument();
    expect(screen.getByText('pending', { selector: 'span.seller-application-status' })).toBeInTheDocument();
  });
});
