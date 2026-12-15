import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { secureFetch } from '../../Auth/authApi';
import HomepageManager from './HomepageManager';

vi.mock('../../Auth/authApi', () => ({
  BACKEND_URL: 'http://localhost:5000',
  secureFetch: vi.fn(),
}));

const response = (data) => ({ ok: true, json: async () => data });
const heroDefaults = {
  mode: 'automatic',
  enabled: true,
  title: '',
  subtitle: '',
  productId: null,
  imageUrl: '',
  buttonLabel: 'Shop now',
  destination: '#public-catalog',
};
const product = {
  _id: '507f1f77bcf86cd799439011',
  name: 'Featured home product',
  description: 'A featured listing.',
  category: 'Home',
  price: 250,
  image: '/uploads/featured.webp',
};

function renderManager() {
  secureFetch.mockImplementation(async (path, options = {}) => {
    if (path === '/api/auth/admin/settings' && options.method === 'PATCH') {
      const body = JSON.parse(options.body);
      return response({ settings: { homeHero: body.homeHero, homeBanners: [], homeSections: [] } });
    }
    if (path === '/api/auth/admin/settings') {
      return response({
        settings: {
          homeHero: heroDefaults,
          homeBanners: [],
          homeSections: [],
        },
      });
    }
    if (path.startsWith('/api/auth/admin/homepage-products')) {
      const url = new URL(path, 'http://localhost');
      return response({
        products: [product],
        selectedProduct: url.searchParams.get('selectedId') ? product : null,
        total: 1,
      });
    }
    if (path === '/api/admin/products/image') return response({ image: '/uploads/171234-custom.webp' });
    return response({});
  });
  return render(<HomepageManager />);
}

describe('HomepageManager hero settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('saves an eligible manually selected product and custom hero text', async () => {
    renderManager();
    const mode = await screen.findByRole('combobox', { name: 'Homepage hero display mode' });
    fireEvent.change(mode, { target: { value: 'product' } });

    const productSelect = await screen.findByRole('combobox', { name: 'Featured product' });
    await waitFor(() => expect(productSelect).toHaveValue(''));
    fireEvent.change(productSelect, { target: { value: product._id } });
    fireEvent.change(screen.getByLabelText('Hero title'), { target: { value: 'Fresh discoveries' } });
    fireEvent.change(screen.getByLabelText('Subtitle'), { target: { value: 'Selected for the storefront.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save hero settings' }));

    await waitFor(() => {
      const patchCall = secureFetch.mock.calls.find(([path, options]) =>
        path === '/api/auth/admin/settings' && options?.method === 'PATCH'
      );
      expect(patchCall).toBeDefined();
      expect(JSON.parse(patchCall[1].body).homeHero).toMatchObject({
        mode: 'product',
        productId: product._id,
        title: 'Fresh discoveries',
        subtitle: 'Selected for the storefront.',
      });
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Homepage hero settings saved.');
  });

  it('uploads custom hero images and can restore automatic mode', async () => {
    renderManager();
    fireEvent.change(await screen.findByRole('combobox', { name: 'Homepage hero display mode' }), {
      target: { value: 'custom' },
    });
    const imageInput = await screen.findByLabelText('Custom banner image');
    const image = new File(['image bytes'], 'storefront.png', { type: 'image/png' });
    fireEvent.change(imageInput, { target: { files: [image] } });

    fireEvent.click(screen.getByRole('button', { name: 'Save hero settings' }));
    await waitFor(() => {
      expect(secureFetch).toHaveBeenCalledWith('/api/admin/products/image', expect.objectContaining({
        method: 'POST',
        body: expect.any(FormData),
      }));
    });
    await waitFor(() => {
      const patchCall = secureFetch.mock.calls.find(([path, options]) =>
        path === '/api/auth/admin/settings' && options?.method === 'PATCH'
      );
      expect(JSON.parse(patchCall[1].body).homeHero).toMatchObject({
        mode: 'custom',
        imageUrl: '/uploads/171234-custom.webp',
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Restore automatic mode' }));
    await waitFor(() => {
      const patchCalls = secureFetch.mock.calls.filter(([path, options]) =>
        path === '/api/auth/admin/settings' && options?.method === 'PATCH'
      );
      expect(JSON.parse(patchCalls.at(-1)[1].body).homeHero).toEqual(heroDefaults);
    });
  });
});
