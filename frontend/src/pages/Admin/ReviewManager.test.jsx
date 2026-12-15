import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { secureFetch } from '../../Auth/authApi';
import ReviewManager from './ReviewManager';

vi.mock('../../Auth/authApi', () => ({
  secureFetch: vi.fn(),
}));

describe('ReviewManager', () => {
  beforeEach(() => {
    secureFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [{
          _id: 'review-1',
          customer: { name: 'Avery Buyer', email: 'avery@example.test' },
          product: { name: 'Market basket' },
          rating: 4,
          title: 'Well made',
          content: 'A useful product.',
          status: 'pending',
          reports: [],
          moderationHistory: [],
        }],
      }),
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders an accessible rating visualization and moderation controls', async () => {
    render(<ReviewManager />);

    expect(await screen.findByRole('img', { name: '4 out of 5 stars' })).toBeInTheDocument();
    expect(screen.getByText('pending')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve review' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Search reviews' })).toBeInTheDocument();
  });
});
