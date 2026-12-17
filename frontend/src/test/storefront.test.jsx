import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as authService from '../services/authService';
import * as cartService from '../services/cartService';
import * as categoryService from '../services/categoryService';
import * as productService from '../services/productService';
import { clearAuthStorage, setTokens } from '../utils/tokenStorage';

vi.mock('../services/authService', () => ({
  registerUser: vi.fn(),
  loginUser: vi.fn(),
  fetchUserProfile: vi.fn(),
}));

vi.mock('../services/cartService', () => ({
  getCart: vi.fn(),
  addCartItem: vi.fn(),
  updateCartItem: vi.fn(),
  removeCartItem: vi.fn(),
  clearUserCart: vi.fn(),
}));

vi.mock('../services/categoryService', () => ({
  getCategories: vi.fn(),
}));

vi.mock('../services/productService', () => ({
  getProducts: vi.fn(),
  getProductById: vi.fn(),
}));

const SAMPLE_CATEGORIES = [
  {
    id: 1,
    name: 'Laptops',
    slug: 'laptops',
    description: 'Portable computers and workstations',
    image: null,
    is_active: true,
  },
  {
    id: 2,
    name: 'Accessories',
    slug: 'accessories',
    description: 'Peripherals and adapters',
    image: 'http://127.0.0.1:8000/media/categories/accessories.png',
    is_active: true,
  },
];

const SAMPLE_PRODUCTS = [
  {
    id: 10,
    name: 'HP Pavilion 15',
    slug: 'hp-pavilion-15',
    category: { id: 1, name: 'Laptops', slug: 'laptops' },
    brand: 'HP',
    price: '55000.00',
    original_price: '62000.00',
    image: null,
    stock_quantity: 12,
    is_active: true,
    created_at: '2026-12-10T10:00:00Z',
  },
  {
    id: 11,
    name: 'Dell Inspiron 14',
    slug: 'dell-inspiron-14',
    category: { id: 1, name: 'Laptops', slug: 'laptops' },
    brand: 'Dell',
    price: '68000.00',
    original_price: null,
    image: 'http://127.0.0.1:8000/media/products/dell.png',
    stock_quantity: 0,
    is_active: true,
    created_at: '2026-12-11T10:00:00Z',
  },
];

const SAMPLE_DETAIL = {
  ...SAMPLE_PRODUCTS[0],
  description: 'Everyday productivity laptop with 16GB RAM.',
  specifications: { ram: '16GB', storage: '512GB SSD' },
  warranty: '1 Year Onsite Warranty',
  compatibility: 'Windows 11, USB-C peripherals',
  usage_instructions: 'Charge fully before first boot.',
  updated_at: '2026-12-10T10:00:00Z',
};

function renderAppAt(initialEntries = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <App />
    </MemoryRouter>
  );
}

describe('Phase 7.4.3 Customer Storefront', () => {
  beforeEach(() => {
    clearAuthStorage();
    vi.clearAllMocks();
    categoryService.getCategories.mockResolvedValue(SAMPLE_CATEGORIES);
    productService.getProducts.mockResolvedValue(SAMPLE_PRODUCTS);
    productService.getProductById.mockResolvedValue(SAMPLE_DETAIL);
    cartService.getCart.mockResolvedValue({
      id: 1,
      items: [],
      total_items: 0,
      subtotal: '0.00',
      total: '0.00',
    });
  });

  it('renders homepage with hero, backend categories, latest products, AI section, and footer', async () => {
    renderAppAt(['/']);

    expect(
      screen.getByRole('heading', { name: /discover products you'll love/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /shop now/i })).toHaveAttribute(
      'href',
      '/products'
    );
    expect(
      screen.getByRole('link', { name: /ai shopping assistant/i })
    ).toHaveAttribute('href', '/assistant');

    expect(await screen.findByRole('heading', { name: 'Laptops' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Accessories' })).toBeInTheDocument();
    expect(screen.getByText('HP Pavilion 15')).toBeInTheDocument();
    expect(screen.getByText('Dell Inspiron 14')).toBeInTheDocument();

    // Missing image fallback rendered cleanly for product with null image
    expect(screen.getByRole('img', { name: 'HP Pavilion 15' })).toBeInTheDocument();

    // Footer & cart link in Navbar
    expect(screen.getByText(/all rights reserved/i)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /shopping cart, 0 items/i })
    ).toHaveAttribute('href', '/cart');
  });

  it('displays product listing from backend and supports broken image fallback', async () => {
    renderAppAt(['/products']);

    expect(await screen.findByText('HP Pavilion 15')).toBeInTheDocument();
    expect(screen.getByText('Dell Inspiron 14')).toBeInTheDocument();
    expect(screen.getByText('In Stock')).toBeInTheDocument();
    expect(screen.getAllByText('Out of Stock').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('11% off')).toBeInTheDocument();

    // Simulate image load error on Dell Inspiron 14
    const dellImg = screen.getByAltText('Dell Inspiron 14');
    fireEvent.error(dellImg);
    expect(screen.getByRole('img', { name: 'Dell Inspiron 14' })).toBeInTheDocument();
  });

  it('supports search, category filter, price filter, sorting, and empty state', async () => {
    renderAppAt(['/products']);
    await screen.findByText('HP Pavilion 15');

    // Category filter
    fireEvent.change(screen.getByLabelText(/category/i), { target: { value: '1' } });
    await waitFor(() => {
      expect(productService.getProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ category: '1' })
      );
    });

    // Search submit & clear
    fireEvent.change(screen.getByLabelText(/search by product or brand/i), {
      target: { value: 'HP' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^search$/i }));
    await waitFor(() => {
      expect(productService.getProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: 'HP', category: '1' })
      );
    });

    // Price filter
    fireEvent.change(screen.getByLabelText(/min price/i), { target: { value: '30000' } });
    fireEvent.change(screen.getByLabelText(/max price/i), { target: { value: '70000' } });
    fireEvent.click(screen.getByRole('button', { name: /apply price filter/i }));
    await waitFor(() => {
      expect(productService.getProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ minPrice: '30000', maxPrice: '70000' })
      );
    });

    // Sorting
    fireEvent.change(screen.getByLabelText(/sort by/i), {
      target: { value: 'price' },
    });
    await waitFor(() => {
      expect(productService.getProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ ordering: 'price' })
      );
    });

    // Empty results & Reset Filters
    productService.getProducts.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole('button', { name: /clear search/i }));
    expect(await screen.findByText(/no products found/i)).toBeInTheDocument();

    productService.getProducts.mockResolvedValueOnce(SAMPLE_PRODUCTS);
    fireEvent.click(screen.getByRole('button', { name: /clear search & filters/i }));
    expect(await screen.findByText('HP Pavilion 15')).toBeInTheDocument();
  });

  it('loads product detail view with specs, warranty, compatibility, cart placeholder, and handles 404', async () => {
    renderAppAt(['/products/10']);

    expect(
      await screen.findByRole('heading', { name: 'HP Pavilion 15' })
    ).toBeInTheDocument();
    expect(screen.getByText('16GB')).toBeInTheDocument();
    expect(screen.getByText('512GB SSD')).toBeInTheDocument();
    expect(screen.getByText('1 Year Onsite Warranty')).toBeInTheDocument();
    expect(screen.getByText('Windows 11, USB-C peripherals')).toBeInTheDocument();
    expect(screen.getByText('Charge fully before first boot.')).toBeInTheDocument();
    expect(screen.getByText('In Stock (12 available)')).toBeInTheDocument();

    // Clicking Add to Cart while unauthenticated redirects to login
    fireEvent.click(screen.getByRole('button', { name: /add to cart/i }));
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();

    // Missing/404 product
    productService.getProductById.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 404,
      message: 'Not found.',
    });
    renderAppAt(['/products/9999']);
    expect(
      await screen.findByRole('heading', { name: /product unavailable/i })
    ).toBeInTheDocument();
  });

  it('handles catalog API errors gracefully', async () => {
    productService.getProducts.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 500,
      message: 'Server temporarily unavailable.',
    });

    renderAppAt(['/products']);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Server temporarily unavailable.'
    );
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('toggles mobile navigation menu and enforces navbar role visibility', async () => {
    setTokens({ access: 'cust-access', refresh: 'cust-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce({
      id: 2,
      username: 'alice',
      email: 'alice@example.com',
      first_name: 'Alice',
      last_name: 'Smith',
      is_staff: false,
      is_superuser: false,
    });

    renderAppAt(['/products']);

    const nav = screen.getByRole('navigation');
    const toggleBtn = within(nav).getByRole('button', { name: /toggle navigation/i });
    const collapseDiv = nav.querySelector('#nexacartNavbar');

    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(collapseDiv).not.toHaveClass('show');

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(collapseDiv).toHaveClass('show');

    await waitFor(() => {
      expect(within(nav).getByText('alice')).toBeInTheDocument();
    });
    expect(within(nav).getByRole('link', { name: /^shop$/i })).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();
  });

  it('supports desktop navbar search navigation, account dropdown toggle, and customer footer links', async () => {
    setTokens({ access: 'cust-access', refresh: 'cust-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce({
      id: 2,
      username: 'alice',
      email: 'alice@example.com',
      first_name: 'Alice',
      last_name: 'Smith',
      is_staff: false,
      is_superuser: false,
    });

    renderAppAt(['/']);

    expect(await screen.findByRole('heading', { name: 'Laptops' })).toBeInTheDocument();

    // Footer renders multi-column customer links without developer technology strings
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: /all products/i })).toHaveAttribute(
      'href',
      '/products'
    );
    expect(within(footer).getByRole('link', { name: /my orders/i })).toHaveAttribute(
      'href',
      '/orders'
    );
    expect(
      within(footer).getByRole('link', { name: /open ai assistant/i })
    ).toHaveAttribute('href', '/assistant');
    expect(
      within(footer).queryByText(/django rest framework/i)
    ).not.toBeInTheDocument();

    // User account dropdown toggles aria-expanded cleanly
    const nav = screen.getByRole('navigation');
    const accountBtn = await within(nav).findByRole('button', { name: /alice/i });
    expect(accountBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(accountBtn);
    expect(accountBtn).toHaveAttribute('aria-expanded', 'true');

    // Desktop quick search navigates to /products?search=...
    const searchInput = within(nav).getByRole('searchbox', {
      name: /search products/i,
    });
    fireEvent.change(searchInput, { target: { value: 'Pavilion' } });
    fireEvent.submit(within(nav).getByRole('search'));

    await waitFor(() => {
      expect(productService.getProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: 'Pavilion' })
      );
    });
  });

  it('displays Phase 2B savings, out-of-stock button state, filter chips, mobile filter toggle, and Ask NexaCart AI CTA', async () => {
    renderAppAt(['/products?category=1&ordering=price']);

    await screen.findByText('HP Pavilion 15');

    // Savings and discount display on ProductCard
    expect(screen.getByText(/save .*7,000/i)).toBeInTheDocument();
    expect(screen.getByText('11% off')).toBeInTheDocument();

    // Out-of-stock card has disabled Out of Stock CTA
    const outOfStockBtn = screen.getByRole('button', { name: /out of stock/i });
    expect(outOfStockBtn).toBeDisabled();

    // Mobile filter toggle expands and collapses filter panel
    const filterToggle = screen.getByRole('button', { name: /filter & sort/i });
    expect(filterToggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(filterToggle);
    expect(filterToggle).toHaveAttribute('aria-expanded', 'true');

    // Active filter chips show and allow individual removal
    const categoryChip = screen.getByRole('button', { name: /category: laptops/i });
    fireEvent.click(categoryChip);
    await waitFor(() => {
      expect(productService.getProducts).toHaveBeenLastCalledWith(
        expect.objectContaining({ category: '', ordering: 'price' })
      );
    });

    // Navigating to detail page shows Buy Box savings & Ask NexaCart AI CTA
    fireEvent.click(screen.getByRole('link', { name: /^hp pavilion 15$/i }));
    expect(
      await screen.findByRole('heading', { name: 'HP Pavilion 15' })
    ).toBeInTheDocument();
    expect(screen.getByText(/you save .*7,000 on mrp/i)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /ask nexacart ai/i })
    ).toHaveAttribute('href', '/assistant?product=10');
    expect(screen.getByText(/technical specifications/i)).toBeInTheDocument();
  });
});
