import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as addressService from '../services/addressService';
import * as authService from '../services/authService';
import * as cartService from '../services/cartService';
import * as categoryService from '../services/categoryService';
import * as chatbotService from '../services/chatbotService';
import * as orderService from '../services/orderService';
import * as productService from '../services/productService';
import {
  clearAuthStorage,
  getAccessToken,
  getRefreshToken,
  getStoredUser,
  setTokens,
} from '../utils/tokenStorage';

vi.mock('../services/addressService', () => ({
  getAddresses: vi.fn(),
  createAddress: vi.fn(),
  updateAddress: vi.fn(),
  deleteAddress: vi.fn(),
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

vi.mock('../services/chatbotService', () => ({
  sendChatMessage: vi.fn(),
  getConversations: vi.fn(),
  getConversationById: vi.fn(),
  deleteConversation: vi.fn(),
}));

vi.mock('../services/orderService', () => ({
  placeOrder: vi.fn(),
  getOrders: vi.fn(),
  getOrderById: vi.fn(),
  cancelOrder: vi.fn(),
  getAdminOrders: vi.fn(),
  getAdminDashboard: vi.fn(),
  getAdminOrderSummary: vi.fn(),
  getAdminOrderById: vi.fn(),
  updateAdminOrderStatus: vi.fn(),
}));

vi.mock('../services/productService', () => ({
  getProducts: vi.fn(),
  getProductById: vi.fn(),
}));

const CUSTOMER_USER = {
  id: 2,
  username: 'alice',
  email: 'alice@example.com',
  first_name: 'Alice',
  last_name: 'Smith',
  is_staff: false,
  is_superuser: false,
  date_joined: '2026-12-13T00:00:00Z',
};

const ADMIN_USER = {
  id: 1,
  username: 'adminuser',
  email: 'admin@example.com',
  first_name: 'Admin',
  last_name: 'User',
  is_staff: true,
  is_superuser: false,
  date_joined: '2026-12-13T00:00:00Z',
};

function renderAppAt(initialEntries = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <App />
    </MemoryRouter>
  );
}

describe('Phase 7.4.2 React Authentication Integration', () => {
  beforeEach(() => {
    clearAuthStorage();
    vi.clearAllMocks();
    categoryService.getCategories.mockResolvedValue([]);
    chatbotService.getConversations.mockResolvedValue([]);
    productService.getProducts.mockResolvedValue([]);
    addressService.getAddresses.mockResolvedValue([]);
    orderService.getAdminOrders.mockResolvedValue([]);
    orderService.getAdminDashboard.mockResolvedValue({
      total_products: 0,
      active_products: 0,
      inactive_products: 0,
      total_categories: 0,
      active_categories: 0,
      inactive_categories: 0,
      total_orders: 0,
      pending_orders: 0,
      total_revenue: '0.00',
      low_stock_threshold: 5,
      low_stock_count: 0,
      low_stock_products: [],
      recent_orders: [],
      sales_overview: {
        paid_orders_count: 0,
        paid_revenue: '0.00',
        pending_payment_orders_count: 0,
        pending_payment_amount: '0.00',
        status_breakdown: {},
      },
    });
    orderService.getAdminOrderSummary.mockResolvedValue({
      total_orders: 0,
      pending_orders: 0,
      confirmed_orders: 0,
      processing_orders: 0,
      shipped_orders: 0,
      delivered_orders: 0,
      cancelled_orders: 0,
    });
    cartService.getCart.mockResolvedValue({
      id: 1,
      items: [],
      total_items: 0,
      subtotal: '0.00',
      total: '0.00',
    });
  });

  it('registers a user successfully and redirects to login', async () => {
    authService.registerUser.mockResolvedValueOnce({
      message: 'User registered successfully.',
      user: CUSTOMER_USER,
    });

    renderAppAt(['/register']);

    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Alice' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Smith' } });
    fireEvent.change(screen.getByLabelText(/^username$/i), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'alice@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'StrongPass!987' },
    });
    fireEvent.change(screen.getByLabelText(/^confirm password$/i), {
      target: { value: 'StrongPass!987' },
    });

    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(authService.registerUser).toHaveBeenCalledWith({
        first_name: 'Alice',
        last_name: 'Smith',
        username: 'alice',
        email: 'alice@example.com',
        password: 'StrongPass!987',
        confirm_password: 'StrongPass!987',
      });
    });

    expect(await screen.findByText(/account created successfully/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
  });

  it('displays client and backend registration validation errors', async () => {
    authService.registerUser.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 400,
      message: 'username: A user with this username already exists.',
      data: {
        username: ['A user with this username already exists.'],
        email: ['A user with this email already exists.'],
      },
    });

    renderAppAt(['/register']);

    // Client-side password mismatch validation
    fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Alice' } });
    fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Smith' } });
    fireEvent.change(screen.getByLabelText(/^username$/i), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'alice@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'StrongPass!987' },
    });
    fireEvent.change(screen.getByLabelText(/^confirm password$/i), {
      target: { value: 'Mismatch!987' },
    });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
    expect(authService.registerUser).not.toHaveBeenCalled();

    // Fix confirmation and trigger server-side validation error
    fireEvent.change(screen.getByLabelText(/^confirm password$/i), {
      target: { value: 'StrongPass!987' },
    });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    expect(
      await screen.findByText(/a user with this username already exists/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/a user with this email already exists/i)
    ).toBeInTheDocument();
  });

  it('logs in customer, updates navbar, stores tokens, and supports logout', async () => {
    authService.loginUser.mockResolvedValueOnce({
      access: 'jwt-access-token',
      refresh: 'jwt-refresh-token',
      user: CUSTOMER_USER,
    });

    renderAppAt(['/login']);

    // Logged out navbar state
    expect(screen.getByRole('link', { name: /^login$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^register$/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();

    // Password visibility toggle
    const passwordInput = screen.getByLabelText(/^password$/i);
    expect(passwordInput).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: /show password/i }));
    expect(passwordInput).toHaveAttribute('type', 'text');

    fireEvent.change(screen.getByLabelText(/^username$/i), { target: { value: 'alice' } });
    fireEvent.change(passwordInput, { target: { value: 'StrongPass!987' } });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(
      await screen.findByRole('heading', { name: /discover products you'll love/i })
    ).toBeInTheDocument();
    expect(getAccessToken()).toBe('jwt-access-token');
    expect(getRefreshToken()).toBe('jwt-refresh-token');
    expect(getStoredUser()?.username).toBe('alice');

    // Navbar updates immediately after login (no admin link for standard customer)
    expect(screen.getByText(/signed in as/i)).toBeInTheDocument();
    expect(screen.getByText('alice')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^ai assistant$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^profile$/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();

    // Logout clears state, storage, and updates navbar
    fireEvent.click(screen.getByRole('button', { name: /logout/i }));

    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(getStoredUser()).toBeNull();
    expect(screen.getByRole('link', { name: /^login$/i })).toBeInTheDocument();
    expect(screen.queryByText(/signed in as/i)).not.toBeInTheDocument();
  });

  it('displays backend error message for invalid login credentials', async () => {
    authService.loginUser.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 401,
      message: 'Invalid username or password.',
      data: { detail: 'Invalid username or password.' },
    });

    renderAppAt(['/login']);

    fireEvent.change(screen.getByLabelText(/^username$/i), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'WrongPass!123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid username or password.'
    );
    expect(getAccessToken()).toBeNull();
  });

  it('restores persistent session on page refresh when tokens exist in storage', async () => {
    setTokens({ access: 'persisted-access', refresh: 'persisted-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER_USER);

    renderAppAt(['/profile']);

    expect(
      await screen.findByRole('heading', { name: /my account/i })
    ).toBeInTheDocument();
    expect(authService.fetchUserProfile).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText('alice').length).toBeGreaterThanOrEqual(2);
  });

  it('redirects unauthenticated users from protected route to login and back after login', async () => {
    authService.loginUser.mockResolvedValueOnce({
      access: 'jwt-access-token',
      refresh: 'jwt-refresh-token',
      user: CUSTOMER_USER,
    });

    renderAppAt(['/assistant']);

    // Redirected to login
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();

    // Log in and verify return to original destination (/assistant)
    fireEvent.change(screen.getByLabelText(/^username$/i), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'StrongPass!987' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(
      await screen.findByRole('heading', { name: /product knowledge assistant/i })
    ).toBeInTheDocument();
  });

  it('redirects non-admin customer away from admin route', async () => {
    setTokens({ access: 'cust-access', refresh: 'cust-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER_USER);

    renderAppAt(['/admin']);

    expect(
      await screen.findByRole('heading', { name: /discover products you'll love/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /admin dashboard/i })
    ).not.toBeInTheDocument();
  });

  it('allows admin users to access admin route and shows admin navigation', async () => {
    setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ADMIN_USER);

    renderAppAt(['/admin']);

    expect(
      await screen.findByRole('heading', { name: /admin dashboard/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^admin$/i })).toBeInTheDocument();
    expect(screen.getByText('Admin', { selector: '.badge' })).toBeInTheDocument();
  });
});
