import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as addressService from '../services/addressService';
import * as authService from '../services/authService';
import * as cartService from '../services/cartService';
import * as categoryService from '../services/categoryService';
import * as orderService from '../services/orderService';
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

vi.mock('../services/addressService', () => ({
  getAddresses: vi.fn(),
  createAddress: vi.fn(),
  updateAddress: vi.fn(),
  deleteAddress: vi.fn(),
}));

vi.mock('../services/orderService', () => ({
  placeOrder: vi.fn(),
  getOrders: vi.fn(),
  getOrderById: vi.fn(),
  cancelOrder: vi.fn(),
  getAdminOrders: vi.fn(),
  getAdminOrderSummary: vi.fn(),
  getAdminOrderById: vi.fn(),
  updateAdminOrderStatus: vi.fn(),
}));

vi.mock('../services/categoryService', () => ({
  getCategories: vi.fn(),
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
};

const ADMIN_USER = {
  id: 1,
  username: 'storeadmin',
  email: 'admin@nexacart.local',
  first_name: 'Store',
  last_name: 'Admin',
  is_staff: true,
  is_superuser: false,
};

const SAMPLE_SUMMARY = {
  total_orders: 12,
  pending_orders: 3,
  confirmed_orders: 2,
  processing_orders: 1,
  shipped_orders: 2,
  delivered_orders: 3,
  cancelled_orders: 1,
};

const ADMIN_ORDERS = [
  {
    id: 101,
    order_number: 'NXC-20261214-000101',
    customer_username: 'alice',
    customer_email: 'alice@example.com',
    status: 'PENDING',
    payment_status: 'PENDING',
    payment_method: 'COD',
    total_amount: '54999.50',
    total_items: 1,
    created_at: '2026-12-14T10:00:00Z',
    updated_at: '2026-12-14T10:00:00Z',
  },
  {
    id: 102,
    order_number: 'NXC-20261214-000102',
    customer_username: 'bob',
    customer_email: 'bob@example.com',
    status: 'DELIVERED',
    payment_status: 'PAID',
    payment_method: 'COD',
    total_amount: '2500.00',
    total_items: 2,
    created_at: '2026-12-13T10:00:00Z',
    updated_at: '2026-12-14T08:00:00Z',
  },
];

const SAMPLE_ADMIN_ORDER_DETAIL = {
  id: 101,
  order_number: 'NXC-20261214-000101',
  customer_username: 'alice',
  customer_email: 'alice@example.com',
  status: 'PENDING',
  payment_status: 'PENDING',
  payment_method: 'COD',
  subtotal: '54999.50',
  shipping_cost: '0.00',
  tax_amount: '0.00',
  discount_amount: '0.00',
  total_amount: '54999.50',
  shipping_address: {
    full_name: 'Alice Smith',
    phone_number: '9876543210',
    address_line_1: '123 MG Road',
    address_line_2: 'Suite 4B',
    city: 'Bengaluru',
    state: 'Karnataka',
    postal_code: '560001',
    country: 'India',
  },
  source_address: 11,
  notes: 'Call before delivery',
  total_items: 1,
  items: [
    {
      id: 501,
      product: 5,
      product_name: 'HP Pavilion 15',
      product_brand: 'HP',
      product_image: 'http://127.0.0.1:8000/media/products/hp.png',
      unit_price: '54999.50',
      quantity: 1,
      line_total: '54999.50',
    },
  ],
  allowed_transitions: ['CONFIRMED', 'PROCESSING', 'CANCELLED'],
  created_at: '2026-12-14T10:00:00Z',
  updated_at: '2026-12-14T10:00:00Z',
};

function renderAppAt(initialEntries = ['/admin']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <App />
    </MemoryRouter>
  );
}

describe('Phase 7.4.6 Admin Order Management UI', () => {
  beforeEach(() => {
    clearAuthStorage();
    vi.clearAllMocks();
    categoryService.getCategories.mockResolvedValue([]);
    productService.getProducts.mockResolvedValue([]);
    addressService.getAddresses.mockResolvedValue([]);
    cartService.getCart.mockResolvedValue({
      id: 1,
      items: [],
      total_items: 0,
      subtotal: '0.00',
      total: '0.00',
    });
    orderService.getAdminOrderSummary.mockResolvedValue(SAMPLE_SUMMARY);
    orderService.getAdminOrders.mockResolvedValue(ADMIN_ORDERS);
    orderService.getAdminOrderById.mockResolvedValue(SAMPLE_ADMIN_ORDER_DETAIL);
  });

  it('protects admin routes from unauthenticated visitors and non-admin customers', async () => {
    // Unauthenticated user redirected to /login
    renderAppAt(['/admin/orders/101']);
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();

    // Non-admin customer redirected away from /admin/orders and /admin/orders/:id
    clearAuthStorage();
    setTokens({ access: 'cust-access', refresh: 'cust-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(CUSTOMER_USER);

    renderAppAt(['/admin/orders/101']);
    expect(
      await screen.findByRole('heading', { name: /discover products you'll love/i })
    ).toBeInTheDocument();
    expect(orderService.getAdminOrderById).not.toHaveBeenCalled();
  });

  it('displays dashboard stats, loading state, and order list on /admin and /admin/orders', async () => {
    let resolveOrders;
    orderService.getAdminOrders.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOrders = resolve;
        })
    );

    setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ADMIN_USER);

    renderAppAt(['/admin/orders']);

    expect(await screen.findByText(/loading customer orders/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(orderService.getAdminOrders).toHaveBeenCalledTimes(1);
    });

    resolveOrders(ADMIN_ORDERS);

    expect(await screen.findByText('NXC-20261214-000101')).toBeInTheDocument();
    expect(screen.getByText('NXC-20261214-000102')).toBeInTheDocument();
    expect(screen.getByText('alice@example.com')).toBeInTheDocument();
    expect(screen.getByText('bob@example.com')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^admin$/i })).toHaveClass('active');

    // Summary stats across all 7 categories
    const statsRegion = screen.getByLabelText(/admin order statistics/i);
    expect(within(statsRegion).getByText('12')).toBeInTheDocument();
    expect(within(statsRegion).getByText('Pending')).toBeInTheDocument();
    expect(within(statsRegion).getByText('Delivered')).toBeInTheDocument();
    expect(within(statsRegion).getByText('Cancelled')).toBeInTheDocument();
  });

  it('supports debounced search, status filtering, clear filters, and keeps summary fixed', async () => {
    setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ADMIN_USER);

    renderAppAt(['/admin/orders']);

    expect(await screen.findByText('NXC-20261214-000101')).toBeInTheDocument();
    expect(orderService.getAdminOrderSummary).toHaveBeenCalledTimes(1);

    // Filter by status
    orderService.getAdminOrders.mockResolvedValueOnce([ADMIN_ORDERS[1]]);
    fireEvent.change(screen.getByLabelText(/order status/i), {
      target: { value: 'DELIVERED' },
    });

    await waitFor(() => {
      expect(orderService.getAdminOrders).toHaveBeenCalledWith({
        search: '',
        status: 'DELIVERED',
      });
    });
    expect(screen.queryByText('NXC-20261214-000101')).not.toBeInTheDocument();
    expect(screen.getByText('NXC-20261214-000102')).toBeInTheDocument();

    // Debounced search combined with status
    orderService.getAdminOrders.mockResolvedValueOnce([]);
    fireEvent.change(screen.getByLabelText(/search orders/i), {
      target: { value: 'missing-order' },
    });

    await waitFor(
      () => {
        expect(orderService.getAdminOrders).toHaveBeenCalledWith({
          search: 'missing-order',
          status: 'DELIVERED',
        });
      },
      { timeout: 1500 }
    );

    expect(await screen.findByText(/no orders found/i)).toBeInTheDocument();
    // Dashboard summary was NOT recomputed from filtered list
    expect(orderService.getAdminOrderSummary).toHaveBeenCalledTimes(1);
    const statsRegion = screen.getByLabelText(/admin order statistics/i);
    expect(within(statsRegion).getByText('12')).toBeInTheDocument();

    // Clear filters restores full list
    orderService.getAdminOrders.mockResolvedValueOnce(ADMIN_ORDERS);
    const clearButtons = screen.getAllByRole('button', { name: /clear filters/i });
    fireEvent.click(clearButtons[0]);

    await waitFor(() => {
      expect(orderService.getAdminOrders).toHaveBeenLastCalledWith({
        search: '',
        status: '',
      });
    });
    expect(await screen.findByText('NXC-20261214-000101')).toBeInTheDocument();
  });

  it('handles list API errors and retry recovery cleanly', async () => {
    orderService.getAdminOrders.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 500,
      message: 'Failed to load admin orders.',
    });

    setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ADMIN_USER);

    renderAppAt(['/admin/orders']);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Failed to load admin orders.'
    );

    orderService.getAdminOrders.mockResolvedValueOnce(ADMIN_ORDERS);
    fireEvent.click(screen.getByRole('button', { name: /^retry$/i }));

    expect(await screen.findByText('NXC-20261214-000101')).toBeInTheDocument();
  });

  it('renders order details, valid status transitions, updates status, and keeps Admin nav active', async () => {
    setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ADMIN_USER);

    renderAppAt(['/admin/orders/101']);

    expect(
      await screen.findByRole('heading', { name: /order nxc-20261214-000101/i })
    ).toBeInTheDocument();

    // Active Admin navbar link on detail route
    expect(screen.getByRole('link', { name: /^admin$/i })).toHaveClass('active');

    // Customer, shipping, items, totals, and notes rendered
    expect(screen.getByText('alice')).toBeInTheDocument();
    expect(screen.getByText('alice@example.com')).toBeInTheDocument();
    expect(screen.getByText(/123 MG Road, Suite 4B/i)).toBeInTheDocument();
    expect(screen.getByText(/Call before delivery/i)).toBeInTheDocument();
    expect(screen.getByText('HP Pavilion 15')).toBeInTheDocument();
    expect(screen.getAllByText(/54,999\.5/).length).toBeGreaterThanOrEqual(2);

    // Only non-cancel backend allowed_transitions appear in select
    const statusSelect = screen.getByLabelText(/advance fulfillment status/i);
    const optionValues = Array.from(statusSelect.options).map((opt) => opt.value);
    expect(optionValues).toEqual(['CONFIRMED', 'PROCESSING']);

    // Update status -> PROCESSING
    let resolveUpdate;
    orderService.updateAdminOrderStatus.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpdate = resolve;
        })
    );

    fireEvent.change(statusSelect, { target: { value: 'PROCESSING' } });
    fireEvent.click(screen.getByRole('button', { name: /update status/i }));

    expect(screen.getByRole('button', { name: /updating status/i })).toBeDisabled();

    resolveUpdate({
      ...SAMPLE_ADMIN_ORDER_DETAIL,
      status: 'PROCESSING',
      allowed_transitions: ['SHIPPED', 'DELIVERED', 'CANCELLED'],
    });

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Order status updated to PROCESSING.'
    );
    expect(orderService.updateAdminOrderStatus).toHaveBeenCalledWith(101, 'PROCESSING');
    expect(orderService.getAdminOrderSummary).toHaveBeenCalled();

    const updatedOptions = Array.from(
      screen.getByLabelText(/advance fulfillment status/i).options
    ).map((opt) => opt.value);
    expect(updatedOptions).toEqual(['SHIPPED', 'DELIVERED']);
  });

  it('requires cancellation confirmation, handles errors, and displays terminal states', async () => {
    setTokens({ access: 'admin-access', refresh: 'admin-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ADMIN_USER);

    renderAppAt(['/admin/orders/101']);

    expect(
      await screen.findByRole('heading', { name: /order nxc-20261214-000101/i })
    ).toBeInTheDocument();

    // Invalid transition / backend error feedback
    orderService.updateAdminOrderStatus.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 400,
      message: 'Cannot transition order from PENDING to DELIVERED.',
    });
    fireEvent.click(screen.getByRole('button', { name: /update status/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cannot transition order from PENDING to DELIVERED.'
    );

    // Explicit Cancel Order requires confirmation first
    fireEvent.click(screen.getByRole('button', { name: /^cancel order$/i }));
    expect(orderService.updateAdminOrderStatus).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/restored to inventory/i)).toBeInTheDocument();

    // Confirm cancellation -> terminal CANCELLED state with no further transitions
    orderService.updateAdminOrderStatus.mockResolvedValueOnce({
      ...SAMPLE_ADMIN_ORDER_DETAIL,
      status: 'CANCELLED',
      allowed_transitions: [],
    });
    fireEvent.click(screen.getByRole('button', { name: /confirm cancel order/i }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Order status updated to CANCELLED.'
    );
    expect(orderService.updateAdminOrderStatus).toHaveBeenLastCalledWith(
      101,
      'CANCELLED'
    );
    expect(
      screen.getByText(/in a terminal state/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^cancel order$/i })
    ).not.toBeInTheDocument();
  });
});
