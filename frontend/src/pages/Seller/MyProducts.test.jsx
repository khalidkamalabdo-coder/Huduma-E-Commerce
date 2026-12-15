import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sellerService } from '../../services/sellerService';
import MyProducts from './MyProducts';

vi.mock('../../Auth/authApi', () => ({
  BACKEND_URL: 'http://localhost:5000',
}));

vi.mock('../../services/sellerService', () => ({
  sellerService: {
    getSellerApplication: vi.fn(),
    getProducts: vi.fn(),
    getCategories: vi.fn(),
    createProduct: vi.fn(),
    updateProduct: vi.fn(),
    deleteProduct: vi.fn(),
    uploadProductImage: vi.fn(),
  },
}));

const product = {
  _id: 'product-1',
  name: 'Purple tea',
  description: 'A fragrant loose-leaf tea grown in Kenya.',
  price: 250,
  category: 'Food',
  stock: 12,
  publicationStatus: 'published',
  isActive: true,
};

const renderMyProducts = () => render(
  <MemoryRouter><MyProducts /></MemoryRouter>,
);
const createObjectURLDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
const revokeObjectURLDescriptor = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');

describe('Seller product management', () => {
  afterEach(() => {
    if (createObjectURLDescriptor) {
      Object.defineProperty(URL, 'createObjectURL', createObjectURLDescriptor);
    } else {
      delete URL.createObjectURL;
    }
    if (revokeObjectURLDescriptor) {
      Object.defineProperty(URL, 'revokeObjectURL', revokeObjectURLDescriptor);
    } else {
      delete URL.revokeObjectURL;
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn(() => 'blob:product-preview');
    URL.revokeObjectURL = vi.fn();
    sellerService.getSellerApplication.mockResolvedValue({
      data: { status: 'approved' },
    });
    sellerService.getProducts.mockResolvedValue({
      data: [product],
      pagination: { page: 1, pages: 1, total: 1 },
    });
    sellerService.getCategories.mockResolvedValue({
      categories: [{ name: 'Food' }, { name: 'Home' }],
    });
    sellerService.uploadProductImage.mockResolvedValue({ image: '/uploads/123-abcdef0123456789abcdef0123456789.png' });
    sellerService.createProduct.mockResolvedValue({ data: product });
    sellerService.updateProduct.mockResolvedValue({ data: product });
  });

  it('loads products, filters by search, and shows publication status', async () => {
    renderMyProducts();
    expect(await screen.findByText('Purple tea')).toBeInTheDocument();
    expect(screen.getByText('Published', { selector: 'span' })).toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: 'Search my products' }), {
      target: { value: 'tea' },
    });
    await waitFor(() => {
      expect(sellerService.getProducts).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'tea' }));
    });
  });

  it('explains pending approval and does not request protected product data', async () => {
    sellerService.getSellerApplication.mockResolvedValue({
      data: { status: 'pending', submittedAt: '2025-01-15T00:00:00.000Z' },
    });

    renderMyProducts();

    expect(await screen.findByRole('heading', { name: 'Pending approval' })).toBeInTheDocument();
    expect(screen.getByText(/Submitted/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View application status' })).toHaveAttribute('href', '/seller-portal');
    expect(sellerService.getProducts).not.toHaveBeenCalled();
    expect(sellerService.getCategories).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Add product' })).not.toBeInTheDocument();
  });

  it('provides an application path when the account has no application', async () => {
    sellerService.getSellerApplication.mockResolvedValue({ data: null });

    renderMyProducts();

    expect(await screen.findByRole('heading', { name: 'Apply to become a seller' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Apply to become a seller' })).toHaveAttribute('href', '/seller-portal');
    expect(sellerService.getProducts).not.toHaveBeenCalled();
  });

  it('portals the dialog outside dashboard layout, locks scrolling, and supports Escape and backdrop close', async () => {
    renderMyProducts();

    fireEvent.click(await screen.findByRole('button', { name: 'Add product' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.closest('.seller-products')).toBeNull();
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.documentElement.style.overflow).toBe('hidden');

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(document.body.style.overflow).toBe('');
    expect(document.documentElement.style.overflow).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Add product' }));
    fireEvent.mouseDown(document.querySelector('.seller-product-modal-backdrop'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('validates image type, previews a product, and creates a listing with the uploaded image', async () => {
    renderMyProducts();
    fireEvent.click(await screen.findByRole('button', { name: 'Add product' }));
    const dialog = screen.getByRole('dialog');
    await within(dialog).findByRole('option', { name: 'Food' });
    fireEvent.change(within(dialog).getByLabelText('Product name'), { target: { value: 'Kenyan coffee' } });
    fireEvent.change(within(dialog).getByLabelText('Price (KES)'), { target: { value: '425' } });
    fireEvent.change(within(dialog).getByLabelText('Stock quantity'), { target: { value: '8' } });
    fireEvent.change(within(dialog).getByLabelText('Description'), { target: { value: 'Freshly roasted coffee from the highlands.' } });
    fireEvent.change(within(dialog).getByLabelText('Category'), { target: { value: 'Food' } });

    fireEvent.change(within(dialog).getByLabelText(/Product image/), {
      target: { files: [new File(['bad'], 'notes.txt', { type: 'text/plain' })] },
    });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Choose a JPG, PNG, GIF, or WEBP');
    expect(sellerService.uploadProductImage).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText(/Product image/), {
      target: { files: [new File(['image'], 'coffee.png', { type: 'image/png' })] },
    });
    expect(within(dialog).getByRole('img', { name: 'Product preview' })).toHaveAttribute('src', 'blob:product-preview');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish product' }));

    await waitFor(() => {
      expect(sellerService.uploadProductImage).toHaveBeenCalledOnce();
      expect(sellerService.createProduct).toHaveBeenCalledWith(expect.objectContaining({
        name: 'Kenyan coffee',
        price: 425,
        category: 'Food',
        stock: 8,
        image: '/uploads/123-abcdef0123456789abcdef0123456789.png',
      }));
    });
  });

  it('edits own listing data and marks a listing unavailable', async () => {
    renderMyProducts();
    expect(await screen.findByText('Purple tea')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Edit Purple tea' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Price (KES)'), { target: { value: '275' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(sellerService.updateProduct).toHaveBeenCalledWith('product-1', expect.objectContaining({ price: 275 }));
    });

    await waitFor(() => {
      expect(sellerService.getProducts).toHaveBeenCalledTimes(2);
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Mark Purple tea unavailable' }));
    await waitFor(() => {
      expect(sellerService.updateProduct).toHaveBeenLastCalledWith('product-1', { isActive: false });
    });
  });
});
