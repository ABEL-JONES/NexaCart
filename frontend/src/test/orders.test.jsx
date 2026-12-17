import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const SAVED_ADDRESS = {
  id: 11,
  full_name: 'Alice Smith',
  phone_number: '9876543210',
  address_line_1: '123 MG Road',
  address_line_2: '',
  city: 'Bengaluru',
  state: 'Karnataka',
  postal_code: '560001',
  country: 'India',
  is_default: true,
};

const SECONDARY_ADDRESS = {
  id: 12,
  full_name: 'Alice Work',
  phone_number: '9123456789',
  address_line_1: '45 Indiranagar',
  address_line_2: 'Floor 3',
  city: 'Bengaluru',
  state: 'Karnataka',
  postal_code: '560038',
  country: 'India',
  is_default: false,
};

const CART_WITH_ITEM = {
  id: 1,
  items: [
    {
      id: 101,
      product: {
        id: 10,
        name: 'HP Pavilion 15',
        slug: 'hp-pavilion-15',
        brand: 'HP',
        price: '55000.00',
        original_price: '60000.00',
        image: null,
        stock_quantity: 5,
        is_active: true,
        category: { id: 1, name: 'Laptops', slug: 'laptops' },
      },
      quantity: 1,
      unit_price: '55000.00',
      line_total: '55000.00',
      is_available: true,
      availability_message: null,
    },
  ],
  total_items: 1,
  subtotal: '55000.00',
  total: '55000.00',
};

const EMPTY_CART = {
  id: 1,
  items: [],
  total_items: 0,
  subtotal: '0.00',
  total: '0.00',
};

const CREATED_ORDER = {
  id: 501,
  order_number: 'NXC-20261214-ABC123',
  customer_username: 'alice',
  status: 'PENDING',
  payment_status: 'PENDING',
  payment_method: 'COD',
  subtotal: '55000.00',
  shipping_cost: '0.00',
  tax_amount: '0.00',
  discount_amount: '0.00',
  total_amount: '55000.00',
  total_items: 1,
  shipping_address: {
    full_name: 'Alice Smith',
    phone_number: '9876543210',
    address_line_1: '123 MG Road',
    address_line_2: '',
    city: 'Bengaluru',
    state: 'Karnataka',
    postal_code: '560001',
    country: 'India',
  },
  notes: '',
  items: [
    {
      id: 901,
      product: 10,
      product_name: 'HP Pavilion 15',
      product_brand: 'HP',
      product_image: '',
      unit_price: '55000.00',
      quantity: 1,
      line_total: '55000.00',
    },
  ],
  created_at: '2026-12-14T10:00:00Z',
  updated_at: '2026-12-14T10:00:00Z',
};

function renderAppAt(initialEntries = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <App />
    </MemoryRouter>
  );
}

describe('Phase 7.4.5 Checkout, Addresses, and Orders Integration', () => {
  beforeEach(() => {
    clearAuthStorage();
    vi.clearAllMocks();
    categoryService.getCategories.mockResolvedValue([]);
    productService.getProducts.mockResolvedValue([]);
    cartService.getCart.mockResolvedValue(EMPTY_CART);
    addressService.getAddresses.mockResolvedValue([]);
    orderService.getOrders.mockResolvedValue([]);
    orderService.getOrderById.mockResolvedValue(CREATED_ORDER);
  });

  it('redirects unauthenticated users from checkout and orders routes to login', async () => {
    renderAppAt(['/checkout']);
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();

    renderAppAt(['/orders']);
    expect((await screen.findAllByRole('heading', { name: /sign in/i })).length).toBeGreaterThan(0);
  });

  it('supports saved address CRUD on ProfilePage', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ALICE);
    addressService.getAddresses
      .mockResolvedValueOnce([SAVED_ADDRESS])
      .mockResolvedValueOnce([SAVED_ADDRESS, SECONDARY_ADDRESS])
      .mockResolvedValueOnce([
        { ...SAVED_ADDRESS, is_default: false },
        { ...SECONDARY_ADDRESS, is_default: true },
      ])
      .mockResolvedValueOnce([{ ...SECONDARY_ADDRESS, is_default: true }]);
    addressService.createAddress.mockResolvedValueOnce(SECONDARY_ADDRESS);
    addressService.updateAddress.mockResolvedValueOnce({
      ...SECONDARY_ADDRESS,
      is_default: true,
    });
    addressService.deleteAddress.mockResolvedValueOnce(undefined);

    renderAppAt(['/profile']);

    expect(await screen.findByText('123 MG Road')).toBeInTheDocument();
    expect(screen.getByText('Default')).toBeInTheDocument();

    // Add new address
    fireEvent.click(screen.getByRole('button', { name: /^add address$/i }));
    fireEvent.change(screen.getByLabelText(/full name/i), {
      target: { value: 'Alice Work' },
    });
    fireEvent.change(screen.getByLabelText(/phone number/i), {
      target: { value: '9123456789' },
    });
    fireEvent.change(screen.getByLabelText(/address line 1/i), {
      target: { value: '45 Indiranagar' },
    });
    fireEvent.change(screen.getByLabelText(/^city$/i), {
      target: { value: 'Bengaluru' },
    });
    fireEvent.change(screen.getByLabelText(/^state$/i), {
      target: { value: 'Karnataka' },
    });
    fireEvent.change(screen.getByLabelText(/postal code/i), {
      target: { value: '560038' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save address/i }));

    await waitFor(() => {
      expect(addressService.createAddress).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText(/45 Indiranagar/)).toBeInTheDocument();

    // Set second address as default
    fireEvent.click(screen.getByRole('button', { name: /set default/i }));
    await waitFor(() => {
      expect(addressService.updateAddress).toHaveBeenCalledWith(12, { is_default: true });
    });

    // Delete first address
    const deleteButtons = screen.getAllByRole('button', { name: /^delete$/i });
    fireEvent.click(deleteButtons[0]);
    await waitFor(() => {
      expect(addressService.deleteAddress).toHaveBeenCalledWith(11);
    });
  });

  it('places order with saved address, prevents duplicate clicks, clears cart badge, and shows confirmation', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ALICE);
    cartService.getCart
      .mockResolvedValueOnce(CART_WITH_ITEM)
      .mockResolvedValueOnce(EMPTY_CART);
    addressService.getAddresses.mockResolvedValueOnce([SAVED_ADDRESS]);

    let resolveOrder;
    const pendingOrderPromise = new Promise((resolve) => {
      resolveOrder = resolve;
    });
    orderService.placeOrder.mockReturnValueOnce(pendingOrderPromise);

    renderAppAt(['/checkout']);

    expect(await screen.findByText(/123 MG Road/)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /shopping cart, 1 item$/i })
    ).toBeInTheDocument();

    const submitBtn = screen.getByRole('button', { name: /place order/i });
    fireEvent.click(submitBtn);
    // Repeated click while in progress must be ignored
    fireEvent.click(submitBtn);

    expect(submitBtn).toBeDisabled();
    expect(orderService.placeOrder).toHaveBeenCalledTimes(1);
    expect(orderService.placeOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        address_id: 11,
        payment_method: 'COD',
        idempotency_key: expect.any(String),
      })
    );

    resolveOrder(CREATED_ORDER);

    expect(
      await screen.findByRole('heading', { name: /order confirmed/i })
    ).toBeInTheDocument();
    expect(screen.getAllByText('NXC-20261214-ABC123').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Pending', { selector: '.badge' })).toHaveLength(2);
    expect(screen.getByText('3. Confirmation')).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: /shopping cart, 0 items/i })
    ).toBeInTheDocument();
  });

  it('validates inline address form and preserves cart and inputs on checkout API error', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ALICE);
    cartService.getCart.mockResolvedValueOnce(CART_WITH_ITEM);
    addressService.getAddresses.mockResolvedValueOnce([]);
    orderService.placeOrder.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 400,
      message: 'Insufficient stock for "HP Pavilion 15".',
    });

    renderAppAt(['/checkout']);

    expect(
      await screen.findByRole('heading', { name: /^checkout$/i })
    ).toBeInTheDocument();

    // Missing inline address fields trigger validation without API call
    fireEvent.click(screen.getByRole('button', { name: /place order/i }));
    expect(screen.getByText(/full name is required/i)).toBeInTheDocument();
    expect(orderService.placeOrder).not.toHaveBeenCalled();

    // Fill inline address and submit -> server rejects stock
    fireEvent.change(screen.getByLabelText(/full name/i), {
      target: { value: 'Inline Buyer' },
    });
    fireEvent.change(screen.getByLabelText(/phone number/i), {
      target: { value: '9988776655' },
    });
    fireEvent.change(screen.getByLabelText(/address line 1/i), {
      target: { value: '88 Residency Rd' },
    });
    fireEvent.change(screen.getByLabelText(/^city$/i), {
      target: { value: 'Bengaluru' },
    });
    fireEvent.change(screen.getByLabelText(/^state$/i), {
      target: { value: 'Karnataka' },
    });
    fireEvent.change(screen.getByLabelText(/postal code/i), {
      target: { value: '560025' },
    });

    fireEvent.click(screen.getByRole('button', { name: /place order/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /insufficient stock/i
    );
    // Form state & cart badge are preserved on failure
    expect(screen.getByLabelText(/full name/i)).toHaveValue('Inline Buyer');
    expect(
      screen.getByRole('link', { name: /shopping cart, 1 item$/i })
    ).toBeInTheDocument();
    expect(cartService.getCart).toHaveBeenCalledTimes(1);
  });

  it('displays order history on OrdersPage and allows cancelling PENDING order on OrderDetailPage', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ALICE);
    orderService.getOrders.mockResolvedValueOnce([
      {
        id: 501,
        order_number: 'NXC-20261214-ABC123',
        status: 'PENDING',
        payment_status: 'PENDING',
        payment_method: 'COD',
        total_amount: '55000.00',
        total_items: 1,
        created_at: '2026-12-14T10:00:00Z',
      },
    ]);
    orderService.getOrderById.mockResolvedValueOnce(CREATED_ORDER);
    orderService.cancelOrder.mockResolvedValueOnce({
      ...CREATED_ORDER,
      status: 'CANCELLED',
    });

    renderAppAt(['/orders']);

    expect(
      await screen.findByRole('link', { name: /^my orders$/i })
    ).toBeInTheDocument();
    expect(await screen.findByText('NXC-20261214-ABC123')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /view details/i }));

    expect(
      await screen.findByRole('heading', { name: /order NXC-20261214-ABC123/i })
    ).toBeInTheDocument();
    expect(screen.getByText('HP Pavilion 15')).toBeInTheDocument();
    expect(screen.getByText('123 MG Road')).toBeInTheDocument();
    expect(screen.getByText('Order Progress')).toBeInTheDocument();
    expect(screen.getByText('Delivered')).toBeInTheDocument();

    // Cancel requires confirmation step first
    const cancelBtn = screen.getByRole('button', { name: /cancel order/i });
    fireEvent.click(cancelBtn);
    expect(orderService.cancelOrder).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /keep order/i }));
    expect(orderService.cancelOrder).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /cancel order/i }));
    fireEvent.click(screen.getByRole('button', { name: /confirm cancellation/i }));

    await waitFor(() => {
      expect(orderService.cancelOrder).toHaveBeenCalledWith(501);
    });
    expect(await screen.findByText(/order cancelled successfully/i)).toBeInTheDocument();
    expect(
      screen.getByText(/cancelled orders are in a final terminal state/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /cancel order/i })
    ).not.toBeInTheDocument();
  });

  it('handles order listing API errors gracefully', async () => {
    setTokens({ access: 'alice-access', refresh: 'alice-refresh' });
    authService.fetchUserProfile.mockResolvedValueOnce(ALICE);
    orderService.getOrders.mockRejectedValueOnce({
      isNormalizedApiError: true,
      status: 500,
      message: 'Failed to load orders.',
    });

    renderAppAt(['/orders']);

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load orders.');
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });
});
