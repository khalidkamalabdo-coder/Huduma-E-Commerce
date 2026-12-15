import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { secureFetch } from '../Auth/authApi';
import { sellerService } from '../services/sellerService';
import MarketplaceDashboard from './MarketplaceDashboard';

vi.mock('../Auth/authApi', () => ({
  BACKEND_URL: 'http://localhost:5000',
  cacheAuthenticatedUser: vi.fn((user) => user),
  clearAuthenticatedTab: vi.fn(),
  clearLegacyAuthTokens: vi.fn(),
  normalizeMarketplaceRole: (role) => role,
  secureFetch: vi.fn(),
}));

vi.mock('../services/sellerService', () => ({
  sellerService: {
    getSellerApplication: vi.fn(),
    getProducts: vi.fn(),
    getCategories: vi.fn(),
  },
}));

const response = (data) => ({
  ok: true,
  json: async () => data,
});

function renderBuyer({ catalog, trending, wishlist, products } = {}) {
  localStorage.setItem('carebox_user', JSON.stringify({
    id: 'buyer-1',
    name: 'Huduma Buyer',
    email: 'buyer@example.test',
    role: 'buyer',
  }));
  secureFetch.mockImplementation(async (path, options = {}) => {
    if (path === '/api/public/catalog?limit=24') {
      return response(catalog || { categories: [], featuredProducts: [], promotionalProducts: [], settings: {} });
    }
    if (path === '/api/buyer/trending') {
      return response(trending || { data: [] });
    }
    if (path === '/api/buyer/account') {
      return response({
        data: {
          id: 'buyer-1',
          name: options.method === 'PATCH' ? 'Updated Buyer' : 'Huduma Buyer',
          email: 'buyer@example.test',
          phone: options.method === 'PATCH' ? '+254 700 123456' : '',
          avatar: '',
          createdAt: '2025-01-15T12:00:00.000Z',
        },
      });
    }
    if (path === '/api/buyer/addresses') {
      return response({ data: [] });
    }
    if (path === '/api/buyer/wishlist') {
      return response(wishlist || { data: [] });
    }
    if (path === '/api/products?limit=100') {
      return response(products || { data: [] });
    }
    if (path === '/api/orders') {
      return response({ data: [] });
    }
    if (path.startsWith('/api/search?')) {
      return response({
        data: {
          users: [{ _id: 'seller-1', name: 'Seller result' }],
          posts: [{ _id: 'post-1', title: 'Community result' }],
          products: [{ _id: 'product-1', name: 'Shopping result', price: 250 }],
        },
      });
    }
    return response({ data: [], products: [], orders: [] });
  });

  return render(
    <MemoryRouter>
      <MarketplaceDashboard />
    </MemoryRouter>,
  );
}

function renderSeller() {
  localStorage.setItem('carebox_user', JSON.stringify({
    id: 'seller-1',
    name: 'Huduma Seller',
    email: 'seller@example.test',
    role: 'seller',
  }));
  secureFetch.mockResolvedValue(response({ data: [], categories: [] }));
  sellerService.getSellerApplication.mockResolvedValue({ data: { status: 'approved' } });
  sellerService.getProducts.mockResolvedValue({
    data: [],
    pagination: { page: 1, pages: 1, total: 0 },
  });
  sellerService.getCategories.mockResolvedValue({ categories: [] });
  return render(
    <MemoryRouter>
      <MarketplaceDashboard />
    </MemoryRouter>,
  );
}

describe('Buyer marketplace navigation and header', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  });

  describe('Seller product navigation', () => {
    beforeEach(() => {
      localStorage.clear();
    });

    it('opens My Products from the active seller marketplace dashboard', async () => {
      renderSeller();
      const navigation = within(screen.getByRole('navigation', { name: 'Main navigation' }));
      fireEvent.click(navigation.getByRole('button', { name: 'My Products' }));

      expect(await screen.findByRole('heading', { name: 'My Products' })).toBeInTheDocument();
      expect(await screen.findByText('Your store starts here')).toBeInTheDocument();
    }, 30_000);
  });

  it('keeps shopping destinations and removes community-management clutter from the sidebar', () => {
    renderBuyer();

    const navigation = within(screen.getByRole('navigation', { name: 'Main navigation' }));
    const navigationLabels = navigation.getAllByRole('button').map((button) => button.textContent);
    for (const label of [
      'Home',
      'Shop',
      'Categories',
      'Deals & offers',
      'My orders',
      'Wishlist',
      'Shopping cart',
      'Messages',
      'My Account',
      'Help & Support',
    ]) {
      expect(navigationLabels.join(' ')).toContain(label);
      expect(navigation.getByRole('button', { name: label })).toHaveAttribute('title', label);
    }

    expect(navigationLabels.join(' ')).not.toContain('Community');
    expect(navigationLabels.join(' ')).not.toContain('Compare');
    expect(navigationLabels.join(' ')).not.toContain('Notifications');
    expect(screen.queryByRole('button', { name: 'Share a community update' })).not.toBeInTheDocument();
  }, 20_000);

  it('provides existing buyer account options in the profile dropdown', () => {
    renderBuyer();

    fireEvent.click(screen.getByRole('button', { name: 'Open profile menu' }));

    const accountMenu = screen.getByRole('group', { name: 'Account options' });
    for (const label of [
      'My Account',
      'My orders',
      'Delivery addresses',
      'Account settings',
      'Help & support',
      'Log out',
    ]) {
      expect(within(accountMenu).getByRole('button', { name: new RegExp(label, 'i') })).toBeInTheDocument();
    }

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Account options' })).not.toBeInTheDocument();
  });

  it('does not expose unsupported Buyer preference toggles as editable settings', () => {
    const { container } = renderBuyer();
    fireEvent.click(screen.getByRole('button', { name: 'Open profile menu' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Account options' }))
      .getByRole('button', { name: 'Account settings' }));

    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByText(/Notification and profile-visibility preferences are not available for Buyer accounts yet/)).toBeInTheDocument();
    const settingsCard = within(container.querySelector('.settings-card'));
    expect(settingsCard.queryByText('Notifications')).not.toBeInTheDocument();
    expect(settingsCard.queryByText('Public Storefront')).not.toBeInTheDocument();
    expect(settingsCard.queryByRole('button', { name: 'Save settings' })).not.toBeInTheDocument();
  });

  it('keeps category browsing available from the Buyer navigation', async () => {
    renderBuyer();

    fireEvent.click(screen.getByRole('button', { name: 'Categories' }));
    expect(await screen.findByRole('heading', { name: 'Shop goods & services' })).toBeInTheDocument();
  });

  it('uses the requested header prompt and prioritizes product results for buyers', async () => {
    renderBuyer();

    const search = screen.getByRole('textbox', { name: 'Search marketplace' });
    expect(search).toHaveAttribute('placeholder', 'Search products, brands & categories...');
    fireEvent.change(search, { target: { value: 'linen' } });
    fireEvent.keyDown(search, { key: 'Enter' });

    expect(await screen.findByText('Shopping result')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Shopping results' })).toBeInTheDocument();
    expect(screen.queryByText('Seller result')).not.toBeInTheDocument();
    expect(screen.queryByText('Community result')).not.toBeInTheDocument();
  });

  it('offers the existing Seller Portal as a separate, secondary entry point', () => {
    renderBuyer();

    expect(screen.getByRole('button', { name: 'Open Seller Portal' })).toBeInTheDocument();
  });

  it('renders the Buyer homepage sections in order and uses the real trending endpoint', async () => {
    const trend = {
      _id: 'trending-product',
      name: 'Trending marketplace item',
      description: 'A real product with marketplace activity.',
      price: 250,
      stock: 5,
      category: 'Home',
      image: '',
    };
    const featured = {
      _id: 'featured-product',
      name: 'Featured marketplace item',
      price: 400,
      stock: 4,
      category: 'Home',
    };
    renderBuyer({
      catalog: {
        categories: [{ name: 'Home', image: '' }],
        featuredProducts: [featured],
        promotionalProducts: [{ ...featured, _id: 'offer-product', name: 'Offer marketplace item', discountPrice: 300 }],
        settings: {
          homeBanners: [{ title: 'Marketplace spotlight', description: 'A current homepage banner.' }],
        },
      },
      trending: { data: [trend] },
    });

    const headingNames = [
      /Discover something extraordinary\./i,
      'Shop by Category',
      'Trending Products',
      'Special Offers',
      'Featured Products',
      'Marketplace Trust & Benefits',
    ];
    const headings = await Promise.all(headingNames.map((name) =>
      screen.findByRole('heading', { name })
    ));
    for (let index = 0; index < headings.length - 1; index += 1) {
      expect(headings[index].compareDocumentPosition(headings[index + 1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(await screen.findByText('Trending marketplace item')).toBeInTheDocument();
    expect(secureFetch).toHaveBeenCalledWith('/api/buyer/trending', expect.any(Object));
  });

  it('routes the hero CTAs to the existing Shop and Deals views', async () => {
    vi.stubGlobal('IntersectionObserver', class {
      observe() {}
      disconnect() {}
    }, 60_000);
    const shopRender = renderBuyer();
    fireEvent.click(screen.getByRole('button', { name: 'Explore Marketplace' }));
    expect(await screen.findByRole('heading', { name: 'Shop goods & services' })).toBeInTheDocument();
    shopRender.unmount();

    renderBuyer();
    fireEvent.click(screen.getByRole('button', { name: 'Discover Deals' }));
    expect(await screen.findByRole('heading', { name: 'Deals & offers' })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('features the latest eligible product and opens that listing from the hero action', async () => {
    const newest = {
      _id: 'latest-hero-product',
      name: 'Newest marketplace product',
      description: 'A new listing from an approved seller.',
      price: 1800,
      stock: 4,
      category: 'Home',
      image: '/uploads/latest-hero.webp',
    };
    const older = { ...newest, _id: 'older-hero-product', name: 'Older marketplace product' };
    renderBuyer({
      catalog: {
        categories: [],
        featuredProducts: [],
        promotionalProducts: [],
        heroProducts: [newest, older],
        settings: {
          homeHero: {
            mode: 'automatic',
            enabled: true,
            title: '',
            subtitle: '',
            buttonLabel: 'Shop now',
            destination: '#public-catalog',
          },
        },
      },
      products: { data: [newest, older] },
    });
    await waitFor(() => expect(secureFetch).toHaveBeenCalledWith('/api/public/catalog?limit=24', expect.any(Object)));

    expect(await screen.findByRole('heading', { name: newest.name, level: 1 })).toBeInTheDocument();
    const hero = document.querySelector('.buyer-home-hero');
    expect(within(hero).getByRole('img', { name: newest.name })).toHaveAttribute('src', 'http://localhost:5000/uploads/latest-hero.webp');
    expect(within(hero).getByText('KES 1,800.00')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Shop now/i }));
    expect(await screen.findByRole('heading', { name: 'Shop goods & services' })).toBeInTheDocument();
    await waitFor(() => {
      expect(document.getElementById('storefront-product-latest-hero-product')).toBeInTheDocument();
    });
  });

  it('supports manual hero carousel controls and hides a disabled hero', async () => {
    const first = { _id: 'hero-one', name: 'Hero One', description: 'First product', price: 100, image: '/uploads/one.webp' };
    const second = { _id: 'hero-two', name: 'Hero Two', description: 'Second product', price: 200, image: '/uploads/two.webp' };
    const carouselRender = renderBuyer({
      catalog: {
        heroProducts: [first, second],
        settings: {
          homeHero: { mode: 'automatic', enabled: true, buttonLabel: 'Shop now' },
        },
      },
    });
    expect(await screen.findByRole('heading', { name: 'Hero One', level: 1 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show next featured product' }));
    expect(await screen.findByRole('heading', { name: 'Hero Two', level: 1 })).toBeInTheDocument();
    carouselRender.unmount();

    const hiddenHero = renderBuyer({
      catalog: {
        heroProducts: [first],
        settings: { homeHero: { mode: 'automatic', enabled: false } },
      },
    });
    expect(screen.queryByRole('heading', { name: 'Hero One', level: 1 })).not.toBeInTheDocument();
    hiddenHero.unmount();
  });

  it('shows an honest empty state when no marketplace activity qualifies as trending', async () => {
    renderBuyer({ trending: { data: [] } });

    const trendingHeading = await screen.findByRole('heading', { name: 'Trending Products' });
    const trendingSection = trendingHeading.closest('section');
    expect(await within(trendingSection).findByText(/will appear once shoppers have generated verified purchase or wishlist activity/i)).toBeInTheDocument();
    expect(within(trendingSection).queryByRole('button', { name: /Add to cart/i })).not.toBeInTheDocument();
  });

  it('keeps Shop product details and shopping controls available in compact cards', async () => {
    const shopProduct = {
      _id: 'compact-shop-product',
      name: 'Compact Shop product',
      description: 'A practical product description that remains available in the listing card.',
      price: 250,
      stock: 5,
      category: 'Home',
      image: '/uploads/compact-shop-product.png',
      seller: { name: 'Local Shop' },
    };
    const { container } = renderBuyer({ products: { data: [shopProduct] } });
    const navigation = within(screen.getByRole('navigation', { name: 'Main navigation' }));
    fireEvent.click(navigation.getByRole('button', { name: 'Shop' }));

    const card = await waitFor(() => {
      const element = container.querySelector('#storefront-product-compact-shop-product');
      expect(element).toBeInTheDocument();
      return element;
    });

    expect(within(card).getByRole('heading', { name: shopProduct.name })).toBeInTheDocument();
    expect(within(card).getByText(shopProduct.description)).toBeInTheDocument();
    expect(within(card).getByText('Sold by Local Shop')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'View reviews for Compact Shop product' })).toBeInTheDocument();
    const wishlistButton = within(card).getByRole('button', { name: 'Save to wishlist' });
    expect(card.querySelector('.product-image')).toContainElement(wishlistButton);
    expect(within(card).getByLabelText('Quantity')).toBeInTheDocument();
    const actions = card.querySelector('.buyer-shop-actions');
    expect(within(actions).getByRole('button', { name: 'Buy Now' })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Add to Cart' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Compare' })).toBeInTheDocument();
    expect(card.querySelector('.product-image img')).toHaveAttribute('alt', shopProduct.name);
  }, 30_000);

  it('reuses wishlist, cart, and the catalog product card from trending results', async () => {
    const trend = {
      _id: 'trending-product',
      name: 'Trending marketplace item',
      price: 250,
      stock: 5,
      category: 'Home',
    };
    const { container } = renderBuyer({ trending: { data: [trend] } });
    const trendingHeading = await screen.findByRole('heading', { name: 'Trending Products' });
    const trendingSection = trendingHeading.closest('section');

    fireEvent.click(await within(trendingSection).findByRole('button', { name: 'Save Trending marketplace item to wishlist' }));
    await waitFor(() => {
      expect(secureFetch).toHaveBeenCalledWith('/api/buyer/wishlist', expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ productId: 'trending-product' }),
      }));
    });

    fireEvent.click(within(trendingSection).getByRole('button', { name: 'Add to cart' }));
    expect(JSON.parse(localStorage.getItem('carebox_cart_buyer-1'))).toHaveLength(1);

    fireEvent.click(within(trendingSection).getByRole('button', { name: 'View product' }));
    expect(await screen.findByRole('heading', { name: 'Shop goods & services' })).toBeInTheDocument();
    await waitFor(() => {
      expect(container.querySelector('#storefront-product-trending-product')).toBeInTheDocument();
    });
  });

  it('allows an approved seller to switch between seller and buyer dashboards', async () => {
    renderSeller();

    fireEvent.click(screen.getByRole('button', { name: 'Switch to Buyer Dashboard' }));

    expect(await screen.findByRole('button', { name: 'Open Seller Dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Shop' })).toBeInTheDocument();
  });

  it('refreshes seller access for a buyer who is already signed in', async () => {
    renderBuyer();
    secureFetch.mockImplementation(async (path) => (
      path === '/api/auth/me'
        ? response({ user: { id: 'buyer-1', name: 'Huduma Buyer', email: 'buyer@example.test', role: 'seller' } })
        : response({ data: [], categories: [] })
    ));

    window.dispatchEvent(new Event('focus'));

    expect(await screen.findByRole('button', { name: 'Switch to Buyer Dashboard' })).toBeInTheDocument();
  });
});
