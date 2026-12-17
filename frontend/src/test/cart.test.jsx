import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as addressService from '../services/addressService';
import * as authService from '../services/authService';
import * as cartService from '../services/cartService';
import * as categoryService from '../services/categoryService';
import * as productService from '../services/productService';
import { clearAuthStorage, setTokens } from '../utils/tokenStorage';

vi.mock('../services/addressService', () => ({
  getAddresses: vi.fn(),
}));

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

const ALICE = {
  id: 1,
  username: 'alice',
  email: 'alice@example.com',
  first_name: 'Alice',
  last_name: 'Smith',
  is_staff: false,
  is_superuser: false,
};

const BOB = {
  id: 2,
  username: 'bob',
  email: 'bob@example.com',
  first_name: 'Bob',
  last_name: 'Jones',
  is_staff: false,
  is_superuser: false,
};

const LAPTOP_PRODUCT = {
  id: 10,
  name: 'HP Pavilion 15',
  slug: 'hp-pavilion-15',
  category: { id: 1, name: 'Laptops', slug: 'laptops' },
  brand: 'HP',
  price: '55000.00',
  original_price: '60000.00',
  image: null,
  stock_quantity: 5,
  is_active: true,
  description: 'Productivity laptop.',
  specifications: { ram: '16GB' },
  warranty: '1 Year',
  compatibility: 'Windows 11',
  usage_instructions: 'Plug in adapter.',
};

const EMPTY_CART = {
  id: 1,
  items: [],
  total_items: 0,
  subtotal: '0.00',
  total: '0.00',
  updated_at: '2026-12-13T11:00:00Z',
};

const POPULATED_CART = {
  id: 1,
  items: [
    {
      id: 101,
      product: LAPTOP_PRODUCT,
      quantity: 2,
      unit_price: '55000.00',
      line_total: '110000.00',
      is_available: true,
      availability_message: null,
    },
  ],
  total_items: 2,
  subtotal: '110000.00',
  total: '110000.00',
  updated_at: '2026-12-13T11:05:00Z',
};

function renderAppAt(initialEntries = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <App />
    </MemoryRouter>
  );
}

describe('Phase 7.4.4 Shopping Cart Integration', () => {
  beforeEach(() => {
    clearAuthStorage();
    vi.clearAllMocks();
    categoryService.getCategories.mockResolvedValue([]);
    productService.getProducts.mockResolvedValue([LAPTOP_PRODUCT]);
    productService.getProductById.mockResolvedValue(LAPTOP_PRODUCT);
    addressService.getAddresses.mockResolvedValue([]);
    cartService.getCart.mockResolvedValue(EMPTY_CART);
  });

  it('does not fetch cart when logged out and loads cart + resets cleanly across login/logout/user switch', async () => {
    authService.loginUser.mockResolvedValueOnce({
      access: 'alice-access',
      refresh: 'alice-refresh',
      user: ALICE,
    });
    cartService.getCart.mockResolvedValueOnce(POPULATED_CART);

    renderAppAt(['/login']);

    // Unauthenticated: zero badge, no getCart() call
    expect(cartService.getCart).not.toHaveBeenCalled();
    expect(
      screen.getByRole('link', { name: /shopping cart, 0 items/i })
    ).toBeInTheDocument();

    // Login as Alice -> loads Alice's cart and updates Navbar badge
    fireEvent.change(screen.getByLabelText(/^username$/i), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'StrongPass!123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(
      await screen.findByRole('link', { name: /shopping cart, 2 items/i })
    ).toBeInTheDocument();
    expect(cartService.getCart).toHaveBeenCalledTimes(1);

    // Logout -> resets Navbar cart badge immediately to 0
    fireEvent.click(screen.getByRole('button', { name: /logout/i }));
    expect(
      await screen.findByRole('link', { name: /shopping cart, 0 items/i })
    ).toBeInTheDocument();

    // Switch to Bob -> loads Bob's empty cart without showing Alice's stale items
    authService.loginUser.mockResolvedValueOnce({
      access: 'bob-access',
      refresh: 'bob-refresh',
      user: BOB,
    });
    cartService.getCart.mockResolvedValueOnce(EMPTY_CART);

    fireEvent.change(screen.getByLabelText(/^username$/i), { target: { value: 'bob' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'StrongPass!123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(cartService.getCart).toHaveBeenCalledTimes(2);
    });
    expect(
      screen.getByRole('link', { name: /shopping cart, 0 items/i })
    ).toBeInTheDocument();
  });

  it('adds one unit from ProductCard without breaking View Details navigation', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ALICE);
    cartService.getCart.mockResolvedValueOnce(EMPTY_CART);
    cartService.addCartItem.mockResolvedValueOnce({
      ...POPULATED_CART,
      items: [{ ...POPULATED_CART.items[0], quantity: 1, line_total: '55000.00' }],
      total_items: 1,
      subtotal: '55000.00',
      total: '55000.00',
    });

    renderAppAt(['/products']);

    const addBtn = await screen.findByRole('button', { name: /^add to cart$/i });
    const detailsLink = screen.getByRole('link', { name: /view details/i });
    expect(detailsLink).toHaveAttribute('href', '/products/10');

    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(cartService.addCartItem).toHaveBeenCalledWith(10, 1);
    });
    expect(await screen.findByText(/added to cart\./i)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /shopping cart, 1 item$/i })
    ).toBeInTheDocument();
  });

  it('adds selected quantity from ProductDetailPage and shows stock/API error feedback', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ALICE);
    cartService.getCart.mockResolvedValueOnce(EMPTY_CART);
    cartService.addCartItem
      .mockResolvedValueOnce(POPULATED_CART)
      .mockRejectedValueOnce({
        isNormalizedApiError: true,
        status: 400,
        message: 'quantity: Cannot add 2 unit(s). Only 5 unit(s) available in stock.',
      });

    renderAppAt(['/products/10']);

    const qtyInput = await screen.findByLabelText(/^quantity$/i);
    expect(qtyInput).toHaveAttribute('max', '5');

    fireEvent.click(screen.getByRole('button', { name: /increase quantity/i }));
    expect(qtyInput).toHaveValue(2);

    fireEvent.click(screen.getByRole('button', { name: /^add to cart$/i }));

    await waitFor(() => {
      expect(cartService.addCartItem).toHaveBeenCalledWith(10, 2);
    });
    expect(
      await screen.findByText(/added 2 unit\(s\) of "hp pavilion 15" to your cart/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /view cart/i })).toHaveAttribute(
      'href',
      '/cart'
    );

    // Trigger stock API error on second add
    fireEvent.click(screen.getByRole('button', { name: /^add to cart$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/only 5 unit\(s\) available/i);
  });

  it('supports quantity updates, item removal, clear cart, and empty state on CartPage', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ALICE);
    cartService.getCart.mockResolvedValueOnce(POPULATED_CART);
    cartService.updateCartItem.mockResolvedValueOnce({
      ...POPULATED_CART,
      items: [{ ...POPULATED_CART.items[0], quantity: 3, line_total: '165000.00' }],
      total_items: 3,
      subtotal: '165000.00',
      total: '165000.00',
    });
    cartService.clearUserCart.mockResolvedValueOnce(EMPTY_CART);

    renderAppAt(['/cart']);

    expect(
      await screen.findByText('HP Pavilion 15')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /shopping cart/i })
    ).toBeInTheDocument();
    expect(screen.getAllByText(/1,10,000/).length).toBeGreaterThan(0);

    // Increase quantity from 2 -> 3
    fireEvent.click(
      screen.getByRole('button', { name: /increase quantity for hp pavilion 15/i })
    );
    await waitFor(() => {
      expect(cartService.updateCartItem).toHaveBeenCalledWith(101, 3);
    });
    expect(await screen.findByText('3 items')).toBeInTheDocument();

    // Proceed to Checkout navigates to /checkout
    fireEvent.click(screen.getByRole('button', { name: /proceed to checkout/i }));
    expect(
      await screen.findByRole('heading', { name: /^checkout$/i })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: /back to cart/i }));
    await screen.findByRole('heading', { name: /shopping cart/i });

    // Clear cart requires confirmation before clearing and transitions to empty cart state
    fireEvent.click(screen.getByRole('button', { name: /clear cart/i }));
    expect(cartService.clearUserCart).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /confirm clear cart/i }));
    await waitFor(() => {
      expect(cartService.clearUserCart).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText(/your cart is empty/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /continue shopping/i })).toHaveAttribute(
      'href',
      '/products'
    );
  });

  it('removes a single item and warns on unavailable cart items while keeping checkout disabled', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ALICE);
    cartService.getCart.mockResolvedValueOnce({
      id: 1,
      items: [
        {
          id: 202,
          product: { ...LAPTOP_PRODUCT, id: 99, name: 'Discontinued Laptop', is_active: false },
          quantity: 1,
          unit_price: '40000.00',
          line_total: '40000.00',
          is_available: false,
          availability_message: 'This product is currently unavailable.',
        },
      ],
      total_items: 1,
      subtotal: '0.00',
      total: '0.00',
    });
    cartService.removeCartItem.mockResolvedValueOnce(EMPTY_CART);

    renderAppAt(['/cart']);

    expect(await screen.findByText('Discontinued Laptop')).toBeInTheDocument();
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(
      screen.getByText('This product is currently unavailable.')
    ).toBeInTheDocument();
    expect(screen.getByText(/excluded from payable total/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /proceed to checkout/i })
    ).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /^remove$/i }));
    await waitFor(() => {
      expect(cartService.removeCartItem).toHaveBeenCalledWith(202);
    });
    expect(await screen.findByText(/your cart is empty/i)).toBeInTheDocument();
  });

  it('redirects unauthenticated users from /cart to /login and returns after login, and shows cart API errors', async () => {
    authService.loginUser.mockResolvedValueOnce({
      access: 'alice-access',
      refresh: 'alice-refresh',
      user: ALICE,
    });
    cartService.getCart.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 503,
      message: 'Cart service temporarily unavailable.',
    });

    renderAppAt(['/cart']);

    // Redirected to login
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^username$/i), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'StrongPass!123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    // Returned to /cart and shows API error alert gracefully
    expect(
      await screen.findByRole('heading', { name: /shopping cart/i })
    ).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cart service temporarily unavailable.'
    );
  });
});
